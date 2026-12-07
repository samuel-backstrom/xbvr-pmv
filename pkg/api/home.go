package api

import (
	"errors"
	"net/http"
	"sort"
	"strconv"
	"strings"

	"github.com/emicklei/go-restful/v3"
	"github.com/jinzhu/gorm"
	"github.com/xbapps/xbvr/pkg/models"
)

const favouriteStudioPrefix = "home.favourite-studio:"
const favouriteSitePrefix = "home.favourite-site:"

type HomeStudio struct {
	Name      string `json:"name"`
	Favourite bool   `json:"favourite"`
}

type HomeRelease struct {
	ID          uint   `json:"id"`
	Title       string `json:"title"`
	Studio      string `json:"studio"`
	Site        string `json:"site"`
	CoverURL    string `json:"cover_url"`
	ReleaseDate string `json:"release_date"`
}

type HomeResponse struct {
	ActressReleases       []HomeRelease          `json:"actress_releases"`
	FavouriteActressCount int                    `json:"favourite_actress_count"`
	Studios               []HomeStudio           `json:"studios"`
	Releases              []HomeRelease          `json:"releases"`
	Actresses             []StatisticsRankedItem `json:"actresses"`
}

// OpenDB can be supplied by an isolated preview server. The application uses
// its normal persistent database connection when it is omitted.
type HomeResource struct{ OpenDB func() (*gorm.DB, error) }

func (i HomeResource) WebService() *restful.WebService {
	ws := new(restful.WebService)
	ws.Path("/api/home").Consumes(restful.MIME_JSON).Produces(restful.MIME_JSON)
	ws.Route(ws.GET("/").To(i.get).Writes(HomeResponse{}))
	ws.Route(ws.GET("/releases").To(i.getReleases))
	ws.Route(ws.GET("/old-favourites").To(i.getOldFavourites))
	ws.Route(ws.GET("/old-studios").To(i.getOldStudios))
	ws.Route(ws.GET("/old-sites").To(i.getOldSites))
	ws.Route(ws.GET("/tag-recommendations").To(i.getTagRecommendations))
	ws.Route(ws.GET("/recommendations-cache").To(i.getRecommendationsCache))
	ws.Route(ws.PUT("/recommendations-cache").To(i.putRecommendationsCache))
	ws.Route(ws.PUT("/studio").To(i.setStudio).Reads(HomeStudio{}))
	ws.Route(ws.GET("/sites").To(i.getSites))
	ws.Route(ws.PUT("/site").To(i.setSite).Reads(HomeStudio{}))
	return ws
}

func (i HomeResource) database() (*gorm.DB, error) {
	if i.OpenDB != nil {
		return i.OpenDB()
	}
	return models.GetDB()
}

func (i HomeResource) get(req *restful.Request, resp *restful.Response) {
	db, err := i.database()
	if err != nil {
		APIError(req, resp, http.StatusInternalServerError, err)
		return
	}
	defer db.Close()
	result, err := loadHome(db)
	if err != nil {
		APIError(req, resp, http.StatusInternalServerError, err)
		return
	}
	resp.WriteHeaderAndEntity(http.StatusOK, result)
}

type HomeReleasePage struct {
	Releases []HomeRelease `json:"releases"`
	HasMore  bool          `json:"has_more"`
}

