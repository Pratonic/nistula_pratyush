import dotenv from "dotenv";
dotenv.config();

function required(name: string, fallback?: string): string {
  const v = process.env[name] ?? fallback;
  if (v === undefined || v === "") {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return v;
}

export const env = {
  port: parseInt(process.env.PORT ?? "3000", 10),
  nodeEnv: process.env.NODE_ENV ?? "development",
  logLevel: process.env.LOG_LEVEL ?? "info",
  anthropic: {
    apiKey: process.env.ANTHROPIC_API_KEY ?? "",
    model: process.env.ANTHROPIC_MODEL ?? "claude-sonnet-4-20250514",
    timeoutMs: parseInt(process.env.ANTHROPIC_TIMEOUT_MS ?? "18000", 10),
    maxRetries: parseInt(process.env.ANTHROPIC_MAX_RETRIES ?? "2", 10),
  },
  rateLimit: {
    windowMs: parseInt(process.env.RATE_LIMIT_WINDOW_MS ?? "60000", 10),
    max: parseInt(process.env.RATE_LIMIT_MAX ?? "120", 10),
  },
};

export const isProd = env.nodeEnv === "production";
// Soft warn instead of crash so the app boots without a key (AI calls degrade gracefully).
if (!env.anthropic.apiKey) {
  // eslint-disable-next-line no-console
  console.warn("[config] ANTHROPIC_API_KEY not set — AI calls will fall back to safe stub replies.");
}
export { required };
