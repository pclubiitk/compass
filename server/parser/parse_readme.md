
## GeoJSON to PostgreSQL Importer

This script parses a GeoJSON `FeatureCollection` file and populates a `Locations` table in PostgreSQL. It handles both `Point` and multi-point geometries (like `Polygon` or `LineString`) by averaging the coordinates.

### Requirements

- Python 3.7+
- PostgreSQL with a table named `locations`
- Python package: `psycopg2`

Install the required dependency using pip:

```bash
pip install psycopg2-binary
```
### File Structure

```
.
├── parse.py
├── locations.geojson
└── parse_README.md
```

### Setup

1. Create the `Locations` table in the PostgreSQL database.

2. Edit the `psycopg2.connect()` parameters in `parse.py` to match your database credentials.

3. Place your GeoJSON file as `locations.geojson` in the same directory as `parse.py`.

### Run

```bash
python parse.py
```

Preview first (nothing is saved):

```bash
python parse.py --dry-run
```

All valid location entries are inserted with status `approved` and the user in `CONTRIBUTED_BY` as contributor (it must exist in the `users` table).

### Categories (Near Me amenities)

Places are given an amenities `location_type` from their OpenStreetMap tags and name:

| Rule | location_type |
|---|---|
| name contains "Mess" | `mess` |
| name contains "Canteen" | `canteen` |
| `amenity` restaurant, fast_food, cafe, food_court, ice_cream or `shop` bakery, pastry, confectionery, dairy, ice_cream | `food_outlet` |
| `shop` bicycle or `amenity` bicycle_rental, bicycle_repair_station | `cycle` |
| anything else | `location_type` (uncategorised) |

Unnamed bicycle shops are imported as "Cycle Shop".

### Running it again

The script is safe to re-run. A place with the same name and position (within about 1 m) is not inserted again. If it is still uncategorised and now matches a rule, its type is updated; types set by an admin are left alone. Each place is handled on its own, so one bad entry does not stop the rest.

