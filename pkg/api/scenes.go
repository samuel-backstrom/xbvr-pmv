package api

import (
	"encoding/json"
	"fmt"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/blevesearch/bleve/v2"
	"github.com/blevesearch/bleve/v2/document"
	index "github.com/blevesearch/bleve_index_api"
	restfulspec "github.com/emicklei/go-restful-openapi/v2"
	"github.com/emicklei/go-restful/v3"
	"github.com/go-test/deep"
	"github.com/jinzhu/gorm"
	"github.com/mozillazg/go-slugify"
	"github.com/sirupsen/logrus"

	"github.com/xbapps/xbvr/pkg/common"
	"github.com/xbapps/xbvr/pkg/config"
	"github.com/xbapps/xbvr/pkg/models"
	"github.com/xbapps/xbvr/pkg/scrape"
	"github.com/xbapps/xbvr/pkg/tasks"
)

type RequestToggleList struct {
	SceneID string `json:"scene_id"`
	List    string `json:"list"`
	Watched *bool  `json:"watched,omitempty"`
}

type RequestSceneCuepoint struct {
	Track     *uint   `json:"track,omitempty"`
	Name      string  `json:"name"`
	TimeStart float64 `json:"time_start"`
	TimeEnd   float64 `json:"time_end"`
	Rating    float64 `json:"rating"`
}

type RequestSetSceneRating struct {
	Rating float64 `json:"rating"`
}

type RequestSelectScript struct {
	FileID uint `json:"file_id"`
}

type RequestCustomScene struct {
	SceneTitle  string `json:"title"`
	SceneID     string `json:"id"`
	Filename    string `json:"filename"`
	PMVHavenURL string `json:"pmvhaven_url"`
}

type RequestDeleteScene struct {
	SceneID uint `json:"scene_id"`
}

type RequestHandyTransfer struct {
	FileID      uint `json:"file_id"`
	StartTimeMs int  `json:"start_time_ms"`
	Play        bool `json:"play"`
}

type ResponseHandyTransfer struct {
	SceneID     uint   `json:"scene_id"`
	FileID      uint   `json:"file_id"`
	ScriptName  string `json:"script_name"`
	UploadedURL string `json:"uploaded_url"`
	Played      bool   `json:"played"`
}

type RequestEditSceneDetails struct {
	Title        string   `json:"title"`
	Synopsis     string   `json:"synopsis"`
	Studio       string   `json:"studio"`
	Site         string   `json:"site"`
	SceneURL     string   `json:"scene_url"`
	PMVHavenURL  string   `json:"pmvhaven_url"`
	ReleaseDate  string   `json:"release_date_text"`
	Cast         []string `json:"castArray"`
	Tags         []string `json:"tagsArray"`
	FilenamesArr string   `json:"filenames_arr"`
	Images       string   `json:"images"`
	CoverURL     string   `json:"cover_url"`
	IsMultipart  bool     `json:"is_multipart"`
	IsWatched    *bool    `json:"is_watched"`
	Duration     string   `json:"duration"`
	UserNotes    string   `json:"user_notes"`
	PrivateTags  string   `json:"private_tags"`
}

type RequestQueueReorder struct {
	SceneIDs []uint `json:"scene_ids"`
}

type ResponseGetScenes struct {
	Results int            `json:"results"`
	Scenes  []models.Scene `json:"scenes"`
}

type editableSceneImage struct {
	URL         string `json:"url"`
	Type        string `json:"type,omitempty"`
	Orientation string `json:"orientation,omitempty"`
}

type ResponseGetFilters struct {
	Cast          []string        `json:"cast"`
	Tags          []string        `json:"tags"`
	Sites         []string        `json:"sites"`
	Studios       []string        `json:"studios"`
	ReleaseMonths []string        `json:"release_month"`
	Volumes       []models.Volume `json:"volumes"`
	Attributes    []string        `json:"attributes"`
	Cuepoints     []string        `json:"cuepoints"`
}

type ResponseSceneSearchValue struct {
	FieldName  string `json:"fieldName"`
	FieldValue string `json:"fieldValue"`
}
type ResponseGetAlternateSources struct {
	Url            string `json:"url"`
	Icon           string `json:"site_icon"`
	ExternalSource string `json:"external_source"`
	ExternalId     string `json:"external_id"`
	ExternalData   string `json:"external_data"`
}

type SceneResource struct{}

func publishSceneChanged(scene models.Scene, reason string) {
	_ = common.PublishWS("state.change.scenes", map[string]interface{}{
		"id":       scene.ID,
		"scene_id": scene.SceneID,
		"reason":   reason,
	})
}

