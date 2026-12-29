"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import { Map, Marker, Source, Layer, type MapRef } from "@vis.gl/react-maplibre";
import type { LineLayerSpecification } from "maplibre-gl";
import type { Feature, FeatureCollection, LineString } from "geojson";
import { ArrowLeft, MapPin } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useLocations, type Location } from "@/app/hooks/useLocations";
import "maplibre-gl/dist/maplibre-gl.css";
import { toPlace, type Place } from "./PlacePicker";
import { RoutePanel, type RouteSource } from "./RoutePanel";
import { useRouteResult, type RouteBody, type TravelMode } from "./useRouteResult";

const IITK_CENTER = {
  longitude: 80.23273232675717,
  latitude: 26.50939610022435,
  zoom: 15,
};

const EMPTY_ROUTE: FeatureCollection = { type: "FeatureCollection", features: [] };

const ROUTE_LAYER: LineLayerSpecification = {
  id: "route-line",
  type: "line",
  source: "route",
  layout: { "line-cap": "round", "line-join": "round" },
  paint: { "line-color": "#2563eb", "line-width": 5, "line-opacity": 0.9 },
};

export default function RoutingPage() {
  const router = useRouter();
  const { locations } = useLocations();
  const { theme, systemTheme } = useTheme();
  const currentTheme = theme === "system" ? systemTheme : theme;
  const mapStyle =
    currentTheme === "dark"
      ? "https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json"
      : "https://basemaps.cartocdn.com/gl/positron-gl-style/style.json";

  const mapRef = useRef<MapRef | null>(null);
  const preselectDone = useRef(false);
  const [from, setFrom] = useState<RouteSource | null>(null);
  const [to, setTo] = useState<Place | null>(null);
  const [mode, setMode] = useState<TravelMode>("walk");
  const [locating, setLocating] = useState(false);
  const [locationError, setLocationError] = useState<string | null>(null);
  const [started, setStarted] = useState(false);

  const places = useMemo(
    (): Place[] =>
      (locations as Location[]).map(toPlace).filter((p): p is Place => p !== null),
    [locations],
  );

  // Preselect the destination from ?to=<locationId>, once, so later refreshes of
  // the location list don't override what the user picked.
  useEffect(() => {
    if (preselectDone.current || places.length === 0) return;
    preselectDone.current = true;
    const toId = new URLSearchParams(window.location.search).get("to");
    const match = toId ? places.find((p) => p.locationId === toId) : undefined;
    if (match) setTo(match);
  }, [places]);

  // Route request only when both ends are chosen and different
  const hint = !to
    ? "Choose a destination to see the route."
    : !from
      ? "Choose where you're starting from."
      : from.kind === "place" && from.place.locationId === to.locationId
        ? "Pick two different places."
        : null;

  const body: RouteBody | null =
    to && from && !hint
      ? {
          mode,
          toLocationId: to.locationId,
          ...(from.kind === "place"
            ? { fromLocationId: from.place.locationId }
            : { from: { latitude: from.latitude, longitude: from.longitude } }),
        }
      : null;

  const routeState = useRouteResult(body);

  // Pan to the destination as soon as it is chosen
  useEffect(() => {
    if (!to) return;
    mapRef.current?.getMap().flyTo({ center: [to.longitude, to.latitude], zoom: 16, duration: 800 });
  }, [to]);

  // Frame the whole route once it arrives
  useEffect(() => {
    if (routeState.status !== "ready") return;
    const coords = routeState.route.geometry.coordinates;
    if (coords.length === 0) return;

    let minLng = Infinity, minLat = Infinity, maxLng = -Infinity, maxLat = -Infinity;
    for (const [lng, lat] of coords) {
      minLng = Math.min(minLng, lng);
      minLat = Math.min(minLat, lat);
      maxLng = Math.max(maxLng, lng);
      maxLat = Math.max(maxLat, lat);
    }

    mapRef.current?.getMap().fitBounds(
      [
        [minLng, minLat],
        [maxLng, maxLat],
      ],
      {
        // Bottom padding leaves room for the panel
        padding: { top: 100, bottom: 360, left: 60, right: 60 },
        maxZoom: 17,
        duration: 800,
      },
    );
  }, [routeState]);

  const routeGeojson = useMemo<FeatureCollection>(() => {
    if (routeState.status !== "ready") return EMPTY_ROUTE;
    const feature: Feature<LineString> = {
      type: "Feature",
      properties: {},
      geometry: routeState.route.geometry,
    };
    return { type: "FeatureCollection", features: [feature] };
  }, [routeState]);

  const locateUser = (): Promise<boolean> =>
    new Promise((resolve) => {
      if (!navigator.geolocation) {
        setLocationError("This browser can't access your location.");
        resolve(false);
        return;
      }

      setLocating(true);
      setLocationError(null);
      navigator.geolocation.getCurrentPosition(
        ({ coords }) => {
          setFrom({
            kind: "current",
            latitude: coords.latitude,
            longitude: coords.longitude,
            accuracy: coords.accuracy,
          });
          setLocating(false);
          resolve(true);
        },
        (err) => {
          setLocating(false);
          setLocationError(
            err.code === err.PERMISSION_DENIED
              ? "Location access is blocked. Allow it in your browser settings to use your current location."
              : err.code === err.TIMEOUT
                ? "Couldn't get a location fix in time. Move somewhere with a clearer view of the sky and try again."
                : "Your location isn't available right now.",
          );
          resolve(false);
        },
        { enableHighAccuracy: true, timeout: 15000, maximumAge: 10000 },
      );
    });

  const sourcePoint = from
    ? from.kind === "current"
      ? { longitude: from.longitude, latitude: from.latitude }
      : { longitude: from.place.longitude, latitude: from.place.latitude }
    : null;

  return (
    <div className="relative h-screen w-screen">
      <Map
        ref={mapRef}
        initialViewState={IITK_CENTER}
        style={{ width: "100%", height: "100%" }}
        mapStyle={mapStyle}
      >
        <Source id="route" type="geojson" data={routeGeojson}>
          <Layer {...ROUTE_LAYER} />
        </Source>

        {sourcePoint && (
          <Marker longitude={sourcePoint.longitude} latitude={sourcePoint.latitude} anchor="center">
            {from?.kind === "current" ? (
              <div title="You are here" className="relative flex h-6 w-6 items-center justify-center">
                <span className="absolute inset-0 animate-ping rounded-full bg-blue-500/30" />
                <span className="relative h-4 w-4 rounded-full border-2 border-white bg-blue-600 shadow-md" />
              </div>
            ) : (
              <div
                title={from?.kind === "place" ? from.place.name : undefined}
                className="flex h-7 w-7 items-center justify-center rounded-full border-2 border-white bg-emerald-600 text-white shadow-md"
              >
                <MapPin className="h-3.5 w-3.5" />
              </div>
            )}
          </Marker>
        )}

        {to && (
          <Marker longitude={to.longitude} latitude={to.latitude} anchor="bottom">
            <div
              title={to.name}
              className="flex h-8 w-8 items-center justify-center rounded-full border-2 border-white bg-red-600 text-white shadow-md"
            >
              <MapPin className="h-4 w-4" />
            </div>
          </Marker>
        )}
      </Map>

      <div className="absolute left-4 top-4 z-40">
        <Button
          variant="outline"
          onClick={() => router.push("/maps")}
          className="h-10 gap-2 rounded-full bg-white px-4 shadow-md dark:bg-gray-800"
        >
          <ArrowLeft className="h-4 w-4" />
          Map
        </Button>
      </div>

      <div className="absolute bottom-24 left-1/2 z-40 max-h-[60vh] w-[92%] max-w-md -translate-x-1/2 overflow-y-auto">
        <RoutePanel
          places={places}
          from={from}
          to={to}
          mode={mode}
          hint={hint}
          routeState={routeState}
          locating={locating}
          locationError={locationError}
          onFromChange={setFrom}
          onToChange={setTo}
          onModeChange={setMode}
          onUseCurrentLocation={locateUser}
          onClose={() => router.push("/maps")}
          started={started}
          onStart={() => setStarted(true)}
          onExpand={() => setStarted(false)}
        />
      </div>
    </div>
  );
}
