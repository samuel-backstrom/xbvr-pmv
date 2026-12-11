package models

import (
	"testing"

	"github.com/jinzhu/gorm"
	_ "github.com/jinzhu/gorm/dialects/sqlite"
)

func TestMarkScenesWatchedByProgress(t *testing.T) {
	db, err := gorm.Open("sqlite3", ":memory:")
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	if err := db.AutoMigrate(&Scene{}, &History{}, &File{}, &Volume{}).Error; err != nil {
		t.Fatal(err)
	}
	for _, sql := range []string{
		`INSERT INTO scenes (id, deleted_at, duration, is_watched, watchlist, queue_position) VALUES (1,NULL,10,0,1,1),(2,NULL,10,0,1,2),(3,NULL,0,0,0,0),(4,NULL,0,0,0,0),(5,'2020-01-01',10,0,0,0),(6,NULL,10,1,0,0)`,
		`INSERT INTO histories (scene_id, duration) VALUES (1,300),(1,270),(2,566),(3,570),(4,600),(5,600)`,
		`INSERT INTO files (id, scene_id, type, video_duration) VALUES (1,1,'video',600),(2,3,'video',600),(3,4,'script',600)`,
	} {
		if err := db.Exec(sql).Error; err != nil {
			t.Fatal(err)
		}
	}
	if changed, err := MarkSceneWatchedByProgress(db, 1); err != nil || !changed {
		t.Fatalf("scene 1: changed=%v err=%v", changed, err)
	}
	if changed, err := MarkSceneWatchedByProgress(db, 2); err != nil || changed {
		t.Fatalf("below-threshold scene 2: changed=%v err=%v", changed, err)
	}
	var queued []Scene
	if err := db.Where("watchlist = ?", true).Find(&queued).Error; err != nil {
		t.Fatal(err)
	}
	if len(queued) != 1 || queued[0].ID != 2 || queued[0].QueuePosition != 2 {
		t.Fatalf("only the unfinished scene should stay queued: %+v", queued)
	}
	var watched bool
	if err := db.Raw("SELECT is_watched FROM scenes WHERE id=3").Row().Scan(&watched); err != nil || watched {
		t.Fatalf("single-scene update changed scene 3: watched=%v err=%v", watched, err)
	}
	var file File
	if err := db.First(&file, 1).Error; err != nil {
		t.Fatal(err)
	}
	if file.SceneID != 0 || !file.AutoMatchDisabled {
		t.Fatalf("scene 1 video: scene_id=%d auto_match_disabled=%v", file.SceneID, file.AutoMatchDisabled)
	}
	if changed, err := MarkSceneWatchedByProgress(db, 3); err != nil || !changed {
		t.Fatalf("scene 3 with file-derived duration: changed=%v err=%v", changed, err)
	}
	if err := BackfillWatchedByProgress(db); err != nil {
		t.Fatal(err)
	}
	for id, want := range map[int]bool{1: true, 2: false, 3: true, 4: false, 5: false, 6: true} {
		if err := db.Raw("SELECT is_watched FROM scenes WHERE id = ?", id).Row().Scan(&watched); err != nil || watched != want {
			t.Errorf("scene %d: watched=%v want %v err=%v", id, watched, want, err)
		}
	}
}

func TestSetSceneWatchedDetachesVideosAndExcludesThemFromAutoMatch(t *testing.T) {
	db, err := gorm.Open("sqlite3", ":memory:")
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	if err := db.AutoMigrate(&Scene{}, &File{}, &Volume{}).Error; err != nil {
		t.Fatal(err)
	}
	for _, sql := range []string{
		`INSERT INTO scenes (id, is_available, is_accessible, total_file_size, is_scripted) VALUES (1,1,1,130,1),(2,0,0,0,0)`,
		`INSERT INTO volumes (id, type) VALUES (1,'putio')`,
		`INSERT INTO files (id, scene_id, type, size, volume_id) VALUES (1,1,'video',100,1),(2,1,'video',20,1),(3,1,'script',10,1),(4,0,'video',30,1)`,
	} {
		if err := db.Exec(sql).Error; err != nil {
			t.Fatal(err)
		}
	}
	var scene Scene
	if err := db.First(&scene, 1).Error; err != nil {
		t.Fatal(err)
	}
	if _, err := scene.SetWatchLater(db, true); err != nil || !scene.Watchlist || scene.QueuePosition != 1 {
		t.Fatalf("add scene to Watch Later: watchlist=%v position=%d err=%v", scene.Watchlist, scene.QueuePosition, err)
	}
	if err := SetSceneWatched(db, 1, true); err != nil {
		t.Fatal(err)
	}
	if err := db.Preload("Files").First(&scene, 1).Error; err != nil {
		t.Fatal(err)
	}
	if !scene.IsWatched || scene.IsAvailable || scene.IsAccessible || !scene.IsScripted || scene.TotalFileSize != 10 {
		t.Fatalf("unexpected scene status: watched=%v available=%v accessible=%v scripted=%v size=%d", scene.IsWatched, scene.IsAvailable, scene.IsAccessible, scene.IsScripted, scene.TotalFileSize)
	}
	if scene.Watchlist || scene.QueuePosition != 0 {
		t.Fatalf("watched scene is still queued: watchlist=%v position=%d", scene.Watchlist, scene.QueuePosition)
	}
	if len(scene.Files) != 1 || scene.Files[0].Type != "script" {
		t.Fatalf("scene should retain just the script, got %v", scene.Files)
	}
	var unmatched []File
	if err := UnmatchedFilesForAutoMatch(db).Find(&unmatched).Error; err != nil {
		t.Fatal(err)
	}
	if len(unmatched) != 1 || unmatched[0].ID != 4 {
		t.Fatalf("only the unrelated video should be eligible for auto-match, got %v", unmatched)
	}
	if linked, err := unmatched[0].LinkAutomatically(db, 1); err != nil || linked {
		t.Fatalf("auto-match to watched scene: linked=%v err=%v", linked, err)
	}
	if linked, err := unmatched[0].LinkAutomatically(db, 2); err != nil || !linked {
		t.Fatalf("auto-match to unwatched scene: linked=%v err=%v", linked, err)
	}
	if err := SetSceneWatched(db, 1, false); err != nil {
		t.Fatal(err)
	}
	staleVideo := File{ID: 1, Type: "video"}
	if linked, err := staleVideo.LinkAutomatically(db, 1); err != nil || linked {
		t.Fatalf("auto-match of excluded video after marking unwatched: linked=%v err=%v", linked, err)
	}
}
