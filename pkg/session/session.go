package session

import (
	"encoding/json"
	"fmt"
	"net/url"
	"os"
	"path"
	"regexp"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/xbapps/xbvr/pkg/common"
	"github.com/xbapps/xbvr/pkg/models"
)

var (
	sessionSource           string
	isPlaying               bool
	currentPosition         float64
	currentDuration         float64
	currentFileID           int
	currentSceneID          uint
	lastSessionID           uint
	lastSessionSceneID      uint
	lastSessionStart        time.Time
	lastSessionEnd          time.Time
	lastUnmatchedRemotePath string
)

var currentSessionHeatmap []int
var sessionMu sync.Mutex

func HasActiveSession() bool {
	sessionMu.Lock()
	defer sessionMu.Unlock()
	return hasActiveSession()
}

func hasActiveSession() bool {
	return lastSessionID != 0
}

func TrackSessionFromFile(f models.File, doNotTrack string) {
	sessionMu.Lock()
	defer sessionMu.Unlock()
	if f.Type != "video" || doNotTrack == "true" || f.SceneID == 0 {
		return
	}
	sessionSource = "file"

	if f.SceneID != 0 && doNotTrack != "true" {
		if lastSessionSceneID != f.SceneID {
			newWatchSession(f.SceneID)
		}

		lastSessionEnd = time.Now()
	}
}

func FinishTrackingFromFile(doNotTrack string) {
	sessionMu.Lock()
	defer sessionMu.Unlock()
	if doNotTrack == "true" {
		return
	}
	lastSessionEnd = time.Now()
	if doNotTrack != "true" {
		watchSessionFlush()
	}
}

func TrackSessionFromRemote(packet DeoPacket) {
	sessionMu.Lock()
	defer sessionMu.Unlock()
	if packet.Path == "" || packet.Duration == 0 {
		return
	}

	sessionSource = "deovr"
	isPlaying = packet.PlayerState == PLAYING
	currentPosition = packet.CurrentTime
	currentDuration = packet.Duration
	if packet.PlayerState != PLAYING {
		if hasActiveSession() {
			watchSessionFlush()
		}
		return
	}

	if fileID, ok := remoteFileID(packet.Path); ok {
		f := models.File{}
		db, _ := models.GetDB()
		err := db.First(&f, fileID).Error
		db.Close()
		if err == nil {
			trackRemoteScene(f.SceneID, fileID, packet.Duration)
		}
	} else if sceneID, ok := remoteSLRSceneID(packet.Path); ok {
		db, err := models.GetDB()
		if err != nil {
			return
		}
		matchedID, ambiguous := existingSLRScene(db, sceneID)
		db.Close()
		if matchedID != 0 {
			trackRemoteScene(matchedID, 0, packet.Duration)
		} else if !ambiguous {
			if resolvedID := resolveSLRScene(sceneID); resolvedID != 0 {
				trackRemoteScene(resolvedID, 0, packet.Duration)
			} else {
				if hasActiveSession() {
					watchSessionFlush()
				}
				return
			}
		} else {
			if hasActiveSession() {
				watchSessionFlush()
			}
			return
		}
	} else {
		// Do not log signed stream URLs: they can contain short-lived credentials.
		// The sanitized endpoint gives us enough information to add a safe matcher
		// for an SLR URL shape we have not seen yet.
		sanitizedPath := sanitizedRemotePath(packet.Path)
		if sanitizedPath != lastUnmatchedRemotePath {
			common.Log.Infof("DeoVR external stream detected (not yet matched to an XBVR scene): %s", sanitizedPath)
			lastUnmatchedRemotePath = sanitizedPath
		}
		return
	}

	lastSessionEnd = time.Now()
	position := int(packet.CurrentTime)
	if position > 0 && position < len(currentSessionHeatmap) {
		currentSessionHeatmap[position] = currentSessionHeatmap[position] + 1
	}
}

func trackRemoteScene(sceneID uint, fileID int, duration float64) {
	if sceneID == 0 {
		return
	}
	if sceneID != currentSceneID {
		currentFileID = fileID
		if lastSessionSceneID != sceneID {
			newWatchSession(sceneID)
		}
		currentSessionHeatmap = make([]int, int(duration))
	}
}

func remoteFileID(rawPath string) (int, bool) {
	parsed, err := url.Parse(rawPath)
	if err != nil {
		return 0, false
	}
	parts := strings.Split(strings.Trim(parsed.Path, "/"), "/")
	for i := 0; i+3 < len(parts); i++ {
		if parts[i] == "api" && parts[i+1] == "dms" && parts[i+2] == "file" {
			id, err := strconv.Atoi(parts[i+3])
			return id, err == nil && id > 0
		}
	}
	return 0, false
}

var slrRemoteSceneIDPattern = regexp.MustCompile(`(?i)/(?:virtualreality/)?video/id/(\d+)`)
var slrFullVideoPattern = regexp.MustCompile(`(?i)^/full_videos_app/[^/]+/(\d+)_\d+p\.mp4$`)

func remoteSLRSceneID(rawPath string) (string, bool) {
	parsed, err := url.Parse(rawPath)
	if err != nil || !isSLRHost(parsed.Hostname()) {
		return "", false
	}
	matches := slrRemoteSceneIDPattern.FindStringSubmatch(parsed.Path)
	if len(matches) == 2 {
		return matches[1], true
	}
	if strings.EqualFold(parsed.Hostname(), "cdn-vr.sexlikereal.com") {
		matches = slrFullVideoPattern.FindStringSubmatch(parsed.Path)
		if len(matches) == 2 {
			return matches[1], true
		}
	}
	return "", false
}

