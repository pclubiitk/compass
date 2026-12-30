"use client";

import { useCallback, useEffect, useState } from "react";
import type { Place } from "./PlacePicker";
import type { RouteSource } from "./RoutePanel";
import {
  useRouteResult,
  type RouteBody,
  type RouteResult,
  type TravelMode,
} from "./useRouteResult";

// The route is recalculated when the live position moves this far. Smaller moves
// are GPS jitter and would only add requests.
const MOVE_THRESHOLD_METERS = 25;

type LatLng = { latitude: number; longitude: number };

type UserPosition = LatLng & { accuracy: number };

// Great-circle distance between two points, in metres
function haversineMeters(a: LatLng, b: LatLng): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.latitude - a.latitude);
  const dLng = toRad(b.longitude - a.longitude);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.latitude)) * Math.cos(toRad(b.latitude)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

// Follows a moving point but only changes its value after it has moved far enough
function useSettledPoint(point: LatLng | null): LatLng | null {
  const [settled, setSettled] = useState<LatLng | null>(point);
  const latitude = point?.latitude ?? null;
  const longitude = point?.longitude ?? null;

  useEffect(() => {
    if (latitude === null || longitude === null) {
      setSettled(null);
      return;
    }
    const next = { latitude, longitude };
    setSettled((prev) =>
      prev && haversineMeters(prev, next) < MOVE_THRESHOLD_METERS ? prev : next,
    );
  }, [latitude, longitude]);

  return settled;
}

type UseRouteFlowOptions = {
  userPosition: UserPosition | null;
  isTracking: boolean;
  // Turns location tracking on when the user picks "current location" while it is off
  onNeedTracking: () => void;
};

export function useRouteFlow({ userPosition, isTracking, onNeedTracking }: UseRouteFlowOptions) {
  const [open, setOpen] = useState(false);
  const [from, setFrom] = useState<RouteSource | null>(null);
  const [to, setTo] = useState<Place | null>(null);
  const [mode, setMode] = useState<TravelMode>("walk");
  const [started, setStarted] = useState(false);

  const livePoint =
    from?.kind === "current" && userPosition
      ? { latitude: userPosition.latitude, longitude: userPosition.longitude }
      : null;
  const settledLive = useSettledPoint(livePoint);

  const origin: LatLng | null =
    from?.kind === "place"
      ? { latitude: from.place.latitude, longitude: from.place.longitude }
      : settledLive;

  const hint = !open
    ? null
    : !to
      ? "Choose a destination to see the route."
      : !from
        ? "Choose where you're starting from."
        : from.kind === "place" && from.place.locationId === to.locationId
          ? "Pick two different places."
          : from.kind === "current" && !origin
            ? isTracking
              ? "Finding your location…"
              : "Turn on location tracking to route from here."
            : null;

  const body: RouteBody | null =
    open && to && from && origin && !hint
      ? {
          mode,
          toLocationId: to.locationId,
          ...(from.kind === "place"
            ? { fromLocationId: from.place.locationId }
            : { from: origin }),
        }
      : null;

  // Changing the endpoints or mode frames the new route on the map. Live updates
  // to the start point don't change this key, so the map is not reframed each time.
  const fitKey =
    to && from
      ? `${to.locationId}|${mode}|${from.kind === "place" ? from.place.locationId : "current"}`
      : "";

  const routeState = useRouteResult(body, fitKey);

  // The route on the map. It stays on screen while a live update is loading, so the
  // line doesn't flicker, and clears when the route is closed or fails.
  const [shown, setShown] = useState<{ route: RouteResult; fitKey: string } | null>(null);
  useEffect(() => {
    if (routeState.status === "ready") {
      setShown({ route: routeState.route, fitKey: routeState.tag });
    } else if (routeState.status !== "loading") {
      setShown(null);
    }
  }, [routeState]);

  const openWith = useCallback((place?: Place) => {
    setOpen(true);
    setStarted(false);
    if (place) setTo(place);
  }, []);

  const close = useCallback(() => {
    setOpen(false);
    setFrom(null);
    setTo(null);
    setStarted(false);
  }, []);

  const useCurrentLocation = () => {
    setFrom({ kind: "current" });
    if (!isTracking) onNeedTracking();
  };

  return {
    open,
    openWith,
    close,
    from,
    setFromPlace: (place: Place) => setFrom({ kind: "place", place }),
    useCurrentLocation,
    to,
    setTo,
    mode,
    setMode,
    started,
    start: () => setStarted(true),
    expand: () => setStarted(false),
    hint,
    routeState,
    shownRoute: shown?.route ?? null,
    shownFitKey: shown?.fitKey ?? "",
    origin,
    accuracy: livePoint && userPosition ? userPosition.accuracy : null,
  };
}

export type RouteFlow = ReturnType<typeof useRouteFlow>;
