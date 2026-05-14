import { InboundMessagePayload, NormalizedMessage } from "../types/message.types";
import { SourceChannel, SUPPORTED_SOURCES } from "../config/constants";
import { newId } from "../utils/uuid";
import { nowIso } from "../utils/time";
import { classifyMessage } from "./classifier.service";

export function normalizeSource(raw: string): SourceChannel | null {
  const lower = raw.trim().toLowerCase().replace(/[\s-]+/g, "_");
  return (SUPPORTED_SOURCES as readonly string[]).includes(lower)
    ? (lower as SourceChannel)
    : null;
}

export function normalizeMessage(payload: InboundMessagePayload): NormalizedMessage {
  const source = normalizeSource(payload.source);
  if (!source) {
    // Should be caught by validation upstream — defensive guard.
    throw new Error(`Unsupported source: ${payload.source}`);
  }

  const message_text = payload.message.trim().replace(/\s+/g, " ");
  const classification = classifyMessage(message_text);

  return {
    message_id: newId(),
    source,
    guest_name: payload.guest_name.trim(),
    message_text,
    timestamp: payload.timestamp,
    booking_ref: payload.booking_ref?.trim() || undefined,
    property_id: payload.property_id.trim(),
    query_type: classification.query_type,
    classification,
    received_at: nowIso(),
  };
}
