export const SUPPORTED_SOURCES = [
  "whatsapp",
  "booking_com",
  "airbnb",
  "instagram",
  "direct",
] as const;

export type SourceChannel = (typeof SUPPORTED_SOURCES)[number];

export const QUERY_TYPES = [
  "pre_sales_availability",
  "pre_sales_pricing",
  "post_sales_checkin",
  "special_request",
  "complaint",
  "general_enquiry",
] as const;

export type QueryType = (typeof QUERY_TYPES)[number];

export const ACTIONS = ["auto_send", "agent_review", "escalate"] as const;
export type ActionType = (typeof ACTIONS)[number];

export const CONFIDENCE_THRESHOLDS = {
  AUTO_SEND: 0.85,
  REVIEW_MIN: 0.6,
};