func (i SceneResource) WebService() *restful.WebService {
	tags := []string{"Scene"}

	ws := new(restful.WebService)

	ws.Path("/api/scene").
		Consumes(restful.MIME_JSON).
		Produces(restful.MIME_JSON)

	ws.Route(ws.GET("/filters").To(i.getFilters).
		Metadata(restfulspec.KeyOpenAPITags, tags).
		Writes(ResponseGetFilters{}))

	ws.Route(ws.POST("/list").To(i.getScenes).
		Param(ws.PathParameter("file-id", "File ID").DataType("int")).
		Metadata(restfulspec.KeyOpenAPITags, tags).
		Writes(ResponseGetScenes{}))

	ws.Route(ws.GET("/search").To(i.searchSceneIndex).
		Metadata(restfulspec.KeyOpenAPITags, tags).
		Writes(ResponseGetScenes{}))

	ws.Route(ws.GET("/searchfields").To(i.getSearchFields).
		Metadata(restfulspec.KeyOpenAPITags, tags).
		Writes(ResponseGetScenes{}))

	ws.Route(ws.POST("/create").To(i.createCustomScene).
		Metadata(restfulspec.KeyOpenAPITags, tags))

	ws.Route(ws.POST("/delete").To(i.deleteScene).
		Metadata(restfulspec.KeyOpenAPITags, tags))

	ws.Route(ws.POST("/{scene-id}/cuepoint").To(i.addSceneCuepoint).
		Metadata(restfulspec.KeyOpenAPITags, tags).
		Writes(models.Scene{}))
	ws.Route(ws.POST("/queue/reorder").To(i.reorderQueue).
		Metadata(restfulspec.KeyOpenAPITags, tags))

	ws.Route(ws.POST("/{scene-id}/handy/transfer").To(i.transferHandyScript).
		Metadata(restfulspec.KeyOpenAPITags, tags).
		Writes(ResponseHandyTransfer{}))

	ws.Route(ws.DELETE("/{scene-id}/cuepoint/{cuepoint-id}").To(i.deleteSceneCuepoint).
		Metadata(restfulspec.KeyOpenAPITags, tags).
		Writes(models.Scene{}))

	ws.Route(ws.POST("/rate/{scene-id}").To(i.rateScene).
		Metadata(restfulspec.KeyOpenAPITags, tags).
		Writes(models.Scene{}))

	ws.Route(ws.POST("/selectscript/{scene-id}").To(i.selectScript).
		Metadata(restfulspec.KeyOpenAPITags, tags).
		Writes(models.Scene{}))

	ws.Route(ws.POST("/edit/{scene-id}").To(i.editScene).
		Metadata(restfulspec.KeyOpenAPITags, tags).
		Writes(models.Scene{}))

	ws.Route(ws.POST("/{scene-id}/reset-progress").To(i.resetSceneProgress).
		Metadata(restfulspec.KeyOpenAPITags, tags).
		Writes(models.Scene{}))

	ws.Route(ws.POST("/toggle").To(i.toggleList).
		Metadata(restfulspec.KeyOpenAPITags, tags).
		Writes(ResponseGetScenes{}))

	ws.Route(ws.GET("/{scene-id}").To(i.getScene).
		Metadata(restfulspec.KeyOpenAPITags, tags).
		Writes(models.Scene{}))

	ws.Route(ws.GET("/alternate_source/{scene-id}").To(i.getSceneAlternateSources).
		Metadata(restfulspec.KeyOpenAPITags, tags).
		Writes(ResponseGetAlternateSources{}))

	return ws
}

func (i SceneResource) createCustomScene(req *restful.Request, resp *restful.Response) {
	db, _ := models.GetDB()
	defer db.Close()

	// Get request data
	var r RequestCustomScene
	err := req.ReadEntity(&r)
	if err != nil {
		log.Error(err)
		return
	}

	// Get scene id
	currentTime := time.Now()
	if r.SceneID == "" {
		log.Info("SceneID missing from request!")
		r.SceneID = "Custom-" + currentTime.Format("2006010215040506")
	}
	r.SceneID = slugify.Slugify(r.SceneID)

	// Construct custom scene
	var scene models.ScrapedScene
	scene.SceneID = r.SceneID
	scene.SceneType = "VR"
	scene.Title = r.SceneTitle
	scene.Studio = "Custom"
	scene.Site = "CustomVR"
	scene.HomepageURL = "http://localhost/" + scene.SceneID
	scene.Released = currentTime.Format("2006-01-02")
	if r.Filename != "" {
		scene.Filenames = append(scene.Filenames, r.Filename)
	}

	if pmvURL := strings.TrimSpace(r.PMVHavenURL); pmvURL != "" {
		scene.HomepageURL = pmvURL
		enriched, enrichErr := scrape.EnrichPMVHavenCandidateThumbnail(scrape.PMVHavenCandidate{SceneURL: pmvURL})
		if enrichErr != nil {
			log.Warnf("Unable to enrich PMVHaven metadata for custom scene %q: %v", scene.SceneID, enrichErr)
		} else {
			if enriched.SceneURL != "" {
				scene.HomepageURL = enriched.SceneURL
			}
			if strings.TrimSpace(enriched.ThumbnailURL) != "" {
				scene.Covers = append(scene.Covers, strings.TrimSpace(enriched.ThumbnailURL))
			}
			if strings.TrimSpace(scene.Title) == "" && strings.TrimSpace(enriched.Title) != "" {
				scene.Title = strings.TrimSpace(enriched.Title)
			}
			if strings.TrimSpace(enriched.Description) != "" {
				scene.Synopsis = strings.TrimSpace(enriched.Description)
			}
		}
	}

	if len(scene.Covers) == 0 {
		scene.Covers = append(scene.Covers, "http://localhost/dont_cause_errors")
	}

	log.Infof("Creating custom scene: \"%v\" \"%v\"", scene.SceneID, scene.Title)

	// Create custom scene
	models.SceneCreateUpdateFromExternal(db, scene)

	// Return resulting scene
	var resultingScene models.Scene
	err = resultingScene.GetIfExist(scene.SceneID)
	if err != nil {
		log.Error(err)
		return
	}

	// Update search index with new scene
	scenes := []models.Scene{resultingScene}
	tasks.IndexScenes(&scenes)

	resp.WriteHeaderAndEntity(http.StatusOK, resultingScene)
}

func (i SceneResource) deleteScene(req *restful.Request, resp *restful.Response) {
	db, _ := models.GetDB()
	defer db.Close()

	var r RequestDeleteScene
	err := req.ReadEntity(&r)
	if err != nil {
		log.Error(err)
		return
	}

	var scene models.Scene
	err = db.First(&scene, r.SceneID).Error
	if err != nil {
		log.Error(err)
		return
	}

	files, _ := scene.GetFiles()
	for _, file := range files {
		file.SceneID = 0
		file.Save()
	}
	db.Delete(&scene)
	resp.WriteHeaderAndEntity(http.StatusOK, scene)
}

