"use client";

import { useCallback, useEffect, useState } from "react";
import type { Coords } from "@/components/amenities/types";

export type GeoStatus = "idle" | "locating" | "ready" | "denied" | "unavailable";

type GeoState = {
  status: GeoStatus;
  coords: Coords | null;
  accuracy: number | null; // metres
};

// One-shot browser location. A single reading (not watchPosition) is enough for
// a "near me" list and avoids refetching on every small GPS change.
export function useGeolocation(auto = true) {
  const [state, setState] = useState<GeoState>({
    status: "idle",
    coords: null,
    accuracy: null,
  });

  const locate = useCallback(() => {
    if (
      typeof window === "undefined" ||
      !window.isSecureContext || // geolocation only works on https or localhost
      !("geolocation" in navigator)
    ) {
      setState((s) => ({ ...s, status: "unavailable" }));
      return;
    }

    setState((s) => ({ ...s, status: "locating" }));
    navigator.geolocation.getCurrentPosition(
      (pos) =>
        setState({
          status: "ready",
          coords: { lat: pos.coords.latitude, lng: pos.coords.longitude },
          accuracy: pos.coords.accuracy,
        }),
      (err) =>
        setState((s) => ({
          ...s,
          status: err.code === err.PERMISSION_DENIED ? "denied" : "unavailable",
        })),
      {
        enableHighAccuracy: false, // faster indoors; campus-scale accuracy is enough
        timeout: 8000,
        maximumAge: 60_000, // reuse a reading up to a minute old
      },
    );
  }, []);

  useEffect(() => {
    if (auto) locate();
  }, [auto, locate]);

  return { ...state, locate };
}