func isSLRHost(host string) bool {
	host = strings.ToLower(host)
	return host == "sexlikereal.com" || strings.HasSuffix(host, ".sexlikereal.com")
}

func sanitizedRemotePath(rawPath string) string {
	parsed, err := url.Parse(rawPath)
	if err != nil {
		return "unparseable URL"
	}
	// Query strings and opaque path segments may contain signed credentials.
	parts := strings.Split(strings.Trim(parsed.Path, "/"), "/")
	for i, part := range parts {
		if part == "full_videos_app" || part == "video" || part == "id" || part == "virtualreality" || part == "scenes" || (len(part) <= 9 && strings.Trim(part, "0123456789") == "") {
			continue
		}
		parts[i] = "*"
	}
	return parsed.Hostname() + "/" + strings.Join(parts, "/")
}

func CheckForDeadSession() {
	sessionMu.Lock()
	defer sessionMu.Unlock()
	var timeout float64
	if sessionSource == "file" {
		// HereSphere can buffer several minutes of video without issuing another
		// media request. Keep the session alive until it changes scene or closes.
		timeout = 90 * 60
	} else {
		timeout = 5
	}

	if time.Since(lastSessionEnd).Seconds() > timeout && lastSessionSceneID != 0 && hasActiveSession() {
		watchSessionFlush()
		lastSessionID = 0
		lastSessionSceneID = 0
	}
}

func newWatchSession(sceneID uint) {
	if hasActiveSession() {
		lastSessionEnd = time.Now()
		watchSessionFlush()
	}

	lastSessionSceneID = sceneID
	lastSessionStart = time.Now()

	obj := models.History{SceneID: sceneID, TimeStart: lastSessionStart, Source: sessionSource}
	obj.Save()

	var scene models.Scene
	err := scene.GetIfExistByPK(sceneID)
	if err == nil {
		scene.LastOpened = time.Now()
		scene.Save()
	} else {
		return
	}

	lastSessionID = obj.ID
	currentSceneID = scene.ID

	common.Log.Infof("New session #%v for scene #%v from %v", lastSessionID, lastSessionSceneID, sessionSource)
}

func watchSessionFlush() {
	var obj models.History
	err := obj.GetIfExist(lastSessionID)
	if err == nil {
		if lastSessionEnd.Before(lastSessionStart) {
			lastSessionEnd = lastSessionStart
		}
		obj.TimeEnd = lastSessionEnd
		if obj.Source == "deovr" {
			// WSL's monotonic clock can drift from the wall clock used for the
			// stored timestamps. DeoVR sessions have continuous one-second
			// playback updates, so the saved start/end timestamps are reliable.
			obj.Duration = float64(obj.TimeEnd.UnixNano()-obj.TimeStart.UnixNano()) / float64(time.Second)
		} else {
			obj.Duration = obj.TimeEnd.Sub(lastSessionStart).Seconds()
		}
		if obj.Duration < 0 {
			obj.Duration = 0
		}
		obj.Save()
		updatedWatched := updateWatchedFromSession(lastSessionSceneID)

		var scene models.Scene
		err := scene.GetIfExistByPK(lastSessionSceneID)
		if err == nil && updatedWatched {
			_ = common.PublishWS("state.change.scenes", map[string]interface{}{
				"id": scene.ID, "scene_id": scene.SceneID, "reason": "watched",
			})
		}

		common.Log.Infof("Session #%v duration for scene #%v is %v", lastSessionID, lastSessionSceneID, time.Since(lastSessionStart).Seconds())

		// Dump heatmap
		// TODO: handle multipart scenes
		if !scene.IsMultipart && sessionSource == "deovr" {
			err = dumpHeatmap(lastSessionSceneID, currentSessionHeatmap)
			if err != nil {
				common.Log.Error("Error while writing heatmap data", err)
			}
		}
	}

	currentFileID = 0
	currentSceneID = 0
	currentPosition = 0
	currentDuration = 0
	lastSessionID = 0
	lastSessionSceneID = 0
}

func updateWatchedFromSession(sceneID uint) bool {
	db, err := models.GetDB()
	if err != nil {
		common.Log.Errorf("Failed to open database to update watched status: %v", err)
		return false
	}
	defer db.Close()

	updated, err := models.MarkSceneWatchedByProgress(db, sceneID)
	if err == nil && !updated && stoppedNearEnd() {
		var scene models.Scene
		if err = db.Select("is_watched").First(&scene, sceneID).Error; err == nil && !scene.IsWatched {
			err = models.SetSceneWatched(db, sceneID, true)
			updated = err == nil
		}
	}
	if err != nil {
		common.Log.Errorf("Failed to update watched status for scene #%v: %v", sceneID, err)
	}
	return updated
}

func stoppedNearEnd() bool {
	if currentDuration <= 0 {
		return false
	}

	return currentPosition >= currentDuration*0.95
}

func dumpHeatmap(sceneID uint, data []int) error {
	path := path.Join(common.HeatmapDir, fmt.Sprintf("%v.json", sceneID))
	if _, err := os.Stat(path); os.IsNotExist(err) {
		// Create new heatmap
		dataOut, _ := json.Marshal(data)
		os.WriteFile(path, dataOut, 0644)
	} else {
		// Update existing heatmap
		b, err := os.ReadFile(path)
		if err != nil {
			return err
		}

		tmpHeatmap := make([]int, len(data))
		err = json.Unmarshal(b, &tmpHeatmap)
		if err != nil {
			return err
		}

		for k, v := range tmpHeatmap {
			data[k] = data[k] + v
		}

		dataOut, _ := json.Marshal(data)
		os.WriteFile(path, dataOut, 0644)
	}
	return nil
}
