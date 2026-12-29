#!/usr/bin/env bash
# Builds the OSRM routing data for the campus area.
#
# 1. Downloads the India central-zone OSM extract (once).
# 2. Clips it to the campus bounding box plus a margin, so roads at the edge
#    still connect to the rest of the network.
# 3. Runs osrm-extract + osrm-contract once per profile (foot, bicycle, car).
#
# Safe to re-run: finished steps are skipped unless FORCE=1 is set.

set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DATA="$ROOT/data"

OSM_URL="https://download.geofabrik.de/asia/india/central-zone/central-zone-latest.osm.pbf"
RAW_PBF="$DATA/central-zone-latest.osm.pbf"
CLIP_PBF="$DATA/campus.osm.pbf"

# left,bottom,right,top (lon/lat). Campus is ~lon 80.220-80.250, lat 26.500-26.527;
# the margin is ~1 km on each side.
BBOX="80.21,26.49,80.26,26.54"

OSRM_IMAGE="osrm/osrm-backend:latest"
PROFILES=(foot bicycle car)

FORCE="${FORCE:-0}"

log() { printf '\n==> %s\n' "$*"; }

need() {
  command -v "$1" >/dev/null 2>&1 || { echo "Missing dependency: $1"; exit 1; }
}

need docker
need curl
need osmium

mkdir -p "$DATA"

if [[ ! -f "$RAW_PBF" || "$FORCE" == "1" ]]; then
  log "Downloading $OSM_URL"
  curl -L --fail --retry 3 -o "$RAW_PBF.part" "$OSM_URL"
  mv "$RAW_PBF.part" "$RAW_PBF"
else
  log "Using existing $RAW_PBF"
fi

if [[ ! -f "$CLIP_PBF" || "$FORCE" == "1" ]]; then
  log "Clipping to $BBOX"
  osmium extract --overwrite -b "$BBOX" -o "$CLIP_PBF" "$RAW_PBF"
else
  log "Using existing $CLIP_PBF"
fi

docker pull "$OSRM_IMAGE" >/dev/null

for profile in "${PROFILES[@]}"; do
  dir="$DATA/$profile"
  mkdir -p "$dir"

  if [[ -f "$dir/campus.osrm.hsgr" && "$FORCE" != "1" ]]; then
    log "[$profile] already processed, skipping"
    continue
  fi

  log "[$profile] extracting"
  cp "$CLIP_PBF" "$dir/campus.osm.pbf"
  docker run --rm -v "$dir:/data" "$OSRM_IMAGE" \
    osrm-extract -p "/opt/$profile.lua" /data/campus.osm.pbf

  log "[$profile] contracting (CH)"
  docker run --rm -v "$dir:/data" "$OSRM_IMAGE" \
    osrm-contract /data/campus.osrm

  rm -f "$dir/campus.osm.pbf"
done

log "Done. Start the servers with: docker compose -f routing/docker-compose.yml up -d"