func loadHomeReleasePage(db *gorm.DB, source string, limit, offset int) (HomeReleasePage, error) {
	result := HomeReleasePage{Releases: []HomeRelease{}}
	var query string
	args := []interface{}{}
	if source == "studio" {
		query = `SELECT scenes.id, scenes.title, scenes.studio, scenes.site, scenes.cover_url, substr(scenes.release_date_text,1,10) AS release_date FROM scenes JOIN kvs ON kvs.key = ? || scenes.studio WHERE scenes.deleted_at IS NULL AND scenes.site != 'CustomVR' AND COALESCE(scenes.is_hidden,0) = 0 AND date(substr(scenes.release_date_text,1,10)) <= date('now')`
		args = append(args, favouriteStudioPrefix)
	} else if source == "site" {
		query = `SELECT scenes.id, scenes.title, scenes.studio, scenes.site, scenes.cover_url, substr(scenes.release_date_text,1,10) AS release_date FROM scenes JOIN kvs ON kvs.key = ? || scenes.site WHERE scenes.deleted_at IS NULL AND scenes.site != 'CustomVR' AND COALESCE(scenes.is_hidden,0) = 0 AND date(substr(scenes.release_date_text,1,10)) <= date('now')`
		args = append(args, favouriteSitePrefix)
	} else if source == "actress" {
		query = `SELECT scenes.id, scenes.title, scenes.studio, scenes.site, scenes.cover_url, substr(scenes.release_date_text,1,10) AS release_date FROM scenes WHERE scenes.deleted_at IS NULL AND scenes.site != 'CustomVR' AND COALESCE(scenes.is_hidden,0) = 0 AND date(substr(scenes.release_date_text,1,10)) <= date('now') AND EXISTS (SELECT 1 FROM scene_cast JOIN actors ON actors.id = scene_cast.actor_id WHERE scene_cast.scene_id = scenes.id AND actors.favourite = 1)`
	} else {
		return result, errors.New("invalid release source")
	}
	query += ` ORDER BY date(substr(scenes.release_date_text,1,10)) DESC, scenes.id DESC LIMIT ? OFFSET ?`
	args = append(args, limit+1, offset)
	if err := db.Raw(query, args...).Scan(&result.Releases).Error; err != nil {
		return result, err
	}
	if len(result.Releases) > limit {
		result.HasMore = true
		result.Releases = result.Releases[:limit]
	}
	return result, nil
}

func (i HomeResource) getReleases(req *restful.Request, resp *restful.Response) {
	source := req.QueryParameter("source")
	limit, err := strconv.Atoi(req.QueryParameter("limit"))
	if err != nil || limit <= 0 {
		limit = 24
	}
	if limit > 100 {
		limit = 100
	}
	offset, err := strconv.Atoi(req.QueryParameter("offset"))
	if err != nil || offset < 0 {
		offset = 0
	}
	if source != "studio" && source != "site" && source != "actress" {
		resp.WriteErrorString(http.StatusBadRequest, "Invalid release source")
		return
	}
	db, err := i.database()
	if err != nil {
		APIError(req, resp, http.StatusInternalServerError, err)
		return
	}
	defer db.Close()
	result, err := loadHomeReleasePage(db, source, limit, offset)
	if err != nil {
		APIError(req, resp, http.StatusInternalServerError, err)
		return
	}
	resp.WriteHeaderAndEntity(http.StatusOK, result)
}

type DiscoveryCategory struct {
	Names       []string   `json:"names"`
	Groups      [][]string `json:"groups"`
	Scenes      int        `json:"scenes"`
	ExcludeTags []string   `json:"exclude_tags,omitempty"`
}

