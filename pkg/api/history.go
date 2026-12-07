package api

import (
	"net/http"
	"strconv"
	"time"

	restfulspec "github.com/emicklei/go-restful-openapi/v2"
	"github.com/emicklei/go-restful/v3"
	"github.com/jinzhu/gorm"
	"github.com/xbapps/xbvr/pkg/models"
)

type WatchHistoryEntry struct {
	ID        uint      `json:"id"`
	SceneID   uint      `json:"scene_id"`
	OpenedAt  time.Time `json:"opened_at"`
	Duration  float64   `json:"duration"`
	Completed bool      `json:"completed"`
	Title     string    `json:"title"`
	Site      string    `json:"site"`
	Studio    string    `json:"studio"`
	CoverURL  string    `json:"cover_url"`
}

type WatchHistoryResponse struct {
	Entries []WatchHistoryEntry `json:"entries"`
	Total   int                 `json:"total"`
}

type WatchHistoryResource struct{}

func (i WatchHistoryResource) WebService() *restful.WebService {
	ws := new(restful.WebService)
	ws.Path("/api/history").Consumes(restful.MIME_JSON).Produces(restful.MIME_JSON)
	ws.Route(ws.GET("/").To(i.list).
		Metadata(restfulspec.KeyOpenAPITags, []string{"History"}).
		Writes(WatchHistoryResponse{}))
	ws.Route(ws.DELETE("/{history-id}").To(i.remove).
		Metadata(restfulspec.KeyOpenAPITags, []string{"History"}))
	return ws
}

func (i WatchHistoryResource) list(req *restful.Request, resp *restful.Response) {
	limit, _ := strconv.Atoi(req.QueryParameter("limit"))
	if limit <= 0 {
		limit = 50
	}
	if limit > 200 {
		limit = 200
	}
	offset, _ := strconv.Atoi(req.QueryParameter("offset"))
	if offset < 0 {
		offset = 0
	}

	db, err := models.GetDB()
	if err != nil {
		APIError(req, resp, http.StatusInternalServerError, err)
		return
	}
	defer db.Close()

	response, err := listWatchHistory(db, limit, offset)
	if err != nil {
		APIError(req, resp, http.StatusInternalServerError, err)
		return
	}
	resp.WriteHeaderAndEntity(http.StatusOK, response)
}

func listWatchHistory(db *gorm.DB, limit, offset int) (WatchHistoryResponse, error) {
	response := WatchHistoryResponse{Entries: []WatchHistoryEntry{}}
	query := func() *gorm.DB {
		return db.Table("scenes").
			Joins("JOIN (SELECT scene_id, MAX(id) AS id FROM histories WHERE duration > ? GROUP BY scene_id) latest ON latest.scene_id = scenes.id", models.WatchHistoryThresholdSeconds).
			Joins("JOIN histories ON histories.id = latest.id").
			Where("scenes.deleted_at IS NULL AND scenes.site != ?", "CustomVR")
	}
	if err := query().Count(&response.Total).Error; err != nil {
		return response, err
	}
	err := query().
		Select("histories.id, scenes.id AS scene_id, histories.time_start AS opened_at, histories.duration, scenes.is_watched AS completed, scenes.title, scenes.site, scenes.studio, scenes.cover_url").
		Order("histories.time_start DESC, histories.id DESC").
		Offset(offset).Limit(limit).Scan(&response.Entries).Error
	return response, err
}

func (i WatchHistoryResource) remove(req *restful.Request, resp *restful.Response) {
	id, err := strconv.Atoi(req.PathParameter("history-id"))
	if err != nil || id <= 0 {
		resp.WriteHeader(http.StatusBadRequest)
		return
	}

	db, err := models.GetDB()
	if err != nil {
		APIError(req, resp, http.StatusInternalServerError, err)
		return
	}
	defer db.Close()
	var history models.History
	if err := db.First(&history, uint(id)).Error; err != nil {
		if gorm.IsRecordNotFoundError(err) {
			resp.WriteHeader(http.StatusNotFound)
			return
		}
		APIError(req, resp, http.StatusInternalServerError, err)
		return
	}
	if err := db.Where("scene_id = ?", history.SceneID).Delete(&models.History{}).Error; err != nil {
		APIError(req, resp, http.StatusInternalServerError, err)
		return
	}
	resp.WriteHeader(http.StatusNoContent)
}
