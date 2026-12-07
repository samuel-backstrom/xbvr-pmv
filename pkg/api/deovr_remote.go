package api

import (
	"errors"
	"fmt"
	"net"
	"net/http"
	"strings"

	restfulspec "github.com/emicklei/go-restful-openapi/v2"
	"github.com/emicklei/go-restful/v3"
	"github.com/xbapps/xbvr/pkg/config"
	"github.com/xbapps/xbvr/pkg/models"
	"github.com/xbapps/xbvr/pkg/session"
)

// DeoRemoteCommandRequest deliberately mirrors the official DeoVR TCP remote
// protocol while accepting XBVR scene/file IDs for safe, library-aware launch.
type DeoRemoteCommandRequest struct {
	SceneID       *uint    `json:"scene_id,omitempty"`
	FileID        *uint    `json:"file_id,omitempty"`
	Path          *string  `json:"path,omitempty"`
	CurrentTime   *float64 `json:"current_time,omitempty"`
	PlaybackSpeed *float64 `json:"playback_speed,omitempty"`
	PlayerState   *int     `json:"player_state,omitempty"`
}

type DeoRemoteResource struct{}

type DeoRemoteConnectionRequest struct {
	Host    string `json:"host"`
	Enabled bool   `json:"enabled"`
}

func (i DeoRemoteResource) WebService() *restful.WebService {
	ws := new(restful.WebService)
	ws.Path("/api/deovr/remote").Consumes(restful.MIME_JSON).Produces(restful.MIME_JSON)
	ws.Route(ws.POST("/command").To(i.command).
		Metadata(restfulspec.KeyOpenAPITags, []string{"DeoVR remote control"}))
	ws.Route(ws.GET("/status").To(i.status).
		Metadata(restfulspec.KeyOpenAPITags, []string{"DeoVR remote control"}))
	ws.Route(ws.PUT("/connection").To(i.connection).
		Metadata(restfulspec.KeyOpenAPITags, []string{"DeoVR remote control"}))
	return ws
}

func (i DeoRemoteResource) status(req *restful.Request, resp *restful.Response) {
	resp.WriteHeaderAndEntity(http.StatusOK, map[string]interface{}{
		"enabled":    config.Config.Interfaces.DeoVR.Enabled,
		"configured": config.Config.Interfaces.DeoVR.RemoteEnabled,
		"connected":  session.DeoRemoteConnected(),
		"host":       config.Config.Interfaces.DeoVR.RemoteHost,
	})
}

func (i DeoRemoteResource) connection(req *restful.Request, resp *restful.Response) {
	var input DeoRemoteConnectionRequest
	if err := req.ReadEntity(&input); err != nil {
		APIError(req, resp, http.StatusBadRequest, err)
		return
	}
	input.Host = strings.TrimSpace(input.Host)
	if input.Host != "" && net.ParseIP(input.Host) == nil {
		APIError(req, resp, http.StatusBadRequest, errors.New("enter the Quest's IP address"))
		return
	}
	if input.Enabled && input.Host == "" {
		APIError(req, resp, http.StatusBadRequest, errors.New("enter the Quest's IP address"))
		return
	}
	config.Config.Interfaces.DeoVR.RemoteHost = input.Host
	config.Config.Interfaces.DeoVR.RemoteEnabled = input.Enabled
	config.SaveConfig()
	resp.WriteHeaderAndEntity(http.StatusOK, map[string]interface{}{
		"configured": input.Enabled,
		"host":       input.Host,
	})
}

func (i DeoRemoteResource) command(req *restful.Request, resp *restful.Response) {
	if !config.Config.Interfaces.DeoVR.Enabled || !config.Config.Interfaces.DeoVR.RemoteEnabled {
		APIError(req, resp, http.StatusConflict, errors.New("DeoVR interface and remote mode must be enabled"))
		return
	}

	var input DeoRemoteCommandRequest
	if err := req.ReadEntity(&input); err != nil {
		APIError(req, resp, http.StatusBadRequest, err)
		return
	}
	if input.PlayerState != nil && (*input.PlayerState < session.PLAYING || *input.PlayerState > session.FINISHED) {
		APIError(req, resp, http.StatusBadRequest, errors.New("player_state must be 0 (playing), 1 (paused), or 2 (finished)"))
		return
	}
	if input.PlaybackSpeed != nil && *input.PlaybackSpeed <= 0 {
		APIError(req, resp, http.StatusBadRequest, errors.New("playback_speed must be greater than zero"))
		return
	}
	if input.CurrentTime != nil && *input.CurrentTime < 0 {
		APIError(req, resp, http.StatusBadRequest, errors.New("current_time cannot be negative"))
		return
	}

	path := input.Path
	if input.SceneID != nil || input.FileID != nil {
		file, err := deoRemoteFile(input)
		if err != nil {
			APIError(req, resp, http.StatusNotFound, err)
			return
		}
		if session.DeoRequestHost == "" {
			APIError(req, resp, http.StatusConflict, errors.New("open the XBVR DeoVR library in the player once before launching a scene remotely"))
			return
		}
		url := fmt.Sprintf("%s/api/dms/file/%d?dnt=true", session.DeoRequestHost, file.ID)
		path = &url
	}
	if path == nil && input.CurrentTime == nil && input.PlaybackSpeed == nil && input.PlayerState == nil {
		APIError(req, resp, http.StatusBadRequest, errors.New("provide scene_id, file_id, path, current_time, playback_speed, or player_state"))
		return
	}

	err := session.QueueDeoCommand(session.DeoCommand{Path: path, CurrentTime: input.CurrentTime, PlaybackSpeed: input.PlaybackSpeed, PlayerState: input.PlayerState})
	if err != nil {
		APIError(req, resp, http.StatusConflict, err)
		return
	}
	resp.WriteHeaderAndEntity(http.StatusAccepted, map[string]string{"status": "queued"})
}

func deoRemoteFile(input DeoRemoteCommandRequest) (models.File, error) {
	db, err := models.GetDB()
	if err != nil {
		return models.File{}, err
	}
	defer db.Close()

	var file models.File
	if input.FileID != nil {
		err = db.Where("id = ? AND type = ?", *input.FileID, "video").First(&file).Error
		return file, err
	}
	if err = db.Where("scene_id = ? AND type = ?", *input.SceneID, "video").Order("video_height DESC, video_bitrate DESC, id DESC").First(&file).Error; err != nil {
		return models.File{}, err
	}
	return file, nil
}
