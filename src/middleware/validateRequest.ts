import { z } from "zod";
import { SUPPORTED_SOURCES } from "../config/constants";
import { isValidIso } from "../utils/time";
import { propertyExists } from "../context/propertyContext";

export const inboundMessageSchema = z.object({
  source: z
    .string({ required_error: "source is required" })
    .min(1, "source must not be empty"),
  guest_name: z
    .string({ required_error: "guest_name is required" })
    .trim()
    .min(1, "guest_name must not be empty")
    .max(120, "guest_name too long"),
  message: z
    .string({ required_error: "message is required" })
    .trim()
    .min(1, "message must not be empty")
    .max(4000, "message too long"),
  timestamp: z
    .string({ required_error: "timestamp is required" })
    .refine(isValidIso, "timestamp must be ISO 8601"),
  booking_ref: z.string().trim().max(64).optional(),
  property_id: z
    .string({ required_error: "property_id is required" })
    .trim()
    .min(1, "property_id must not be empty"),
});

export type InboundMessageSchema = z.infer<typeof inboundMessageSchema>;

export interface ValidationFailure {
  code: string;
  message: string;
  field?: string;
}

export function validateInbound(body: unknown):
  | { ok: true; value: InboundMessageSchema }
  | { ok: false; error: ValidationFailure } {
  const parsed = inboundMessageSchema.safeParse(body);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    return {
      ok: false,
      error: {
        code: "INVALID_PAYLOAD",
        message: first?.message ?? "Invalid payload",
        field: first?.path.join(".") || undefined,
      },
    };
  }
  const value = parsed.data;

  // Source check.
  const normalizedSource = value.source.trim().toLowerCase().replace(/[\s-]+/g, "_");
  if (!(SUPPORTED_SOURCES as readonly string[]).includes(normalizedSource)) {
    return {
      ok: false,
      error: {
        code: "INVALID_SOURCE",
        message: `Unsupported source channel "${value.source}". Allowed: ${SUPPORTED_SOURCES.join(", ")}`,
        field: "source",
      },
    };
  }

  // Property existence.
  if (!propertyExists(value.property_id)) {
    return {
      ok: false,
      error: {
        code: "UNKNOWN_PROPERTY",
        message: `Unknown property_id "${value.property_id}"`,
        field: "property_id",
      },
    };
  }

  return { ok: true, value };
}
