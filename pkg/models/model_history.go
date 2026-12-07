package models

import (
	"time"

	"github.com/avast/retry-go/v4"
	"github.com/jinzhu/gorm"
)

// WatchHistoryThresholdSeconds excludes opens and brief previews from watch history.
// A session must exceed this duration to qualify.
const WatchHistoryThresholdSeconds = 60

const watchedByProgressCondition = `COALESCE(is_watched, 0) = 0
		AND ROUND(100.0 * COALESCE((SELECT SUM(duration) FROM histories WHERE scene_id = scenes.id), 0) /
			NULLIF(CASE WHEN scenes.duration > 0 THEN scenes.duration * 60.0 ELSE
				COALESCE((SELECT MAX(video_duration) FROM files WHERE files.scene_id = scenes.id AND files.type = 'video'), 0) END, 0)) >= 95`

// MarkSceneWatchedByProgress applies the rounded percentage used in scene responses.
func MarkSceneWatchedByProgress(db *gorm.DB, sceneID uint) (bool, error) {
	return markSceneWatched(db, sceneID, true)
}

// BackfillWatchedByProgress is the historical migration before video unlinking was introduced.
func BackfillWatchedByProgress(db *gorm.DB) error {
	return db.Model(&Scene{}).Where(watchedByProgressCondition).UpdateColumn("is_watched", true).Error
}

type History struct {
	ID        uint      `gorm:"primary_key" json:"id" xbvrbackup:"-"`
	CreatedAt time.Time `json:"-" xbvrbackup:"created_at-"`
	UpdatedAt time.Time `json:"-" xbvrbackup:"updated_at"`

	SceneID   uint      `json:"scene_id" xbvrbackup:"-"`
	TimeStart time.Time `json:"time_start" xbvrbackup:"time_start"`
	TimeEnd   time.Time `json:"time_end" xbvrbackup:"time_end"`
	Duration  float64   `json:"duration" xbvrbackup:"duration"`
	Source    string    `json:"source" xbvrbackup:"source"`
}

func (o *History) GetIfExist(id uint) error {
	db, _ := GetDB()
	defer db.Close()

	return db.Where(&History{ID: id}).First(o).Error
}

func (o *History) Save() {
	db, _ := GetDB()
	defer db.Close()

	var err error = retry.Do(
		func() error {
			err := db.Save(&o).Error
			if err != nil {
				return err
			}
			return nil
		},
	)

	if err != nil {
		log.Fatal("Failed to save ", err)
	}
}

func (o *History) Delete() {
	db, _ := GetDB()
	db.Delete(&o)
	db.Close()
}

// RecordSceneOpen records a player open while coalescing repeated metadata requests.
func RecordSceneOpen(sceneID uint) (bool, error) {
	const duplicateWindow = 30 * time.Second

	db, err := GetDB()
	if err != nil {
		return false, err
	}
	defer db.Close()

	now := time.Now()
	var latest History
	err = db.Where("scene_id = ? AND time_start >= ?", sceneID, now.Add(-duplicateWindow)).
		Order("time_start DESC").First(&latest).Error
	if err == nil {
		return false, nil
	}
	if !gorm.IsRecordNotFoundError(err) {
		return false, err
	}

	tx := db.Begin()
	if tx.Error != nil {
		return false, tx.Error
	}
	history := History{SceneID: sceneID, TimeStart: now, TimeEnd: now}
	if err := tx.Create(&history).Error; err != nil {
		tx.Rollback()
		return false, err
	}
	if err := tx.Model(&Scene{}).Where("id = ?", sceneID).Update("last_opened", now).Error; err != nil {
		tx.Rollback()
		return false, err
	}
	if err := tx.Commit().Error; err != nil {
		return false, err
	}
	return true, nil
}
