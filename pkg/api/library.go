package api

import (
	"net/http"

	restfulspec "github.com/emicklei/go-restful-openapi/v2"
	"github.com/emicklei/go-restful/v3"
	"github.com/xbapps/xbvr/pkg/models"
)

type FileHealthResponse struct {
	UnmatchedVideos    int `json:"unmatched_videos"`
	UnmatchedScripts   int `json:"unmatched_scripts"`
	DuplicateGroups    int `json:"duplicate_groups"`
	DuplicateFiles     int `json:"duplicate_files"`
	ScenesWithoutVideo int `json:"scenes_without_video"`
}

type LibraryResource struct{}

func (i LibraryResource) WebService() *restful.WebService {
	ws := new(restful.WebService)
	ws.Path("/api/library").Consumes(restful.MIME_JSON).Produces(restful.MIME_JSON)
	ws.Route(ws.GET("/file-health").To(i.fileHealth).
		Metadata(restfulspec.KeyOpenAPITags, []string{"Library"}).
		Writes(FileHealthResponse{}))
	return ws
}

func (i LibraryResource) fileHealth(req *restful.Request, resp *restful.Response) {
	db, err := models.GetDB()
	if err != nil {
		APIError(req, resp, http.StatusInternalServerError, err)
		return
	}
	defer db.Close()

	result := FileHealthResponse{}
	db.Model(&models.File{}).Where("scene_id = 0 AND type = ?", "video").Count(&result.UnmatchedVideos)
	db.Model(&models.File{}).Where("scene_id = 0 AND type = ?", "script").Count(&result.UnmatchedScripts)
	db.Model(&models.Scene{}).Where("deleted_at IS NULL AND NOT EXISTS (SELECT 1 FROM files WHERE files.scene_id = scenes.id AND files.type = ?)", "video").Count(&result.ScenesWithoutVideo)

	var duplicateCounts []struct{ Count int }
	db.Table("files").Select("COUNT(*) AS count").Where("oshash <> ''").Group("oshash").Having("COUNT(*) > 1").Scan(&duplicateCounts)
	result.DuplicateGroups = len(duplicateCounts)
	for _, duplicate := range duplicateCounts {
		result.DuplicateFiles += duplicate.Count
	}

	resp.WriteHeaderAndEntity(http.StatusOK, result)
}