func loadDiscoveryCategories(db *gorm.DB) ([]DiscoveryCategory, error) {
	var rows []struct {
		SceneID uint
		Name    string
	}
	if err := db.Raw(playbackHistorySQL + `
 SELECT DISTINCT playback_intervals.scene_id, tags.name FROM playback_intervals
 JOIN scene_tags ON scene_tags.scene_id = playback_intervals.scene_id
 JOIN tags ON tags.id = scene_tags.tag_id
 WHERE date(playback_intervals.time_start) >= date('now', '-90 days') AND date(playback_intervals.time_start) <= date('now')`).Scan(&rows).Error; err != nil {
		return nil, err
	}
	scenes := map[uint]map[string]bool{}
	for _, row := range rows {
		name := dashboardTagName(row.Name)
		if name == "" {
			continue
		}
		if scenes[row.SceneID] == nil {
			scenes[row.SceneID] = map[string]bool{}
		}
		scenes[row.SceneID][name] = true
	}
	var aiScenes []struct{ SceneID uint }
	if err := db.Raw(`SELECT DISTINCT scene_tags.scene_id FROM scene_tags JOIN tags ON tags.id=scene_tags.tag_id WHERE lower(trim(tags.name)) IN (?, ?)`, "passthrough ai", "ai passthrough").Scan(&aiScenes).Error; err != nil {
		return nil, err
	}
	for _, scene := range aiScenes {
		if categories := scenes[scene.SceneID]; categories != nil {
			delete(categories, "passthrough")
		}
	}
	counts := map[string]int{}
	for _, categories := range scenes {
		for name := range categories {
			counts[name]++
		}
	}

	var catalog []string
	if err := db.Table("tags").Pluck("name", &catalog).Error; err != nil {
		return nil, err
	}
	aliases := map[string][]string{}
	for _, name := range catalog {
		if category := dashboardTagName(name); category != "" {
			aliases[category] = append(aliases[category], name)
		}
	}
	broad, err := discoveryBroadCategories(db, aliases)
	if err != nil {
		return nil, err
	}
	categories := []DiscoveryCategory{}
	for name, count := range counts {
		if count >= 2 && !broad[name] {
			category := DiscoveryCategory{Names: []string{name}, Groups: [][]string{aliases[name]}, Scenes: count}
			if name == "passthrough" {
				category.ExcludeTags = []string{"passthrough ai", "ai passthrough"}
			}
			categories = append(categories, category)
		}
	}
	sort.Slice(categories, func(i, j int) bool {
		if categories[i].Scenes != categories[j].Scenes {
			return categories[i].Scenes > categories[j].Scenes
		}
		return categories[i].Names[0] < categories[j].Names[0]
	})
	if len(categories) > 6 {
		categories = categories[:6]
	}
	return categories, nil
}

// discoveryBroadCategories is shared by Discovery and monthly reviews so both
// use the same catalogue-frequency and common-act exclusions.
func discoveryBroadCategories(db *gorm.DB, aliases map[string][]string) (map[string]bool, error) {
	var total int
	if err := db.Table("scenes").Where("deleted_at IS NULL AND site != ? AND COALESCE(is_hidden, 0) = 0", "CustomVR").Count(&total).Error; err != nil {
		return nil, err
	}
	broad := map[string]bool{"blowjob": true, "cunnilingus": true, "cowgirl": true, "reverse cowgirl": true, "doggystyle": true, "missionary": true, "handjob": true, "pov": true, "masturbation": true}
	if total >= 100 {
		// Count all curated categories in one pass. Counting each category
		// separately repeatedly scans the catalogue and its tag associations.
		var cases []string
		var args []interface{}
		for name, names := range aliases {
			if broad[name] || name == "passthrough" {
				continue
			}
			for _, tag := range names {
				cases = append(cases, "WHEN ? THEN ?")
				args = append(args, tag, name)
			}
		}
		if len(cases) > 0 {
			var counts []struct {
				Name  string
				Count int
			}
			query := `SELECT category AS name, COUNT(DISTINCT scene_id) AS count FROM (
				SELECT scene_tags.scene_id, CASE tags.name ` + strings.Join(cases, " ") + ` END AS category
				FROM scene_tags JOIN tags ON tags.id = scene_tags.tag_id
				JOIN scenes ON scenes.id = scene_tags.scene_id
				WHERE scenes.deleted_at IS NULL AND scenes.site != 'CustomVR' AND COALESCE(scenes.is_hidden, 0) = 0
			) WHERE category IS NOT NULL GROUP BY category`
			if err := db.Raw(query, args...).Scan(&counts).Error; err != nil {
				return nil, err
			}
			for _, count := range counts {
				broad[count.Name] = count.Count*4 >= total
			}
		}
	}
	return broad, nil
}

func (i HomeResource) getTagRecommendations(req *restful.Request, resp *restful.Response) {
	db, err := i.database()
	if err != nil {
		APIError(req, resp, http.StatusInternalServerError, err)
		return
	}
	defer db.Close()
	categories, err := loadDiscoveryCategories(db)
	if err != nil {
		APIError(req, resp, http.StatusInternalServerError, err)
		return
	}
	resp.WriteHeaderAndEntity(http.StatusOK, categories)
}

