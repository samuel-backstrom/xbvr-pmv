package api

import (
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"sync"

	"github.com/emicklei/go-restful/v3"
	"github.com/jinzhu/gorm"
	"github.com/sirupsen/logrus"
	"github.com/xbapps/xbvr/pkg/common"
	"github.com/xbapps/xbvr/pkg/models"
	"github.com/xbapps/xbvr/pkg/tasks"
)

type RequestAttachFunscript struct {
	SceneID      uint `json:"scene_id"`
	VideoFileID  uint `json:"video_file_id"`
	ScriptFileID uint `json:"script_file_id"`
}

var attachFunscriptMu sync.Mutex

func decodeSceneFilenames(raw string) []string {
	var out []string
	if err := json.Unmarshal([]byte(raw), &out); err != nil {
		return []string{}
	}
	return out
}

func encodeSceneFilenames(values []string) string {
	payload, err := json.Marshal(values)
	if err != nil {
		return "[]"
	}
	return string(payload)
}

func appendUniqueFilename(values []string, filename string) []string {
	for _, value := range values {
		if value == filename {
			return values
		}
	}
	return append(values, filename)
}

func removeFilename(values []string, filename string) []string {
	out := make([]string, 0, len(values))
	for _, value := range values {
		if value != filename {
			out = append(out, value)
		}
	}
	return out
}

func isBadoinkScene(scene models.Scene) bool {
	for _, value := range []string{scene.Site, scene.Studio, scene.ScraperId} {
		if strings.Contains(strings.ToLower(value), "badoink") {
			return true
		}
	}
	return false
}

func renameAttachedFunscript(script models.File, videoFilename string, attached []models.File) (string, error) {
	if _, err := os.Stat(script.GetPath()); err != nil {
		return "", err
	}
	usedNames := make(map[string]bool)
	for _, file := range attached {
		if file.Type == "script" && file.ID != script.ID {
			usedNames[strings.ToLower(file.Filename)] = true
		}
	}
	base := script.Filename
	if len(usedNames) == 0 && videoFilename != "" {
		base = videoFilename
	}
	stem := strings.TrimSuffix(base, filepath.Ext(base))
	for suffix := 1; ; suffix++ {
		filename := stem + ".funscript"
		if suffix > 1 {
			filename = fmt.Sprintf("%s (%d).funscript", stem, suffix)
		}
		if usedNames[strings.ToLower(filename)] {
			continue
		}
		if filename == script.Filename {
			return filename, nil
		}
		target := filepath.Join(script.Path, filename)
		reservation, err := os.OpenFile(target, os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0o600)
		if errors.Is(err, fs.ErrExist) {
			continue
		}
		if err != nil {
			return "", err
		}
		if err := reservation.Close(); err != nil {
			_ = os.Remove(target)
			return "", err
		}
		if err := os.Rename(script.GetPath(), target); err != nil {
			_ = os.Remove(target)
			return "", err
		}
		return filename, nil
	}
}

