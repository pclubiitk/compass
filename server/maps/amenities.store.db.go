// Database-backed AmenityStore: approved rows of the locations table plus their
// location_hours rows.
package maps

import (
	"compass/connections"
	"compass/model"
	"context"
	"strings"
	"time"

	"github.com/google/uuid"
)

type dbAmenityStore struct{}

func (dbAmenityStore) Source() string { return "db" }

func (dbAmenityStore) Candidates(ctx context.Context, types []string, box geoBox) ([]amenityPlace, error) {
	if len(types) == 0 {
		return []amenityPlace{}, nil
	}

	var locs []model.Location
	// Soft-deleted locations are excluded by GORM's default deleted_at scope.
	// LOWER() matches the idx_locations_status_type index and tolerates types
	// typed with different casing through the form's "Other" field.
	err := connections.DB.WithContext(ctx).
		Model(&model.Location{}).
		Select("location_id", "name", "location_type", "latitude", "longitude").
		Where("status = ?", model.Approved).
		Where("LOWER(location_type) IN ?", types).
		Where("latitude BETWEEN ? AND ?", box.MinLat, box.MaxLat).
		Where("longitude BETWEEN ? AND ?", box.MinLng, box.MaxLng).
		Find(&locs).Error
	if err != nil {
		return nil, err
	}

	places := make([]amenityPlace, 0, len(locs))
	for _, l := range locs {
		places = append(places, amenityPlace{
			LocationID: l.LocationId,
			Name:       l.Name,
			Category:   strings.ToLower(strings.TrimSpace(l.LocationType)),
			Latitude:   float64(l.Latitude),
			Longitude:  float64(l.Longitude),
		})
	}
	return places, nil
}

func (dbAmenityStore) HoursFor(ctx context.Context, ids []uuid.UUID) (map[uuid.UUID][]openingSlot, error) {
	out := make(map[uuid.UUID][]openingSlot)
	if len(ids) == 0 {
		return out, nil
	}

	var rows []model.LocationHours
	if err := connections.DB.WithContext(ctx).
		Where("location_id IN ?", ids).
		Order("weekday, opens_at").
		Find(&rows).Error; err != nil {
		return nil, err
	}

	for _, r := range rows {
		out[r.LocationId] = append(out[r.LocationId], openingSlot{
			Weekday:  time.Weekday(r.Weekday),
			OpensAt:  int(r.OpensAt),
			ClosesAt: int(r.ClosesAt),
		})
	}
	return out, nil
}
