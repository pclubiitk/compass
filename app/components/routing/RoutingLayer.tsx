"use client";

import { useEffect, useMemo, useRef } from "react";
import { Layer, Marker, Source, useMap } from "@vis.gl/react-maplibre";
import type { LineLayerSpecification } from "maplibre-gl";
import type { Feature, FeatureCollection, LineString } from "geojson";
import { MapPin } from "lucide-react";
import type { Place } from "./PlacePicker";
import type { RouteResult } from "./useRouteResult";

const EMPTY_ROUTE: FeatureCollection = { type: "FeatureCollection", features: [] };

const ROUTE_LAYER: LineLayerSpecification = {
  id: "route-line",
  type: "line",
  source: "route",
  layout: { "line-cap": "round", "line-join": "round" },
  paint: { "line-color": "#2563eb", "line-width": 5, "line-opacity": 0.9 },
};

// Space for the search bar above and the directions panel below
const FIT_PADDING = { top: 110, bottom: 360, left: 60, right: 60 };

type RoutingLayerProps = {
  // Route to draw, or null when there is none
  route: RouteResult | null;
  // Key of the endpoints and mode that route belongs to
  routeKey: string;
  // Destination, used to fly the map to it when chosen
  to: Place | null;
  // Saved-place start point. The live start point is the maps page's own marker.
  fromPlace: Place | null;
};

// Renders inside the maps page's <Map>. It draws the route, its markers, and frames the map.
export function RoutingLayer({ route, routeKey, to, fromPlace }: RoutingLayerProps) {
  const { current: mapRef } = useMap();
  const framedKey = useRef("");

  const routeGeojson = useMemo<FeatureCollection>(() => {
    if (!route) return EMPTY_ROUTE;
    const feature: Feature<LineString> = {
      type: "Feature",
      properties: {},
      geometry: route.geometry,
    };
    return { type: "FeatureCollection", features: [feature] };
  }, [route]);

  // Fly to the destination as soon as it is chosen
  useEffect(() => {
    if (!to) return;
    mapRef?.getMap().flyTo({ center: [to.longitude, to.latitude], zoom: 16, duration: 800 });
  }, [to, mapRef]);

  // Frame the route once for each endpoint/mode combination. Live updates to the
  // start point keep the same key, so the view stays where the user has put it.
  useEffect(() => {
    if (!route || !routeKey || routeKey === framedKey.current) return;
    const coords = route.geometry.coordinates;
    if (coords.length === 0) return;
    framedKey.current = routeKey;

    let minLng = Infinity, minLat = Infinity, maxLng = -Infinity, maxLat = -Infinity;
    for (const [lng, lat] of coords) {
      minLng = Math.min(minLng, lng);
      minLat = Math.min(minLat, lat);
      maxLng = Math.max(maxLng, lng);
      maxLat = Math.max(maxLat, lat);
    }

    mapRef?.getMap().fitBounds(
      [
        [minLng, minLat],
        [maxLng, maxLat],
      ],
      { padding: FIT_PADDING, maxZoom: 17, duration: 800 },
    );
  }, [route, routeKey, mapRef]);

  return (
    <>
      <Source id="route" type="geojson" data={routeGeojson}>
        <Layer {...ROUTE_LAYER} />
      </Source>

      {fromPlace && (
        <Marker longitude={fromPlace.longitude} latitude={fromPlace.latitude} anchor="center">
          <div
            title={fromPlace.name}
            className="flex h-7 w-7 items-center justify-center rounded-full border-2 border-white bg-emerald-600 text-white shadow-md"
          >
            <MapPin className="h-3.5 w-3.5" />
          </div>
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
    </>
  );
}
