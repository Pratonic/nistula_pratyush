import { Router } from "express";
import { handleIncomingMessage, healthCheck } from "../controllers/webhook.controller";

export const webhookRouter = Router();

webhookRouter.post("/webhook/message", handleIncomingMessage);
webhookRouter.get("/health", healthCheck);
