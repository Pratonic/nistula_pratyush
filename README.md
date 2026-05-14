# Nistula — AI Hospitality Messaging Backend

A production-minded backend that receives guest messages from multiple channels, normalizes them, classifies intent, generates premium hospitality-grade replies via Claude, scores confidence, and decides whether to auto-send, hand off to an agent, or escalate.

This is built as a foundational platform — modular, documented, and ready to extend toward queues, vector memory, and an agent dashboard.

---

## 1. Project Overview

Nistula manages premium villas. Guests message across WhatsApp, Booking.com, Airbnb, Instagram and direct channels. This backend is the unified ingestion + AI orchestration layer:

```
Channel webhook  →  /webhook/message
                      → Validation
                      → Normalization (UUID, schema)
                      → Intent classification (deterministic, no AI)
                      → Property context lookup
                      → Claude draft generation (Sonnet 4)
                      → Confidence scoring (weighted, explainable)
                      → Action decision (auto_send / agent_review / escalate)
                      → Response with full operational metadata
```

---

## 2. System Architecture

```
            +-------------------+
   Webhook  |  Express Routes   |
   ───────► |                   |
            +---------+---------+
                      |
                      v
            +-------------------+
            |   Controllers     |  HTTP <-> domain
            +---------+---------+
                      |
                      v
            +-------------------+
            |     Services      |
            |  - normalization  |
            |  - classifier     |
            |  - claude (AI)    |
            |  - confidence     |
            |  - action         |
            |  - response (orch)|
            +---------+---------+
                      |
                      v
            +-------------------+
            |  Context / Utils  |
            | property, retry,  |
            | logger, prompts   |
            +-------------------+
```

Every service has a single responsibility. The orchestrator (`response.service.ts`) is the only place that wires the pipeline end-to-end.

---

## 3. Folder Structure

```
src/
  app.ts                   Express app factory
  server.ts                Process bootstrap (graceful shutdown)
  config/
    env.ts                 Typed env loading + soft validation
    constants.ts           Sources, query types, actions, thresholds
  controllers/
    webhook.controller.ts  HTTP handlers
  routes/
    webhook.routes.ts      Express router registration
  services/
    normalization.service.ts
    classifier.service.ts
    claude.service.ts
    confidence.service.ts
    action.service.ts
    response.service.ts    Orchestrator
  prompts/
    systemPrompt.ts        Production system prompt
    replyPrompt.ts         User prompt builder (per message)
  context/
    propertyContext.ts     In-memory property knowledge store
  middleware/
    validateRequest.ts     Zod-based payload validation
    requestLogger.ts       Request IDs + structured request logs
    errorHandler.ts        Centralized error envelope
  types/
    message.types.ts
    ai.types.ts
  utils/
    logger.ts              Pino
    uuid.ts
    retry.ts               Exponential backoff
    time.ts
  tests/
    classifier.test.ts
    confidence.test.ts
    webhook.test.ts
schema.sql                 PostgreSQL schema (Postgres 14+)
postman_collection.json    Realistic test scenarios
Dockerfile
.env.example
```

---

## 4. Setup

```bash
cp .env.example .env
# edit .env and set ANTHROPIC_API_KEY (optional in dev — falls back to safe stub)

npm install
npm run dev          # ts-node-dev hot-reload
# or
npm run build && npm start
```

The server boots on `PORT` (default 3000). Hit `GET /health` to verify.

### Docker

```bash
docker build -t nistula-backend .
docker run -p 3000:3000 --env-file .env nistula-backend
```

---

## 5. Environment Variables

| Variable | Purpose | Default |
| --- | --- | --- |
| `PORT` | HTTP port | `3000` |
| `NODE_ENV` | `development` / `production` | `development` |
| `LOG_LEVEL` | Pino log level | `info` |
| `ANTHROPIC_API_KEY` | Claude API key. Missing key triggers safe-fallback replies (system stays up). | — |
| `ANTHROPIC_MODEL` | Model id | `claude-sonnet-4-20250514` |
| `ANTHROPIC_TIMEOUT_MS` | Per-call timeout | `18000` |
| `ANTHROPIC_MAX_RETRIES` | Retry budget for 5xx/429 | `2` |
| `RATE_LIMIT_WINDOW_MS` | Rate limit window | `60000` |
| `RATE_LIMIT_MAX` | Requests per window per IP | `120` |

