"""
Import named places from locations.geojson (OpenStreetMap export) into the
locations table.

- Places get an amenities category when their tags or name say so:
    name contains "Mess"                -> mess
    name contains "Canteen"             -> canteen
    restaurant / fast food / cafe / ... -> food_outlet
    bicycle shop / repair / rental      -> cycle
  Everything else keeps the old "location_type" placeholder type.
- Safe to run again: a place that already exists (same name and position) is
  not inserted twice. If it is still uncategorised and now matches a category,
  its type is updated instead. Types an admin has already set are never changed.
- One bad feature no longer aborts the whole import (each runs in a savepoint).

Usage:
    python3 parse.py            # import
    python3 parse.py --dry-run  # show what would happen, change nothing
"""
import argparse
import json
import re
import uuid
from collections import Counter
from datetime import datetime

import psycopg2

GEOJSON_FILE = "locations.geojson"

# Existing user recorded as the contributor of imported places.
CONTRIBUTED_BY = "a94abc6d-313a-4b81-903a-20fac15c0de6"

# Type given to places that are not amenities (the importer's historical value).
UNCATEGORISED = "location_type"

# latitude/longitude are stored as 4-byte floats, so compare with a tolerance
# (1e-5 degrees is about 1 m) instead of exact equality.
COORD_TOLERANCE = 1e-5

FOOD_AMENITIES = {"restaurant", "fast_food", "cafe", "food_court", "ice_cream"}
FOOD_SHOPS = {"bakery", "pastry", "confectionery", "dairy", "ice_cream"}
CYCLE_AMENITIES = {"bicycle_rental", "bicycle_repair_station"}

MESS_NAME = re.compile(r"\bmess\b", re.IGNORECASE)
CANTEEN_NAME = re.compile(r"\bcanteen\b", re.IGNORECASE)


def amenity_type(props, name):
    """Map OSM tags and the name to an amenities location_type, or None."""
    # Name first: OSM tags campus messes as "restaurant" and canteens as "fast_food".
    if MESS_NAME.search(name):
        return "mess"
    if CANTEEN_NAME.search(name):
        return "canteen"

    amenity = (props.get("amenity") or "").lower()
    shop = (props.get("shop") or "").lower()
    if amenity == "canteen":
        return "canteen"
    if amenity in FOOD_AMENITIES or shop in FOOD_SHOPS:
        return "food_outlet"
    if shop == "bicycle" or amenity in CYCLE_AMENITIES:
        return "cycle"
    return None


def display_name(props):
    """The place's name; unnamed bicycle shops get a generic one so they are kept."""
    name = (props.get("name") or "").strip()
    if name:
        return name
    if (props.get("shop") or "").lower() == "bicycle":
        return "Cycle Shop"
    return None


def extract_coords(coord_list):
    # Recursively extract [lon, lat] pairs from nested lists
    points = []
    if isinstance(coord_list[0], (int, float)):
        points.append(coord_list)
    else:
        for sub in coord_list:
            points.extend(extract_coords(sub))
    return points


def average_coords(coords):  # Averages out the coordinates for Polygons, Lines etc.
    flat_coords = extract_coords(coords)
    lats = [pt[1] for pt in flat_coords]
    lons = [pt[0] for pt in flat_coords]
    return sum(lats) / len(lats), sum(lons) / len(lons)


def main():
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    parser.add_argument("--dry-run", action="store_true", help="roll back instead of committing")
    args = parser.parse_args()

    # Connect to PSQL
    conn = psycopg2.connect( # edit these to match the Locations table
        dbname="compass",
        user="compass_dev",
        password="your_postgres_password_here",
        host="localhost",
        port=5432
    )
    cursor = conn.cursor()

    with open(GEOJSON_FILE, "r", encoding="utf-8") as f:
        features = json.load(f)["features"]

    counts = Counter()
    categories = Counter()

    for feature in features:
        props = feature.get("properties") or {}
        name = display_name(props)
        if not name:
            counts["skipped (no name)"] += 1
            continue

        try:
            coords = feature["geometry"]["coordinates"]
            if feature["geometry"]["type"] == "Point":
                lat, lon = coords[1], coords[0]
            else:
                lat, lon = average_coords(coords)
        except (KeyError, IndexError, TypeError, ZeroDivisionError) as e:
            counts["errors"] += 1
            print(f"Bad geometry for {name!r}: {e}")
            continue

        category = amenity_type(props, name)
        now = datetime.now()

        cursor.execute("SAVEPOINT feature")
        try:
            cursor.execute(
                """
                SELECT location_id FROM locations
                WHERE deleted_at IS NULL
                  AND name = %s
                  AND ABS(latitude - %s) < %s
                  AND ABS(longitude - %s) < %s
                LIMIT 1
                """,
                (name, lat, COORD_TOLERANCE, lon, COORD_TOLERANCE),
            )
            exists = cursor.fetchone() is not None

            if exists:
                updated = 0
                if category:
                    # Only fill in places that are still uncategorised.
                    cursor.execute(
                        """
                        UPDATE locations SET location_type = %s, updated_at = %s
                        WHERE deleted_at IS NULL
                          AND name = %s
                          AND ABS(latitude - %s) < %s
                          AND ABS(longitude - %s) < %s
                          AND location_type = %s
                        """,
                        (category, now, name, lat, COORD_TOLERANCE, lon, COORD_TOLERANCE, UNCATEGORISED),
                    )
                    updated = cursor.rowcount
                if updated:
                    counts["categorised (existing)"] += updated
                    categories[category] += updated
                    print(f"Categorised {name!r} as {category}")
                else:
                    counts["skipped (already exists)"] += 1
            else:
                cursor.execute(
                    """
                    INSERT INTO locations (
                        created_at, updated_at, deleted_at, location_id, name,
                        description, latitude, longitude, location_type, status,
                        contributed_by, average_rating, review_count
                    )
                    VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                    """,
                    (
                        now, now, None, str(uuid.uuid4()), name,
                        "description", lat, lon, category or UNCATEGORISED, "approved",
                        CONTRIBUTED_BY, 0.0, 0,
                    ),
                )
                counts["inserted"] += 1
                if category:
                    categories[category] += 1
                print(f"Added {name!r}" + (f" as {category}" if category else ""))

            cursor.execute("RELEASE SAVEPOINT feature")
        except Exception as e:
            cursor.execute("ROLLBACK TO SAVEPOINT feature")
            counts["errors"] += 1
            print(f"Error on {name!r}: {e}")

    if args.dry_run:
        conn.rollback()
        print("\nDry run: nothing was saved.")
    else:
        conn.commit()

    print("\nSummary")
    for key, value in counts.items():
        print(f"  {key}: {value}")
    if categories:
        print("  amenities by category: " + ", ".join(f"{k} {v}" for k, v in sorted(categories.items())))

    cursor.close()
    conn.close()


if __name__ == "__main__":
    main()