func (i FilesResource) attachFunscript(req *restful.Request, resp *restful.Response) {
	db, _ := models.GetDB()
	defer db.Close()

	var r RequestAttachFunscript
	if err := req.ReadEntity(&r); err != nil {
		log.Error(err)
		resp.WriteHeader(http.StatusBadRequest)
		return
	}

	if r.SceneID == 0 || r.ScriptFileID == 0 || r.VideoFileID == r.ScriptFileID {
		resp.WriteHeader(http.StatusBadRequest)
		return
	}
	attachFunscriptMu.Lock()
	defer attachFunscriptMu.Unlock()

	var scene models.Scene
	if err := scene.GetIfExistByPK(r.SceneID); err != nil {
		log.WithError(err).Warn("failed to load scene for funscript attachment")
		resp.WriteHeader(http.StatusNotFound)
		return
	}

	var videoFile models.File
	if r.VideoFileID != 0 {
		if err := db.First(&videoFile, r.VideoFileID).Error; err != nil {
			log.WithError(err).Warn("failed to load target video file for funscript attachment")
			resp.WriteHeader(http.StatusNotFound)
			return
		}
		if videoFile.Type != "video" || videoFile.SceneID != scene.ID {
			resp.WriteHeader(http.StatusBadRequest)
			return
		}
	}

	var scriptFile models.File
	if err := db.Preload("Volume").Where(&models.File{ID: r.ScriptFileID}).First(&scriptFile).Error; err != nil {
		log.WithError(err).Warn("failed to load script file for funscript attachment")
		resp.WriteHeader(http.StatusNotFound)
		return
	}

	scriptExt := strings.ToLower(filepath.Ext(scriptFile.Filename))
	isAttachableScript := scriptFile.Type == "script" || scriptExt == ".txt"
	if !isAttachableScript {
		resp.WriteHeader(http.StatusBadRequest)
		return
	}

	if scriptFile.Volume.Type != "local" {
		log.WithField("volume_type", scriptFile.Volume.Type).Warn("funscript attachment only supports local files")
		resp.WriteHeader(http.StatusBadRequest)
		return
	}

	oldFilename := scriptFile.Filename
	currentPath := scriptFile.GetPath()
	targetFilename, err := renameAttachedFunscript(scriptFile, videoFile.Filename, scene.Files)
	if err != nil {
		log.WithError(err).Warn("failed to prepare funscript attachment")
		resp.WriteHeader(http.StatusBadGateway)
		return
	}
	scriptFile.Filename = targetFilename
	committed := false
	defer func() {
		if !committed && targetFilename != oldFilename {
			if err := os.Rename(scriptFile.GetPath(), currentPath); err != nil {
				log.WithError(err).Warn("failed to restore funscript filename after attachment error")
			}
		}
	}()

	previousSceneID := scriptFile.SceneID
	var previousScene models.Scene
	if previousSceneID != 0 && previousSceneID != scene.ID {
		if err := previousScene.GetIfExistByPK(previousSceneID); err != nil && !gorm.IsRecordNotFoundError(err) {
			APIError(req, resp, http.StatusInternalServerError, err)
			return
		}
	}

	tx := db.Begin()
	if tx.Error != nil {
		APIError(req, resp, http.StatusInternalServerError, tx.Error)
		return
	}
	defer tx.Rollback()

	scriptFile.Type = "script"
	scriptFile.SceneID = scene.ID
	scriptFile.HasHeatmap = false
	scriptFile.RefreshHeatmapCache = false
	updates := map[string]interface{}{
		"filename": scriptFile.Filename, "type": scriptFile.Type, "scene_id": scriptFile.SceneID,
		"has_heatmap": false, "refresh_heatmap_cache": false,
	}
	if previousSceneID != scene.ID {
		updates["is_selected_script"] = false
	}
	if err := tx.Model(&models.File{}).Where("id = ?", scriptFile.ID).Updates(updates).Error; err != nil {
		log.WithError(err).Warn("failed to save funscript attachment")
		resp.WriteHeader(http.StatusBadGateway)
		return
	}

	sceneFilenames := decodeSceneFilenames(scene.FilenamesArr)
	if previousSceneID == scene.ID && oldFilename != targetFilename {
		sceneFilenames = removeFilename(sceneFilenames, oldFilename)
	}
	sceneFilenames = appendUniqueFilename(sceneFilenames, targetFilename)
	scene.FilenamesArr = encodeSceneFilenames(sceneFilenames)
	if err := tx.Model(&models.Scene{}).Where("id = ?", scene.ID).Update("filenames_arr", scene.FilenamesArr).Error; err != nil {
		log.WithError(err).Warn("failed to save scene after funscript attachment")
		resp.WriteHeader(http.StatusBadGateway)
		return
	}

	if previousScene.ID != 0 {
		previousScene.FilenamesArr = encodeSceneFilenames(removeFilename(decodeSceneFilenames(previousScene.FilenamesArr), oldFilename))
		if err := tx.Model(&models.Scene{}).Where("id = ?", previousScene.ID).Update("filenames_arr", previousScene.FilenamesArr).Error; err != nil {
			APIError(req, resp, http.StatusInternalServerError, err)
			return
		}
	}
	if err := tx.Commit().Error; err != nil {
		APIError(req, resp, http.StatusInternalServerError, err)
		return
	}
	committed = true

	if isBadoinkScene(scene) {
		adjusted, err := tasks.ExtendBadoinkFunscript(scriptFile.GetPath())
		if err != nil {
			log.WithError(err).WithField("script_file_id", scriptFile.ID).Warn("failed to extend Badoink funscript during attachment")
		} else if adjusted {
			if info, err := os.Stat(scriptFile.GetPath()); err == nil {
				scriptFile.Size = info.Size()
				if err := db.Model(&models.File{}).Where("id = ?", scriptFile.ID).Update("size", scriptFile.Size).Error; err != nil {
					log.WithError(err).WithField("script_file_id", scriptFile.ID).Warn("failed to update extended funscript size")
				}
			}
		}
	}
	if previousScene.ID != 0 {
		previousScene.UpdateStatus()
		publishSceneChanged(previousScene, "file-attach")
	}

	models.AddAction(scene.SceneID, "match", "filenames_arr", scene.FilenamesArr)
	scene.UpdateStatus()

	if err := renderAttachedFunscriptHeatmap(&scriptFile); err != nil {
		log.WithError(err).WithField("script_file_id", scriptFile.ID).Warn("failed to render attached funscript heatmap")
	}

	if err := scene.GetIfExistByPK(scene.ID); err != nil {
		log.WithError(err).Warn("failed to reload scene after funscript attachment")
		resp.WriteHeader(http.StatusBadGateway)
		return
	}
	scene.UpdateInProgress()
	publishSceneChanged(scene, "file-attach")

	log.WithFields(logrus.Fields{
		"scene_id":       scene.SceneID,
		"video_file_id":  videoFile.ID,
		"script_file_id": scriptFile.ID,
		"target_name":    targetFilename,
	}).Info("Attached funscript to scene")

	resp.WriteHeaderAndEntity(http.StatusOK, scene)
}

func renderAttachedFunscriptHeatmap(scriptFile *models.File) error {
	if scriptFile == nil || scriptFile.ID == 0 {
		return nil
	}
	if !strings.EqualFold(filepath.Ext(scriptFile.Filename), ".funscript") {
		return nil
	}
	if err := os.MkdirAll(common.ScriptHeatmapDir, 0o755); err != nil {
		return err
	}

	destFile := filepath.Join(common.ScriptHeatmapDir, fmt.Sprintf("heatmap-%d.png", scriptFile.ID))
	if err := tasks.RenderHeatmap(scriptFile.GetPath(), destFile, 1000, 10, 250); err != nil {
		return err
	}

	scriptFile.HasHeatmap = true
	scriptFile.RefreshHeatmapCache = true
	return scriptFile.Save()
}
