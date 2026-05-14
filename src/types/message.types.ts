import { QueryType, SourceChannel, ActionType } from "../config/constants";

export interface InboundMessagePayload {
  source: string;
  guest_name: string;
  message: string;
  timestamp: string;
  booking_ref?: string;
  property_id: string;
}

export interface NormalizedMessage {
  message_id: string;
  source: SourceChannel;
  guest_name: string;
  message_text: string;
  timestamp: string;
  booking_ref?: string;
  property_id: string;
  query_type: QueryType;
  classification: ClassificationResult;
  received_at: string;
}

export interface ClassificationResult {
  query_type: QueryType;
  matched_keywords: string[];
  classification_confidence: number;
  scores: Record<QueryType, number>;
}

export interface AIDraftResult {
  reply: string;
  model: string;
  ok: boolean;
  fallback_used: boolean;
  error?: string;
  latency_ms: number;
}

export interface ProcessedMessageResult {
  message_id: string;
  query_type: QueryType;
  drafted_reply: string;
  confidence_score: number;
  action: ActionType;
  metadata: {
    source: SourceChannel;
    property_id: string;
    matched_keywords: string[];
    classification_confidence: number;
    ai_model: string;
    ai_ok: boolean;
    ai_fallback_used: boolean;
    processing_time_ms: number;
    received_at: string;
  };
}
