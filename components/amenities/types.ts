// Shared types and helpers for the Near Me (amenities) screen.
// Mirrors the response of GET /api/maps/amenities/nearby.

export type AmenityCategory = "canteen" | "mess" | "food_outlet" | "cycle";
export type AmenityFilter = "all" | AmenityCategory;
export type OpenStatus = "open" | "closed" | "unknown";

export type Amenity = {
  locationId: string;
  name: string;
  category: AmenityCategory | string;
  latitude: number;
  longitude: number;
  distanceMeters: number;
  openStatus: OpenStatus;
  statusText: string;
  closesAt?: string;
  opensAt?: string;
};

export type NearbyAmenitiesResponse = {
  results: Amenity[];
  count: number;
  center: { latitude: number; longitude: number };
  radiusMeters: number;
  category: AmenityFilter;
  source: "placeholder" | "db";
  serverTime: string;
  timezone: string;
};

export type Coords = { lat: number; lng: number };

// Order and labels of the category buttons.
export const AMENITY_FILTERS: { value: AmenityFilter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "canteen", label: "Canteens" },
  { value: "mess", label: "Messes" },
  { value: "food_outlet", label: "Food outlets" },
  { value: "cycle", label: "Cycle shops" },
];

// Singular labels shown on each result card.
export const AMENITY_CATEGORY_LABELS: Record<string, string> = {
  canteen: "Canteen",
  mess: "Mess",
  food_outlet: "Food outlet",
  cycle: "Cycle shop",
};

export const AMENITY_RADII = [
  { value: 200, label: "200 m" },
  { value: 500, label: "500 m" },
];

// Must be one of AMENITY_RADII so a distance button shows as selected.
export const DEFAULT_AMENITY_RADIUS = 500;

// Campus centre, the same fallback point the map uses (app/components/Map.tsx).
export const CAMPUS_CENTER: Coords = {
  lat: 26.50939610022435,
  lng: 80.23273232675717,
};

/** "80 m", "950 m", "1.2 km", "12 km" */
export function formatDistance(meters: number): string {
  if (!Number.isFinite(meters) || meters < 0) return "";
  if (meters < 1000) {
    return `${Math.max(10, Math.round(meters / 10) * 10)} m`;
  }
  const km = meters / 1000;
  return `${km < 10 ? km.toFixed(1) : Math.round(km)} km`;
}
