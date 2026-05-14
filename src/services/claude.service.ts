import axios, { AxiosError } from "axios";
import { env } from "../config/env";
import { logger } from "../utils/logger";
import { retry } from "../utils/retry";
import { ClaudeRequest, ClaudeResponse } from "../types/ai.types";
import { AIDraftResult, NormalizedMessage } from "../types/message.types";
import { SYSTEM_PROMPT } from "../prompts/systemPrompt";
import { buildReplyPrompt } from "../prompts/replyPrompt";
import { getProperty } from "../context/propertyContext";

const ANTHROPIC_URL = "https://api.anthropic.com/v1/messages";

/**
 * Generate a draft reply via Claude. Falls back to a safe operational message
 * if the API key is missing, the call fails, or response is malformed.
 */
export async function generateDraftReply(msg: NormalizedMessage): Promise<AIDraftResult> {
  const property = getProperty(msg.property_id);
  const userPrompt = buildReplyPrompt(msg, property);
  const start = Date.now();

  if (!env.anthropic.apiKey) {
    return safeFallback(msg, start, "ANTHROPIC_API_KEY not configured");
  }

  const body: ClaudeRequest = {
    model: env.anthropic.model,
    max_tokens: 600,
    temperature: 0.4,
    system: SYSTEM_PROMPT,
    messages: [{ role: "user", content: userPrompt }],
  };

  try {
    const data = await retry(
      async () => {
        const res = await axios.post<ClaudeResponse>(ANTHROPIC_URL, body, {
          timeout: env.anthropic.timeoutMs,
          headers: {
            "x-api-key": env.anthropic.apiKey,
            "anthropic-version": "2023-06-01",
            "content-type": "application/json",
          },
          validateStatus: () => true,
        });

        // Retry on 5xx and 429; bail on 4xx (client error).
        if (res.status >= 500 || res.status === 429) {
          throw new Error(`Claude transient error ${res.status}: ${JSON.stringify(res.data).slice(0, 200)}`);
        }
        if (res.status >= 400) {
          const err = new Error(`Claude client error ${res.status}: ${JSON.stringify(res.data).slice(0, 200)}`);
          (err as Error & { fatal?: boolean }).fatal = true;
          throw err;
        }
        return res.data;
      },
      {
        retries: env.anthropic.maxRetries,
        baseDelayMs: 600,
        onRetry: (e) => logger.warn({ err: (e as Error).message }, "claude retry"),
      },
    );

    const text = (data.content ?? [])
      .filter((b) => b.type === "text" && typeof b.text === "string")
      .map((b) => b.text!.trim())
      .join("\n")
      .trim();

    if (!text) return safeFallback(msg, start, "empty Claude response");

    return {
      reply: text,
      model: data.model || env.anthropic.model,
      ok: true,
      fallback_used: false,
      latency_ms: Date.now() - start,
    };
  } catch (err) {
    const message = err instanceof AxiosError ? err.message : (err as Error).message;
    logger.error({ err: message }, "Claude call failed");
    return safeFallback(msg, start, message);
  }
}

function safeFallback(msg: NormalizedMessage, start: number, reason: string): AIDraftResult {
  const firstName = msg.guest_name.split(/\s+/)[0] ?? msg.guest_name;
  const reply =
    msg.query_type === "complaint"
      ? `Hi ${firstName}, I'm sorry for the inconvenience caused. I've flagged this with our on-ground team for immediate attention and someone will be in touch with you shortly.`
      : `Hi ${firstName}, thank you for reaching out. Let me check this with our team and get back to you with the details shortly.`;
  return {
    reply,
    model: env.anthropic.model,
    ok: false,
    fallback_used: true,
    error: reason,
    latency_ms: Date.now() - start,
  };
}
