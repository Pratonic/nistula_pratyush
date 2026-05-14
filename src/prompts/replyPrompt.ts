import { NormalizedMessage } from "../types/message.types";
import { Property } from "../context/propertyContext";

function formatProperty(p: Property | null): string {
  if (!p) return "PROPERTY_CONTEXT: (unknown property — do not invent details)";
  const availability = Object.entries(p.availability)
    .map(([range, avail]) => `  - ${range}: ${avail ? "AVAILABLE" : "NOT AVAILABLE"}`)
    .join("\n");
  return `PROPERTY_CONTEXT:
- name: ${p.name}
- location: ${p.location}
- bedrooms: ${p.bedrooms}
- max_guests: ${p.maxGuests}
- private_pool: ${p.privatePool ? "yes" : "no"}
- check_in: ${p.checkIn}
- check_out: ${p.checkOut}
- base_rate: INR ${p.baseRate.toLocaleString("en-IN")} per night for up to ${p.baseRateGuestCap} guests
- extra_guest_rate: INR ${p.extraGuestRate.toLocaleString("en-IN")} per extra guest per night
- wifi_password: ${p.wifiPassword}
- caretaker_hours: ${p.caretakerHours}
- chef_on_call: ${p.chefOnCall ? "yes" : "no"}
- amenities: ${p.amenities.join(", ")}
- cancellation_policy: ${p.cancellationPolicy}
- known_availability:
${availability || "  (no specific windows on record)"}`;
}

export function buildReplyPrompt(msg: NormalizedMessage, property: Property | null): string {
  return `INCOMING_GUEST_MESSAGE:
- guest_name: ${msg.guest_name}
- source_channel: ${msg.source}
- booking_ref: ${msg.booking_ref ?? "(none — likely pre-sales)"}
- timestamp: ${msg.timestamp}
- message: """${msg.message_text}"""

INTERNAL_CLASSIFICATION (do not mention to guest):
- query_type: ${msg.query_type}
- matched_keywords: ${msg.classification.matched_keywords.join(", ") || "(none)"}

${formatProperty(property)}

TASK:
Write the drafted reply to send to ${msg.guest_name}. Follow all rules in the system prompt.
Output ONLY the reply text.`;
}
