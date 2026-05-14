-- =====================================================================
-- Nistula — Hospitality Messaging Platform
-- PostgreSQL Schema (Postgres 14+)
--
-- Design notes:
--   * UUID primary keys throughout for global uniqueness and easy sharding.
--   * Guests are decoupled from channels: one guest may contact us from
--     multiple channels (WhatsApp, Booking.com, Airbnb, Instagram, direct).
--     `guest_channels` is the bridge with channel-specific external IDs.
--   * AI metadata lives in its own table (`ai_message_metadata`) so analytics
--     and prompt evolution don't bloat the hot `messages` table.
--   * Escalations are first-class — we audit who/when/why and the SLA target.
--   * ENUMs constrain valid values and keep storage compact.
--   * Indexes target the dominant access pattern: "all messages for a
--     conversation in chronological order" and "open escalations by property".
-- =====================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ----- ENUMs --------------------------------------------------------------

CREATE TYPE source_channel AS ENUM (
  'whatsapp', 'booking_com', 'airbnb', 'instagram', 'direct'
);

CREATE TYPE message_direction AS ENUM ('inbound', 'outbound');

CREATE TYPE message_status AS ENUM (
  'received',         -- inbound, just landed
  'ai_drafted',       -- outbound, draft generated
  'agent_edited',     -- outbound, agent modified the draft
  'auto_sent',        -- outbound, sent without human review
  'agent_sent',       -- outbound, sent after human review
  'escalated'         -- routed to a human owner
);

CREATE TYPE action_type AS ENUM ('auto_send', 'agent_review', 'escalate');

CREATE TYPE query_type AS ENUM (
  'pre_sales_availability',
  'pre_sales_pricing',
  'post_sales_checkin',
  'special_request',
  'complaint',
  'general_enquiry'
);

CREATE TYPE escalation_status AS ENUM ('open', 'acknowledged', 'resolved', 'cancelled');

-- ----- Properties ---------------------------------------------------------

CREATE TABLE properties (
  id              TEXT PRIMARY KEY,                        -- e.g. 'villa-b1' (stable, human-friendly)
  name            TEXT NOT NULL,
  location        TEXT NOT NULL,
  bedrooms        SMALLINT NOT NULL CHECK (bedrooms > 0),
  max_guests      SMALLINT NOT NULL CHECK (max_guests > 0),
  base_rate_inr   INTEGER NOT NULL CHECK (base_rate_inr >= 0),
  metadata        JSONB NOT NULL DEFAULT '{}',             -- amenities, policies, wifi, etc.
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ----- Guests -------------------------------------------------------------

CREATE TABLE guests (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  display_name  TEXT NOT NULL,
  primary_email TEXT,
  primary_phone TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_guests_phone ON guests (primary_phone);
CREATE INDEX idx_guests_email ON guests (primary_email);

-- One guest, many channel identities (e.g. a WhatsApp number AND an
-- Airbnb thread). This is what lets us merge histories across channels.
CREATE TABLE guest_channels (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  guest_id        UUID NOT NULL REFERENCES guests(id) ON DELETE CASCADE,
  channel         source_channel NOT NULL,
  external_id     TEXT NOT NULL,                           -- phone, airbnb thread id, ig handle, ...
  display_handle  TEXT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (channel, external_id)
);

CREATE INDEX idx_guest_channels_guest ON guest_channels (guest_id);

-- ----- Reservations -------------------------------------------------------

CREATE TABLE reservations (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_ref   TEXT UNIQUE NOT NULL,                      -- e.g. 'NIS-2024-0891'
  guest_id      UUID NOT NULL REFERENCES guests(id) ON DELETE RESTRICT,
  property_id   TEXT NOT NULL REFERENCES properties(id) ON DELETE RESTRICT,
  check_in      DATE NOT NULL,
  check_out     DATE NOT NULL,
  guest_count   SMALLINT NOT NULL CHECK (guest_count > 0),
  total_inr     INTEGER NOT NULL CHECK (total_inr >= 0),
  status        TEXT NOT NULL DEFAULT 'confirmed',
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (check_out > check_in)
);

CREATE INDEX idx_reservations_guest ON reservations (guest_id);
CREATE INDEX idx_reservations_property_dates ON reservations (property_id, check_in, check_out);

-- ----- Agents (declared early so messages.agent_id can reference it) -----

CREATE TABLE agents (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  full_name    TEXT NOT NULL,
  email        TEXT UNIQUE NOT NULL,
  role         TEXT NOT NULL DEFAULT 'agent',
  active       BOOLEAN NOT NULL DEFAULT TRUE,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ----- Conversations & Messages ------------------------------------------

CREATE TABLE conversations (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  guest_id        UUID NOT NULL REFERENCES guests(id) ON DELETE CASCADE,
  guest_channel_id UUID NOT NULL REFERENCES guest_channels(id) ON DELETE CASCADE,
  property_id     TEXT REFERENCES properties(id) ON DELETE SET NULL,
  reservation_id  UUID REFERENCES reservations(id) ON DELETE SET NULL,
  last_message_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_conversations_guest ON conversations (guest_id);
CREATE INDEX idx_conversations_property_recent ON conversations (property_id, last_message_at DESC);

CREATE TABLE messages (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id   UUID NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  direction         message_direction NOT NULL,
  source            source_channel NOT NULL,
  body             TEXT NOT NULL,
  query_type        query_type,                            -- nullable for outbound non-AI messages
  status            message_status NOT NULL,
  action            action_type,                           -- decided action for outbound drafts
  confidence_score  NUMERIC(4,3) CHECK (confidence_score >= 0 AND confidence_score <= 1),
  agent_id          UUID REFERENCES agents(id) ON DELETE SET NULL,
  occurred_at       TIMESTAMPTZ NOT NULL,                  -- timestamp from upstream payload
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Hot path: chronological message list per conversation.
CREATE INDEX idx_messages_conversation_time ON messages (conversation_id, occurred_at);
-- Analytics: query type frequency over time.
CREATE INDEX idx_messages_query_type_time ON messages (query_type, created_at);

-- AI-specific metadata kept off the hot table so analytics queries
-- (prompt versioning, latency, model comparisons) don't slow inserts.
CREATE TABLE ai_message_metadata (
  message_id           UUID PRIMARY KEY REFERENCES messages(id) ON DELETE CASCADE,
  ai_model             TEXT NOT NULL,
  prompt_version       TEXT,
  matched_keywords     TEXT[] NOT NULL DEFAULT '{}',
  classification_conf  NUMERIC(4,3) NOT NULL,
  ai_ok                BOOLEAN NOT NULL,
  fallback_used        BOOLEAN NOT NULL,
  latency_ms           INTEGER NOT NULL,
  raw_response         JSONB,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ----- Escalations -------------------------------------------------------


CREATE TABLE escalation_logs (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  message_id      UUID NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
  conversation_id UUID NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  property_id     TEXT REFERENCES properties(id) ON DELETE SET NULL,
  reason          TEXT NOT NULL,                           -- 'complaint' | 'low_confidence' | ...
  severity        SMALLINT NOT NULL DEFAULT 3,             -- 1=low .. 5=critical
  status          escalation_status NOT NULL DEFAULT 'open',
  assigned_to     UUID REFERENCES agents(id) ON DELETE SET NULL,
  sla_due_at      TIMESTAMPTZ,                             -- e.g. now() + interval based on severity
  acknowledged_at TIMESTAMPTZ,
  resolved_at     TIMESTAMPTZ,
  notes           TEXT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_escalations_open_by_property
  ON escalation_logs (property_id, sla_due_at)
  WHERE status IN ('open', 'acknowledged');
