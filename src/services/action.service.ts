import { ActionType, CONFIDENCE_THRESHOLDS } from "../config/constants";
import { QueryType } from "../config/constants";

/**
 * Decide the operational action for a drafted reply.
 *
 *   - confidence > 0.85 AND not a complaint           -> auto_send
 *   - 0.60 <= confidence <= 0.85                      -> agent_review
 *   - confidence < 0.60 OR complaint                  -> escalate
 */
export function decideAction(confidence: number, queryType: QueryType): ActionType {
  if (queryType === "complaint") return "escalate";
  if (confidence > CONFIDENCE_THRESHOLDS.AUTO_SEND) return "auto_send";
  if (confidence < CONFIDENCE_THRESHOLDS.REVIEW_MIN) return "escalate";
  return "agent_review";
}
