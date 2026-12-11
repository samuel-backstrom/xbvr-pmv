package api

import (
	"encoding/json"
	"net/http"
	"net/url"
	"path/filepath"
	"reflect"
	"testing"

	"github.com/jinzhu/gorm"
	"github.com/xbapps/xbvr/pkg/config"
	"github.com/xbapps/xbvr/pkg/models"
)

func TestQuestSearchMatchesTitlePerformerOrStudio(t *testing.T) {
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
	for _, query := range []string{
		`INSERT INTO scenes (id, title, studio, release_date, is_hidden, is_available, deleted_at) VALUES
			(1, 'Moon Garden', 'Night Pictures', '2026-03-20', 0, 0, NULL),
			(2, 'The Library', 'Night Pictures', '2026-03-20', 0, 1, NULL),
			(3, 'River Walk', 'Blue Sky Films', '2026-03-20', 0, 1, NULL),
			(4, 'Moon Garden Outtakes', 'Night Pictures', '2026-04-20', 1, 1, NULL),
			(5, 'Gone from Moon Garden', 'Night Pictures', '2026-04-20', 0, 0, '2026-05-01'),
			(6, 'CAFÉ Walk', 'ÖSTRA Studio', '2026-03-20', 0, 0, NULL)`,
		`INSERT INTO actors (id, name) VALUES (10, 'Dara Bell'), (11, 'Dara Lee'), (12, 'ÉLODIE Åström')`,
		`INSERT INTO scene_cast (scene_id, actor_id) VALUES (2, 10), (2, 11), (6, 12)`,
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

	for _, test := range []struct {
		name  string
		query string
		ids   []uint
	}{
		{name: "title includes a scene without files and excludes hidden and deleted scenes", query: " moon garden ", ids: []uint{1}},
		{name: "performer only and one result when two performers match", query: "dara", ids: []uint{2}},
		{name: "studio only", query: "blue sky", ids: []uint{3}},
		{name: "mixed-case Unicode title", query: "cAfé", ids: []uint{6}},
		{name: "mixed-case Unicode studio", query: "öStra", ids: []uint{6}},
		{name: "mixed-case Unicode performer", query: "élodie åSTRÖM", ids: []uint{6}},
		{name: "accents remain significant", query: "cafe", ids: []uint{}},
		{name: "no matches", query: "unknown", ids: []uint{}},
		{name: "search characters are literal", query: "%", ids: []uint{}},
	} {
		t.Run(test.name, func(t *testing.T) {
			response := questLibraryRequest(server, "/heresphere/quest/catalog?q="+url.QueryEscape(test.query), "{}")
			if response.Code != http.StatusOK {
				t.Fatalf("catalog HTTP %d: %s", response.Code, response.Body)
			}
			var page questCatalogPage
			if err := json.Unmarshal(response.Body.Bytes(), &page); err != nil {
				t.Fatal(err)
			}
			ids := make([]uint, 0, len(page.Scenes))
			for _, scene := range page.Scenes {
				ids = append(ids, scene.ID)
			}
			if page.Access != 1 || page.Scenes == nil || page.NextOffset != nil || !reflect.DeepEqual(ids, test.ids) {
				t.Fatalf("search for %q returned IDs %v instead of %v: %+v", test.query, ids, test.ids, page)
			}
		})
	}

	response := questLibraryRequest(server, "/heresphere/quest/scenes/1", "{}")
	var details questSceneDetails
	if err := json.Unmarshal(response.Body.Bytes(), &details); err != nil {
		t.Fatalf("details HTTP %d: %s", response.Code, response.Body)
	}
	if response.Code != http.StatusOK || details.Access != 1 || details.Title != "Moon Garden" || details.Media == nil || len(details.Media) != 0 {
		t.Fatalf("expected shared details for a result without video: %+v", details)
	}
}
