package api

import (
	"encoding/json"
	"net/http"
	"os"
	"path/filepath"
	"testing"

	"github.com/jinzhu/gorm"
	"github.com/xbapps/xbvr/pkg/config"
	"github.com/xbapps/xbvr/pkg/models"
)

func TestQuestScenesGridShowsMetadataAndMarksOnlyPresentLocalVideos(t *testing.T) {
	directory := t.TempDir()
	if err := os.WriteFile(filepath.Join(directory, "video.mp4"), []byte("video bytes"), 0600); err != nil {
		t.Fatal(err)
	}
	if err := os.Mkdir(filepath.Join(directory, "directory.mp4"), 0700); err != nil {
		t.Fatal(err)
	}
	openDB := func() (*gorm.DB, error) { return models.OpenDB("sqlite3", filepath.Join(directory, "catalog.db")) }
	db, err := openDB()
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	if err := db.AutoMigrate(&models.Scene{}, &models.Actor{}, &models.File{}, &models.Volume{}, &models.History{}).Error; err != nil {
		t.Fatal(err)
	}
	if err := db.Exec(`INSERT INTO scenes
		(id, title, cover_url, duration, studio, release_date, is_watched, watchlist, is_hidden, is_available)
		VALUES
		(1, 'Local video', 'cover.jpg', 7, 'Studio One', '2026-03-20', 0, 1, 0, 1),
		(2, 'Missing video', '', 3, 'Studio Two', '2026-03-19', 1, 0, 0, 1),
		(3, 'Remote video', '', 5, '', '2026-03-18', 0, 0, 0, 1),
		(4, 'Script only', '', 0, '', '2026-03-17', 0, 0, 0, 0),
		(5, 'Directory', '', 0, '', '2026-03-16', 0, 0, 0, 1),
		(6, 'Hidden', '', 0, '', '2026-03-21', 0, 0, 1, 1)`).Error; err != nil {
		t.Fatal(err)
	}
	if err := db.Exec(`UPDATE scenes SET site = 'Remote Site' WHERE id = 3`).Error; err != nil {
		t.Fatal(err)
	}
	if err := db.Exec(`INSERT INTO volumes (id, type) VALUES (1, 'local'), (2, 'putio')`).Error; err != nil {
		t.Fatal(err)
	}
	if err := db.Exec(`INSERT INTO files (id, volume_id, scene_id, type, path, filename)
		VALUES (1, 1, 1, 'video', ?, 'video.mp4'), (2, 1, 2, 'video', ?, 'missing.mp4'),
		(3, 2, 3, 'video', ?, 'video.mp4'), (4, 1, 4, 'script', ?, 'video.mp4'),
		(5, 1, 5, 'video', ?, 'directory.mp4'), (6, 1, 6, 'video', ?, 'video.mp4')`,
		directory, directory, directory, directory, directory, directory).Error; err != nil {
		t.Fatal(err)
	}
	if err := db.Exec(`INSERT INTO histories (scene_id, duration) VALUES (1, 80), (1, 100), (2, 200)`).Error; err != nil {
		t.Fatal(err)
	}
	previous := config.Config.Interfaces.DeoVR
	t.Cleanup(func() { config.Config.Interfaces.DeoVR = previous })
	config.Config.Interfaces.DeoVR.Enabled = true
	config.Config.Interfaces.DeoVR.AuthEnabled = false
	server := questLibraryTestServer(openDB)

	type sceneCard struct {
		Title               string `json:"title"`
		Thumbnail           string `json:"thumbnailImage"`
		Studio              string `json:"studio"`
		DateReleased        string `json:"dateReleased"`
		Duration            int64  `json:"duration"`
		LocalVideoAvailable bool   `json:"localVideoAvailable"`
		Watched             bool   `json:"watched"`
		InProgress          bool   `json:"inProgress"`
		Hidden              bool   `json:"hidden"`
		WatchLater          bool   `json:"watchLater"`
	}
	cards := func(query string) []sceneCard {
		t.Helper()
		response := questLibraryRequest(server, "/heresphere/quest/catalog"+query, `{}`)
		var page struct {
			Scenes []sceneCard `json:"scenes"`
		}
		if response.Code != http.StatusOK || json.Unmarshal(response.Body.Bytes(), &page) != nil {
			t.Fatalf("expected catalog cards, got HTTP %d: %s", response.Code, response.Body)
		}
		return page.Scenes
	}
	ordinary := cards("")
	if len(ordinary) != 5 {
		t.Fatalf("expected all five ordinary scenes, got %+v", ordinary)
	}
	first := ordinary[0]
	if first.Title != "Local video" || first.Thumbnail == "" || first.Studio != "Studio One" ||
		first.DateReleased != "2026-03-20" || first.Duration != 420_000 ||
		!first.LocalVideoAvailable || !first.InProgress || !first.WatchLater {
		t.Fatalf("local scene is missing card metadata: %+v", first)
	}
	for _, card := range ordinary[1:] {
		if card.LocalVideoAvailable || card.Hidden || card.InProgress {
			t.Errorf("incorrect status on ordinary card: %+v", card)
		}
	}
	if !ordinary[1].Watched {
		t.Errorf("missing watched status: %+v", ordinary[1])
	}
	if ordinary[2].Studio != "Remote Site" {
		t.Errorf("scene without a studio shows %q, want the site fallback", ordinary[2].Studio)
	}
	studioSearch := cards("?q=remote+site")
	if len(studioSearch) != 1 || studioSearch[0].Title != "Remote video" {
		t.Errorf("search for the displayed studio returned %+v", studioSearch)
	}
	hidden := cards("?hidden=true")
	if len(hidden) != 1 || hidden[0].Title != "Hidden" || !hidden[0].Hidden || !hidden[0].LocalVideoAvailable {
		t.Errorf("hidden catalog card is missing its status: %+v", hidden)
	}
}
