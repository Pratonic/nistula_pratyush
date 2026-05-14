export interface PropertyAvailabilityWindow {
  range: string; // e.g. "2026-04-20_to_2026-04-24"
  available: boolean;
}

export interface Property {
  id: string;
  name: string;
  location: string;
  bedrooms: number;
  maxGuests: number;
  privatePool: boolean;
  checkIn: string;
  checkOut: string;
  baseRate: number; // INR per night
  baseRateGuestCap: number;
  extraGuestRate: number; // INR per extra guest per night
  wifiPassword: string;
  caretakerHours: string;
  chefOnCall: boolean;
  cancellationPolicy: string;
  amenities: string[];
  availability: Record<string, boolean>;
}

export const PROPERTIES: Record<string, Property> = {
  "villa-b1": {
    id: "villa-b1",
    name: "Villa B1",
    location: "Assagao, North Goa",
    bedrooms: 3,
    maxGuests: 6,
    privatePool: true,
    checkIn: "2pm",
    checkOut: "11am",
    baseRate: 18000,
    baseRateGuestCap: 4,
    extraGuestRate: 2000,
    wifiPassword: "Nistula@2024",
    caretakerHours: "8am to 10pm",
    chefOnCall: true,
    cancellationPolicy:
      "Free cancellation up to 7 days before check-in. 50% refund within 7 days. No refund within 48 hours.",
    amenities: ["Private pool", "Air conditioning", "WiFi", "Parking", "Daily housekeeping"],
    availability: {
      "2026-04-20_to_2026-04-24": true,
      "2026-05-01_to_2026-05-05": false,
    },
  },
  "villa-a2": {
    id: "villa-a2",
    name: "Villa A2",
    location: "Siolim, North Goa",
    bedrooms: 4,
    maxGuests: 8,
    privatePool: true,
    checkIn: "3pm",
    checkOut: "11am",
    baseRate: 24000,
    baseRateGuestCap: 6,
    extraGuestRate: 2500,
    wifiPassword: "NistulaA2@2024",
    caretakerHours: "7am to 11pm",
    chefOnCall: true,
    cancellationPolicy:
      "Free cancellation up to 7 days before check-in. 50% refund within 7 days. No refund within 48 hours.",
    amenities: ["Private pool", "Garden", "Air conditioning", "WiFi", "Parking"],
    availability: {},
  },
};

export const getProperty = (id: string): Property | null => PROPERTIES[id] ?? null;

export const propertyExists = (id: string): boolean => id in PROPERTIES;
