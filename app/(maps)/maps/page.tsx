"use client";

import { useMemo, useState, useCallback, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { Map, Source, Layer, Marker } from "@vis.gl/react-maplibre";
import type { MapLayerMouseEvent } from "@vis.gl/react-maplibre";
import type { CircleLayerSpecification, SymbolLayerSpecification } from "maplibre-gl";
import type { FeatureCollection } from "geojson";
import { useLocations, type Location } from "@/app/hooks/useLocations";
import "maplibre-gl/dist/maplibre-gl.css";
import { useTheme } from "next-themes";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { LocateFixed, Navigation, Route, Search, TriangleAlert, X } from "lucide-react";
import { toPlace, type Place } from "@/app/components/routing/PlacePicker";
import { RoutePanel } from "@/app/components/routing/RoutePanel";
import { RoutingLayer } from "@/app/components/routing/RoutingLayer";
import { useRouteFlow } from "@/app/components/routing/useRouteFlow";
import type maplibregl from "maplibre-gl";

function getSearchMarkers(): maplibregl.Marker[] {
  if (typeof window === "undefined") return [];
  if (!window.searchMarkerRef) {
    window.searchMarkerRef = { current: [] };
  } else if (!Array.isArray(window.searchMarkerRef.current)) {
    window.searchMarkerRef.current = [];
  }
  return window.searchMarkerRef.current;
}

function clearSearchMarkers() {
  getSearchMarkers().forEach((marker) => {
    try {
      marker.remove();
    } catch {
      // ignore
    }
  });
  window.searchMarkerRef!.current = [];
}

const IITK_CENTER = {
  longitude: 80.23273232675717,
  latitude: 26.50939610022435,
  zoom: 14,
};

// Fixes less accurate than this (in metres) are flagged to the user
const LOW_ACCURACY_METERS = 100;

type UserPosition = { longitude: number; latitude: number; accuracy: number };

// Why tracking can't currently give a usable position
type LocationNotice = "denied" | "unsupported" | "no-signal";

type NoticeContent = {
  tone: "error" | "warning" | "info";
  title: string;
  body: string;
  dismissible: boolean;
};

const NOTICE_TONE_CLASSES: Record<NoticeContent["tone"], string> = {
  error: "border-red-200 bg-red-50 text-red-900 dark:border-red-900 dark:bg-red-950 dark:text-red-100",
  warning: "border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-100",
  info: "border-gray-200 bg-white text-gray-800 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-200",
};

const CONTROL_ACTIVE = "bg-blue-600 text-white hover:bg-blue-700";
const CONTROL_IDLE = "bg-white text-gray-800 hover:bg-gray-100 dark:bg-gray-800 dark:text-gray-200 dark:hover:bg-gray-700";

function getNoticeContent(
  notice: LocationNotice | "low-accuracy" | "searching",
  accuracy: number,
): NoticeContent {
  switch (notice) {
    case "denied":
      return {
        tone: "error",
        title: "Location access is blocked",
        body: "Allow location for this site in your browser settings, then tap Start tracking again.",
        dismissible: true,
      };
    case "unsupported":
      return {
        tone: "error",
        title: "Location isn't supported",
        body: "This browser can't share your location. Try another browser.",
        dismissible: true,
      };
    case "no-signal":
      return {
        tone: "warning",
        title: "Can't get a location fix",
        body: "No GPS signal right now. Move somewhere with a clear view of the sky. We'll keep trying.",
        dismissible: false,
      };
    case "low-accuracy":
      return {
        tone: "warning",
        title: "Location is approximate",
        body: `Accuracy is about ±${Math.round(accuracy)} m, so your dot may be off. Move to an open area for a better fix.`,
        dismissible: false,
      };
    case "searching":
      return {
        tone: "info",
        title: "Finding your location…",
        body: "This can take a few seconds.",
        dismissible: false,
      };
  }
}

// Use for testing
// const LAYER_COLORS: Record<number, string> = {
//   1: "#029987",
//   2: "#123456",
//   3: "#530299",
//   4: "#0be3ff",
//   5: "#52ff63",
// };


function maxLayerForZoom(zoom: number): number {
  if (zoom > 17) return 5;
  if (zoom > 16.5) return 4;
  if (zoom > 16) return 3;
  if (zoom > 15) return 2;
  return 1;
}

function buildCircleLayer(maxVisibleLayer: number, theme: string | undefined): CircleLayerSpecification {
  return {
    id: "locations",
    type: "circle",
    source: "locations",
    filter: ["<=", ["get", "layer"], maxVisibleLayer],
    paint: {
      "circle-radius": [
        "interpolate",
        ["linear"],
        ["zoom"],
        12,
        5,
        14,
        8,
        17,
        12,
      ],
      "circle-color": "#029987",
      "circle-stroke-width": 2,
      "circle-stroke-color": theme === "dark" ? "#000000" : "#ffffff",
    },
  };
}

function buildTextLayer(maxVisibleLayer: number, theme: string | undefined): SymbolLayerSpecification {
  return {
    id: "location-labels",
    type: "symbol",
    source: "locations",
    filter: ["<=", ["get", "layer"], maxVisibleLayer],
    layout: {
      "text-field": ["get", "name"],
      "text-font": ["Open Sans Regular", "Arial Unicode MS Regular"],
      "text-size": 13,
      
      "text-variable-anchor": ["top", "bottom", "left", "right"],
      "text-radial-offset": 0, 
      
      "text-allow-overlap": false, 
      "text-ignore-placement": false,
    },
    paint: {
      "text-color": theme === "dark" ? "#cccccc" : "#333333",
      "text-halo-color": theme === "dark" ? "#000000" : "#ffffff",
      "text-halo-width": 1.5,
    },
  };
}

export default function AdminMap() {
  const { locations, isValidating } = useLocations();
  const router = useRouter();
  const [zoom, setZoom] = useState(IITK_CENTER.zoom);
  const [cursor, setCursor] = useState<string>("grab");
  const [results, setResults] = useState<any[]>([]);
  const [query, setQuery] = useState("");
  const [mounted, setMounted] = useState(false);
  const skipNextSearch = useRef(false);
  const lastSearchMarker = useRef<any>(null);
  const mapRef = useRef<any>(null);
  const userMarkerRef = useRef<any>(null);
  const watchIdRef = useRef<number | null>(null);
  const [isTracking, setIsTracking] = useState(false);
  const [isFollowing, setIsFollowing] = useState(false);
  const [userPosition, setUserPosition] = useState<UserPosition | null>(null);
  const [locationNotice, setLocationNotice] = useState<LocationNotice | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const routingOpenRef = useRef(false);
  const preselectDone = useRef(false);

  const maxVisibleLayer = maxLayerForZoom(zoom);

  const { theme, systemTheme } = useTheme();
  const currentTheme = theme === "system" ? systemTheme : theme;
  const mapStyle =
    currentTheme === "dark"
      ? "https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json"
      : "https://basemaps.cartocdn.com/gl/positron-gl-style/style.json";

  const geojson = useMemo((): FeatureCollection => {
    return {
      type: "FeatureCollection",
      features: (locations as Location[])
        .filter((loc) => loc.latitude != null && loc.longitude != null)
        .map((loc) => ({
          type: "Feature" as const,
          geometry: {
            type: "Point" as const,
            coordinates: [loc.longitude, loc.latitude],
          },
          properties: {
            locationId: loc.locationId || loc.id || "",
            name: loc.name,
            layer: loc.layer ?? 1,
            locationType: loc.locationType || loc.location_type || "",
          },
        })),
    };
  }, [locations]);

  const circleLayer = useMemo(
    () => buildCircleLayer(maxVisibleLayer, currentTheme),
    [maxVisibleLayer],
  );

  const textLayer = useMemo(
    () => buildTextLayer(maxVisibleLayer, currentTheme),
    [maxVisibleLayer],
  );

  const handleClick = useCallback(async (e: MapLayerMouseEvent) => {
    // Check if click was on a location marker
    if (e.features && e.features.length > 0) {
      const locationId = e.features[0]?.properties?.locationId;
      if (locationId) {
        router.push(`/location/${locationId}`);
        return;
      }
    }

    // While directions are open, a map tap should not drop the add-location pin
    if (routingOpenRef.current) return;

    // If not on a location marker, place user marker for add location
    const { lng, lat } = e.lngLat;
    // A manual pick should not be pulled back to the user by the next GPS update
    setIsFollowing(false);
    const map = mapRef.current?.getMap();

    if (!map) return;

    // Remove existing user marker
    if (userMarkerRef.current) {
      try {
        userMarkerRef.current.remove();
      } catch {}
      userMarkerRef.current = null;
    }

    // Create new user marker (red)
    const maplibregl = (await import("maplibre-gl")).default;
    userMarkerRef.current = new maplibregl.Marker({ color: "#f00" })
      .setLngLat([lng, lat])
      .addTo(map);

    // Store coordinates for add location
    localStorage.setItem("selected_lat", lat.toString());
    localStorage.setItem("selected_lon", lng.toString());

    // Fly to the clicked location
    map.flyTo({ center: [lng, lat], zoom: 14 });

    // Dispatch event for other components
    window.dispatchEvent(
      new CustomEvent("marker-selected", { detail: { lat, lng } }),
    );
  }, [router]);

  const stopTracking = useCallback(() => {
    if (watchIdRef.current !== null) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
    setIsTracking(false);
    setIsFollowing(false);
    setUserPosition(null);
  }, []);

  const startTracking = () => {
    if (!("geolocation" in navigator)) {
      setLocationNotice("unsupported");
      return;
    }

    setLocationNotice(null);
    setIsTracking(true);
    setIsFollowing(true);

    watchIdRef.current = navigator.geolocation.watchPosition(
      ({ coords }) => {
        setUserPosition({
          longitude: coords.longitude,
          latitude: coords.latitude,
          accuracy: coords.accuracy,
        });
        setLocationNotice(null);
      },
      (err) => {
        if (err.code === err.PERMISSION_DENIED) {
          stopTracking();
          setLocationNotice("denied");
          return;
        }
        // Position unavailable or timed out: keep watching, a fix may still arrive
        setLocationNotice("no-signal");
      },
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 15000 },
    );
  };

  const toggleTracking = () => (isTracking ? stopTracking() : startTracking());

  const flow = useRouteFlow({ userPosition, isTracking, onNeedTracking: startTracking });

  useEffect(() => {
    routingOpenRef.current = flow.open;
  }, [flow.open]);

  const places = useMemo(
    () => (locations as Location[]).map(toPlace).filter((p): p is Place => p !== null),
    [locations],
  );

  // Deep link ?to=<locationId> opens directions to that place, once
  useEffect(() => {
    if (preselectDone.current || places.length === 0) return;
    preselectDone.current = true;
    const toId = new URLSearchParams(window.location.search).get("to");
    const match = toId ? places.find((p) => p.locationId === toId) : undefined;
    if (match) flow.openWith(match);
  }, [places, flow]);

  // The bar is always shown while directions are closed. While they are open it
  // shows only when the user has opened it or there is a query.
  const searchExpanded = searchOpen || query.trim() !== "";
  const barVisible = !flow.open || searchExpanded;

  const closeSearch = () => {
    setSearchOpen(false);
    setQuery("");
  };

  const openDirections = (place?: Place) => {
    closeSearch();
    flow.openWith(place);
  };

  // Stop the watch when the page unmounts
  useEffect(() => {
    return () => {
      if (watchIdRef.current !== null) {
        navigator.geolocation.clearWatch(watchIdRef.current);
      }
    };
  }, []);

  // While follow mode is on, keep the map centred on the user
  useEffect(() => {
    if (!isFollowing || !userPosition) return;
    const map = mapRef.current?.getMap();
    if (!map) return;
    map.easeTo({
      center: [userPosition.longitude, userPosition.latitude],
      duration: 600,
    });
  }, [isFollowing, userPosition]);

  const handleMouseEnter = useCallback(() => setCursor("pointer"), []);
  const handleMouseLeave = useCallback(() => setCursor("grab"), []);

  const fuzzySearch = async (searchQuery: string) => {
    // Calling backend if query not found in cache
    const res = await fetch(
      `${
        process.env.NEXT_PUBLIC_MAPS_URL
      }/api/maps/location/fuzzy?query=${encodeURIComponent(searchQuery)}`,
    );
    const data = await res.json();
    const results = data.results || [];
    return results;
  };

  // Search handler
  const handleSearch = async () => {
    if (!window || !query.trim()) return;
    if (!mapRef?.current) return;

    // Get the raw maplibre-gl instance
    const map = mapRef.current.getMap();

    // clear previous search markers
    if (lastSearchMarker.current) {
      try {
        lastSearchMarker.current.remove();
      } catch {}
      lastSearchMarker.current = null;
    }

    const coordMatch = query.match(
      /^\s*(-?\d+(\.\d+)?),\s*(-?\d+(\.\d+)?)\s*$/,
    );

    if (coordMatch) {
      const lat = parseFloat(coordMatch[1]);
      const lng = parseFloat(coordMatch[3]);

      const maplibregl = (await import("maplibre-gl")).default;

      lastSearchMarker.current = new maplibregl.Marker({ color: "#f00" })
        .setLngLat([lng, lat])
        .addTo(map);

      setIsFollowing(false);
      setTimeout(() => {
        map.flyTo({
          center: [lng, lat],
          zoom: 16,
          speed: 1.2,
          curve: 1.5,
          essential: true,
        });
      }, 50);

      setResults([]);
    } else {
      const resultsFromBackend = await fuzzySearch(query);
      setResults(resultsFromBackend); // showing in dropdown
    }
  };

  // Handling selecting a location from dropdown
  const handleSelect = async (loc: any) => {
    skipNextSearch.current = true;
    setQuery(loc.name); // update input
    setResults([]); // hide dropdown

    setIsFollowing(false);
    if (!mapRef || !mapRef.current) return;

    // Get the raw maplibre-gl instance
    const map = mapRef.current.getMap();

    // Remove previous search pin
    if (lastSearchMarker.current) {
      try {
        lastSearchMarker.current.remove();
      } catch {}
      lastSearchMarker.current = null;
    }

    const maplibregl = (await import("maplibre-gl")).default;
    lastSearchMarker.current = new maplibregl.Marker({ color: "#f00" })
      .setLngLat([loc.longitude, loc.latitude])
      .addTo(map);

    map.flyTo({
      center: [loc.longitude, loc.latitude],
      zoom: 16,
      speed: 1.2,
      curve: 1.5,
      essential: true,
    });
  };

  useEffect(() => {
    setMounted(true);
    // Store refs in window for compatibility with the bottom navigation.
    if (typeof window !== "undefined") {
      window.mapRef = mapRef;
      window.userMarkerRef = userMarkerRef;
    }
    // Check for marker data in sessionStorage and auto-place it
    if (typeof window !== "undefined") {
      const markerData = sessionStorage.getItem("mapMarker");
      if (markerData) {
        try {
          const { lat, lng } = JSON.parse(markerData);
          setQuery(`${lat}, ${lng}`);
          sessionStorage.removeItem("mapMarker");
        } catch (e) {
          console.error("Failed to parse marker data:", e);
        }
      }
    }
    // Auto-search from URL param ?search= (read once on mount)
    if (typeof window !== "undefined") {
      const urlParams = new URLSearchParams(window.location.search);
      const searchQ = urlParams.get("search");
      if (searchQ) {
        setQuery(searchQ);
      }
    }
    return () => {
      if (window.mapRef === mapRef) {
        delete (window as Partial<Window>).mapRef;
      }
      if (window.userMarkerRef === userMarkerRef) {
        delete (window as Partial<Window>).userMarkerRef;
      }
    };
  }, []);

  useEffect(() => {
    if (!query.trim()) {
      setResults([]);
      return;
    }

    if (skipNextSearch.current) {
      skipNextSearch.current = false;
      return;
    }

    const timeout = setTimeout(() => {
      handleSearch();
    }, 300);

    return () => clearTimeout(timeout);
  }, [query]);

  const isLowAccuracy =
    isTracking && userPosition !== null && userPosition.accuracy > LOW_ACCURACY_METERS;
  const isSearching = isTracking && userPosition === null && locationNotice === null;
  const activeNotice = locationNotice ?? (isLowAccuracy ? "low-accuracy" : isSearching ? "searching" : null);
  const noticeContent = activeNotice
    ? getNoticeContent(activeNotice, userPosition?.accuracy ?? 0)
    : null;

  return (
    <div className="relative h-screen w-screen">
      {/* Search: a bar at the top centre. While directions are open it collapses to an icon at the top right. */}
      <div
        className={`pointer-events-none absolute top-4 z-50 flex flex-col gap-1 ${
          flow.open ? "inset-x-4 items-end" : "inset-x-[5%] items-center"
        }`}
      >
        {barVisible ? (
          <div className="pointer-events-auto flex w-full max-w-md items-center gap-2 rounded-full bg-white px-4 py-2 shadow-md dark:bg-gray-800">
            <Input
              autoFocus={flow.open}
              placeholder="Search by name or coordinates"
              aria-label="Search by name or coordinates"
              className="flex-1 border-none text-black dark:text-gray-300 placeholder:text-gray-500 focus-visible:ring-0 focus-visible:ring-offset-0"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && handleSearch()}
            />
            {flow.open && (
              <Button size="icon" variant="ghost" onClick={closeSearch} aria-label="Close search" className="dark:hover:bg-gray-700">
                <X className="h-5 w-5 text-gray-500 dark:text-gray-300" />
              </Button>
            )}
          </div>
        ) : (
          <Button
            size="icon"
            onClick={() => setSearchOpen(true)}
            aria-label="Search"
            title="Search"
            className="pointer-events-auto h-11 w-11 rounded-full bg-white p-0 text-gray-700 shadow-md hover:bg-gray-100 dark:bg-gray-800 dark:text-gray-200 dark:hover:bg-gray-700"
          >
            <Search className="h-5 w-5" />
          </Button>
        )}

        {/* Dropdown with search results */}
        {barVisible && results.length > 0 && (
          <div className="pointer-events-auto max-h-72 w-full max-w-md overflow-y-auto rounded-xl border border-gray-100 bg-white shadow-lg dark:border-gray-900 dark:bg-gray-800">
            {results.map((loc) => (
              <div
                key={loc.locationId || loc.id}
                className="flex items-center gap-2 border-b border-gray-100 px-4 py-3 transition-colors last:border-b-0 hover:bg-gray-50 dark:hover:bg-gray-700"
              >
                <button type="button" onClick={() => handleSelect(loc)} className="min-w-0 flex-1 text-left">
                  <span className="flex items-center justify-between">
                    <span className="truncate text-sm font-semibold text-gray-800 dark:text-gray-300">
                      {loc.name}
                    </span>
                    {(loc.category || loc.locationType || loc.location_type) && (
                      <span className="ml-2 shrink-0 rounded-full bg-blue-100 px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide text-blue-800">
                        {loc.category || loc.locationType || loc.location_type}
                      </span>
                    )}
                  </span>
                  {loc.description && (
                    <span className="mt-1 line-clamp-1 block text-xs text-gray-500 dark:text-gray-400">
                      {loc.description}
                    </span>
                  )}
                </button>
                <Button
                  size="icon"
                  variant="ghost"
                  onClick={() => openDirections(toPlace(loc) ?? undefined)}
                  aria-label={`Directions to ${loc.name}`}
                  title="Directions"
                  className="h-9 w-9 shrink-0 dark:hover:bg-gray-700"
                >
                  <Route className="h-4 w-4 text-gray-600 dark:text-gray-300" />
                </Button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Sync indicator */}
      {mounted && isValidating && (
        <div className="absolute bottom-4 right-4 text-xs text-gray-600 bg-white/80 px-3 py-1 rounded-md shadow">
          Syncing latest data…
        </div>
      )}

      <Map
        ref={mapRef}
        initialViewState={IITK_CENTER}
        style={{ width: "100%", height: "100%" }}
        mapStyle={mapStyle}
        cursor={cursor}
        interactiveLayerIds={["locations"]}
        onMove={(evt) => setZoom(evt.viewState.zoom)}
        onDragStart={(evt) => {
          // Panning by hand releases follow mode; programmatic moves have no originalEvent
          if (evt.originalEvent) setIsFollowing(false);
        }}
        onClick={handleClick}
        onMouseEnter={handleMouseEnter}
        onMouseLeave={handleMouseLeave}
      >
        <Source id="locations" type="geojson" data={geojson}>
          <Layer {...circleLayer} />
          <Layer {...textLayer} />
        </Source>

        {userPosition && (
          <Marker
            longitude={userPosition.longitude}
            latitude={userPosition.latitude}
            anchor="center"
          >
            <div title="You are here" className="relative flex h-6 w-6 items-center justify-center">
              <span className="absolute inset-0 animate-ping rounded-full bg-blue-500/30" />
              <span className="relative h-4 w-4 rounded-full border-2 border-white bg-blue-600 shadow-md" />
            </div>
          </Marker>
        )}

        <RoutingLayer
          route={flow.shownRoute}
          routeKey={flow.shownFitKey}
          to={flow.to}
          fromPlace={flow.from?.kind === "place" ? flow.from.place : null}
        />
      </Map>

      {/* Location status */}
      {noticeContent && (
        <div
          role="status"
          aria-live="polite"
          className={`absolute top-20 left-4 right-20 z-40 flex items-start gap-3 rounded-xl border px-4 py-3 shadow-lg ${NOTICE_TONE_CLASSES[noticeContent.tone]}`}
        >
          {noticeContent.tone === "info" ? (
            <LocateFixed className="mt-0.5 h-5 w-5 shrink-0 animate-pulse" />
          ) : (
            <TriangleAlert className="mt-0.5 h-5 w-5 shrink-0" />
          )}
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold">{noticeContent.title}</p>
            <p className="mt-0.5 text-xs opacity-80">{noticeContent.body}</p>
          </div>
          {noticeContent.dismissible && (
            <button
              type="button"
              onClick={() => setLocationNotice(null)}
              aria-label="Dismiss"
              className="shrink-0 rounded-md p-1 opacity-70 hover:opacity-100"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      )}

      {/* Map controls: icons only, stacked top right, just below the search button */}
      <div className="absolute right-4 top-[4.5rem] z-40 flex flex-col items-center gap-2">
        <Button
          onClick={() => (flow.open ? flow.close() : flow.openWith())}
          aria-pressed={flow.open}
          aria-label="Directions"
          title="Directions"
          className={`h-11 w-11 rounded-full p-0 shadow-md ${flow.open ? CONTROL_ACTIVE : CONTROL_IDLE}`}
        >
          <Route className="h-5 w-5" />
        </Button>
        <Button
          onClick={toggleTracking}
          aria-pressed={isTracking}
          aria-label={isTracking ? "Stop tracking" : "Start tracking"}
          title={isTracking ? "Stop tracking" : "Start tracking"}
          className={`h-11 w-11 rounded-full p-0 shadow-md ${isTracking ? CONTROL_ACTIVE : CONTROL_IDLE}`}
        >
          <LocateFixed className="h-5 w-5" />
        </Button>
        {isTracking && (
          <Button
            onClick={() => setIsFollowing((prev) => !prev)}
            aria-pressed={isFollowing}
            aria-label={isFollowing ? "Following your location" : "Recenter on your location"}
            title={isFollowing ? "Following" : "Recenter"}
            className={`h-11 w-11 rounded-full p-0 shadow-md ${isFollowing ? CONTROL_ACTIVE : CONTROL_IDLE}`}
          >
            <Navigation className="h-5 w-5" />
          </Button>
        )}
      </div>

      {/* Directions panel, anchored above the bottom navigation */}
      {flow.open && (
        <div className="absolute bottom-24 left-4 right-4 z-40 max-h-[60vh] overflow-y-auto sm:left-1/2 sm:right-auto sm:w-[28rem] sm:-translate-x-1/2">
          <RoutePanel
            places={places}
            from={flow.from}
            to={flow.to}
            mode={flow.mode}
            hint={flow.hint}
            routeState={flow.routeState}
            accuracy={flow.accuracy}
            started={flow.started}
            onSelectFromPlace={flow.setFromPlace}
            onUseCurrentLocation={flow.useCurrentLocation}
            onSelectTo={flow.setTo}
            onModeChange={flow.setMode}
            onStart={() => {
              flow.start();
              if (isTracking) setIsFollowing(true);
            }}
            onExpand={flow.expand}
            onClose={flow.close}
          />
        </div>
      )}

      {/* Uncomment for testing layer-wise rendering */}
      {/* <div className="absolute top-4 left-4 z-10 rounded-lg border bg-white/90 px-3 py-2 text-sm shadow-md backdrop-blur">
        <p className="font-medium">Layer visibility</p>
        <p className="text-muted-foreground">
          Zoom {zoom.toFixed(1)} · showing layers 1–{maxVisibleLayer}
        </p>
      </div> */}
    </div>
  );
}
