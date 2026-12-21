"use client";

import { useState } from "react";
import { LocateFixed, MapPinOff, RefreshCw } from "lucide-react";
import { useGeolocation } from "@/app/hooks/useGeolocation";
import { useNearbyAmenities } from "@/app/hooks/useNearbyAmenities";
import { AmenityCard } from "./AmenityCard";
import {
  AMENITY_FILTERS,
  AMENITY_RADII,
  CAMPUS_CENTER,
  DEFAULT_AMENITY_RADIUS,
  formatDistance,
  type AmenityFilter,
  type Coords,
} from "./types";

function Pill({
  active,
  onClick,
  children,
  small = false,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
  small?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`shrink-0 rounded-full border font-medium transition active:scale-95 ${
        small ? "px-3 py-1 text-xs" : "px-4 py-2 text-sm"
      } ${
        active
          ? "border-gray-900 bg-gray-900 text-white dark:border-white dark:bg-white dark:text-gray-900"
          : "border-gray-200 bg-white text-gray-700 hover:bg-gray-100 dark:border-zinc-700 dark:bg-zinc-900 dark:text-gray-300 dark:hover:bg-zinc-800"
      }`}
    >
      {children}
    </button>
  );
}

function CardSkeleton() {
  return (
    <div className="animate-pulse rounded-2xl border border-gray-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
      <div className="h-4 w-1/2 rounded bg-gray-200 dark:bg-zinc-700" />
      <div className="mt-2 h-3 w-1/4 rounded bg-gray-200 dark:bg-zinc-700" />
      <div className="mt-3 h-3 w-1/3 rounded bg-gray-200 dark:bg-zinc-700" />
    </div>
  );
}

function Notice({
  title,
  message,
  children,
}: {
  title: string;
  message: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="rounded-2xl border border-gray-200 bg-white p-6 text-center shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
      <MapPinOff className="mx-auto h-8 w-8 text-gray-400" aria-hidden />
      <h2 className="mt-3 text-base font-semibold text-gray-900 dark:text-gray-100">{title}</h2>
      <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">{message}</p>
      {children ? <div className="mt-4 flex flex-wrap justify-center gap-2">{children}</div> : null}
    </div>
  );
}

function ActionButton({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="rounded-full bg-gray-900 px-4 py-2 text-sm font-medium text-white transition hover:bg-gray-700 active:scale-95 dark:bg-white dark:text-gray-900 dark:hover:bg-gray-200"
    >
      {children}
    </button>
  );
}

function formatUpdatedAt(serverTime: string, timezone: string): string {
  const d = new Date(serverTime);
  if (isNaN(d.getTime())) return "";
  try {
    return d.toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
      timeZone: timezone || undefined,
    });
  } catch {
    return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  }
}

