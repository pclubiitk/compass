"use client";

import { useMemo, useState } from "react";
import { MapPin, Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import type { Location } from "@/app/hooks/useLocations";

export type Place = {
  locationId: string;
  name: string;
  latitude: number;
  longitude: number;
  locationType?: string;
};

export function toPlace(loc: Location): Place | null {
  const id = loc.locationId || loc.id;
  if (!id || loc.latitude == null || loc.longitude == null) return null;
  return {
    locationId: id,
    name: loc.name,
    latitude: loc.latitude,
    longitude: loc.longitude,
    locationType: loc.locationType || loc.location_type,
  };
}

const MAX_RESULTS = 100;

type PlacePickerProps = {
  places: Place[];
  selectedId?: string;
  excludeId?: string;
  onSelect: (place: Place) => void;
};

export function PlacePicker({ places, selectedId, excludeId, onSelect }: PlacePickerProps) {
  const [query, setQuery] = useState("");

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    return places
      .filter((p) => p.locationId !== excludeId && (!q || p.name.toLowerCase().includes(q)))
      .slice(0, MAX_RESULTS);
  }, [places, query, excludeId]);

  return (
    <div className="flex flex-col gap-2">
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
        <Input
          placeholder="Search places"
          aria-label="Search places"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          className="pl-9"
        />
      </div>

      <ul className="max-h-60 divide-y divide-gray-100 overflow-y-auto dark:divide-gray-700">
        {matches.map((place) => (
          <li key={place.locationId}>
            <button
              type="button"
              onClick={() => onSelect(place)}
              aria-pressed={place.locationId === selectedId}
              className={`flex w-full items-center gap-3 px-2 py-2.5 text-left transition-colors hover:bg-gray-50 dark:hover:bg-gray-700 ${
                place.locationId === selectedId ? "bg-blue-50 dark:bg-gray-700" : ""
              }`}
            >
              <MapPin className="h-4 w-4 shrink-0 text-gray-500" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium text-gray-800 dark:text-gray-200">
                  {place.name}
                </span>
                {place.locationType && (
                  <span className="block text-xs capitalize text-gray-500">{place.locationType}</span>
                )}
              </span>
            </button>
          </li>
        ))}
        {matches.length === 0 && (
          <li className="px-2 py-3 text-sm text-gray-500">
            {places.length === 0 ? "Places are still loading." : `No places match "${query}".`}
          </li>
        )}
      </ul>
    </div>
  );
}
