import request from "supertest";
import { createApp } from "../app";

// Avoid hitting Claude in tests
process.env.ANTHROPIC_API_KEY = "";

const app = createApp();

describe("POST /webhook/message", () => {
  it("rejects unsupported source", async () => {
    const res = await request(app).post("/webhook/message").send({
      source: "telegram",
      guest_name: "X",
      message: "hi",
      timestamp: "2026-05-05T10:30:00Z",
      property_id: "villa-b1",
    });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("INVALID_SOURCE");
  });

  it("rejects unknown property", async () => {
    const res = await request(app).post("/webhook/message").send({
      source: "whatsapp",
      guest_name: "X",
      message: "hi",
      timestamp: "2026-05-05T10:30:00Z",
      property_id: "ghost",
    });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("UNKNOWN_PROPERTY");
  });

  it("processes a valid availability message end-to-end (with AI fallback)", async () => {
    const res = await request(app).post("/webhook/message").send({
      source: "whatsapp",
      guest_name: "Rahul Sharma",
      message: "Is the villa available from April 20 to 24?",
      timestamp: "2026-05-05T10:30:00Z",
      booking_ref: "NIS-2024-0891",
      property_id: "villa-b1",
    });
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data).toMatchObject({
      query_type: expect.any(String),
      drafted_reply: expect.any(String),
      confidence_score: expect.any(Number),
      action: expect.any(String),
    });
  });
});
