import { InboundMessagePayload, ProcessedMessageResult } from "../types/message.types";
import { normalizeMessage } from "./normalization.service";
import { generateDraftReply } from "./claude.service";
import { scoreConfidence } from "./confidence.service";
import { decideAction } from "./action.service";
import { getProperty } from "../context/propertyContext";
import { logger } from "../utils/logger";

/**
 * Orchestrates the full pipeline:
 *   normalize -> classify -> AI draft -> confidence -> action
 */
export async function processInboundMessage(
  payload: InboundMessagePayload,
): Promise<ProcessedMessageResult> {
  const start = Date.now();
  const normalized = normalizeMessage(payload);
  const property = getProperty(normalized.property_id);

  const ai = await generateDraftReply(normalized);

  const confidence = scoreConfidence({
    classification: normalized.classification,
    property,
    ai,
    messageText: normalized.message_text,
  });

  const action = decideAction(confidence.score, normalized.query_type);

  const result: ProcessedMessageResult = {
    message_id: normalized.message_id,
    query_type: normalized.query_type,
    drafted_reply: ai.reply,
    confidence_score: confidence.score,
    action,
    metadata: {
      source: normalized.source,
      property_id: normalized.property_id,
      matched_keywords: normalized.classification.matched_keywords,
      classification_confidence: normalized.classification.classification_confidence,
      ai_model: ai.model,
      ai_ok: ai.ok,
      ai_fallback_used: ai.fallback_used,
      processing_time_ms: Date.now() - start,
      received_at: normalized.received_at,
    },
  };

  logger.info(
    {
      message_id: result.message_id,
      query_type: result.query_type,
      action: result.action,
      confidence: result.confidence_score,
      ai_ok: ai.ok,
      latency_ms: result.metadata.processing_time_ms,
      confidence_components: confidence.components,
    },
    "message processed",
  );

  return result;
}
