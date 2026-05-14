import { ClassificationResult, AIDraftResult } from "../types/message.types";
import { Property } from "../context/propertyContext";

/**
 * Confidence engine.
 *
 * Weighted factors (sum to 1.0 before adjustments):
 *   - Intent clarity (classifier confidence)        : 30%
 *   - Property context completeness                 : 25%
 *   - AI response validity                          : 25%
 *   - Inverse message ambiguity (length / structure): 20%
 *
 * Penalties:
 *   - AI fallback used        : -0.20
 *   - Multiple competing intents (close 2nd score)  : up to -0.15
 *
 * The result is clamped to [0, 1] and rounded to 2 decimals.
 * Deterministic and explainable — all inputs are observable.
 */
export interface ConfidenceInput {
  classification: ClassificationResult;
  property: Property | null;
  ai: AIDraftResult;
  messageText: string;
}

export interface ConfidenceBreakdown {
  score: number;
  components: {
    intent_clarity: number;
    property_completeness: number;
    ai_validity: number;
    message_clarity: number;
    multi_intent_penalty: number;
    fallback_penalty: number;
  };
}

const WEIGHTS = {
  intent: 0.3,
  property: 0.25,
  ai: 0.25,
  clarity: 0.2,
};

export function scoreConfidence(input: ConfidenceInput): ConfidenceBreakdown {
  const { classification, property, ai, messageText } = input;

  // Intent clarity: classifier already produced a [0..1] score.
  const intent = classification.classification_confidence;

  // Property completeness: 1.0 if known, 0.0 if unknown.
  const propertyCompleteness = property ? 1 : 0;

  // AI validity: ok = 1, fallback = 0.
  const aiValidity = ai.ok ? 1 : 0;

  // Message clarity: short clear messages score high; very short or very long score lower.
  const len = messageText.length;
  let clarity: number;
  if (len < 8) clarity = 0.3;
  else if (len < 30) clarity = 0.7;
  else if (len <= 240) clarity = 0.95;
  else if (len <= 500) clarity = 0.75;
  else clarity = 0.55;

  // Multi-intent penalty: if 2nd-best score is close to top, reduce confidence.
  const sorted = Object.values(classification.scores).sort((a, b) => b - a);
  const top = sorted[0] ?? 0;
  const second = sorted[1] ?? 0;
  let multiIntentPenalty = 0;
  if (top > 0 && second / top > 0.7) {
    multiIntentPenalty = -0.15;
  } else if (top > 0 && second / top > 0.5) {
    multiIntentPenalty = -0.07;
  }

  const fallbackPenalty = ai.fallback_used ? -0.2 : 0;

  const raw =
    intent * WEIGHTS.intent +
    propertyCompleteness * WEIGHTS.property +
    aiValidity * WEIGHTS.ai +
    clarity * WEIGHTS.clarity +
    multiIntentPenalty +
    fallbackPenalty;

  const score = Math.max(0, Math.min(1, Number(raw.toFixed(2))));

  return {
    score,
    components: {
      intent_clarity: intent,
      property_completeness: propertyCompleteness,
      ai_validity: aiValidity,
      message_clarity: clarity,
      multi_intent_penalty: multiIntentPenalty,
      fallback_penalty: fallbackPenalty,
    },
  };
}
