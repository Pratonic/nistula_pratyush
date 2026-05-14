import { Request, Response, NextFunction } from "express";
import { logger } from "../utils/logger";

export class AppError extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

// eslint-disable-next-line @typescript-eslint/no-unused-vars
export function errorHandler(err: Error, req: Request, res: Response, _next: NextFunction): void {
  const requestId = (req as Request & { requestId?: string }).requestId;
  const correlationId = (req as Request & { correlationId?: string }).correlationId;

  if (err instanceof AppError) {
    logger.warn(
      { request_id: requestId, correlation_id: correlationId, code: err.code, status: err.status },
      err.message,
    );
    res.status(err.status).json({
      success: false,
      request_id: requestId,
      correlation_id: correlationId,
      error: { code: err.code, message: err.message },
    });
    return;
  }

  // Body-parser JSON error
  if (err instanceof SyntaxError && "body" in err) {
    res.status(400).json({
      success: false,
      request_id: requestId,
      correlation_id: correlationId,
      error: { code: "INVALID_JSON", message: "Request body is not valid JSON" },
    });
    return;
  }

  logger.error(
    { request_id: requestId, correlation_id: correlationId, err: err.message, stack: err.stack },
    "unhandled error",
  );
  res.status(500).json({
    success: false,
    request_id: requestId,
    correlation_id: correlationId,
    error: { code: "INTERNAL_ERROR", message: "An unexpected error occurred" },
  });
}

export function notFoundHandler(req: Request, res: Response): void {
  res.status(404).json({
    success: false,
    request_id: (req as Request & { requestId?: string }).requestId,
    correlation_id: (req as Request & { correlationId?: string }).correlationId,
    error: { code: "NOT_FOUND", message: `Route ${req.method} ${req.path} not found` },
  });
}