func (i SceneResource) getFilters(req *restful.Request, resp *restful.Response) {
	db, _ := models.GetDB()
	defer db.Close()

	// Get all accessible scenes
	var scenes []models.Scene
	tx := db.
		Model(&scenes).
		Preload("Cast").
		Preload("Tags").
		Preload("Files")

	if req.QueryParameter("is_available") != "" {
		q_is_available, err := strconv.ParseBool(req.QueryParameter("is_available"))
		if err == nil {
			tx = tx.Where("is_available = ?", q_is_available)
		}
	}

	if req.QueryParameter("is_accessible") != "" {
		q_is_accessible, err := strconv.ParseBool(req.QueryParameter("is_accessible"))
		if err == nil {
			tx = tx.Where("is_accessible = ?", q_is_accessible)
		}
	}

	// Available sites
	tx.Group("site").Find(&scenes)
	var outSites []string
	for i := range scenes {
		if scenes[i].Site != "" {
			outSites = append(outSites, scenes[i].Site)
		}
	}

	// Available studios
	tx.Group("studio").Find(&scenes)
	var outStudios []string
	for i := range scenes {
		if scenes[i].Studio != "" {
			outStudios = append(outStudios, scenes[i].Studio)
		}
	}

	// Available tags
	tx.Joins("left join scene_tags on scene_tags.scene_id=scenes.id").
		Joins("left join tags on tags.id=scene_tags.tag_id").
		Group("tags.name").Select("tags.name as release_date_text").Find(&scenes)

	var outTags []string
	for i := range scenes {
		if scenes[i].ReleaseDateText != "" {
			outTags = append(outTags, scenes[i].ReleaseDateText)
		}
	}

	// Available actors
	tx.Joins("left join scene_cast on scene_cast.scene_id=scenes.id").
		Joins("left join actors on actors.id=scene_cast.actor_id").
		Group("actors.name").Select("actors.name as release_date_text").Find(&scenes)

	var outCast []string
	for i := range scenes {
		if scenes[i].ReleaseDateText != "" {
			outCast = append(outCast, scenes[i].ReleaseDateText)
		}
	}

	// Available release dates (YYYY-MM)
	switch db.Dialect().GetName() {
	case "mysql":
		tx.Select("DATE_FORMAT(release_date, '%Y-%m') as release_date_text").
			Group("DATE_FORMAT(release_date, '%Y-%m')").Find(&scenes)
	case "sqlite3":
		tx.Select("strftime('%Y-%m', release_date) as release_date_text").
			Group("strftime('%Y-%m', release_date)").Find(&scenes)
	}
	var outRelease []string
	for i := range scenes {
		outRelease = append(outRelease, scenes[i].ReleaseDateText)
	}

	// Volumes
	var outVolumes []models.Volume
	db.Model(&models.Volume{}).Find(&outVolumes)

	// supported attributes
	var outAttributes []string
	outAttributes = append(outAttributes, "Multiple Video Files")
	outAttributes = append(outAttributes, "Single Video File")
	outAttributes = append(outAttributes, "Multiple Script Files")
	outAttributes = append(outAttributes, "Single Script File")
	outAttributes = append(outAttributes, "Has Hsp File")
	outAttributes = append(outAttributes, "Has Subtitles File")
	outAttributes = append(outAttributes, "Is Favourite")
	outAttributes = append(outAttributes, "Is Scripted")
	outAttributes = append(outAttributes, "Is Passthrough")
	outAttributes = append(outAttributes, "Is Alpha Passthrough")
	outAttributes = append(outAttributes, "In Watchlist")
	outAttributes = append(outAttributes, "In Wishlist")
	outAttributes = append(outAttributes, "Has Rating")
	outAttributes = append(outAttributes, "Has Cuepoints")
	outAttributes = append(outAttributes, "Has Simple Cuepoints")
	outAttributes = append(outAttributes, "Has HSP Cuepoints")
	outAttributes = append(outAttributes, "In Trailer List")
	outAttributes = append(outAttributes, "Has Preview")
	outAttributes = append(outAttributes, "Has Subscription")
	outAttributes = append(outAttributes, "Rating 0")
	outAttributes = append(outAttributes, "Rating .5")
	outAttributes = append(outAttributes, "Rating 1")
	outAttributes = append(outAttributes, "Rating 1.5")
	outAttributes = append(outAttributes, "Rating 2")
	outAttributes = append(outAttributes, "Rating 2.5")
	outAttributes = append(outAttributes, "Rating 3")
	outAttributes = append(outAttributes, "Rating 3.5")
	outAttributes = append(outAttributes, "Rating 4")
	outAttributes = append(outAttributes, "Rating 4.5")
	outAttributes = append(outAttributes, "Rating 5")
	outAttributes = append(outAttributes, "Cast 1")
	outAttributes = append(outAttributes, "Cast 2")
	outAttributes = append(outAttributes, "Cast 3")
	outAttributes = append(outAttributes, "Cast 4")
	outAttributes = append(outAttributes, "Cast 5")
	outAttributes = append(outAttributes, "Cast 6+")
	outAttributes = append(outAttributes, "No Actor/Cast")
	outAttributes = append(outAttributes, "Flat video")
	outAttributes = append(outAttributes, "FOV: 180°")
	outAttributes = append(outAttributes, "FOV: 190°")
	outAttributes = append(outAttributes, "FOV: 200°")
	outAttributes = append(outAttributes, "FOV: 220°")
	outAttributes = append(outAttributes, "FOV: 360°")
	outAttributes = append(outAttributes, "Projection Perspective")
	outAttributes = append(outAttributes, "Projection Equirectangular")
	outAttributes = append(outAttributes, "Projection Equirectangular360")
	outAttributes = append(outAttributes, "Projection Fisheye")
	outAttributes = append(outAttributes, "Mono")
	outAttributes = append(outAttributes, "Top/Bottom")
	outAttributes = append(outAttributes, "Side by Side")
	outAttributes = append(outAttributes, "MKX200")
	outAttributes = append(outAttributes, "MKX220")
	outAttributes = append(outAttributes, "VRCA220")
	outAttributes = append(outAttributes, "Has No Cup Size")
	outAttributes = append(outAttributes, "Has AA Cup Size")
	outAttributes = append(outAttributes, "Has A Cup Size")
	outAttributes = append(outAttributes, "Has B Cup Size")
	outAttributes = append(outAttributes, "POVR Scraper")
	outAttributes = append(outAttributes, "SLR Scraper")
	outAttributes = append(outAttributes, "Has Image")
	outAttributes = append(outAttributes, "VRPHub Scraper")
	outAttributes = append(outAttributes, "VRPorn Scraper")
	outAttributes = append(outAttributes, "RealVR Scraper")
	outAttributes = append(outAttributes, "Stashdb Linked")
	outAttributes = append(outAttributes, "Has Script Download")
	outAttributes = append(outAttributes, "Has AI Generated Script")
	outAttributes = append(outAttributes, "Has Human Generated Script")
	outAttributes = append(outAttributes, "Has Favourite Actor")
	outAttributes = append(outAttributes, "Has Actor in Watchlist")
	outAttributes = append(outAttributes, "Available from Alternate Sites")
	outAttributes = append(outAttributes, "Available from POVR")
	outAttributes = append(outAttributes, "Available from VRPorn")
	outAttributes = append(outAttributes, "Available from RealVR")
	outAttributes = append(outAttributes, "Available from SLR")
	outAttributes = append(outAttributes, "Multiple Scenes Available at an Alternate Site")
	type Results struct {
		Result string
	}
	var results []Results
	// resolutions
	switch db.Dialect().GetName() {
	case "mysql":
		db.Table("files").Select("distinct case when  video_projection = '360_tb' then (video_width+499)*2 div 1000 else (video_width+499) div 1000 end as result").
			Where("`type`='video'").
			Order("case when  video_projection = '360_tb' then (video_width+499)*2 div 1000 else (video_width+499) div 1000 end").
			Find(&results)

	case "sqlite3":
		db.Table("files").Select("distinct case when video_projection = '360_tb' then (video_width+499)*2 / 1000 else (video_width+499) / 1000 end as result").
			Where("`type`='video'").
			Order("case when video_projection = '360_tb' then (video_width+499)*2 / 1000 else (video_width+499) / 1000 end").
			Find(&results)
	}

	for _, r := range results {
		outAttributes = append(outAttributes, "Resolution "+r.Result+"K")
	}

	// frame rates
	db.Table("files").Select("distinct video_avg_frame_rate_val as result").
		Where("`type`='video'").
		Order("video_avg_frame_rate_val").
		Find(&results)
	for _, r := range results {
		outAttributes = append(outAttributes, "Frame Rate "+r.Result+" fps")
	}

	// codec
	db.Table("files").Select("distinct video_codec_name as result").
		Where("`type`='video'").
		Order("video_codec_name").
		Find(&results)
	for _, r := range results {
		outAttributes = append(outAttributes, "Codec "+r.Result)
	}

	// cuepoints
	var outCuepoints []string
	db.Table("scene_cuepoints").Select("distinct name as result").
		Order("name").
		Find(&results)
	for _, r := range results {
		outCuepoints = append(outCuepoints, r.Result)
	}

	resp.WriteHeaderAndEntity(http.StatusOK, ResponseGetFilters{
		Tags:          outTags,
		Cast:          outCast,
		Sites:         outSites,
		Studios:       outStudios,
		ReleaseMonths: outRelease,
		Volumes:       outVolumes,
		Attributes:    outAttributes,
		Cuepoints:     outCuepoints,
	})
}

