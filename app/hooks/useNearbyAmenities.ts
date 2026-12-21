"use client";

import useSWR from "swr";
import type {
  AmenityFilter,
  Coords,
  NearbyAmenitiesResponse,
} from "@/components/amenities/types";

// Rounding to 4 decimals (~11 m) keeps the SWR key stable against GPS jitter
// and keeps exact positions out of server access logs.
const round4 = (n: number) => Math.round(n * 1e4) / 1e4;

type NearbyKey = readonly [string, number, number, AmenityFilter, number];

async function fetchNearby([, lat, lng, category, radius]: NearbyKey) {
  const params = new URLSearchParams({
    lat: String(lat),
    lng: String(lng),
    category,
    radius: String(radius),
  });
  const res = await fetch(
    `${process.env.NEXT_PUBLIC_MAPS_URL}/api/maps/amenities/nearby?${params}`,
  );
  if (!res.ok) {
    let message = "Could not load nearby places";
    try {
      const body = await res.json();
      if (body?.error) message = body.error;
    } catch {
      // keep the default message
    }
    throw new Error(message);
  }
  return (await res.json()) as NearbyAmenitiesResponse;
}

// Nearby places for a point. Nothing is fetched until a point is known.
// Results refresh every minute so "open now" stays current while the page is open.
export function useNearbyAmenities(
  center: Coords | null,
  category: AmenityFilter,
  radius: number,
) {
  const key: NearbyKey | null = center
    ? ["amenities-nearby", round4(center.lat), round4(center.lng), category, radius]
    : null;

  return useSWR(key, fetchNearby, {
    refreshInterval: 60_000,
    revalidateOnFocus: true,
    dedupingInterval: 15_000,
    keepPreviousData: true, // no empty flash when switching category or radius
  });
}
