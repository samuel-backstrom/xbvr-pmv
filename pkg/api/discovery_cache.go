package api

import (
	"encoding/json"
	"errors"
	"net/http"
	"strconv"
	"time"

	"github.com/emicklei/go-restful/v3"
	"github.com/jinzhu/gorm"
	"github.com/xbapps/xbvr/pkg/models"
)

const discoveryCacheTTL = 24 * time.Hour
const discoveryCachePrefix = "discover.recommendations.v3:"

type discoveryCache struct {
	CreatedAt     time.Time         `json:"created_at"`
	Items         []json.RawMessage `json:"items"`
	InProgressIDs []uint            `json:"in_progress_ids"`
	WatchLaterIDs []uint            `json:"watch_later_ids"`
}
type discoverySceneState struct {
	ID         uint `json:"id"`
	Hidden     bool `gorm:"column:is_hidden" json:"is_hidden"`
	Watched    bool `gorm:"column:is_watched" json:"is_watched"`
	Available  bool `gorm:"column:is_available" json:"is_available"`
	InProgress bool `gorm:"column:is_in_progress" json:"is_in_progress"`
	Watchlist  bool `gorm:"column:watchlist" json:"watchlist"`
}
type discoveryCacheResponse struct {
	discoveryCache
	States []discoverySceneState `json:"states"`
}

func discoveryCacheKey(available bool) string {
	return discoveryCachePrefix + strconv.FormatBool(available)
}
func loadDiscoveryCache(db *gorm.DB, available bool, now time.Time) (*discoveryCacheResponse, error) {
	var record models.KV
	if err := db.Where("key = ?", discoveryCacheKey(available)).First(&record).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, nil
		}
		return nil, err
	}
	var cache discoveryCache
	if json.Unmarshal([]byte(record.Value), &cache) != nil || cache.CreatedAt.IsZero() || cache.CreatedAt.After(now) || now.Sub(cache.CreatedAt) >= discoveryCacheTTL || len(cache.Items) > 30 {
		return nil, nil
	}
	ids := make([]uint, 0, len(cache.Items))
	for _, raw := range cache.Items {
		var item struct {
			ID uint `json:"id"`
		}
		if json.Unmarshal(raw, &item) != nil || item.ID == 0 {
			return nil, nil
		}
		ids = append(ids, item.ID)
	}
	states := []discoverySceneState{}
	if len(ids) > 0 {
		err := db.Raw(`SELECT scenes.id, COALESCE(scenes.is_hidden,0) AS is_hidden, COALESCE(scenes.is_watched,0) AS is_watched,
 COALESCE(scenes.is_available,0) AS is_available, COALESCE(scenes.watchlist,0) AS watchlist,
 CASE WHEN COALESCE(scenes.is_watched,0)=0 AND EXISTS (SELECT 1 FROM histories WHERE histories.scene_id=scenes.id GROUP BY histories.scene_id HAVING SUM(histories.duration)>=?) THEN 1 ELSE 0 END AS is_in_progress
 FROM scenes WHERE scenes.deleted_at IS NULL AND scenes.id IN (?)`, models.InProgressWatchThresholdSeconds, ids).Scan(&states).Error
		if err != nil {
			return nil, err
		}
	}
	return &discoveryCacheResponse{discoveryCache: cache, States: states}, nil
}
func saveDiscoveryCache(db *gorm.DB, available bool, cache discoveryCache, now time.Time) error {
	if len(cache.Items) > 30 || len(cache.InProgressIDs) > 100 || len(cache.WatchLaterIDs) > 100 {
		return errors.New("invalid cache size")
	}
	for _, raw := range cache.Items {
		var item struct {
			ID uint `json:"id"`
		}
		if json.Unmarshal(raw, &item) != nil || item.ID == 0 {
			return errors.New("invalid scene")
		}
	}
	cache.CreatedAt = now.UTC()
	data, err := json.Marshal(cache)
	if err != nil {
		return err
	}
	return db.Exec("INSERT INTO kvs (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value", discoveryCacheKey(available), string(data)).Error
}
func (i HomeResource) getRecommendationsCache(req *restful.Request, resp *restful.Response) {
	db, err := i.database()
	if err != nil {
		APIError(req, resp, http.StatusInternalServerError, err)
		return
	}
	defer db.Close()
	cache, err := loadDiscoveryCache(db, req.QueryParameter("available_only") == "true", time.Now())
	if err != nil {
		APIError(req, resp, http.StatusInternalServerError, err)
		return
	}
	if cache == nil {
		resp.WriteHeader(http.StatusNoContent)
		return
	}
	resp.WriteHeaderAndEntity(http.StatusOK, cache)
}
func (i HomeResource) putRecommendationsCache(req *restful.Request, resp *restful.Response) {
	var cache discoveryCache
	if err := req.ReadEntity(&cache); err != nil || len(cache.Items) > 30 {
		resp.WriteErrorString(http.StatusBadRequest, "Invalid recommendations cache")
		return
	}
	db, err := i.database()
	if err != nil {
		APIError(req, resp, http.StatusInternalServerError, err)
		return
	}
	defer db.Close()
	if err := saveDiscoveryCache(db, req.QueryParameter("available_only") == "true", cache, time.Now()); err != nil {
		APIError(req, resp, http.StatusInternalServerError, err)
		return
	}
	resp.WriteHeader(http.StatusNoContent)
}
