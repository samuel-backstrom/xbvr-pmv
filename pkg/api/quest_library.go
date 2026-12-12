package api

import (
	"bytes"
	"crypto/sha256"
	"encoding/json"
	"fmt"
	"io"
	"math"
	"net/http"
	"os"
	"strconv"
	"strings"
	"time"

	"github.com/dustin/go-humanize"
	"github.com/emicklei/go-restful/v3"
	"github.com/jinzhu/gorm"
	"github.com/xbapps/xbvr/pkg/config"
	"github.com/xbapps/xbvr/pkg/models"
	"golang.org/x/crypto/bcrypt"
)

const questCatalogDefaultLimit = 6
const questCatalogMaxLimit = 100

type questLibraryResource struct {
	openDB func() (*gorm.DB, error)
}

type questSceneSummary struct {
	ID           uint   `json:"id"`
	Title        string `json:"title"`
	Thumbnail    string `json:"thumbnailImage,omitempty"`
	Duration     int64  `json:"duration"`
	Studio       string `json:"studio,omitempty"`
	DateReleased string `json:"dateReleased,omitempty"`
	WatchLater   bool   `json:"watchLater"`
}

type questCatalogScene struct {
	questSceneSummary
	LocalVideoAvailable bool `json:"localVideoAvailable"`
	Watched             bool `json:"watched"`
	InProgress          bool `json:"inProgress"`
	Hidden              bool `json:"hidden"`
}

type questCatalogPage struct {
	Access     int                 `json:"access"`
	Scenes     []questCatalogScene `json:"scenes"`
	NextOffset *int                `json:"nextOffset,omitempty"`
}

type questSceneDetails struct {
	questSceneSummary
	Access      int          `json:"access"`
	Description string       `json:"description,omitempty"`
	Performers  []string     `json:"performers,omitempty"`
	Media       []questMedia `json:"media"`
}

type questMedia struct {
	Name    string        `json:"name"`
	Sources []questSource `json:"sources"`
}

type questSource struct {
	URL             string `json:"url"`
	VideoProjection string `json:"videoProjection"`
	Version         string `json:"version"`
}

func (i questLibraryResource) routes(ws *restful.WebService) {
	ws.Route(ws.POST("/quest/catalog").Filter(questPlayerAuth).To(i.catalog).Writes(questCatalogPage{}))
	ws.Route(ws.POST("/quest/catalog/filters").Filter(questPlayerAuth).To(i.catalogFilterChoices).Writes(questCatalogFilterChoices{}))
	ws.Route(ws.POST("/quest/scenes/{id}").Filter(questPlayerAuth).To(i.scene).Writes(questSceneDetails{}))
	ws.Route(ws.POST("/quest/scenes/{id}/watch-later").Filter(questPlayerAuth).To(i.watchLater).Writes(questWatchLaterResponse{}))
}

func questPlayerAuth(req *restful.Request, resp *restful.Response, chain *restful.FilterChain) {
	if !config.Config.Interfaces.DeoVR.Enabled {
		resp.WriteErrorString(http.StatusServiceUnavailable, "Enable DeoVR/HereSphere in XBVR.")
		return
	}
	req.Request.Body = http.MaxBytesReader(resp.ResponseWriter, req.Request.Body, 16*1024)
	if !isDeoAuthEnabled() {
		chain.ProcessFilter(req, resp)
		return
	}

	var credentials HereSphereAuthRequest
	body, err := io.ReadAll(req.Request.Body)
	if err != nil || json.Unmarshal(body, &credentials) != nil || credentials.Username == "" || credentials.Password == "" {
		resp.WriteEntity(HeresphereLibrary{Access: 0})
		return
	}
	if credentials.Username != config.Config.Interfaces.DeoVR.Username ||
		bcrypt.CompareHashAndPassword([]byte(config.Config.Interfaces.DeoVR.Password), []byte(credentials.Password)) != nil {
		resp.WriteEntity(HeresphereLibrary{Access: -1})
		return
	}
	req.Request.Body = io.NopCloser(bytes.NewReader(body))
	chain.ProcessFilter(req, resp)
}

