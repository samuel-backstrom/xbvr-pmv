package api

import (
	"encoding/json"
	"fmt"
	"net/http"
	"path/filepath"
	"testing"

	"github.com/jinzhu/gorm"
	"github.com/xbapps/xbvr/pkg/config"
	"github.com/xbapps/xbvr/pkg/models"
)

func TestQuestCatalogSortsBeforePagingWithOrWithoutSearch(t *testing.T) {
	dbPath := filepath.Join(t.TempDir(), "catalog.db")
	openTestDB := func() (*gorm.DB, error) { return models.OpenDB("sqlite3", dbPath) }
	db, err := openTestDB()
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	if err := db.AutoMigrate(&models.Scene{}, &models.Actor{}, &models.File{}).Error; err != nil {
		t.Fatal(err)
	}
	migrateQuestCatalogFixture(t, db)
	for _, query := range []string{
		`INSERT INTO scenes (id, title, studio, release_date, added_date, duration, is_hidden) VALUES
			(1, 'zeta', 'Moon Studios', '2026-03-01', '2026-03-01', 10, 0),
			(2, 'Alpha', 'Other Studios', '2026-02-01', '2026-01-01', 40, 0),
			(3, 'alpha', 'Moon Studios', '2026-03-01', '2026-04-01', 40, 0),
			(4, 'Beta Moon', 'Other Studios', '2026-01-01', '2026-04-01', 45, 0),
			(5, 'Arena Moon', 'Moon Studios', '2026-05-01', '2026-05-01', 50, 1),
			(6, 'Book', 'Other Studios', '2026-04-01', '2026-05-01', 50, 0),
			(7, 'äther', 'Other Studios', '2026-04-01', '2026-05-01', 50, 1),
			(8, 'Äther', 'Other Studios', '2026-04-01', '2026-05-01', 50, 1)`,
		`INSERT INTO actors (id, name) VALUES (10, 'Moon Rivers')`,
		`INSERT INTO scene_cast (scene_id, actor_id) VALUES (2, 10)`,
	} {
		if err := db.Exec(query).Error; err != nil {
			t.Fatal(err)
		}
	}

	previous := config.Config.Interfaces.DeoVR
	t.Cleanup(func() { config.Config.Interfaces.DeoVR = previous })
	config.Config.Interfaces.DeoVR.Enabled = true
	config.Config.Interfaces.DeoVR.AuthEnabled = false
	server := questLibraryTestServer(openTestDB)
	for _, test := range []struct {
		name       string
		parameters string
		ids        []uint
	}{
		{name: "default newest release", ids: []uint{6, 1, 3, 2, 4}},
		{name: "newest release with search", parameters: "&sort=release&q=moon", ids: []uint{1, 3, 2, 4}},
		{name: "recently added with search", parameters: "&sort=added&q=moon", ids: []uint{3, 4, 1, 2}},
		{name: "title with search", parameters: "&sort=title&q=moon", ids: []uint{2, 3, 4, 1}},
		{name: "title ties across accented case", parameters: "&sort=title&hidden=true", ids: []uint{5, 7, 8}},
		{name: "longest duration with search", parameters: "&sort=duration&q=moon", ids: []uint{4, 2, 3, 1}},
		{name: "longest duration without search", parameters: "&sort=duration", ids: []uint{6, 4, 2, 3, 1}},
	} {
		t.Run(test.name, func(t *testing.T) {
			const limit = 1
			for offset, expectedID := range test.ids {
				path := fmt.Sprintf("/heresphere/quest/catalog?limit=%d&offset=%d%s", limit, offset, test.parameters)
				response := questLibraryRequest(server, path, "{}")
				if response.Code != http.StatusOK {
					t.Fatalf("catalog HTTP %d: %s", response.Code, response.Body)
				}
				var page questCatalogPage
				if err := json.Unmarshal(response.Body.Bytes(), &page); err != nil {
					t.Fatal(err)
				}
				if len(page.Scenes) != 1 || page.Scenes[0].ID != expectedID {
					t.Fatalf("offset %d: got %+v, want scene %d", offset, page.Scenes, expectedID)
				}
				if offset == len(test.ids)-1 {
					if page.NextOffset != nil {
						t.Fatalf("offset %d: unexpected next page", offset)
					}
				} else if page.NextOffset == nil || *page.NextOffset != offset+limit {
					t.Fatalf("offset %d: expected next page at %d", offset, offset+limit)
				}
			}
		})
	}

	response := questLibraryRequest(server, "/heresphere/quest/catalog?sort=unknown", "{}")
	if response.Code != http.StatusBadRequest {
		t.Fatalf("invalid sort HTTP %d: %s", response.Code, response.Body)
	}
}
