"use client";

import { useState } from "react";
import { ArrowLeft, Bike, Car, ChevronUp, Footprints, LocateFixed, Navigation, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PlacePicker, type Place } from "./PlacePicker";
import {
  formatDistance,
  formatDuration,
  type RouteState,
  type TravelMode,
} from "./useRouteResult";

const LOW_ACCURACY_METERS = 100;

export type RouteSource =
  | { kind: "current"; latitude: number; longitude: number; accuracy: number }
  | { kind: "place"; place: Place };

const MODES: { value: TravelMode; label: string; Icon: typeof Footprints }[] = [
  { value: "walk", label: "Walk", Icon: Footprints },
  { value: "cycle", label: "Cycle", Icon: Bike },
  { value: "drive", label: "Drive", Icon: Car },
];

type Picker = "from" | "to" | null;

type RoutePanelProps = {
  places: Place[];
  from: RouteSource | null;
  to: Place | null;
  mode: TravelMode;
  hint: string | null;
  routeState: RouteState;
  locating: boolean;
  locationError: string | null;
  onFromChange: (source: RouteSource) => void;
  onToChange: (place: Place) => void;
  onModeChange: (mode: TravelMode) => void;
  // Resolves true when a position was found, so the panel knows to close the picker
  onUseCurrentLocation: () => Promise<boolean>;
  onClose: () => void;
  started: boolean;
  onStart: () => void;
  onExpand: () => void;
};