func (i questLibraryResource) catalog(req *restful.Request, resp *restful.Response) {
	offset, err := questPageParameter(req.QueryParameter("offset"), 0)
	if err != nil || offset < 0 {
		resp.WriteErrorString(http.StatusBadRequest, "Invalid catalog offset.")
		return
	}
	limit, err := questPageParameter(req.QueryParameter("limit"), questCatalogDefaultLimit)
	if err != nil || limit < 1 || limit > questCatalogMaxLimit {
		resp.WriteErrorString(http.StatusBadRequest, "Invalid catalog limit.")
		return
	}

	filters, err := parseQuestCatalogFilters(req)
	if err != nil {
		resp.WriteErrorString(http.StatusBadRequest, err.Error())
		return
	}

	db, err := i.openDB()
	if err != nil {
		writeQuestLibraryError(resp, err)
		return
	}
	defer db.Close()
	view := req.QueryParameter("view")
	order := questCatalogSortOrder(db, req.QueryParameter("sort"))
	if order == "" {
		resp.WriteErrorString(http.StatusBadRequest, "Invalid catalog sort.")
		return
	}
	hidden := view != "in-progress" && req.QueryParameter("hidden") == "true"
	query := filters.apply(db.Model(&models.Scene{}).Where("is_hidden = ?", hidden))
	if term := strings.TrimSpace(req.QueryParameter("q")); term != "" {
		query = query.Scopes(questSceneSearch(term))
	}
	switch view {
	case "in-progress":
		query = models.FilterScenesInProgress(query, true).
			Where("last_opened > '0001-01-01 00:00:00+00:00'").Order("last_opened DESC")
	case "watch-later":
		query = query.Where("watchlist = ?", true).Order(models.WatchLaterQueueOrder)
	default:
		query = query.Order(order)
	}

	query = query.Select("id, title, cover_url, duration, studio, site, release_date, watchlist, is_watched, is_hidden").Order("id ASC")
	scenes, err := questCatalogResults(db, query, filters.availability, offset, limit+1)
	if err != nil {
		writeQuestLibraryError(resp, err)
		return
	}

	page := questCatalogPage{Access: 1, Scenes: make([]questCatalogScene, 0, len(scenes))}
	if len(scenes) > limit {
		nextOffset := offset + limit
		page.NextOffset = &nextOffset
		scenes = scenes[:limit]
	}
	if len(scenes) == 0 {
		resp.WriteEntity(page)
		return
	}

	ids := questSceneIDs(scenes)
	var withLocalVideo map[uint]bool
	if filters.availability == "" {
		withLocalVideo, err = questLocalVideoSceneIDs(questLocalVideoFiles(db).Where("scene_id IN (?)", ids))
		if err != nil {
			writeQuestLibraryError(resp, err)
			return
		}
	}
	var inProgressIDs []uint
	if err := models.FilterScenesInProgress(db.Model(&models.Scene{}).Where("id IN (?)", ids), true).
		Pluck("id", &inProgressIDs).Error; err != nil {
		writeQuestLibraryError(resp, err)
		return
	}
	inProgress := make(map[uint]bool, len(inProgressIDs))
	for _, id := range inProgressIDs {
		inProgress[id] = true
	}

	for _, scene := range scenes {
		summary := summarizeQuestScene(scene)
		if strings.TrimSpace(summary.Studio) == "" {
			summary.Studio = scene.Site
		}
		page.Scenes = append(page.Scenes, questCatalogScene{
			questSceneSummary: summary, LocalVideoAvailable: filters.availability == "local" || withLocalVideo[scene.ID],
			Watched: scene.IsWatched, InProgress: inProgress[scene.ID], Hidden: scene.IsHidden,
		})
	}
	resp.WriteEntity(page)
}

func questCatalogSortOrder(db *gorm.DB, sort string) string {
	switch sort {
	case "", "release":
		return "release_date DESC"
	case "added":
		return "added_date DESC"
	case "title":
		if db.Dialect().GetName() == "sqlite3" {
			return "title COLLATE NOCASE ASC"
		}
		return "title ASC"
	case "duration":
		return "duration DESC"
	default:
		return ""
	}
}

func questLocalVideoFiles(db *gorm.DB) *gorm.DB {
	return db.Model(&models.File{}).
		Where("type = ? AND volume_id IN (SELECT id FROM volumes WHERE type = ?)", "video", "local")
}

func questLocalVideoSceneIDs(query *gorm.DB) (map[uint]bool, error) {
	var files []models.File
	if err := query.Select("scene_id, path, filename").Find(&files).Error; err != nil {
		return nil, err
	}
	found := make(map[uint]bool)
	for _, file := range files {
		if !found[file.SceneID] && questLocalVideoInfo(file) != nil {
			found[file.SceneID] = true
		}
	}
	return found, nil
}

func questLocalVideoInfo(file models.File) os.FileInfo {
	info, err := os.Stat(file.GetPath())
	if err != nil || !info.Mode().IsRegular() {
		return nil
	}
	return info
}

