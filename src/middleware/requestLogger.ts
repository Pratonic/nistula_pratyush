import { Request, Response, NextFunction } from "express";
import { newId } from "../utils/uuid";
import { logger } from "../utils/logger";

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      requestId: string;
      correlationId: string;
    }
  }
}

export function requestLogger(req: Request, res: Response, next: NextFunction): void {
  const start = Date.now();
  req.requestId = (req.headers["x-request-id"] as string) || newId();
  req.correlationId = (req.headers["x-correlation-id"] as string) || req.requestId;
  res.setHeader("x-request-id", req.requestId);
  res.setHeader("x-correlation-id", req.correlationId);

  res.on("finish", () => {
    logger.info(
      {
        request_id: req.requestId,
        correlation_id: req.correlationId,
        method: req.method,
        path: req.path,
        status: res.statusCode,
        duration_ms: Date.now() - start,
      },
      "request",
    );
  });

  next();
}
