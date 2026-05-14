import { classifyMessage } from "../services/classifier.service";

describe("classifier", () => {
  it("classifies an availability + pricing question as availability dominant", () => {
    const r = classifyMessage(
      "Is the villa available from April 20 to 24? What is the rate for 2 adults?",
    );
    expect(["pre_sales_availability", "pre_sales_pricing"]).toContain(r.query_type);
    expect(r.matched_keywords.length).toBeGreaterThan(0);
    expect(r.classification_confidence).toBeGreaterThan(0.5);
  });

  it("detects a complaint with refund as complaint", () => {
    const r = classifyMessage(
      "No hot water and guests arriving in 4 hours. Unacceptable. I want a refund.",
    );
    expect(r.query_type).toBe("complaint");
    expect(r.matched_keywords).toEqual(expect.arrayContaining(["refund"]));
  });

  it("classifies a chef arrangement as special_request", () => {
    const r = classifyMessage("Could you arrange a chef for dinner on the second night?");
    expect(r.query_type).toBe("special_request");
  });

  it("falls back to general_enquiry on a vague message", () => {
    const r = classifyMessage("Hello there");
    expect(r.query_type).toBe("general_enquiry");
    expect(r.classification_confidence).toBeLessThan(0.6);
  });
});