Secrets are never hardcoded. `env.ts` is the only place that reads `process.env`.

---

## 6. API Documentation

### `POST /webhook/message`

Request:

```json
{
  "source": "whatsapp",
  "guest_name": "Rahul Sharma",
  "message": "Is the villa available from April 20 to 24? What is the rate for 2 adults?",
  "timestamp": "2026-05-05T10:30:00Z",
  "booking_ref": "NIS-2024-0891",
  "property_id": "villa-b1"
}
```

Success response:

```json
{
  "success": true,
  "request_id": "uuid",
  "data": {
    "message_id": "uuid",
    "query_type": "pre_sales_availability",
    "drafted_reply": "Hi Rahul! ...",
    "confidence_score": 0.91,
    "action": "auto_send",
    "metadata": {
      "source": "whatsapp",
      "property_id": "villa-b1",
      "matched_keywords": ["available", "date range"],
      "classification_confidence": 0.88,
      "ai_model": "claude-sonnet-4-20250514",
      "ai_ok": true,
      "ai_fallback_used": false,
      "processing_time_ms": 612,
      "received_at": "2026-05-05T10:30:00.123Z"
    }
  }
}
```

Error envelope (uniform):

```json
{
  "success": false,
  "request_id": "uuid",
  "error": { "code": "INVALID_SOURCE", "message": "Unsupported source channel ..." }
}
```

Error codes: `INVALID_JSON`, `INVALID_PAYLOAD`, `INVALID_SOURCE`, `UNKNOWN_PROPERTY`, `RATE_LIMITED`, `NOT_FOUND`, `INTERNAL_ERROR`.

### `GET /health`

```json
{ "success": true, "status": "ok", "uptime_s": 42 }
```

---

## 7. Classification Logic

`classifier.service.ts` is **deterministic** — no AI, fully testable.

- Each of the six intents owns a list of weighted regex rules.
- Every match contributes its weight; the highest-scoring intent wins.
- The classifier returns the dominant intent, the matched keyword labels, a per-intent score map, and a normalized `[0..1]` confidence based on dominance over total signal plus a small score bonus.
- Vague messages (no matches) fall back to `general_enquiry` with a deliberately low confidence (~0.35) so the action engine downgrades them.

This makes intent inspectable, cheap, and stable across deploys.

---

## 8. Confidence Logic

`confidence.service.ts` produces a `[0..1]` score from observable inputs:

| Component | Weight | Source |
| --- | --- | --- |
| Intent clarity | 30% | classifier confidence |
| Property context completeness | 25% | property exists in store |
| AI response validity | 25% | Claude returned non-empty text |
| Message clarity | 20% | message length heuristic |
| Multi-intent penalty | up to −0.15 | 2nd-best score close to top |
| AI fallback penalty | −0.20 | safe-stub used instead of Claude |

The score is clamped to `[0, 1]`, rounded to 2 decimals, and exposes its component breakdown in logs (not in the API response — internal only). This is intentionally explainable: any score in a log can be reconstructed by reading the message + property + AI status.

---

## 9. Action Engine

```
queryType === complaint              → escalate
confidence > 0.85                    → auto_send
0.60 ≤ confidence ≤ 0.85             → agent_review
confidence < 0.60                    → escalate
```

Complaints **always** escalate regardless of score — that's a safety rule, not a confidence rule. Refunds, safety, and emotional escalations should never be auto-sent.

---

## 10. AI Prompt Design

The system prompt (`prompts/systemPrompt.ts`) is written for a concierge persona, not a chatbot. It enforces:

- Premium hospitality tone, 2–6 sentence replies, plain text only.
- **Hard hallucination rules**: only use the property context provided; never invent availability, pricing, policies, or amenities.
- Per-intent rules (availability / pricing / check-in / special request / complaint / general enquiry).
- Refund/compensation requests are always escalated, never promised.
- Output is only the drafted reply — no metadata, no JSON, no markdown.

