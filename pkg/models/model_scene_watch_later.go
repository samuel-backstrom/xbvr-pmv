package models

import (
	"sync"

	"github.com/jinzhu/gorm"
)

// WatchLaterQueueOrder is the display order of XBVR's Watch Later queue.
const WatchLaterQueueOrder = "CASE WHEN queue_position = 0 THEN 1 ELSE 0 END, queue_position asc, added_date desc"

// watchLaterMu serializes all queue edits in the server, including removal on completion.
var watchLaterMu sync.Mutex

func (i *Scene) SetWatchLater(db *gorm.DB, saved bool) (bool, error) {
	return i.updateWatchLater(db, &saved)
}

func (i *Scene) ToggleWatchLater(db *gorm.DB) error {
	_, err := i.updateWatchLater(db, nil)
	return err
}

func (i *Scene) updateWatchLater(db *gorm.DB, requested *bool) (bool, error) {
	watchLaterMu.Lock()
	defer watchLaterMu.Unlock()

	var current Scene
	if err := db.Select("id, scene_id, watchlist, queue_position").First(&current, i.ID).Error; err != nil {
		return false, err
	}
	saved := !current.Watchlist
	if requested != nil {
		saved = *requested
	}
	i.SceneID = current.SceneID
	i.Watchlist = current.Watchlist
	i.QueuePosition = current.QueuePosition
	if saved == current.Watchlist {
		return false, nil
	}

	position := 0
	if saved {
		if err := db.Model(&Scene{}).Where("watchlist = ?", true).Select("COALESCE(MAX(queue_position), 0)").Row().Scan(&position); err != nil {
			return false, err
		}
		position++
	}
	if err := db.Model(&Scene{}).Where("id = ?", i.ID).Updates(map[string]interface{}{
		"watchlist":      saved,
		"queue_position": position,
	}).Error; err != nil {
		return false, err
	}
	i.Watchlist = saved
	i.QueuePosition = position
	return true, nil
}

func ReorderWatchLater(db *gorm.DB, ids []uint) error {
	watchLaterMu.Lock()
	defer watchLaterMu.Unlock()

	var queue []Scene
	if err := db.Select("id, queue_position").Where("watchlist = ?", true).Order(WatchLaterQueueOrder).
		Order("id ASC").Find(&queue).Error; err != nil {
		return err
	}
	positions := make(map[uint]int, len(queue))
	for _, scene := range queue {
		positions[scene.ID] = scene.QueuePosition
	}
	return db.Transaction(func(tx *gorm.DB) error {
		position := 0
		place := func(id uint) error {
			current, queued := positions[id]
			if !queued {
				return nil
			}
			delete(positions, id)
			position++
			if current == position {
				return nil
			}
			return tx.Model(&Scene{}).Where("id = ? AND watchlist = ?", id, true).Update("queue_position", position).Error
		}
		for _, id := range ids {
			if err := place(id); err != nil {
				return err
			}
		}
		if position == 0 {
			return nil
		}
		// Keep omitted positioned items in order, including appends after the browser loaded the queue.
		for _, scene := range queue {
			if scene.QueuePosition != 0 {
				if err := place(scene.ID); err != nil {
					return err
				}
			}
		}
		return nil
	})
}
