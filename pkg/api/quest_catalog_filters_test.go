package api

import (
	"encoding/json"
	"fmt"
	"net/http"
	"os"
	"path/filepath"
	"reflect"
	"testing"

	"github.com/jinzhu/gorm"
	"github.com/xbapps/xbvr/pkg/config"
	"github.com/xbapps/xbvr/pkg/models"
)

func TestQuestCatalogCombinesFiltersBeforePagination(t *testing.T) {
	dir := t.TempDir()
	if err := os.WriteFile(filepath.Join(dir, "present.mp4"), []byte("video"), 0600); err != nil {
		t.Fatal(err)
	}
	openDB := func() (*gorm.DB, error) { return models.OpenDB("sqlite3", filepath.Join(dir, "catalog.db")) }
	db, err := openDB()
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	migrateQuestCatalogFixture(t, db)
	if err := db.AutoMigrate(&models.Actor{}, &models.Tag{}).Error; err != nil {
		t.Fatal(err)
	}
	exec := func(statement string, args ...interface{}) {
		t.Helper()
		if err := db.Exec(statement, args...).Error; err != nil {
			t.Fatal(err)
		}
	}
	exec(`INSERT INTO scenes (id, title, studio, site, release_date, is_watched, watchlist, is_hidden) VALUES
		(1, 'First', 'Studio A', '', '2026-03-04', 0, 1, 0),
		(2, 'Watched', 'Studio A', '', '2026-03-03', 1, 1, 0),
		(3, 'Second', '', 'Studio B', '2026-03-02', 0, 1, 0),
		(4, 'Other studio', 'Studio C', '', '2026-03-01', 0, 1, 0),
		(5, 'Hidden', 'Hidden studio', '', '2026-03-09', 0, 1, 1),
		(6, 'Other tag', 'Studio A', '', '2026-02-28', 0, 1, 0),
		(7, 'Not saved', 'Studio A', '', '2026-02-27', 0, 0, 0),
		(8, 'Other performer', 'Studio A', '', '2026-03-10', 0, 1, 0)`)
	exec(`INSERT INTO actors (id, name) VALUES (10, 'Moon Rivers')`)
	exec(`INSERT INTO scene_cast (scene_id, actor_id) SELECT id, 10 FROM scenes WHERE id != 8`)
	exec(`INSERT INTO tags (id, name) VALUES (1, 'A & B'), (2, 'Café'), (3, 'Other'), (4, 'Hidden tag')`)
	exec(`INSERT INTO scene_tags (scene_id, tag_id) VALUES (1, 1), (1, 2), (2, 1), (3, 2), (4, 1), (5, 4), (6, 3), (7, 1), (8, 1)`)
	exec(`INSERT INTO histories (scene_id, duration) VALUES (1, 200), (2, 200)`)
	exec(`INSERT INTO volumes (id, type) VALUES (1, 'local'), (2, 'putio')`)
	exec(`INSERT INTO files (id, volume_id, scene_id, type, path, filename) VALUES
		(1, 1, 1, 'video', ?, 'present.mp4'), (2, 1, 3, 'video', ?, 'missing.mp4'),
		(3, 2, 3, 'video', ?, 'present.mp4'), (4, 1, 5, 'video', ?, 'present.mp4')`, dir, dir, dir, dir)

	exec(`WITH RECURSIVE ids(id) AS (SELECT 100 UNION ALL SELECT id+1 FROM ids WHERE id < 304)
		INSERT INTO scenes (id, title, is_hidden) SELECT id, 'Batch candidate', 0 FROM ids`)
	exec(`INSERT INTO files (id, volume_id, scene_id, type, path, filename) VALUES
		(10, 1, 198, 'video', ?, 'present.mp4'), (11, 1, 302, 'video', ?, 'present.mp4')`, dir, dir)

	previous := config.Config.Interfaces.DeoVR
	t.Cleanup(func() { config.Config.Interfaces.DeoVR = previous })
	config.Config.Interfaces.DeoVR.Enabled = true
	config.Config.Interfaces.DeoVR.AuthEnabled = false
	server := questLibraryTestServer(openDB)
	const query = "&q=moon+rivers&sort=release&watched=false&watchLater=true&studio=Studio+A&studio=Studio+B&tag=A+%26+B&tag=Caf%C3%A9"
	for _, test := range []struct {
		name       string
		parameters string
		query      string
		offset     int
		wantID     uint
		wantLocal  bool
		wantNext   bool
	}{
		{name: "first matching scene and another page", offset: 0, wantID: 1, wantLocal: true, wantNext: true},
		{name: "second matching scene and final page", offset: 1, wantID: 3},
		{name: "positive local icon matches availability", parameters: "&availability=local", wantID: 1, wantLocal: true},
		{name: "missing local video skips first candidate", parameters: "&availability=missing", wantID: 3},
		{name: "unfinished viewing", parameters: "&inProgress=true", wantID: 1, wantLocal: true},
		{name: "no unfinished viewing", parameters: "&inProgress=false", wantID: 3},
		{name: "local results across batches", query: "&q=Batch+candidate", parameters: "&availability=local", wantID: 198, wantLocal: true, wantNext: true},
		{name: "local result offset across batches", query: "&q=Batch+candidate", parameters: "&availability=local", offset: 1, wantID: 302, wantLocal: true},
	} {
		t.Run(test.name, func(t *testing.T) {
			search := test.query
			if search == "" {
				search = query
			}
			path := fmt.Sprintf("/heresphere/quest/catalog?limit=1&offset=%d%s%s", test.offset, search, test.parameters)
			res := questLibraryRequest(server, path, "{}")
			var page questCatalogPage
			if res.Code != http.StatusOK || json.Unmarshal(res.Body.Bytes(), &page) != nil {
				t.Fatalf("HTTP %d: %s", res.Code, res.Body)
			}
			if len(page.Scenes) != 1 || page.Scenes[0].ID != test.wantID || page.Scenes[0].LocalVideoAvailable != test.wantLocal {
				t.Fatalf("expected scene %d with local=%v, got %+v", test.wantID, test.wantLocal, page.Scenes)
			}
			if (page.NextOffset != nil) != test.wantNext || test.wantNext && *page.NextOffset != test.offset+1 {
				t.Fatalf("incorrect continuation in %s", res.Body)
			}
		})
	}

	res := questLibraryRequest(server, "/heresphere/quest/catalog/filters", "{}")
	var choices struct {
		Studios []string
		Tags    []string
	}
	if res.Code != http.StatusOK || json.Unmarshal(res.Body.Bytes(), &choices) != nil {
		t.Fatalf("filter choices: HTTP %d: %s", res.Code, res.Body)
	}
	if !reflect.DeepEqual(choices.Studios, []string{"Studio A", "Studio B", "Studio C"}) ||
		!reflect.DeepEqual(choices.Tags, []string{"A & B", "Café", "Other"}) {
		t.Fatalf("incorrect ordinary scene filter choices: %+v", choices)
	}
}
