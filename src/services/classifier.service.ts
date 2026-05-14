import { QueryType, QUERY_TYPES } from "../config/constants";
import { ClassificationResult } from "../types/message.types";

/**
 * Deterministic intent classifier.
 *
 * Each intent has weighted keyword/regex rules. We compute a score per intent,
 * pick the dominant one, and derive a normalized confidence in [0, 1].
 *
 * Design goals:
 *  - Predictable: zero AI calls, fully testable.
 *  - Explainable: returns matched keywords + per-intent scores.
 *  - Multi-intent aware: dominant intent wins, but score gap modulates confidence.
 */

interface Rule {
  pattern: RegExp;
  weight: number;
  label: string;
}

const RULES: Record<QueryType, Rule[]> = {
  pre_sales_availability: [
    { pattern: /\bavailab(le|ility)\b/i, weight: 3, label: "available" },
    { pattern: /\bvacan(t|cy)\b/i, weight: 3, label: "vacant" },
    { pattern: /\b(can|could)\s+(we|i)\s+book\b/i, weight: 3, label: "can we book" },
    { pattern: /\bfree\s+(on|from|between)\b/i, weight: 2, label: "free on" },
    { pattern: /\bfrom\s+\w+\s+\d+\s+to\s+\w*\s*\d+/i, weight: 2, label: "date range" },
    { pattern: /\bbook(ing)?\b/i, weight: 1, label: "book" },
  ],
  pre_sales_pricing: [
    { pattern: /\brate(s)?\b/i, weight: 3, label: "rate" },
    { pattern: /\bprice(s|d|ing)?\b/i, weight: 3, label: "price" },
    { pattern: /\bcost\b/i, weight: 3, label: "cost" },
    { pattern: /\bhow\s+much\b/i, weight: 3, label: "how much" },
    { pattern: /\bquote\b/i, weight: 2, label: "quote" },
    { pattern: /\bper\s+night\b/i, weight: 2, label: "per night" },
    { pattern: /\b(inr|rs\.?|₹)\s*\d+/i, weight: 2, label: "currency" },
    { pattern: /\bdiscount\b/i, weight: 2, label: "discount" },
  ],
  post_sales_checkin: [
    { pattern: /\bwifi\b/i, weight: 3, label: "wifi" },
    { pattern: /\bpassword\b/i, weight: 3, label: "password" },
    { pattern: /\bcheck[\s-]?in\s+time\b/i, weight: 3, label: "check-in time" },
    { pattern: /\bcheck[\s-]?out\s+time\b/i, weight: 3, label: "check-out time" },
    { pattern: /\bcaretaker\b/i, weight: 3, label: "caretaker" },
    { pattern: /\bdirections?\b/i, weight: 2, label: "directions" },
    { pattern: /\bhouse\s+rules\b/i, weight: 2, label: "house rules" },
    { pattern: /\barrived\b/i, weight: 1, label: "arrived" },
  ],
  special_request: [
    { pattern: /\bairport\s+(pickup|transfer|drop)\b/i, weight: 3, label: "airport pickup" },
    { pattern: /\bearly\s+check[\s-]?in\b/i, weight: 3, label: "early check-in" },
    { pattern: /\blate\s+check[\s-]?out\b/i, weight: 3, label: "late check-out" },
    { pattern: /\bchef\b/i, weight: 3, label: "chef" },
    { pattern: /\bcake\b/i, weight: 2, label: "cake" },
    { pattern: /\bbirthday\b/i, weight: 2, label: "birthday" },
    { pattern: /\bdecor(ation)?\b/i, weight: 2, label: "decoration" },
    { pattern: /\barrang(e|ement)\b/i, weight: 2, label: "arrange" },
    { pattern: /\b(can|could)\s+you\s+(arrange|organize|set\s+up)\b/i, weight: 2, label: "arrange request" },
  ],
  complaint: [
    { pattern: /\bnot\s+working\b/i, weight: 3, label: "not working" },
    { pattern: /\bbroken\b/i, weight: 3, label: "broken" },
    { pattern: /\bunacceptab(le|ly)\b/i, weight: 4, label: "unacceptable" },
    { pattern: /\brefund\b/i, weight: 4, label: "refund" },
    { pattern: /\bcompensation\b/i, weight: 3, label: "compensation" },
    { pattern: /\bterrible\b/i, weight: 3, label: "terrible" },
    { pattern: /\bbad\s+experience\b/i, weight: 3, label: "bad experience" },
    { pattern: /\bcomplain(t|ing)?\b/i, weight: 3, label: "complaint" },
    { pattern: /\bno\s+(hot\s+water|water|electricity|power|ac)\b/i, weight: 4, label: "no utility" },
    { pattern: /\bdisgusting\b/i, weight: 3, label: "disgusting" },
    { pattern: /\bdirty\b/i, weight: 2, label: "dirty" },
    { pattern: /\bworst\b/i, weight: 2, label: "worst" },
  ],
  general_enquiry: [
    { pattern: /\bpets?\s+allowed\b/i, weight: 3, label: "pets allowed" },
    { pattern: /\bparking\b/i, weight: 2, label: "parking" },
    { pattern: /\bpool\s+heated\b/i, weight: 3, label: "pool heated" },
    { pattern: /\bsmoking\b/i, weight: 2, label: "smoking" },
    { pattern: /\bbreakfast\b/i, weight: 2, label: "breakfast" },
    { pattern: /\bamenit(y|ies)\b/i, weight: 2, label: "amenities" },
    { pattern: /\bnearby\b/i, weight: 1, label: "nearby" },
    { pattern: /\?\s*$/i, weight: 0.5, label: "ends with ?" },
  ],
};

export function classifyMessage(message: string): ClassificationResult {
  const scores = Object.fromEntries(QUERY_TYPES.map((q) => [q, 0])) as Record<QueryType, number>;
  const matchedByIntent: Record<QueryType, string[]> = Object.fromEntries(
    QUERY_TYPES.map((q) => [q, [] as string[]]),
  ) as Record<QueryType, string[]>;

  for (const intent of QUERY_TYPES) {
    for (const rule of RULES[intent]) {
      if (rule.pattern.test(message)) {
        scores[intent] += rule.weight;
        matchedByIntent[intent].push(rule.label);
      }
    }
  }

  // Pick dominant intent. Default to general_enquiry if nothing matched.
  let dominant: QueryType = "general_enquiry";
  let topScore = 0;
  for (const intent of QUERY_TYPES) {
    if (scores[intent] > topScore) {
      topScore = scores[intent];
      dominant = intent;
    }
  }

  // Confidence: top score over (top + sum of others), squashed and floored.
  const total = QUERY_TYPES.reduce((sum, i) => sum + scores[i], 0);
  let confidence: number;
  if (topScore === 0) {
    confidence = 0.35; // weak default — message looked generic
  } else {
    const dominance = topScore / Math.max(total, 1);
    // Map [0.5..1.0] dominance -> [0.6..0.95] confidence with a small score bonus.
    const scoreBonus = Math.min(topScore / 10, 0.15);
    confidence = Math.min(0.95, 0.5 + dominance * 0.4 + scoreBonus);
  }

  return {
    query_type: dominant,
    matched_keywords: matchedByIntent[dominant],
    classification_confidence: Number(confidence.toFixed(2)),
    scores,
  };
}
