package api

import (
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"reflect"
	"strings"
	"testing"

	"github.com/jinzhu/gorm"
	"github.com/xbapps/xbvr/pkg/config"
	"github.com/xbapps/xbvr/pkg/models"
	"golang.org/x/crypto/bcrypt"
)

func TestQuestWatchLaterUsesXbvrQueueOrderAndReflectsChanges(t *testing.T) {
	db, server := questWatchLaterTestServer(t)
	query := func(offset int, expected []uint, hasMore bool) {
		t.Helper()
		response := questLibraryRequest(server, fmt.Sprintf("/heresphere/quest/catalog?view=watch-later&offset=%d&limit=2", offset), questWatchLaterLogin)
		var page questCatalogPage
		if response.Code != http.StatusOK || json.Unmarshal(response.Body.Bytes(), &page) != nil {
			t.Fatalf("load queue: HTTP %d: %s", response.Code, response.Body)
		}
		ids := make([]uint, 0, len(page.Scenes))
		for _, scene := range page.Scenes {
			ids = append(ids, scene.ID)
		}
		if page.Access != 1 || !reflect.DeepEqual(ids, expected) || (page.NextOffset != nil) != hasMore {
			t.Fatalf("queue offset %d = %v, next offset %v, want %v (more: %v)", offset, ids, page.NextOffset, expected, hasMore)
		}
		if hasMore && *page.NextOffset != offset+2 {
			t.Fatalf("next offset = %d, want %d", *page.NextOffset, offset+2)
		}
	}

	query(0, []uint{2, 1}, true)
	query(2, []uint{4, 5}, false)
	if err := models.ReorderWatchLater(db, []uint{1, 2}); err != nil {
		t.Fatal(err)
	}
	query(0, []uint{1, 2}, true)
}

func questWatchLaterTestServer(t *testing.T) (*gorm.DB, http.Handler) {
	t.Helper()
	dbPath := filepath.Join(t.TempDir(), "watch-later.db")
	openTestDB := func() (*gorm.DB, error) { return gorm.Open("sqlite3", dbPath) }
	db, err := openTestDB()
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { db.Close() })
	for _, query := range []string{
		`CREATE TABLE scenes (id INTEGER PRIMARY KEY, scene_id TEXT, title TEXT, cover_url TEXT, duration INTEGER, release_date DATETIME, added_date DATETIME, is_hidden BOOLEAN, watchlist BOOLEAN, queue_position INTEGER, updated_at DATETIME, deleted_at DATETIME)`,
		`CREATE TABLE scene_cast (scene_id INTEGER, actor_id INTEGER)`,
		`CREATE TABLE actors (id INTEGER PRIMARY KEY, name TEXT, deleted_at DATETIME)`,
		`CREATE TABLE files (id INTEGER PRIMARY KEY, scene_id INTEGER, type TEXT)`,
		`INSERT INTO scenes (id, scene_id, title, release_date, added_date, is_hidden, watchlist, queue_position, deleted_at) VALUES
			(1, 'one', 'First by release date', '2026-03-25', '2026-03-03', 0, 1, 3, NULL),
			(2, 'two', 'Second by release date', '2026-03-24', '2026-03-03', 0, 1, 1, NULL),
			(3, 'three', 'Unsaved', '2026-03-23', '2026-03-03', 0, 0, 0, NULL),
			(4, 'four', 'Legacy unpositioned newer', '2026-03-22', '2026-03-02', 0, 1, 0, NULL),
			(5, 'five', 'Legacy unpositioned older', '2026-03-21', '2026-03-01', 0, 1, 0, NULL),
			(6, 'six', 'Hidden', '2026-03-20', '2026-03-03', 1, 1, 2, NULL),
			(7, 'seven', 'Deleted', '2026-03-19', '2026-03-03', 0, 1, 2, '2026-03-25')`,
	} {
		if err := db.Exec(query).Error; err != nil {
			t.Fatal(err)
		}
	}

	migrateQuestCatalogFixture(t, db)

	previous := config.Config.Interfaces.DeoVR
	allowTagImports := config.Config.Interfaces.Heresphere.AllowWatchlistUpdates
	t.Cleanup(func() {
		config.Config.Interfaces.DeoVR = previous
		config.Config.Interfaces.Heresphere.AllowWatchlistUpdates = allowTagImports
	})
	config.Config.Interfaces.Heresphere.AllowWatchlistUpdates = false
	password, err := bcrypt.GenerateFromPassword([]byte("test-password"), bcrypt.MinCost)
	if err != nil {
		t.Fatal(err)
	}
	config.Config.Interfaces.DeoVR.Enabled = true
	config.Config.Interfaces.DeoVR.AuthEnabled = true
	config.Config.Interfaces.DeoVR.Username = "viewer"
	config.Config.Interfaces.DeoVR.Password = string(password)
	return db, questLibraryTestServer(openTestDB)
}