// Old favourites are actresses with at least three distinct watched scenes,
// none of whose qualified viewing history is within the last 30 days.
func loadOldFavourites(db *gorm.DB) ([]StatisticsRankedItem, error) {
	result := []StatisticsRankedItem{}
	err := db.Raw(playbackHistorySQL + `
 SELECT actors.id, actors.name, actors.image_url, COUNT(DISTINCT playback_intervals.scene_id) AS scenes
 FROM playback_intervals
 JOIN scene_cast ON scene_cast.scene_id = playback_intervals.scene_id
 JOIN actors ON actors.id = scene_cast.actor_id
 WHERE lower(trim(actors.gender)) IN ('female','woman','f')
 GROUP BY actors.id, actors.name, actors.image_url
 HAVING COUNT(DISTINCT playback_intervals.scene_id) >= 3
 AND MAX(date(playback_intervals.time_start)) < date('now', '-30 days')
 ORDER BY scenes DESC, MAX(playback_intervals.time_start) ASC, actors.id ASC LIMIT 10`).Scan(&result).Error
	return result, err
}

func (i HomeResource) getOldFavourites(req *restful.Request, resp *restful.Response) {
	db, err := i.database()
	if err != nil {
		APIError(req, resp, http.StatusInternalServerError, err)
		return
	}
	defer db.Close()
	result, err := loadOldFavourites(db)
	if err != nil {
		APIError(req, resp, http.StatusInternalServerError, err)
		return
	}
	resp.WriteHeaderAndEntity(http.StatusOK, result)
}

// Use the same three-scene and 30-day thresholds as old favourite actresses.
func loadOldStudios(db *gorm.DB) ([]StatisticsRankedItem, error) {
	result := []StatisticsRankedItem{}
	err := db.Raw(playbackHistorySQL + `
 SELECT scenes.studio AS name, COUNT(DISTINCT playback_intervals.scene_id) AS scenes
 FROM playback_intervals JOIN scenes ON scenes.id = playback_intervals.scene_id
 WHERE TRIM(COALESCE(scenes.studio, '')) != ''
 GROUP BY scenes.studio
 HAVING COUNT(DISTINCT playback_intervals.scene_id) >= 3
 AND MAX(date(playback_intervals.time_start)) < date('now', '-30 days')
 ORDER BY scenes DESC, MAX(playback_intervals.time_start) ASC, scenes.studio ASC LIMIT 10`).Scan(&result).Error
	return result, err
}

func (i HomeResource) getOldStudios(req *restful.Request, resp *restful.Response) {
	db, err := i.database()
	if err != nil {
		APIError(req, resp, http.StatusInternalServerError, err)
		return
	}
	defer db.Close()
	result, err := loadOldStudios(db)
	if err != nil {
		APIError(req, resp, http.StatusInternalServerError, err)
		return
	}
	resp.WriteHeaderAndEntity(http.StatusOK, result)
}

func loadOldSites(db *gorm.DB) ([]StatisticsRankedItem, error) {
	result := []StatisticsRankedItem{}
	err := db.Raw(playbackHistorySQL + `
 SELECT scenes.site AS name, COUNT(DISTINCT playback_intervals.scene_id) AS scenes
 FROM playback_intervals JOIN scenes ON scenes.id = playback_intervals.scene_id
 WHERE TRIM(COALESCE(scenes.site, '')) != ''
 GROUP BY scenes.site
 HAVING COUNT(DISTINCT playback_intervals.scene_id) >= 3
 AND MAX(date(playback_intervals.time_start)) < date('now', '-30 days')
 ORDER BY scenes DESC, MAX(playback_intervals.time_start) ASC, scenes.site ASC LIMIT 10`).Scan(&result).Error
	return result, err
}

func (i HomeResource) getOldSites(req *restful.Request, resp *restful.Response) {
	db, err := i.database()
	if err != nil {
		APIError(req, resp, http.StatusInternalServerError, err)
		return
	}
	defer db.Close()
	result, err := loadOldSites(db)
	if err != nil {
		APIError(req, resp, http.StatusInternalServerError, err)
		return
	}
	resp.WriteHeaderAndEntity(http.StatusOK, result)
}

