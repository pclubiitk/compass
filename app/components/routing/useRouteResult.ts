"use client";

import { useEffect, useState } from "react";

export type TravelMode = "walk" | "cycle" | "drive";

// Exactly one of fromLocationId or from is set (the backend enforces this)
export type RouteBody = {
  mode: TravelMode;
  toLocationId: string;
  fromLocationId?: string;
  from?: { latitude: number; longitude: number };
};

export type RouteGeometry = {
  type: "LineString";
  coordinates: [number, number][];
};

export type RouteResult = {
  mode: TravelMode;
  distanceMeters: number;
  durationSeconds: number;
  geometry: RouteGeometry;
};

export type RouteState =
  | { status: "idle" }
  | { status: "loading" }
  // tag is the value passed to useRouteResult with this request
  | { status: "ready"; route: RouteResult; tag: string }
  | { status: "error"; message: string };

async function requestRoute(body: RouteBody, signal: AbortSignal): Promise<RouteResult> {
  let res: Response;
  try {
    res = await fetch(`${process.env.NEXT_PUBLIC_MAPS_URL}/api/maps/route`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal,
    });
  } catch (err) {
    if ((err as Error).name === "AbortError") throw err;
    throw new Error("Couldn't reach the routing service. Check your connection and try again.");
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || "Couldn't calculate a route right now.");
  }
  return data as RouteResult;
}

// Fetches the route whenever the request changes. Older requests are aborted,
// so a slow response can't overwrite a newer one. tag is returned with the result
// so callers can tell which request a route belongs to.
export function useRouteResult(body: RouteBody | null, tag: string): RouteState {
  const key = body ? JSON.stringify({ body, tag }) : null;
  const [state, setState] = useState<RouteState>({ status: "idle" });

  useEffect(() => {
    if (!key) return;

    const parsed = JSON.parse(key) as { body: RouteBody; tag: string };
    const controller = new AbortController();
    setState({ status: "loading" });

    requestRoute(parsed.body, controller.signal)
      .then((route) => setState({ status: "ready", route, tag: parsed.tag }))
      .catch((err: Error) => {
        if (err.name !== "AbortError") {
          setState({ status: "error", message: err.message });
        }
      });

    return () => controller.abort();
  }, [key]);

  return key ? state : { status: "idle" };
}

export function formatDistance(meters: number): string {
  if (meters < 1000) return `${Math.round(meters)} m`;
  return `${(meters / 1000).toFixed(1)} km`;
}

export function formatDuration(seconds: number): string {
  const minutes = Math.max(1, Math.round(seconds / 60));
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest ? `${hours} h ${rest} min` : `${hours} h`;
}
