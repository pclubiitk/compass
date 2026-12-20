// Distance helpers for the amenities "near me" feature.
// Everything here is pure maths (no Gin, no DB) so it can be unit-tested directly.
package maps

import (
	"math"
	"sort"
)

const earthRadiusMeters = 6371000.0

func degToRad(deg float64) float64 { return deg * math.Pi / 180 }
func radToDeg(rad float64) float64 { return rad * 180 / math.Pi }

// haversineMeters returns the great-circle distance between two points in metres.
func haversineMeters(lat1, lng1, lat2, lng2 float64) float64 {
	phi1 := degToRad(lat1)
	phi2 := degToRad(lat2)
	dPhi := degToRad(lat2 - lat1)
	dLambda := degToRad(lng2 - lng1)

	a := math.Sin(dPhi/2)*math.Sin(dPhi/2) +
		math.Cos(phi1)*math.Cos(phi2)*math.Sin(dLambda/2)*math.Sin(dLambda/2)
	c := 2 * math.Atan2(math.Sqrt(a), math.Sqrt(1-a))
	return earthRadiusMeters * c
}

// geoBox is a cheap rectangular pre-filter around a point. It is always at least
// as large as the circle of the requested radius; the exact cut is done by
// rankNearby using haversineMeters.
type geoBox struct {
	MinLat, MaxLat float64
	MinLng, MaxLng float64
}

func (b geoBox) contains(lat, lng float64) bool {
	return lat >= b.MinLat && lat <= b.MaxLat && lng >= b.MinLng && lng <= b.MaxLng
}

// boundingBox builds the box from the same Earth radius haversineMeters uses, so
// a point inside the circle can never fall outside the box. The longitude span
// widens with latitude (meridians converge), hence the division by cos(lat).
func boundingBox(lat, lng, radiusM float64) geoBox {
	dLat := radToDeg(radiusM / earthRadiusMeters)

	cosLat := math.Cos(degToRad(lat))
	if cosLat < 1e-6 { // avoid dividing by ~0 at the poles
		cosLat = 1e-6
	}
	dLng := math.Min(radToDeg(radiusM/(earthRadiusMeters*cosLat)), 180)

	return geoBox{
		MinLat: math.Max(lat-dLat, -90),
		MaxLat: math.Min(lat+dLat, 90),
		MinLng: lng - dLng,
		MaxLng: lng + dLng,
	}
}

type rankedAmenity struct {
	amenityPlace
	DistanceMeters float64
}

// rankNearby computes the exact distance to each candidate, drops anything
// outside the radius, sorts nearest first and returns at most limit results.
// Ties are broken by name and then id so the order is stable between requests.
func rankNearby(lat, lng, radiusM float64, limit int, candidates []amenityPlace) []rankedAmenity {
	ranked := make([]rankedAmenity, 0, len(candidates))
	for _, place := range candidates {
		d := haversineMeters(lat, lng, place.Latitude, place.Longitude)
		if d <= radiusM {
			ranked = append(ranked, rankedAmenity{amenityPlace: place, DistanceMeters: d})
		}
	}

	sort.Slice(ranked, func(i, j int) bool {
		if ranked[i].DistanceMeters != ranked[j].DistanceMeters {
			return ranked[i].DistanceMeters < ranked[j].DistanceMeters
		}
		if ranked[i].Name != ranked[j].Name {
			return ranked[i].Name < ranked[j].Name
		}
		return ranked[i].LocationID.String() < ranked[j].LocationID.String()
	})

	if limit >= 0 && len(ranked) > limit {
		ranked = ranked[:limit]
	}
	return ranked
}