func (i HomeResource) setStudio(req *restful.Request, resp *restful.Response) {
	var studio HomeStudio
	if err := req.ReadEntity(&studio); err != nil || strings.TrimSpace(studio.Name) == "" {
		resp.WriteErrorString(http.StatusBadRequest, "A studio name is required")
		return
	}
	db, err := i.database()
	if err != nil {
		APIError(req, resp, http.StatusInternalServerError, err)
		return
	}
	defer db.Close()
	if err = setFavouriteStudio(db, studio); err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			resp.WriteErrorString(http.StatusNotFound, "Studio not found")
			return
		}
		APIError(req, resp, http.StatusInternalServerError, err)
		return
	}
	resp.WriteHeaderAndEntity(http.StatusOK, studio)
}

func setFavouriteStudio(db *gorm.DB, studio HomeStudio) error {
	// Store one preference per exact studio name; scrapers and subscriptions
	// remain independent, and concurrent changes to different studios are safe.
	key := favouriteStudioPrefix + studio.Name
	if !studio.Favourite {
		return db.Where("key = ?", key).Delete(&models.KV{}).Error
	}
	var count int
	if err := db.Table("scenes").Where("studio = ? AND deleted_at IS NULL AND site != 'CustomVR'", studio.Name).Count(&count).Error; err != nil {
		return err
	}
	if count == 0 {
		return gorm.ErrRecordNotFound
	}
	return db.Exec("INSERT INTO kvs (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value", key, studio.Name).Error
}

func loadHomeSites(db *gorm.DB) ([]HomeStudio, error) {
	result := []HomeStudio{}
	err := db.Raw(`SELECT names.name, CASE WHEN kvs.key IS NULL THEN 0 ELSE 1 END AS favourite
 FROM (SELECT DISTINCT site AS name FROM scenes WHERE deleted_at IS NULL AND site != 'CustomVR' AND TRIM(site) != ''
 UNION SELECT value AS name FROM kvs WHERE substr(key,1,?) = ?) names
 LEFT JOIN kvs ON kvs.key = ? || names.name ORDER BY favourite DESC, lower(names.name) ASC`, len(favouriteSitePrefix), favouriteSitePrefix, favouriteSitePrefix).Scan(&result).Error
	return result, err
}

func (i HomeResource) getSites(req *restful.Request, resp *restful.Response) {
	db, err := i.database()
	if err != nil {
		APIError(req, resp, http.StatusInternalServerError, err)
		return
	}
	defer db.Close()
	result, err := loadHomeSites(db)
	if err != nil {
		APIError(req, resp, http.StatusInternalServerError, err)
		return
	}
	resp.WriteHeaderAndEntity(http.StatusOK, result)
}

func setFavouriteSite(db *gorm.DB, site HomeStudio) error {
	key := favouriteSitePrefix + site.Name
	if !site.Favourite {
		return db.Where("key = ?", key).Delete(&models.KV{}).Error
	}
	var count int
	if err := db.Table("scenes").Where("site = ? AND deleted_at IS NULL AND site != 'CustomVR'", site.Name).Count(&count).Error; err != nil {
		return err
	}
	if count == 0 {
		return gorm.ErrRecordNotFound
	}
	return db.Exec("INSERT INTO kvs (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value", key, site.Name).Error
}

func (i HomeResource) setSite(req *restful.Request, resp *restful.Response) {
	var site HomeStudio
	if err := req.ReadEntity(&site); err != nil || strings.TrimSpace(site.Name) == "" {
		resp.WriteErrorString(http.StatusBadRequest, "A site name is required")
		return
	}
	db, err := i.database()
	if err != nil {
		APIError(req, resp, http.StatusInternalServerError, err)
		return
	}
	defer db.Close()
	if err = setFavouriteSite(db, site); err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			resp.WriteErrorString(http.StatusNotFound, "Site not found")
			return
		}
		APIError(req, resp, http.StatusInternalServerError, err)
		return
	}
	// A change to site preferences must take effect in Discovery immediately.
	if err := db.Where("key IN (?)", []string{discoveryCacheKey(false), discoveryCacheKey(true)}).Delete(&models.KV{}).Error; err != nil {
		APIError(req, resp, http.StatusInternalServerError, err)
		return
	}
	resp.WriteHeaderAndEntity(http.StatusOK, site)
}