func (i SceneResource) getScene(req *restful.Request, resp *restful.Response) {
	var scene models.Scene
	db, _ := models.GetDB()

	if strings.Contains(req.PathParameter("scene-id"), "-") {
		scene.GetIfExist(req.PathParameter("scene-id"))
	} else {
		id, err := strconv.Atoi(req.PathParameter("scene-id"))
		if err != nil {
			log.Error(err)
			return
		}
		_ = scene.GetIfExistByPK(uint(id))
	}
	db.Close()
	scene.UpdateInProgress()

	resp.WriteHeaderAndEntity(http.StatusOK, scene)
}

// resetSceneProgress removes all recorded playback for a scene and returns its
// refreshed state. This makes the scene eligible to be watched from the start.
func (i SceneResource) resetSceneProgress(req *restful.Request, resp *restful.Response) {
	sceneID, err := strconv.Atoi(req.PathParameter("scene-id"))
	if err != nil || sceneID <= 0 {
		resp.WriteHeader(http.StatusBadRequest)
		return
	}

	db, err := models.GetDB()
	if err != nil {
		APIError(req, resp, http.StatusInternalServerError, err)
		return
	}
	defer db.Close()

	tx := db.Begin()
	if tx.Error != nil {
		APIError(req, resp, http.StatusInternalServerError, tx.Error)
		return
	}
	if err := tx.Where("scene_id = ?", sceneID).Delete(&models.History{}).Error; err != nil {
		tx.Rollback()
		APIError(req, resp, http.StatusInternalServerError, err)
		return
	}
	if err := tx.Model(&models.Scene{}).Where("id = ?", sceneID).Updates(map[string]interface{}{
		"is_watched":       false,
		"last_opened":      time.Time{},
		"total_watch_time": 0,
	}).Error; err != nil {
		tx.Rollback()
		APIError(req, resp, http.StatusInternalServerError, err)
		return
	}
	if err := tx.Commit().Error; err != nil {
		APIError(req, resp, http.StatusInternalServerError, err)
		return
	}

	var scene models.Scene
	if err := scene.GetIfExistByPK(uint(sceneID)); err != nil {
		APIError(req, resp, http.StatusNotFound, err)
		return
	}
	scene.UpdateInProgress()
	publishSceneChanged(scene, "progress-reset")
	resp.WriteHeaderAndEntity(http.StatusOK, scene)
}