The user prompt (`prompts/replyPrompt.ts`) injects the normalized message, the classification metadata, and the full property context block. Internal classification is shown to the model **only as context** with an explicit instruction not to mention it to the guest.

---

## 11. Error Handling

- Centralized `errorHandler` middleware returns a uniform envelope with a `request_id` for traceability.
- Body-parser JSON errors → `INVALID_JSON` 400.
- Validation failures → `INVALID_PAYLOAD` / `INVALID_SOURCE` / `UNKNOWN_PROPERTY` with field hints.
- Claude failures (timeout, 5xx, 429) → retried with exponential backoff up to `ANTHROPIC_MAX_RETRIES`. Final failure degrades gracefully to a `safeFallback` reply tailored to complaint vs non-complaint, AI metadata flags `ai_ok=false` and `ai_fallback_used=true`, and the confidence engine penalizes the score so the action engine routes to `agent_review` or `escalate`.
- `process.on('uncaughtException' | 'unhandledRejection')` hooks log but don't crash.
- `helmet`, JSON size limit (`256kb`), and IP rate limiting are on by default.

---

## 12. Database Design Decisions

See `schema.sql`. Highlights:

- **Guests are decoupled from channels.** A `guest_channels` bridge table maps one guest to many channel-specific identities (a phone, an Airbnb thread, an IG handle). This makes a unified guest history possible without duplicating profiles.
- **Conversations are per (guest, channel) thread**, optionally linked to a reservation. Messages live under conversations.
- **AI metadata is in its own table** (`ai_message_metadata`). The hot `messages` table stays narrow and fast; analytics on prompt versions, fallback rates and latencies happen on the metadata table.
- **Escalation logs are first-class**: SLA timers, severity, assigned agent, ack/resolve timestamps. This is the audit trail the hospitality team will run their day on.
- **ENUMs** for `source_channel`, `query_type`, `action_type`, `message_direction`, `message_status`, `escalation_status` keep storage compact and constrain bad data.
- **Indexes** target the dominant access patterns: chronological message list per conversation, recent conversations per property, and open escalations per property by SLA.

---

## 13. Testing Strategy

`npm test` runs:

- `classifier.test.ts` — three realistic queries + a vague fallback.
- `confidence.test.ts` — auto_send candidate, complaint forced-escalation, fallback + unknown property.
- `webhook.test.ts` — end-to-end via supertest: validation rejections + a happy path that exercises the safe-fallback (no `ANTHROPIC_API_KEY` in test env).

Realistic scenarios are also in `postman_collection.json`:

| Scenario | Expected `query_type` | Expected `action` | Why |
| --- | --- | --- | --- |
| Availability + pricing | `pre_sales_availability` (or `pre_sales_pricing`) | `auto_send` (with key) / `agent_review` (without) | Clear intent, known property |
| 3am no-hot-water complaint | `complaint` | `escalate` | Complaint rule + refund keyword |
| Airport pickup + chef | `special_request` | `agent_review` | Operational coordination needed |

---

## 14. Assumptions

- Property knowledge is in-memory for the MVP. The schema and the `getProperty` interface are designed so a Postgres-backed implementation drops in without changing call sites.
- `timestamp` is the upstream channel timestamp. `received_at` is when our system observed it. Both are preserved.
- Channel webhooks are responsible for their own auth (signature verification) at the edge — not modeled here, but the `requestLogger` middleware already issues request IDs for downstream traceability.
- The MVP assumes single-tenant. Multi-tenant would add a `tenant_id` column to most tables and a tenant-scoped property store.

---

## 15. Tradeoffs

- **In-memory property store** vs Postgres: faster to ship, perfectly testable, but won't scale to dynamic availability. Acceptable for the MVP because the seam is clean.
- **Deterministic classifier** vs LLM classifier: ships predictable behavior and is easy to test. Loses some nuance on ambiguous messages, but the confidence engine catches those and routes them to a human.
- **Soft env validation**: missing `ANTHROPIC_API_KEY` warns instead of crashing. This keeps the surface API up and lets the safe-fallback do its job; production should treat the warning as a deploy blocker.
- **No queue**: synchronous request/response. Fine at current volume; for spiky channels like Airbnb during sales we'd put inbound messages on a queue and respond 202.