export function NearMeScreen() {
  const geo = useGeolocation();
  const [manualCenter, setManualCenter] = useState<Coords | null>(null);
  const [category, setCategory] = useState<AmenityFilter>("all");
  const [radius, setRadius] = useState<number>(DEFAULT_AMENITY_RADIUS);

  const center = manualCenter ?? geo.coords;
  const usingCampusCenter = manualCenter !== null;

  const { data, error, isLoading, isValidating, mutate } = useNearbyAmenities(
    center,
    category,
    radius,
  );

  const radiusLabel =
    AMENITY_RADII.find((r) => r.value === radius)?.label ?? formatDistance(radius);
  const filterLabel =
    AMENITY_FILTERS.find((f) => f.value === category)?.label.toLowerCase() ?? "places";

  const browseFromCampus = () => setManualCenter(CAMPUS_CENTER);
  const retryMyLocation = () => {
    setManualCenter(null);
    geo.locate();
  };

  let content: React.ReactNode;

  if (!center) {
    if (geo.status === "denied") {
      content = (
        <Notice
          title="Location access is off"
          message="Allow location for this site in your browser settings, or browse from the campus centre."
        >
          <ActionButton onClick={browseFromCampus}>Use campus centre</ActionButton>
          <ActionButton onClick={retryMyLocation}>Try again</ActionButton>
        </Notice>
      );
    } else if (geo.status === "unavailable") {
      content = (
        <Notice
          title="Couldn't get your location"
          message="Your device didn't return a location in time. You can try again or browse from the campus centre."
        >
          <ActionButton onClick={browseFromCampus}>Use campus centre</ActionButton>
          <ActionButton onClick={retryMyLocation}>Try again</ActionButton>
        </Notice>
      );
    } else {
      content = (
        <div className="space-y-3">
          <p className="flex items-center gap-2 text-sm text-gray-500 dark:text-gray-400">
            <LocateFixed className="h-4 w-4 animate-pulse" aria-hidden />
            Finding your location…
          </p>
          <CardSkeleton />
          <CardSkeleton />
          <CardSkeleton />
        </div>
      );
    }
  } else if (error && !data) {
    content = (
      <Notice title="Couldn't load nearby places" message={error.message}>
        <ActionButton onClick={() => mutate()}>Retry</ActionButton>
      </Notice>
    );
  } else if (isLoading && !data) {
    content = (
      <div className="space-y-3">
        <CardSkeleton />
        <CardSkeleton />
        <CardSkeleton />
      </div>
    );
  } else if (data && data.results.length === 0) {
    const nextRadius = AMENITY_RADII.find((r) => r.value > radius);
    content = (
      <Notice
        title={`No ${filterLabel === "all" ? "places" : filterLabel} within ${radiusLabel}`}
        message={
          usingCampusCenter
            ? "Nothing listed near the campus centre for this filter yet."
            : "If you're off campus, try browsing from the campus centre."
        }
      >
        {nextRadius ? (
          <ActionButton onClick={() => setRadius(nextRadius.value)}>
            Search within {nextRadius.label}
          </ActionButton>
        ) : null}
        {!usingCampusCenter ? (
          <ActionButton onClick={browseFromCampus}>Use campus centre</ActionButton>
        ) : null}
      </Notice>
    );
  } else if (data) {
    const linkable = data.source === "db";
    content = (
      <div className={`space-y-3 transition-opacity ${isValidating ? "opacity-70" : ""}`}>
        {data.results.map((amenity) => (
          <AmenityCard key={amenity.locationId} amenity={amenity} linkable={linkable} />
        ))}
      </div>
    );
  }

  const approximate =
    !usingCampusCenter && geo.accuracy !== null && geo.accuracy > radius / 2;

  return (
    <div className="min-h-screen bg-gray-50 px-4 pb-32 pt-8 dark:bg-zinc-950">
      <div className="mx-auto max-w-2xl">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h1 className="text-3xl font-bold text-gray-900 dark:text-gray-100">Near Me</h1>
            <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
              {center
                ? `Within ${radiusLabel} of ${usingCampusCenter ? "the campus centre" : "your location"}`
                : "Canteens, messes, food outlets and cycle shops around you"}
            </p>
          </div>
          {center ? (
            <button
              type="button"
              onClick={usingCampusCenter ? retryMyLocation : () => {
                geo.locate();
                mutate();
              }}
              className="flex shrink-0 items-center gap-1.5 rounded-full border border-gray-200 bg-white px-3 py-1.5 text-xs font-medium text-gray-700 transition hover:bg-gray-100 active:scale-95 dark:border-zinc-700 dark:bg-zinc-900 dark:text-gray-300 dark:hover:bg-zinc-800"
            >
              {usingCampusCenter ? (
                <>
                  <LocateFixed className="h-3.5 w-3.5" aria-hidden /> Use my location
                </>
              ) : (
                <>
                  <RefreshCw className={`h-3.5 w-3.5 ${isValidating ? "animate-spin" : ""}`} aria-hidden />
                  Refresh
                </>
              )}
            </button>
          ) : null}
        </div>

        <div className="-mx-4 mt-6 flex gap-2 overflow-x-auto px-4 pb-1" role="group" aria-label="Category">
          {AMENITY_FILTERS.map((f) => (
            <Pill key={f.value} active={category === f.value} onClick={() => setCategory(f.value)}>
              {f.label}
            </Pill>
          ))}
        </div>

        <div className="mt-3 flex items-center gap-2" role="group" aria-label="Distance">
          <span className="text-xs text-gray-500 dark:text-gray-400">Within</span>
          {AMENITY_RADII.map((r) => (
            <Pill key={r.value} small active={radius === r.value} onClick={() => setRadius(r.value)}>
              {r.label}
            </Pill>
          ))}
        </div>

        {approximate ? (
          <p className="mt-3 text-xs text-amber-600 dark:text-amber-400">
            Your location is approximate (±{formatDistance(geo.accuracy ?? 0)}), so distances may be off.
          </p>
        ) : null}

        {data?.source === "placeholder" ? (
          <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:bg-amber-950/40 dark:text-amber-300">
            Showing demo places, not real data.
          </p>
        ) : null}

        <div className="mt-6">{content}</div>

        {data && data.results.length > 0 ? (
          <p className="mt-4 text-center text-xs text-gray-400 dark:text-gray-500">
            {data.count} {data.count === 1 ? "place" : "places"} · open status as of{" "}
            {formatUpdatedAt(data.serverTime, data.timezone)}
          </p>
        ) : null}
      </div>
    </div>
  );
}