func (i SceneResource) transferHandyScript(req *restful.Request, resp *restful.Response) {
	sceneID, err := strconv.Atoi(req.PathParameter("scene-id"))
	if err != nil {
		resp.WriteHeader(http.StatusBadRequest)
		return
	}

	var r RequestHandyTransfer
	if err := req.ReadEntity(&r); err != nil {
		log.WithError(err).Warn("failed to read Handy transfer request")
		resp.WriteHeader(http.StatusBadRequest)
		return
	}

	if r.FileID == 0 {
		resp.WriteHeader(http.StatusBadRequest)
		return
	}

	db, _ := models.GetDB()
	defer db.Close()

	var scene models.Scene
	if err := db.First(&scene, uint(sceneID)).Error; err != nil {
		log.WithError(err).Warn("failed to load scene for Handy transfer")
		resp.WriteHeader(http.StatusNotFound)
		return
	}

	var scriptFile models.File
	if err := db.Preload("Volume").First(&scriptFile, r.FileID).Error; err != nil {
		log.WithError(err).Warn("failed to load script file for Handy transfer")
		resp.WriteHeader(http.StatusNotFound)
		return
	}
	if scriptFile.SceneID != scene.ID || scriptFile.Type != "script" {
		resp.WriteHeader(http.StatusBadRequest)
		return
	}

	if !config.Config.Interfaces.Handy.Enabled || config.Config.Interfaces.Handy.ConnectionKey == "" {
		resp.WriteHeader(http.StatusBadRequest)
		return
	}

	if connected, err := handyConnected(config.Config.Interfaces.Handy.ConnectionKey); err != nil {
		log.WithError(err).Warn("Handy connected check failed before manual transfer")
		resp.WriteHeader(http.StatusBadGateway)
		return
	} else if !connected {
		resp.WriteHeader(http.StatusConflict)
		return
	}

	scriptData, err := readHandyFileData(scriptFile)
	if err != nil {
		log.WithError(err).Warn("failed to read script for Handy transfer")
		resp.WriteHeader(http.StatusBadGateway)
		return
	}

	if err := handySetOffset(config.Config.Interfaces.Handy.ConnectionKey, config.Config.Interfaces.Handy.LatencyMs); err != nil {
		log.WithError(err).Warn("failed to set Handy offset before transfer")
	}

	uploadedURL, err := uploadHandyScriptData(scriptData, scriptFile.Filename)
	if err != nil {
		log.WithError(err).Warn("failed to upload script to Handy script API")
		resp.WriteHeader(http.StatusBadGateway)
		return
	}

	if err := handySetupScript(config.Config.Interfaces.Handy.ConnectionKey, uploadedURL); err != nil {
		log.WithError(err).Warn("failed to setup Handy script")
		resp.WriteHeader(http.StatusBadGateway)
		return
	}

	played := false
	if r.Play {
		if err := handyPlayScript(config.Config.Interfaces.Handy.ConnectionKey, r.StartTimeMs); err != nil {
			log.WithError(err).Warn("failed to start Handy playback after script transfer")
		} else {
			played = true
		}
	}

	log.WithFields(logrus.Fields{
		"scene_id":    scene.ID,
		"file_id":     scriptFile.ID,
		"played":      played,
		"script_name": scriptFile.Filename,
	}).Info("Transferred script to Handy")

	resp.WriteHeaderAndEntity(http.StatusOK, ResponseHandyTransfer{
		SceneID:     scene.ID,
		FileID:      scriptFile.ID,
		ScriptName:  scriptFile.Filename,
		UploadedURL: uploadedURL,
		Played:      played,
	})
}

func (i SceneResource) getScenes(req *restful.Request, resp *restful.Response) {
	var r models.RequestSceneList
	err := req.ReadEntity(&r)
	if err != nil {
		log.Error(err)
		return
	}

	out := models.QueryScenes(r, true)
	resp.WriteHeaderAndEntity(http.StatusOK, out)
}

func (i SceneResource) toggleList(req *restful.Request, resp *restful.Response) {
	var r RequestToggleList
	err := req.ReadEntity(&r)
	if err != nil {
		log.Error(err)
		return
	}

	if r.SceneID == "" && r.List == "" {
		return
	}

	db, _ := models.GetDB()
	defer db.Close()

	var scene models.Scene
	err = scene.GetIfExist(r.SceneID)
	if err != nil {
		log.Error(err)
		return
	}

	if r.List == "trailerlist" {
		scene.Trailerlist = !scene.Trailerlist
	}

	if r.List == "favourite" {
		scene.Favourite = !scene.Favourite
	}

	if r.List == "needs_update" {
		scene.NeedsUpdate = !scene.NeedsUpdate
	}

	if r.List == "is_hidden" {
		scene.IsHidden = !scene.IsHidden
	}

	if r.List == "wishlist" && !scene.IsAvailable {
		scene.Wishlist = !scene.Wishlist
	}

	switch r.List {
	case "watched":
		watched := !scene.IsWatched
		if r.Watched != nil {
			watched = *r.Watched
		}
		if err := models.SetSceneWatched(db, scene.ID, watched); err != nil {
			APIError(req, resp, http.StatusInternalServerError, err)
			return
		}
		if err := scene.GetIfExistByPK(scene.ID); err != nil {
			APIError(req, resp, http.StatusInternalServerError, err)
			return
		}
		scene.UpdateInProgress()
	case "watchlist":
		if err := scene.SetWatchLater(db, !scene.Watchlist); err != nil {
			APIError(req, resp, http.StatusInternalServerError, err)
			return
		}
	default:
		scene.Save()
	}
	publishSceneChanged(scene, "list")
	resp.WriteHeaderAndEntity(http.StatusOK, scene)
}

func (i SceneResource) reorderQueue(req *restful.Request, resp *restful.Response) {
	var r RequestQueueReorder
	if err := req.ReadEntity(&r); err != nil {
		APIError(req, resp, http.StatusBadRequest, err)
		return
	}

	db, err := models.GetDB()
	if err != nil {
		APIError(req, resp, http.StatusInternalServerError, err)
		return
	}
	defer db.Close()

	tx := db.Begin()
	for position, id := range r.SceneIDs {
		if err := tx.Model(&models.Scene{}).Where("id = ? AND watchlist = ?", id, true).Update("queue_position", position+1).Error; err != nil {
			tx.Rollback()
			APIError(req, resp, http.StatusInternalServerError, err)
			return
		}
	}
	if err := tx.Commit().Error; err != nil {
		APIError(req, resp, http.StatusInternalServerError, err)
		return
	}
	resp.WriteHeader(http.StatusNoContent)
}

func (i SceneResource) getSearchFields(req *restful.Request, resp *restful.Response) {
	q := req.QueryParameter("q")
	var results []ResponseSceneSearchValue

	db, _ := models.GetDB()
	defer db.Close()

	if models.CheckLock("index") {
		results = append(results, ResponseSceneSearchValue{"Error", "Search indexes locked - reindex in progress"})
		resp.WriteHeaderAndEntity(http.StatusOK, results)
		return
	}

	idx, err := tasks.NewIndex("scenes")
	if err != nil {
		results = append(results, ResponseSceneSearchValue{"Error opening indexs", err.Error()})
		resp.WriteHeaderAndEntity(http.StatusOK, results)
		return
	}
	defer idx.Bleve.Close()

	var scene models.Scene
	db.Where("id = ?", q).First(&scene)

	doc, err := idx.Bleve.Document(scene.SceneID)
	if err != nil {
		log.Infof("Scene not found %v", scene.SceneID)
	}

	if doc == nil {
		log.Infof("No search details found %v ", scene.SceneID)
	} else {
		fieldValue := ""
		doc.VisitFields(func(field index.Field) {
			switch ft := field.(type) {
			case *document.DateTimeField:
				dt, _, _ := ft.DateTime()
				fieldValue = dt.Format("2006-01-02 15:04:05")
			case *document.TextField:
				fieldValue = ft.Text()
			case *document.NumericField:
				num, _ := ft.Number()
				fieldValue = strconv.FormatFloat(num, 'f', -1, 64)
			default:
				fieldValue = "Unknown format"
			}
			results = append(results, ResponseSceneSearchValue{
				FieldName:  field.Name(),
				FieldValue: fieldValue,
			})
		})
	}
	resp.WriteHeaderAndEntity(http.StatusOK, results)
}

