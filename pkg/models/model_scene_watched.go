package models

import "github.com/jinzhu/gorm"

// SetSceneWatched clears Watch Later and detaches linked videos when marking a scene as watched.
// An explicit match can still attach an excluded file later.
func SetSceneWatched(db *gorm.DB, sceneID uint, watched bool) error {
	if !watched {
		return db.Model(&Scene{}).Where("id = ?", sceneID).Update("is_watched", false).Error
	}
	_, err := markSceneWatched(db, sceneID, false)
	return err
}

func markSceneWatched(db *gorm.DB, sceneID uint, requireProgress bool) (bool, error) {
	if sceneID == 0 {
		return false, gorm.ErrRecordNotFound
	}
	watchLaterMu.Lock()
	defer watchLaterMu.Unlock()

	tx := db.Begin()
	if tx.Error != nil {
		return false, tx.Error
	}
	defer tx.Rollback()

	scenes := tx.Model(&Scene{}).Where("id = ?", sceneID)
	if requireProgress {
		scenes = scenes.Where(watchedByProgressCondition)
	}
	updated := scenes.Updates(map[string]interface{}{
		"is_watched":     true,
		"watchlist":      false,
		"queue_position": 0,
	})
	if updated.Error != nil || (requireProgress && updated.RowsAffected == 0) {
		return false, updated.Error
	}

	detached := tx.Model(&File{}).Where("scene_id = ? AND type = ?", sceneID, "video").Updates(map[string]interface{}{
		"scene_id":            0,
		"auto_match_disabled": true,
	})
	if detached.Error != nil {
		return false, detached.Error
	}
	if detached.RowsAffected > 0 {
		var remaining []File
		if err := tx.Preload("Volume").Where("scene_id = ?", sceneID).Find(&remaining).Error; err != nil {
			return false, err
		}
		var totalSize int64
		for i := range remaining {
			if remaining[i].Exists() {
				totalSize += remaining[i].Size
			}
		}
		if err := tx.Model(&Scene{}).Where("id = ?", sceneID).Updates(map[string]interface{}{
			"is_available":    false,
			"is_accessible":   false,
			"total_file_size": totalSize,
		}).Error; err != nil {
			return false, err
		}
	}
	if err := tx.Commit().Error; err != nil {
		return false, err
	}
	return updated.RowsAffected > 0, nil
}
