import { logger } from "./logger";

export interface RetryOptions {
  retries: number;
  baseDelayMs?: number;
  factor?: number;
  onRetry?: (err: unknown, attempt: number) => void;
}

/**
 * Retry an async fn with exponential backoff.
 * Caller decides whether an error is retryable by throwing or returning.
 */
export async function retry<T>(fn: () => Promise<T>, opts: RetryOptions): Promise<T> {
  const { retries, baseDelayMs = 400, factor = 2, onRetry } = opts;
  let attempt = 0;
  // eslint-disable-next-line no-constant-condition
  while (true) {
    try {
      return await fn();
    } catch (err) {
      attempt += 1;
      if (attempt > retries) throw err;
      const delay = baseDelayMs * Math.pow(factor, attempt - 1);
      onRetry?.(err, attempt);
      logger.warn({ attempt, delay, err: (err as Error).message }, "retrying");
      await new Promise((r) => setTimeout(r, delay));
    }
  }
}