func (i SceneResource) searchSceneIndex(req *restful.Request, resp *restful.Response) {
	q := req.QueryParameter("q")

	db, _ := models.GetDB()
	defer db.Close()
	var scenes []models.Scene
	seenSceneIDs := map[uint]struct{}{}

	addScene := func(scene models.Scene) {
		if scene.ID == 0 {
			return
		}
		if _, ok := seenSceneIDs[scene.ID]; ok {
			return
		}
		seenSceneIDs[scene.ID] = struct{}{}
		scenes = append(scenes, scene)
	}

	if strings.HasPrefix(q, "http") {
		// if searching for a link, see if it is in the external ref table for scene alternate source
		var scene models.Scene
		splits := strings.Split(q, "?")
		q = splits[0]

		// see if the url matches a scrapped scene
		scene.GetIfExistURL(q)
		if scene.ID != 0 {
			addScene(scene)
		}
	}

	// if searching for a path/filename
	lastslash := strings.LastIndex(q, "\\")
	path := ""
	filename := q
	if lastslash > -1 {
		path = strings.ReplaceAll(q[:lastslash], "\\", "_") // change backslash to _, backslash doesn't seem to work with SQL Like, replace with _ (single character)
		filename = q[lastslash+1:]
	}

	var fileScenes []models.File
	if path != "" {
		db.Where("path like ? and filename like ? and scene_id > 0", "%"+path+"%", "%"+filename+"%").Find(&fileScenes)
	} else {
		db.Where("filename like ? and scene_id > 0", "%"+filename+"%").Find(&fileScenes)
	}

	for _, file := range fileScenes {
		var scene models.Scene
		scene.GetIfExistByPK(file.SceneID)
		if scene.ID != 0 {
			addScene(scene)
		}
	}

	// search bleve search indexes
	idx, err := tasks.NewIndex("scenes")
	if err != nil {
		log.Error(err)
		return
	}
	if strings.HasPrefix(q, "http") {
		// if searching for a link, see if it is in the external ref table for scene alternate source
		var extref models.ExternalReference
		var scene models.Scene
		splits := strings.Split(q, "?")
		q = splits[0]

		// see if the url matches a scrapped scene
		scene.GetIfExistURL(q)
		if scene.ID != 0 {
			addScene(scene)
		} else {
			db.Preload("XbvrLinks").Where("(external_source like 'alternate scene %' or external_source = 'stashdb scene') and external_url = ?", q).First(&extref)
			for _, link := range extref.XbvrLinks {
				if link.InternalTable == "scenes" {
					scene.GetIfExistByPK(link.InternalDbId)
					addScene(scene)
				}
			}
		}
	}

	defer idx.Bleve.Close()
	query := bleve.NewQueryStringQuery(q)

	searchRequest := bleve.NewSearchRequest(query)
	searchRequest.Fields = []string{"Id", "title", "cast", "site", "description"}
	searchRequest.IncludeLocations = true
	searchRequest.From = 0
	searchRequest.Size = 25
	searchRequest.SortBy([]string{"-_score"})

	searchResults, err := idx.Bleve.Search(searchRequest)
	if err != nil {
		log.Error(err)
		return
	}

	for _, v := range searchResults.Hits {
		var scene models.Scene
		err := scene.GetIfExist(v.ID)
		if err != nil {
			continue
		}

		scene.Score = v.Score
		addScene(scene)
	}

	resp.WriteHeaderAndEntity(http.StatusOK, ResponseGetScenes{Results: len(scenes), Scenes: scenes})
}

func (i SceneResource) addSceneCuepoint(req *restful.Request, resp *restful.Response) {
	sceneId, err := strconv.Atoi(req.PathParameter("scene-id"))
	if err != nil {
		log.Error(err)
		return
	}

	var r RequestSceneCuepoint
	err = req.ReadEntity(&r)
	if err != nil {
		log.Error(err)
		return
	}

	var scene models.Scene
	db, _ := models.GetDB()
	err = scene.GetIfExistByPK(uint(sceneId))
	if err == nil {
		t := models.SceneCuepoint{
			SceneID:   scene.ID,
			TimeStart: r.TimeStart,
			TimeEnd:   r.TimeEnd,
			Name:      r.Name,
			Track:     r.Track,
			Rating:    r.Rating,
		}
		t.Save()

		scene.GetIfExistByPK(uint(sceneId))
	}
	db.Close()

	resp.WriteHeaderAndEntity(http.StatusOK, scene)
}

func (i SceneResource) deleteSceneCuepoint(req *restful.Request, resp *restful.Response) {
	sceneId, err := strconv.Atoi(req.PathParameter("scene-id"))
	if err != nil {
		log.Error(err)
		return
	}

	cuepointId, err := strconv.Atoi(req.PathParameter("cuepoint-id"))
	if err != nil {
		log.Error(err)
		return
	}

	db, _ := models.GetDB()

	cuepoint := models.SceneCuepoint{}
	err = db.First(&cuepoint, cuepointId).Error

	if err == gorm.ErrRecordNotFound {
		resp.WriteHeader(http.StatusNotFound)
		return
	}

	db.Where("id = ? AND scene_id = ?", cuepointId, sceneId).Delete(models.SceneCuepoint{})
	db.Delete(&cuepoint)

	var scene models.Scene
	_ = scene.GetIfExistByPK(uint(sceneId))
	defer db.Close()

	resp.WriteHeaderAndEntity(http.StatusOK, scene)
}

