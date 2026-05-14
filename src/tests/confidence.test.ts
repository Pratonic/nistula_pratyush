import { scoreConfidence } from "../services/confidence.service";
import { decideAction } from "../services/action.service";
import { classifyMessage } from "../services/classifier.service";
import { getProperty } from "../context/propertyContext";

describe("confidence + action", () => {
  it("auto_send for clear availability with property + AI ok", () => {
    const classification = classifyMessage("Is the villa available April 20 to 24?");
    const c = scoreConfidence({
      classification,
      property: getProperty("villa-b1"),
      ai: { reply: "ok", model: "x", ok: true, fallback_used: false, latency_ms: 100 },
      messageText: "Is the villa available April 20 to 24?",
    });
    const action = decideAction(c.score, classification.query_type);
    expect(c.score).toBeGreaterThan(0.7);
    expect(["auto_send", "agent_review"]).toContain(action);
  });

  it("escalates complaints regardless of score", () => {
    const classification = classifyMessage("No hot water — unacceptable, refund please.");
    const c = scoreConfidence({
      classification,
      property: getProperty("villa-b1"),
      ai: { reply: "ok", model: "x", ok: true, fallback_used: false, latency_ms: 100 },
      messageText: "No hot water — unacceptable, refund please.",
    });
    expect(decideAction(c.score, classification.query_type)).toBe("escalate");
  });

  it("escalates when AI fell back AND property unknown", () => {
    const classification = classifyMessage("Hello?");
    const c = scoreConfidence({
      classification,
      property: null,
      ai: { reply: "stub", model: "x", ok: false, fallback_used: true, latency_ms: 0, error: "x" },
      messageText: "Hello?",
    });
    expect(decideAction(c.score, classification.query_type)).toBe("escalate");
  });
});
