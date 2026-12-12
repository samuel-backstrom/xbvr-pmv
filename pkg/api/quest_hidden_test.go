package api

import (
	"encoding/json"
	"net/http"
	"path/filepath"
	"testing"

	"github.com/jinzhu/gorm"
	"github.com/xbapps/xbvr/pkg/config"
)

func TestQuestOnlyShowsHiddenScenesInExplicitCatalog(t *testing.T) {
	dbPath := filepath.Join(t.TempDir(), "catalog.db")
	openTestDB := func() (*gorm.DB, error) { return gorm.Open("sqlite3", dbPath) }
	db, err := openTestDB()
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	for _, query := range []string{
		`CREATE TABLE scenes (id INTEGER PRIMARY KEY, title TEXT, cover_url TEXT, duration INTEGER, release_date DATETIME, is_hidden BOOLEAN, is_available BOOLEAN, deleted_at DATETIME)`,
		`INSERT INTO scenes VALUES (1,'Ordinary','',60,'2026-03-20',0,1,NULL), (2,'Hidden with no file','',20,'2026-04-10',1,0,NULL), (3,'Hidden with file','',30,'2026-03-20',1,1,NULL), (4,'Removed hidden','',20,'2026-04-01',1,1,'2026-04-01')`,
	} {
		if err := db.Exec(query).Error; err != nil {
			t.Fatal(err)
		}
	}
	migrateQuestCatalogFixture(t, db)

	previous := config.Config.Interfaces.DeoVR
	t.Cleanup(func() { config.Config.Interfaces.DeoVR = previous })
	config.Config.Interfaces.DeoVR.Enabled = true
	config.Config.Interfaces.DeoVR.AuthEnabled = false
	server := questLibraryTestServer(openTestDB)

	type catalog struct {
		Scenes []struct {
			ID uint `json:"id"`
		} `json:"scenes"`
		NextOffset *int `json:"nextOffset"`
	}
	for _, request := range []struct {
		query string
		id    uint
		next  bool
	}{
		{query: "?limit=1", id: 1},
		{query: "?limit=1&hidden=true", id: 2, next: true},
		{query: "?limit=1&hidden=true&offset=1", id: 3},
		{query: "?limit=1", id: 1},
	} {
		response := questLibraryRequest(server, "/heresphere/quest/catalog"+request.query, `{}`)
		if response.Code != http.StatusOK {
			t.Fatalf("catalog %s returned HTTP %d: %s", request.query, response.Code, response.Body)
		}
		var page catalog
		if err := json.Unmarshal(response.Body.Bytes(), &page); err != nil {
			t.Fatal(err)
		}
		if len(page.Scenes) != 1 || page.Scenes[0].ID != request.id ||
			(request.next && (page.NextOffset == nil || *page.NextOffset != 1)) ||
			(!request.next && page.NextOffset != nil) {
			t.Fatalf("unexpected catalog %s: %s", request.query, response.Body)
		}
	}
}