func (i SceneResource) rateScene(req *restful.Request, resp *restful.Response) {
	sceneId, err := strconv.Atoi(req.PathParameter("scene-id"))
	if err != nil {
		log.Error(err)
		return
	}

	var r RequestSetSceneRating
	err = req.ReadEntity(&r)
	if err != nil {
		log.Error(err)
		return
	}

	var scene models.Scene
	db, _ := models.GetDB()
	err = scene.GetIfExistByPK(uint(sceneId))
	if err == nil {
		scene.StarRating = r.Rating
		scene.Save()
		publishSceneChanged(scene, "rating")
	}
	db.Close()

	resp.WriteHeaderAndEntity(http.StatusOK, scene)
}

func (i SceneResource) selectScript(req *restful.Request, resp *restful.Response) {
	sceneId, err := strconv.Atoi(req.PathParameter("scene-id"))
	if err != nil || sceneId <= 0 {
		resp.WriteHeader(http.StatusBadRequest)
		return
	}

	var r RequestSelectScript
	if err := req.ReadEntity(&r); err != nil || r.FileID == 0 {
		resp.WriteHeader(http.StatusBadRequest)
		return
	}

	var scene models.Scene
	db, _ := models.GetDB()
	defer db.Close()
	if err := scene.GetIfExistByPK(uint(sceneId)); err != nil {
		resp.WriteHeader(http.StatusNotFound)
		return
	}
	if err := models.SelectSceneScript(db, scene.ID, r.FileID); err != nil {
		if gorm.IsRecordNotFoundError(err) {
			resp.WriteHeader(http.StatusNotFound)
		} else {
			APIError(req, resp, http.StatusInternalServerError, err)
		}
		return
	}
	if err := scene.GetIfExistByPK(uint(sceneId)); err != nil {
		APIError(req, resp, http.StatusInternalServerError, err)
		return
	}

	scene.UpdateInProgress()
	publishSceneChanged(scene, "script-selection")
	resp.WriteHeaderAndEntity(http.StatusOK, scene)
}

func (i SceneResource) editScene(req *restful.Request, resp *restful.Response) {
	sceneId, err := strconv.Atoi(req.PathParameter("scene-id"))
	if err != nil {
		log.Error(err)
		return
	}

	var r RequestEditSceneDetails
	err = req.ReadEntity(&r)
	if err != nil {
		log.Error(err)
		return
	}
	enrichEditSceneFromPMVHaven(&r)

	var scene models.Scene
	db, _ := models.GetDB()
	defer db.Close()
	err = scene.GetIfExistByPK(uint(sceneId))
	if err == nil {
		if r.IsWatched != nil && scene.IsWatched != *r.IsWatched {
			if err := models.SetSceneWatched(db, scene.ID, *r.IsWatched); err != nil {
				APIError(req, resp, http.StatusInternalServerError, err)
				return
			}
			if err := scene.GetIfExistByPK(scene.ID); err != nil {
				APIError(req, resp, http.StatusInternalServerError, err)
				return
			}
			models.AddAction(scene.SceneID, "edit", "is_watched", strconv.FormatBool(*r.IsWatched))
		}
		if scene.Title != r.Title {
			scene.Title = r.Title
			models.AddAction(scene.SceneID, "edit", "title", r.Title)
		}
		if scene.Synopsis != r.Synopsis {
			scene.Synopsis = r.Synopsis
			models.AddAction(scene.SceneID, "edit", "synopsis", r.Synopsis)
		}
		if scene.Studio != r.Studio {
			scene.Studio = r.Studio
			models.AddAction(scene.SceneID, "edit", "studio", r.Studio)
		}
		if scene.Site != r.Site {
			scene.Site = r.Site
			models.AddAction(scene.SceneID, "edit", "site", r.Site)
		}
		if scene.SceneURL != r.SceneURL {
			scene.SceneURL = r.SceneURL
			models.AddAction(scene.SceneID, "edit", "scene_url", r.SceneURL)
		}
		if scene.ReleaseDateText != r.ReleaseDate {
			scene.ReleaseDateText = r.ReleaseDate
			scene.ReleaseDate, _ = time.Parse("2006-01-02", r.ReleaseDate)
			models.AddAction(scene.SceneID, "edit", "release_date_text", r.ReleaseDate)
		}
		if scene.FilenamesArr != r.FilenamesArr {
			scene.FilenamesArr = r.FilenamesArr
			models.AddAction(scene.SceneID, "edit", "filenames_arr", r.FilenamesArr)
		}
		if scene.Images != r.Images {
			scene.Images = r.Images
			models.AddAction(scene.SceneID, "edit", "images", r.Images)
		}
		if scene.CoverURL != r.CoverURL {
			scene.CoverURL = r.CoverURL
			models.AddAction(scene.SceneID, "edit", "cover_url", r.CoverURL)
		}
		if scene.IsMultipart != r.IsMultipart {
			scene.IsMultipart = r.IsMultipart
			models.AddAction(scene.SceneID, "edit", "is_multipart", strconv.FormatBool(r.IsMultipart))
		}
		if strconv.Itoa(scene.Duration) != r.Duration {
			scene.Duration, _ = strconv.Atoi(r.Duration)
			models.AddAction(scene.SceneID, "edit", "duration", r.Duration)
		}
		if scene.UserNotes != r.UserNotes {
			scene.UserNotes = r.UserNotes
		}
		if scene.PrivateTags != r.PrivateTags {
			scene.PrivateTags = r.PrivateTags
		}
		ProcessTagChanges(&scene, &r.Tags, db)

		newCast := make([]models.Actor, 0)
		for _, v := range r.Cast {
			nc := models.Actor{}
			db.Where(&models.Actor{Name: v}).FirstOrCreate(&nc)
			newCast = append(newCast, nc)
		}

		diffs := deep.Equal(scene.Cast, newCast)
		if len(diffs) > 0 {
			exactDifferences := getCastDifferences(scene.Cast, newCast)
			for _, v := range exactDifferences {
				models.AddAction(scene.SceneID, "edit", "cast", v)
			}

			for _, v := range scene.Cast {
				db.Model(&scene).Association("Cast").Delete(&v)
			}

			for _, v := range newCast {
				db.Model(&scene).Association("Cast").Append(&v)
			}
		}

		scene.Save()
		scene.UpdateInProgress()
		publishSceneChanged(scene, "edit")

		// Update search index with new data
		scenes := []models.Scene{scene}
		tasks.IndexScenes(&scenes)

		resp.WriteHeaderAndEntity(http.StatusOK, scene)
	}
}

