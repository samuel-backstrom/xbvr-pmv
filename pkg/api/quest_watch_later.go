package api

import (
	"encoding/json"
	"io"
	"net/http"
	"strconv"

	"github.com/emicklei/go-restful/v3"
	"github.com/jinzhu/gorm"
	"github.com/xbapps/xbvr/pkg/models"
)

type questWatchLaterResponse struct {
	Access     int  `json:"access"`
	WatchLater bool `json:"watchLater"`
}

func (i questLibraryResource) watchLater(req *restful.Request, resp *restful.Response) {
	id, err := strconv.ParseUint(req.PathParameter("id"), 10, 64)
	if err != nil || id == 0 {
		resp.WriteErrorString(http.StatusBadRequest, "Invalid scene ID.")
		return
	}
	var update struct {
		WatchLater *bool `json:"watchLater"`
	}
	body, err := io.ReadAll(req.Request.Body)
	if err != nil || json.Unmarshal(body, &update) != nil || update.WatchLater == nil {
		resp.WriteErrorString(http.StatusBadRequest, "Specify whether to save the scene to Watch Later.")
		return
	}

	db, err := i.openDB()
	if err != nil {
		writeQuestWatchLaterError(resp, err)
		return
	}
	defer db.Close()

	scene := models.Scene{ID: uint(id)}
	changed, err := scene.SetWatchLater(db, *update.WatchLater)
	if gorm.IsRecordNotFoundError(err) {
		resp.WriteErrorString(http.StatusNotFound, "Scene not found.")
		return
	}
	if err != nil {
		writeQuestWatchLaterError(resp, err)
		return
	}
	if changed {
		publishSceneChanged(scene, "list")
	}
	resp.WriteEntity(questWatchLaterResponse{Access: 1, WatchLater: scene.Watchlist})
}

func writeQuestWatchLaterError(resp *restful.Response, err error) {
	log.WithError(err).Error("Quest Watch Later update failed")
	resp.WriteErrorString(http.StatusInternalServerError, "Could not update Watch Later.")
}
