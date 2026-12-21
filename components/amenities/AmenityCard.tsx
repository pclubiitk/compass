"use client";

import Link from "next/link";
import { MapPin } from "lucide-react";
import {
  AMENITY_CATEGORY_LABELS,
  formatDistance,
  type Amenity,
  type OpenStatus,
} from "./types";

const STATUS_STYLES: Record<OpenStatus, { dot: string; text: string }> = {
  open: {
    dot: "bg-green-500",
    text: "text-green-700 dark:text-green-400",
  },
  closed: {
    dot: "bg-red-500",
    text: "text-red-700 dark:text-red-400",
  },
  unknown: {
    dot: "bg-gray-400",
    text: "text-gray-500 dark:text-gray-400",
  },
};

type Props = {
  amenity: Amenity;
  // Placeholder places do not exist in the database, so they get no detail link.
  linkable: boolean;
};

export function AmenityCard({ amenity, linkable }: Props) {
  const status = STATUS_STYLES[amenity.openStatus] ?? STATUS_STYLES.unknown;
  const category =
    AMENITY_CATEGORY_LABELS[amenity.category] ?? amenity.category;

  const body = (
    <div className="flex items-start justify-between gap-4 rounded-2xl border border-gray-200 bg-white p-4 shadow-sm transition dark:border-zinc-800 dark:bg-zinc-900">
      <div className="min-w-0 flex-1">
        <h3 className="truncate text-base font-semibold text-gray-900 dark:text-gray-100">
          {amenity.name}
        </h3>
        <p className="mt-0.5 text-xs font-medium uppercase tracking-wide text-gray-500 dark:text-gray-400">
          {category}
        </p>
        <p className={`mt-2 flex items-center gap-1.5 text-sm font-medium ${status.text}`}>
          <span className={`inline-block h-2 w-2 shrink-0 rounded-full ${status.dot}`} aria-hidden />
          {amenity.statusText}
        </p>
      </div>

      <div className="flex shrink-0 items-center gap-1 text-sm font-semibold text-gray-700 dark:text-gray-300">
        <MapPin className="h-4 w-4 text-gray-400" aria-hidden />
        {formatDistance(amenity.distanceMeters)}
      </div>
    </div>
  );

  if (!linkable) return body;

  return (
    <Link
      href={`/location/${amenity.locationId}`}
      className="block no-underline hover:opacity-90 active:scale-[0.99]"
    >
      {body}
    </Link>
  );
}