export function RoutePanel({
  places,
  from,
  to,
  mode,
  hint,
  routeState,
  locating,
  locationError,
  onFromChange,
  onToChange,
  onModeChange,
  onUseCurrentLocation,
  onClose,
  started,
  onStart,
  onExpand,
}: RoutePanelProps) {
  const [picker, setPicker] = useState<Picker>(null);

  const fromLabel = !from
    ? "Choose starting point"
    : from.kind === "current"
      ? "My current location"
      : from.place.name;

  const handleUseCurrentLocation = async () => {
    if (await onUseCurrentLocation()) setPicker(null);
  };

  if (started && to && routeState.status === "ready") {
    const { distanceMeters, durationSeconds } = routeState.route;
    const ModeIcon = MODES.find((m) => m.value === mode)?.Icon ?? Footprints;
    return (
      <div className="flex items-center gap-3 rounded-2xl border border-gray-200 bg-white p-3 shadow-xl dark:border-gray-700 dark:bg-gray-800">
        <div className="min-w-0 flex-1">
          <p className="text-xs uppercase tracking-wide text-gray-500">Heading to</p>
          <p className="truncate text-sm font-semibold text-gray-900 dark:text-gray-100">{to.name}</p>
          <p className="flex items-center gap-1.5 text-xs text-gray-600 dark:text-gray-300">
            <ModeIcon className="h-3.5 w-3.5" />
            {formatDistance(distanceMeters)} · {formatDuration(durationSeconds)}
          </p>
        </div>
        <Button variant="outline" onClick={onExpand} className="h-9 shrink-0 gap-1.5">
          <ChevronUp className="h-4 w-4" />
          Details
        </Button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4 rounded-2xl border border-gray-200 bg-white p-4 shadow-xl dark:border-gray-700 dark:bg-gray-800">
      <div className="flex items-center gap-2">
        {picker ? (
          <Button
            variant="ghost"
            size="icon"
            onClick={() => setPicker(null)}
            aria-label="Back to route"
            className="h-8 w-8"
          >
            <ArrowLeft className="h-4 w-4" />
          </Button>
        ) : null}
        <h2 className="flex-1 text-base font-semibold text-gray-900 dark:text-gray-100">
          {picker === "from"
            ? "Choose starting point"
            : picker === "to"
              ? "Choose destination"
              : "Directions"}
        </h2>
        {!picker && (
          <Button variant="ghost" size="icon" onClick={onClose} aria-label="Close directions" className="h-8 w-8">
            <X className="h-4 w-4" />
          </Button>
        )}
      </div>

      {picker === "from" && (
        <div className="flex flex-col gap-3">
          <Button
            variant="outline"
            onClick={handleUseCurrentLocation}
            disabled={locating}
            className="h-11 justify-start gap-2"
          >
            <LocateFixed className="h-4 w-4" />
            {locating ? "Finding your location…" : "Use my current location"}
          </Button>
          {locationError && (
            <p role="alert" className="text-sm text-red-600 dark:text-red-400">
              {locationError}
            </p>
          )}
          <p className="text-xs uppercase tracking-wide text-gray-500">Or a saved place</p>
          <PlacePicker
            places={places}
            selectedId={from?.kind === "place" ? from.place.locationId : undefined}
            excludeId={to?.locationId}
            onSelect={(place) => {
              onFromChange({ kind: "place", place });
              setPicker(null);
            }}
          />
        </div>
      )}

      {picker === "to" && (
        <PlacePicker
          places={places}
          selectedId={to?.locationId}
          excludeId={from?.kind === "place" ? from.place.locationId : undefined}
          onSelect={(place) => {
            onToChange(place);
            setPicker(null);
          }}
        />
      )}

      {!picker && (
        <>
          <div className="divide-y divide-gray-100 overflow-hidden rounded-xl border border-gray-200 dark:divide-gray-700 dark:border-gray-700">
            <SummaryRow label="From" value={fromLabel} onClick={() => setPicker("from")} />
            <SummaryRow
              label="To"
              value={to ? to.name : "Choose destination"}
              onClick={() => setPicker("to")}
            />
          </div>

          <div role="group" aria-label="Travel mode" className="grid grid-cols-3 gap-2">
            {MODES.map(({ value, label, Icon }) => (
              <Button
                key={value}
                variant="outline"
                aria-pressed={mode === value}
                onClick={() => onModeChange(value)}
                className={`h-11 gap-2 ${
                  mode === value
                    ? "border-blue-600 bg-blue-600 text-white hover:bg-blue-700 hover:text-white"
                    : "text-gray-700 dark:text-gray-200"
                }`}
              >
                <Icon className="h-4 w-4" />
                {label}
              </Button>
            ))}
          </div>

          <RouteResultView
            hint={hint}
            routeState={routeState}
            accuracy={from?.kind === "current" ? from.accuracy : null}
          />

          <Button
            onClick={onStart}
            disabled={routeState.status !== "ready"}
            className="h-11 gap-2 bg-blue-600 text-white hover:bg-blue-700"
          >
            <Navigation className="h-4 w-4" />
            Start
          </Button>
        </>
      )}
    </div>
  );
}

function SummaryRow({ label, value, onClick }: { label: string; value: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex w-full items-center gap-3 px-3 py-3 text-left transition-colors hover:bg-gray-50 dark:hover:bg-gray-700"
    >
      <span className="w-12 shrink-0 text-xs font-medium uppercase tracking-wide text-gray-500">{label}</span>
      <span className="min-w-0 flex-1 truncate text-sm font-medium text-gray-800 dark:text-gray-200">{value}</span>
    </button>
  );
}

function RouteResultView({
  hint,
  routeState,
  accuracy,
}: {
  hint: string | null;
  routeState: RouteState;
  accuracy: number | null;
}) {
  if (hint) {
    return <p className="text-sm text-gray-500 dark:text-gray-400">{hint}</p>;
  }

  if (routeState.status === "loading") {
    return <p className="animate-pulse text-sm text-gray-500 dark:text-gray-400">Calculating route…</p>;
  }

  if (routeState.status === "error") {
    return (
      <p role="alert" className="text-sm text-red-600 dark:text-red-400">
        {routeState.message}
      </p>
    );
  }

  if (routeState.status !== "ready") return null;

  const { distanceMeters, durationSeconds } = routeState.route;

  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-2 gap-3">
        <Stat label="Distance" value={formatDistance(distanceMeters)} />
        <Stat label="Expected time" value={formatDuration(durationSeconds)} />
      </div>
      {accuracy !== null && accuracy > LOW_ACCURACY_METERS && (
        <p className="text-xs text-amber-700 dark:text-amber-400">
          Your location is approximate (±{Math.round(accuracy)} m), so the starting point may be a little off.
        </p>
      )}
      <p className="text-xs text-gray-500 dark:text-gray-400">
        Estimated from typical speeds for this mode. Live traffic isn&apos;t included.
      </p>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-gray-50 px-3 py-2.5 dark:bg-gray-900">
      <p className="text-xs text-gray-500 dark:text-gray-400">{label}</p>
      <p className="text-lg font-semibold text-gray-900 dark:text-gray-100">{value}</p>
    </div>
  );
}