func loadHome(db *gorm.DB) (HomeResponse, error) {
	result := HomeResponse{ActressReleases: []HomeRelease{}, Studios: []HomeStudio{}, Releases: []HomeRelease{}, Actresses: []StatisticsRankedItem{}}
	err := db.Raw(`SELECT names.name, CASE WHEN kvs.key IS NULL THEN 0 ELSE 1 END AS favourite
 FROM (SELECT DISTINCT studio AS name FROM scenes WHERE deleted_at IS NULL AND site != 'CustomVR' AND TRIM(studio) != ''
 UNION SELECT value AS name FROM kvs WHERE substr(key,1,?) = ?) names
 LEFT JOIN kvs ON kvs.key = ? || names.name ORDER BY favourite DESC, lower(names.name) ASC`, len(favouriteStudioPrefix), favouriteStudioPrefix, favouriteStudioPrefix).Scan(&result.Studios).Error
	if err != nil {
		return result, err
	}
	// Release date (rather than scrape date) determines the new-release shelf.
	// Exclude unknown/future dates, hidden scenes, deleted scenes and PMVs.
	err = db.Raw(`SELECT scenes.id, scenes.title, scenes.studio, scenes.site, scenes.cover_url, substr(scenes.release_date_text,1,10) AS release_date
 FROM scenes JOIN kvs ON kvs.key = ? || scenes.studio
 WHERE scenes.deleted_at IS NULL AND scenes.site != 'CustomVR' AND COALESCE(scenes.is_hidden,0) = 0
 AND date(substr(scenes.release_date_text,1,10)) <= date('now')
 ORDER BY date(substr(scenes.release_date_text,1,10)) DESC, scenes.id DESC LIMIT 8`, favouriteStudioPrefix).Scan(&result.Releases).Error
	if err != nil {
		return result, err
	}

	// Use the same saved actor favourites as the Actors page. EXISTS keeps a
	// scene with multiple favourite cast members from appearing more than once.
	if err = db.Model(&models.Actor{}).Where("favourite = ?", true).Count(&result.FavouriteActressCount).Error; err != nil {
		return result, err
	}
	err = db.Raw(`SELECT scenes.id, scenes.title, scenes.studio, scenes.site, scenes.cover_url, substr(scenes.release_date_text,1,10) AS release_date
 FROM scenes WHERE scenes.deleted_at IS NULL AND scenes.site != 'CustomVR' AND COALESCE(scenes.is_hidden,0) = 0
 AND date(substr(scenes.release_date_text,1,10)) <= date('now')
 AND EXISTS (SELECT 1 FROM scene_cast JOIN actors ON actors.id = scene_cast.actor_id WHERE scene_cast.scene_id = scenes.id AND actors.favourite = 1)
 ORDER BY date(substr(scenes.release_date_text,1,10)) DESC, scenes.id DESC LIMIT 8`).Scan(&result.ActressReleases).Error
	if err != nil {
		return result, err
	}
	err = db.Raw(playbackHistorySQL + `
 SELECT actors.id, actors.name, actors.image_url, COUNT(DISTINCT scenes.id) AS scenes
 FROM actors JOIN scene_cast ON scene_cast.actor_id = actors.id
 JOIN scenes ON scenes.id = scene_cast.scene_id
 JOIN (SELECT DISTINCT scene_id FROM playback_intervals UNION SELECT id AS scene_id FROM scenes WHERE is_watched = 1 AND site != 'CustomVR' AND deleted_at IS NULL) watched ON watched.scene_id = scenes.id
 WHERE scenes.deleted_at IS NULL AND scenes.site != 'CustomVR' AND lower(trim(actors.gender)) IN ('female','woman','f')
 GROUP BY actors.id, actors.name, actors.image_url ORDER BY scenes DESC, lower(actors.name) ASC, actors.id ASC LIMIT 3`).Scan(&result.Actresses).Error
	return result, err
}