const questWatchLaterLogin = `{"username":"viewer","password":"test-password"}`

func TestQuestWatchLaterSetsExplicitMembershipWithoutReorderingOnRetry(t *testing.T) {
	db, server := questWatchLaterTestServer(t)
	update := func(id int, payload string, status int) *httptest.ResponseRecorder {
		t.Helper()
		response := questLibraryRequest(server, fmt.Sprintf("/heresphere/quest/scenes/%d/watch-later", id), payload)
		if response.Code != status {
			t.Fatalf("update %d: HTTP %d, want %d: %s", id, response.Code, status, response.Body)
		}
		return response
	}
	details := func(id int, saved bool) {
		t.Helper()
		response := questLibraryRequest(server, fmt.Sprintf("/heresphere/quest/scenes/%d", id), questWatchLaterLogin)
		var scene struct {
			Access     int   `json:"access"`
			WatchLater *bool `json:"watchLater"`
			Media      []any `json:"media"`
		}
		if response.Code != http.StatusOK || json.Unmarshal(response.Body.Bytes(), &scene) != nil ||
			scene.Access != 1 || scene.WatchLater == nil || *scene.WatchLater != saved || scene.Media == nil || len(scene.Media) != 0 {
			t.Fatalf("scene %d: expected saved=%v and no streams, got HTTP %d: %s", id, saved, response.Code, response.Body)
		}
	}

	const save = `{"username":"viewer","password":"test-password","watchLater":true}`
	const remove = `{"username":"viewer","password":"test-password","watchLater":false}`
	if response := update(3, `{"watchLater":true}`, http.StatusOK); !strings.Contains(response.Body.String(), `"access": 0`) {
		t.Fatalf("expected login requirement: %s", response.Body)
	}
	if response := update(3, `{"username":"viewer","password":"wrong","watchLater":true}`, http.StatusOK); !strings.Contains(response.Body.String(), `"access": -1`) {
		t.Fatalf("expected denied login: %s", response.Body)
	}
	update(3, questWatchLaterLogin, http.StatusBadRequest)
	update(999, save, http.StatusNotFound)
	details(3, false)
	response := update(3, save, http.StatusOK)
	var result struct {
		Access     int   `json:"access"`
		WatchLater *bool `json:"watchLater"`
	}
	if json.Unmarshal(response.Body.Bytes(), &result) != nil || result.Access != 1 || result.WatchLater == nil || !*result.WatchLater {
		t.Fatalf("save should report membership: %s", response.Body)
	}
	details(3, true)
	update(2, save, http.StatusOK)
	pageResponse := questLibraryRequest(server, "/heresphere/quest/catalog?view=watch-later", questWatchLaterLogin)
	var page questCatalogPage
	if pageResponse.Code != http.StatusOK || json.Unmarshal(pageResponse.Body.Bytes(), &page) != nil || len(page.Scenes) != 5 ||
		page.Scenes[0].ID != 2 || page.Scenes[1].ID != 1 || page.Scenes[2].ID != 3 {
		t.Fatalf("existing item should keep position and new item should append after positioned items: %s", pageResponse.Body)
	}
	if err := db.Exec(`CREATE TRIGGER reject_watchlist BEFORE UPDATE OF watchlist ON scenes WHEN new.id = 3 BEGIN SELECT RAISE(FAIL, 'test rejection'); END`).Error; err != nil {
		t.Fatal(err)
	}
	update(3, remove, http.StatusInternalServerError)
	details(3, true)
	if err := db.Exec("DROP TRIGGER reject_watchlist").Error; err != nil {
		t.Fatal(err)
	}
	update(3, remove, http.StatusOK)
	details(3, false)
}

