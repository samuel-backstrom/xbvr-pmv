package api

import (
	"encoding/json"
	"net/http"
	"path/filepath"
	"testing"

	"github.com/jinzhu/gorm"
	"github.com/xbapps/xbvr/pkg/config"
	"golang.org/x/crypto/bcrypt"
)

func TestQuestContinueWatchingUsesXBVRUnfinishedScenes(t *testing.T) {
	dbPath := filepath.Join(t.TempDir(), "catalog.db")
	openTestDB := func() (*gorm.DB, error) { return gorm.Open("sqlite3", dbPath) }
	db, err := openTestDB()
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	for _, query := range []string{
		`CREATE TABLE scenes (id INTEGER PRIMARY KEY, title TEXT, cover_url TEXT, duration INTEGER, release_date DATETIME, last_opened DATETIME, is_hidden BOOLEAN, is_watched BOOLEAN, deleted_at DATETIME)`,
		`CREATE TABLE histories (scene_id INTEGER, duration REAL)`,
		`INSERT INTO scenes VALUES
			(1,'Older unfinished','',60,'2026-03-20','2026-04-04',0,0,NULL),
			(2,'Newer unfinished','',60,'2026-03-10','2026-04-05',0,0,NULL),
			(3,'Hidden unfinished','',60,'2026-03-25','2026-04-06',1,0,NULL),
			(4,'Completed','',60,'2026-03-25','2026-04-07',0,1,NULL),
			(5,'Briefly played','',60,'2026-03-24','2026-04-08',0,0,NULL),
			(6,'Never played','',60,'2026-03-22','0001-01-01 00:00:00+00:00',0,0,NULL)`,
		`INSERT INTO histories VALUES (1,200), (2,100), (2,80), (3,180), (4,200), (5,179)`,
	} {
		if err := db.Exec(query).Error; err != nil {
			t.Fatal(err)
		}
	}
	migrateQuestCatalogFixture(t, db)

	previous := config.Config.Interfaces.DeoVR
	t.Cleanup(func() { config.Config.Interfaces.DeoVR = previous })
	password, err := bcrypt.GenerateFromPassword([]byte("test-password"), bcrypt.MinCost)
	if err != nil {
		t.Fatal(err)
	}
	config.Config.Interfaces.DeoVR.Enabled = true
	config.Config.Interfaces.DeoVR.AuthEnabled = true
	config.Config.Interfaces.DeoVR.Username = "viewer"
	config.Config.Interfaces.DeoVR.Password = string(password)
	server := questLibraryTestServer(openTestDB)

	type catalog struct {
		Access int `json:"access"`
		Scenes []struct {
			ID uint `json:"id"`
		} `json:"scenes"`
		NextOffset *int `json:"nextOffset"`
	}
	load := func(query, credentials string) catalog {
		t.Helper()
		response := questLibraryRequest(server, "/heresphere/quest/catalog?view=in-progress"+query, credentials)
		if response.Code != http.StatusOK {
			t.Fatalf("catalog returned HTTP %d: %s", response.Code, response.Body)
		}
		var page catalog
		if err := json.Unmarshal(response.Body.Bytes(), &page); err != nil {
			t.Fatal(err)
		}
		return page
	}
	if denied := load("", `{}`); denied.Access != 0 || len(denied.Scenes) != 0 {
		t.Fatalf("Continue Watching was exposed without valid player credentials: %+v", denied)
	}
	const login = `{"username":"viewer","password":"test-password"}`
	first := load("&limit=1", login)
	if first.Access != 1 || len(first.Scenes) != 1 || first.Scenes[0].ID != 2 || first.NextOffset == nil || *first.NextOffset != 1 {
		t.Fatalf("expected the most recently viewed unfinished scene first: %+v", first)
	}
	second := load("&limit=1&offset=1", login)
	if second.Access != 1 || len(second.Scenes) != 1 || second.Scenes[0].ID != 1 || second.NextOffset != nil {
		t.Fatalf("expected only the older unfinished scene next: %+v", second)
	}
}
