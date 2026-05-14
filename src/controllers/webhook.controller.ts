import { Request, Response, NextFunction } from "express";
import { validateInbound } from "../middleware/validateRequest";
import { processInboundMessage } from "../services/response.service";

export async function handleIncomingMessage(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const validation = validateInbound(req.body);
    if (!validation.ok) {
      res.status(400).json({
        success: false,
        request_id: req.requestId,
        correlation_id: req.correlationId,
        error: validation.error,
      });
      return;
    }

    const result = await processInboundMessage(validation.value);
    res.status(200).json({
      success: true,
      request_id: req.requestId,
      correlation_id: req.correlationId,
      data: result,
    });
  } catch (err) {
    next(err);
  }
}

export function healthCheck(_req: Request, res: Response): void {
  res.status(200).json({ success: true, status: "ok", uptime_s: Math.round(process.uptime()) });
}
