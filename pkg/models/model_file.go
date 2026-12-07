package models

import (
	"math"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"time"

	"github.com/avast/retry-go/v4"
	"github.com/jinzhu/gorm"
)

type File struct {
	ID        uint      `gorm:"primary_key" json:"id" xbvrbackup:"-"`
	CreatedAt time.Time `json:"created_at" xbvrbackup:"-"`
	UpdatedAt time.Time `json:"updated_at" xbvrbackup:"-"`

	VolumeID    uint      `json:"volume_id" xbvrbackup:"-"`
	Volume      Volume    `json:"-" xbvrbackup:"-"`
	Path        string    `json:"path" xbvrbackup:"path"`
	Filename    string    `json:"filename" xbvrbackup:"filename"`
	Size        int64     `json:"size" xbvrbackup:"size"`
	OsHash      string    `json:"oshash" xbvrbackup:"oshash"`
	CreatedTime time.Time `json:"created_time" xbvrbackup:"created_time"`
	UpdatedTime time.Time `json:"updated_time" xbvrbackup:"updated_time"`

	Type              string `json:"type" xbvrbackup:"type"`
	SceneID           uint   `gorm:"index" json:"scene_id" xbvrbackup:"-"`
	Scene             Scene  `json:"-" xbvrbackup:"-"`
	AutoMatchDisabled bool   `gorm:"not null;default:false" json:"-" xbvrbackup:"-"`

	VideoWidth           int     `json:"video_width" xbvrbackup:"video_width"`
	VideoHeight          int     `json:"video_height" xbvrbackup:"video_height"`
	VideoBitRate         int     `json:"video_bitrate" xbvrbackup:"video_bitrate"`
	VideoAvgFrameRate    string  `json:"-" xbvrbackup:"video_avgfps"`
	VideoAvgFrameRateVal float64 `json:"video_avgfps_val" xbvrbackup:"video_avgfps_val"`
	VideoCodecName       string  `json:"video_codec_name" xbvrbackup:"video_codec_name"`
	VideoDuration        float64 `json:"duration" xbvrbackup:"duration"`
	VideoProjection      string  `json:"projection" xbvrbackup:"projection"`
	HasAlpha             bool    `json:"has_alpha" xbvrbackup:"has_alpha"`

	HasHeatmap          bool `json:"has_heatmap" xbvrbackup:"-"`
	IsSelectedScript    bool `json:"is_selected_script" xbvrbackup:"is_selected_script"`
	IsExported          bool `json:"is_exported" xbvrbackup:"-"`
	RefreshHeatmapCache bool `json:"refresh_heatmap_cache" xbvrbackup:"-"`
}

func (f *File) GetPath() string {
	return filepath.Join(f.Path, f.Filename)
}

func UnmatchedFilesForAutoMatch(db *gorm.DB) *gorm.DB {
	return db.Model(&File{}).Where("scene_id = 0 AND auto_match_disabled = ?", false)
}

// LinkAutomatically guards against a file being matched or excluded after it was discovered.
func (f *File) LinkAutomatically(db *gorm.DB, sceneID uint) (bool, error) {
	query := UnmatchedFilesForAutoMatch(db).Where("id = ?", f.ID)
	if f.Type == "video" {
		query = query.Where("EXISTS (SELECT 1 FROM scenes WHERE id = ? AND deleted_at IS NULL AND COALESCE(is_watched, 0) = 0)", sceneID)
	}
	result := query.Update("scene_id", sceneID)
	if result.Error != nil || result.RowsAffected == 0 {
		return false, result.Error
	}
	f.SceneID = sceneID
	return true, nil
}

// SelectSceneScript replaces the active script after verifying it belongs to the scene.
func SelectSceneScript(db *gorm.DB, sceneID, fileID uint) error {
	tx := db.Begin()
	if tx.Error != nil {
		return tx.Error
	}
	defer tx.Rollback()

	scripts := tx.Model(&File{}).Where("scene_id = ? AND type = ?", sceneID, "script")
	var selected File
	if err := scripts.Select("id").Where("id = ?", fileID).First(&selected).Error; err != nil {
		return err
	}
	if err := scripts.UpdateColumn("is_selected_script", gorm.Expr("CASE WHEN id = ? THEN 1 ELSE 0 END", fileID)).Error; err != nil {
		return err
	}
	return tx.Commit().Error
}

func (f *File) Save() error {
	db, _ := GetDB()
	defer db.Close()

	var err error = retry.Do(
		func() error {
			err := db.Omit("auto_match_disabled", "is_selected_script").Save(&f).Error
			if err != nil {
				return err
			}
			return nil
		},
	)

	if err != nil {
		log.Fatal("Failed to save ", err)
	}

	return nil
}

func (f *File) GetIfExistByPK(id uint) error {
	db, _ := GetDB()
	defer db.Close()

	return db.Where(&File{ID: id}).First(f).Error
}

func (f *File) Exists() bool {
	switch f.Volume.Type {
	case "local":
		if _, err := os.Stat(f.GetPath()); os.IsNotExist(err) {
			return false
		}
		return true
	case "putio":
		// NOTE: we're assuming files weren't removed via Put.io web UI, so there's no need to check
		return true
	default:
		return false
	}
}

func (f *File) CalculateFramerate() error {
	v1, err := strconv.ParseFloat(strings.Split(f.VideoAvgFrameRate, "/")[0], 64)
	if err != nil {
		return err
	}

	v2, err := strconv.ParseFloat(strings.Split(f.VideoAvgFrameRate, "/")[1], 64)
	if err != nil {
		return err
	}

	f.VideoAvgFrameRateVal = math.Ceil(v1 / v2)
	return nil
}