---

## 16. Future Improvements

- Redis queue + worker pool for async AI generation; `POST /webhook/message` returns 202 + `message_id`.
- Vector memory of past guest conversations, retrieved per request to ground replies in real history.
- Retrieval-augmented property facts — pull policies and amenities from a structured knowledge base rather than a TS file.
- Sentiment + urgency model layered on top of the keyword classifier to sharpen complaint detection.
- Multilingual prompts (Hindi, Marathi) with auto-language detection.
- Agent dashboard: review/edit drafts, view confidence breakdown, see escalation SLA timers.
- WhatsApp Business API + Booking.com / Airbnb webhook adapters.
- CRM integration (HubSpot / Salesforce) syncing guest profiles.
- Observability: OpenTelemetry traces around the orchestrator, Prometheus metrics for `ai_latency_ms`, `confidence_score`, `action` distribution.
- Predictive maintenance: complaint pattern analytics per property to flag recurring issues before they happen.

---

## 17. Part 3 — 3am Complaint Scenario

> *"No hot water and guests arriving in 4 hours. Unacceptable. Want refund."*

### A. Immediate AI Response (what the guest sees)

The classifier flags this as `complaint` with high signal (`unacceptable`, `refund`, `no hot water`). The action engine forces `escalate`. The drafted reply is empathetic, calming, and operationally responsible — never defensive, never promising a refund:

> "I'm so sorry for the inconvenience caused, especially with guests arriving in just a few hours. I've immediately flagged this with our on-ground team in Goa, and the caretaker is being contacted right now to look into the hot water issue. Someone from our team will be in touch with you within the next few minutes to confirm next steps. Thank you for your patience while we resolve this."

Notice what it does **not** do: promise a refund, blame, minimize, or guarantee a fix time the system can't verify.

### B. Full System Response (what happens behind the scenes)

1. **Inbound** → `messages` row inserted (`status='received'`, `query_type='complaint'`).
2. **Orchestrator** generates the draft, scores confidence, decides `escalate`.
3. **Escalation log created** (`reason='complaint'`, `severity=5` for "no utility + arriving guests"), with an SLA target derived from severity (e.g., severity 5 → 15-minute SLA).
4. **Caretaker alert** dispatched (out of scope here, but the natural next service): SMS/WhatsApp to the property's caretaker rotation, with retry escalation if unacknowledged in N minutes.
5. **Manager notification** in parallel for severity ≥ 4.
6. **SLA timer** runs in a background worker. If `acknowledged_at` isn't set before `sla_due_at`, it auto-escalates a level (paging the on-call manager).
7. **Automated follow-up** to the guest 30 minutes later if the conversation has had no outbound message — a brief "we're still on it" note, queued via the same orchestrator with a system-injected context.
8. **Logging**: the message, AI metadata (latency, fallback, model), classification, confidence breakdown, and escalation lifecycle events are all persisted. Each carries the `request_id` for end-to-end tracing.
9. **Incident creation**: severity ≥ 4 complaints open an incident record (out of scope schema-wise, but a sibling table to `escalation_logs`) so post-mortems and pattern analysis have a stable anchor.

### C. Learning System (how this gets better over time)

- **Complaint pattern tracking** per property: rolling 30/90-day counts grouped by complaint sub-type (water, AC, cleanliness, staff). Surfaces which properties and which subsystems generate the most pain.
- **Predictive maintenance**: if `villa-b1` has had three hot water complaints in 90 days, the system raises a maintenance ticket *before* the next reservation begins, not after the next complaint.
- **Repeated-issue analytics**: time-to-acknowledge and time-to-resolve trends per property and per caretaker; outliers go on a weekly ops review.
- **Anomaly detection**: a sudden spike in complaints from a single property within 24 hours triggers an automated incident even before SLA timers fire.
- **Preventative operations dashboard**: a live view of properties weighted by recent complaint volume × severity, so the ops team can act before guests arrive.

The product principle: **complaints are the most valuable data the platform receives.** Treat them as structured signal, not just incidents to close.