func enrichEditSceneFromPMVHaven(r *RequestEditSceneDetails) {
	pmvURL := strings.TrimSpace(r.PMVHavenURL)
	if pmvURL == "" {
		return
	}

	enriched, err := scrape.EnrichPMVHavenCandidateThumbnail(scrape.PMVHavenCandidate{SceneURL: pmvURL})
	if err != nil {
		log.Warnf("Unable to enrich PMVHaven metadata during scene edit for url %q: %v", pmvURL, err)
		return
	}

	if strings.TrimSpace(enriched.SceneURL) != "" {
		r.SceneURL = strings.TrimSpace(enriched.SceneURL)
	} else {
		r.SceneURL = pmvURL
	}
	if strings.TrimSpace(enriched.Title) != "" {
		r.Title = strings.TrimSpace(enriched.Title)
	}
	if strings.TrimSpace(enriched.Description) != "" {
		r.Synopsis = strings.TrimSpace(enriched.Description)
	}

	thumbURL := strings.TrimSpace(enriched.ThumbnailURL)
	if thumbURL == "" {
		return
	}
	r.CoverURL = thumbURL

	images := make([]editableSceneImage, 0)
	if strings.TrimSpace(r.Images) != "" {
		if err := json.Unmarshal([]byte(r.Images), &images); err != nil {
			log.Warnf("Unable to parse current scene images during PMVHaven enrichment: %v", err)
			images = make([]editableSceneImage, 0)
		}
	}

	coverOrientation := ""
	for _, image := range images {
		if strings.TrimSpace(image.URL) == thumbURL {
			coverOrientation = strings.TrimSpace(image.Orientation)
			break
		}
		if coverOrientation == "" && image.Type == "cover" && strings.TrimSpace(image.Orientation) != "" {
			coverOrientation = strings.TrimSpace(image.Orientation)
		}
	}

	// Manual PMVHaven URL overrides should pin scene imagery to the linked
	// video thumbnail only.
	resultImages := []editableSceneImage{{
		URL:         thumbURL,
		Type:        "cover",
		Orientation: coverOrientation,
	}}

	imagesJSON, err := json.Marshal(resultImages)
	if err != nil {
		log.Warnf("Unable to serialize scene images during PMVHaven enrichment: %v", err)
		return
	}
	r.Images = string(imagesJSON)
}

func getTagDifferences(arr1, arr2 []models.Tag) []string {
	output := make([]string, 0)
	for _, v := range arr1 {
		if !tagsContains(arr2, v) {
			output = append(output, fmt.Sprintf("-%v", v.Name))
		}
	}
	for _, v := range arr2 {
		if !tagsContains(arr1, v) {
			output = append(output, fmt.Sprintf("+%v", v.Name))
		}
	}
	return output
}

func getCastDifferences(arr1, arr2 []models.Actor) []string {
	output := make([]string, 0)
	for _, v := range arr1 {
		if !castContains(arr2, v) {
			output = append(output, fmt.Sprintf("-%v", v.Name))
		}
	}
	for _, v := range arr2 {
		if !castContains(arr1, v) {
			output = append(output, fmt.Sprintf("+%v", v.Name))
		}
	}
	return output
}

func tagsContains(arr []models.Tag, val interface{}) bool {
	for _, v := range arr {
		diffs := deep.Equal(v, val)
		if len(diffs) == 0 {
			return true
		}
	}
	return false
}

func castContains(arr []models.Actor, val interface{}) bool {
	for _, v := range arr {
		diffs := deep.Equal(v, val)
		if len(diffs) == 0 {
			return true
		}
	}
	return false
}

func ProcessTagChanges(scene *models.Scene, tags *[]string, db *gorm.DB) {
	var diffs []string

	newTags := make([]models.Tag, 0)
	for _, v := range *tags {
		nt := models.Tag{}
		tagClean := models.ConvertTag(v)
		if tagClean != "" {
			db.Where(&models.Tag{Name: tagClean}).FirstOrCreate(&nt)
			newTags = append(newTags, nt)
		}
	}

	diffs = deep.Equal(scene.Tags, newTags)
	if len(diffs) > 0 {
		exactDifferences := getTagDifferences(scene.Tags, newTags)
		for _, v := range exactDifferences {
			models.AddAction(scene.SceneID, "edit", "tags", v)
		}

		for _, v := range scene.Tags {
			db.Model(&scene).Association("Tags").Delete(&v)
		}

		for _, v := range newTags {
			db.Model(&scene).Association("Tags").Append(&v)
		}
	}
}
func (i SceneResource) getSceneAlternateSources(req *restful.Request, resp *restful.Response) {
	var extref models.ExternalReferenceLink
	var refs []models.ExternalReferenceLink
	var ressults []ResponseGetAlternateSources
	db, _ := models.GetDB()

	if strings.Contains(req.PathParameter("scene-id"), "-") {
		refs = extref.FindByInternalName("scenes", req.PathParameter("scene-id"))
	} else {
		id, err := strconv.Atoi(req.PathParameter("scene-id"))
		if err != nil {
			log.Error(err)
			return
		}
		refs = extref.FindByInternalID("scenes", uint(id))
	}

	for _, ref := range refs {
		var altscene models.SceneAlternateSource
		var site models.Site

		if ref.ExternalSource == "stashdb scene" {
			ressults = append(ressults, ResponseGetAlternateSources{Url: ref.ExternalReference.ExternalURL, Icon: "https://guidelines.stashdb.org/favicon.ico", ExternalSource: ref.ExternalReference.ExternalSource, ExternalId: ref.ExternalReference.ExternalId, ExternalData: ref.ExternalReference.ExternalData})
		} else {
			json.Unmarshal([]byte(ref.ExternalReference.ExternalData), &altscene)
			site.GetIfExist(altscene.Scene.ScraperId)
			ressults = append(ressults, ResponseGetAlternateSources{Url: ref.ExternalReference.ExternalURL, Icon: site.AvatarURL, ExternalSource: ref.ExternalReference.ExternalSource, ExternalId: ref.ExternalReference.ExternalId, ExternalData: ref.ExternalReference.ExternalData})
		}
	}
	db.Close()

	resp.WriteHeaderAndEntity(http.StatusOK, ressults)
}