func TestQuestWatchLaterConcurrentSavesAllAppend(t *testing.T) {
	db, server := questWatchLaterTestServer(t)
	const count = 12
	for id := 100; id < 100+count; id++ {
		if err := db.Exec(`INSERT INTO scenes (id, is_hidden, watchlist, queue_position) VALUES (?, 0, 0, 0)`, id).Error; err != nil {
			t.Fatal(err)
		}
	}

	start := make(chan struct{})
	responses := make(chan *httptest.ResponseRecorder, count)
	for id := 100; id < 100+count; id++ {
		go func(id int) {
			<-start
			responses <- questLibraryRequest(server, fmt.Sprintf("/heresphere/quest/scenes/%d/watch-later", id),
				`{"username":"viewer","password":"test-password","watchLater":true}`)
		}(id)
	}
	close(start)
	for range count {
		response := <-responses
		var state questWatchLaterResponse
		if response.Code != http.StatusOK || json.Unmarshal(response.Body.Bytes(), &state) != nil || !state.WatchLater {
			t.Errorf("append failed: HTTP %d: %s", response.Code, response.Body)
		}
	}

	response := questLibraryRequest(server, "/heresphere/quest/catalog?view=watch-later&limit=100", questWatchLaterLogin)
	var page questCatalogPage
	if response.Code != http.StatusOK || json.Unmarshal(response.Body.Bytes(), &page) != nil || len(page.Scenes) != count+4 {
		t.Fatalf("expected all appends in the shared queue: HTTP %d: %s", response.Code, response.Body)
	}
	if page.Scenes[0].ID != 2 || page.Scenes[1].ID != 1 || page.Scenes[count+2].ID != 4 || page.Scenes[count+3].ID != 5 {
		t.Fatalf("appends moved existing queue entries: %s", response.Body)
	}
}

func TestQuestWatchLaterSharesReordersAndTogglesWithWebQueue(t *testing.T) {
	db, server := questWatchLaterTestServer(t)
	var stale models.Scene
	if err := db.First(&stale, 3).Error; err != nil {
		t.Fatal(err)
	}
	if err := db.Exec("UPDATE scenes SET added_date = '2026-03-26' WHERE id = 3").Error; err != nil {
		t.Fatal(err)
	}
	const save = `{"username":"viewer","password":"test-password","watchLater":true}`
	const updateURL = "/heresphere/quest/scenes/3/watch-later"
	if response := questLibraryRequest(server, updateURL, save); response.Code != http.StatusOK {
		t.Fatalf("save: HTTP %d: %s", response.Code, response.Body)
	}
	if err := stale.ToggleWatchLater(db); err != nil {
		t.Fatal(err)
	}
	response := questLibraryRequest(server, "/heresphere/quest/scenes/3", questWatchLaterLogin)
	var scene questSceneDetails
	if response.Code != http.StatusOK || json.Unmarshal(response.Body.Bytes(), &scene) != nil || scene.WatchLater {
		t.Fatalf("web toggle should read current membership: HTTP %d: %s", response.Code, response.Body)
	}

	if response := questLibraryRequest(server, updateURL, save); response.Code != http.StatusOK {
		t.Fatalf("save: HTTP %d: %s", response.Code, response.Body)
	}
	if err := models.ReorderWatchLater(db, []uint{4, 5, 1, 2}); err != nil {
		t.Fatal(err)
	}
	response = questLibraryRequest(server, "/heresphere/quest/catalog?view=watch-later", questWatchLaterLogin)
	var page questCatalogPage
	if response.Code != http.StatusOK || json.Unmarshal(response.Body.Bytes(), &page) != nil || len(page.Scenes) != 5 {
		t.Fatalf("catalog should contain all saved scenes: HTTP %d: %s", response.Code, response.Body)
	}
	for index, expected := range []uint{4, 5, 1, 2, 3} {
		if page.Scenes[index].ID != expected {
			t.Fatalf("latest save should follow the browser's reordered scenes: %s", response.Body)
		}
	}
}