func questSceneSearch(term string) func(*gorm.DB) *gorm.DB {
	return func(query *gorm.DB) *gorm.DB {
		lower := "xbvr_lower(COALESCE(%s, ''))"
		if query.Dialect().GetName() == "mysql" {
			// Use Unicode case conversion and preserve accents in the substring comparison.
			lower = "CAST(LOWER(CONVERT(%s USING utf8mb4) COLLATE utf8mb4_unicode_520_ci) AS BINARY)"
		}
		needle := fmt.Sprintf(lower, "?")
		matches := func(column string) string {
			return fmt.Sprintf("INSTR(%s, %s) > 0", fmt.Sprintf(lower, column), needle)
		}
		return query.Where(fmt.Sprintf(`(%s OR %s OR EXISTS (
				SELECT 1 FROM scene_cast JOIN actors ON actors.id = scene_cast.actor_id
				WHERE scene_cast.scene_id = scenes.id AND %s
			))`, matches("scenes.title"), matches("scenes.studio"), matches("actors.name")), term, term, term)
	}
}

func (i questLibraryResource) scene(req *restful.Request, resp *restful.Response) {
	id, err := strconv.ParseUint(req.PathParameter("id"), 10, 64)
	if err != nil || id == 0 {
		resp.WriteErrorString(http.StatusBadRequest, "Invalid scene ID.")
		return
	}

	db, err := i.openDB()
	if err != nil {
		writeQuestLibraryError(resp, err)
		return
	}
	defer db.Close()
	var scene models.Scene
	if err := db.Preload("Cast").First(&scene, id).Error; err != nil {
		if gorm.IsRecordNotFoundError(err) {
			resp.WriteErrorString(http.StatusNotFound, "Scene not found.")
		} else {
			writeQuestLibraryError(resp, err)
		}
		return
	}

	var files []models.File
	query := questLocalVideoFiles(db).Where("scene_id = ?", scene.ID)
	if sort := config.Config.Interfaces.Players.VideoSortSeq; sort != "" {
		query = query.Order(sort)
	}
	if err := query.Order("id ASC").Find(&files).Error; err != nil {
		writeQuestLibraryError(resp, err)
		return
	}

	details := questSceneDetails{
		questSceneSummary: summarizeQuestScene(scene),
		Access:            1,
		Description:       scene.Synopsis,
		Media:             make([]questMedia, 0, len(files)),
	}
	for _, performer := range scene.Cast {
		details.Performers = append(details.Performers, performer.Name)
	}
	for _, file := range files {
		stat := questLocalVideoInfo(file)
		if stat == nil {
			continue
		}

		if len(details.Media) == 0 && file.VideoDuration > 0 {
			details.Duration = int64(math.Round(file.VideoDuration * float64(time.Second.Milliseconds())))
		}

		streamURL := fmt.Sprintf("/api/dms/file/%d", file.ID)
		if !config.Config.Interfaces.DeoVR.TrackWatchTime {
			streamURL += "?dnt=true"
		}
		version := sha256.Sum256([]byte(fmt.Sprintf("%d:%s:%d:%d", file.ID, file.OsHash, stat.Size(), stat.ModTime().UnixNano())))
		height := file.VideoHeight
		if file.VideoProjection == "360_tb" {
			height /= 2
		}
		name := fmt.Sprintf("File %d · %dp · %s", len(details.Media)+1, height, humanize.Bytes(uint64(stat.Size())))
		details.Media = append(details.Media, questMedia{Name: name, Sources: []questSource{{
			URL: streamURL, VideoProjection: file.VideoProjection, Version: fmt.Sprintf("%x", version),
		}}})
	}
	resp.WriteEntity(details)
}

func questPageParameter(value string, fallback int) (int, error) {
	if value == "" {
		return fallback, nil
	}
	return strconv.Atoi(value)
}

func summarizeQuestScene(scene models.Scene) questSceneSummary {
	summary := questSceneSummary{
		ID: scene.ID, Title: scene.Title, Studio: scene.Studio,
		Duration: int64(scene.Duration) * time.Minute.Milliseconds(), WatchLater: scene.Watchlist,
	}
	if scene.ReleaseDate.Year() > 1900 {
		summary.DateReleased = scene.ReleaseDate.Format("2006-01-02")
	}
	if strings.TrimSpace(scene.CoverURL) != "" {
		summary.Thumbnail = getHeresphereThumbnailPath(scene)
	}
	return summary
}

func writeQuestLibraryError(resp *restful.Response, err error) {
	log.WithError(err).Error("Quest library request failed")
	resp.WriteErrorString(http.StatusInternalServerError, "Could not load the XBVR library.")
}
