package api

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/emicklei/go-restful/v3"
	"github.com/jinzhu/gorm"
	"github.com/xbapps/xbvr/pkg/config"
	"github.com/xbapps/xbvr/pkg/models"
	"golang.org/x/crypto/bcrypt"
)

func TestQuestCatalogPagesIncludeScenesWithoutFilesAndRequirePlayerAuth(t *testing.T) {
	dbPath := filepath.Join(t.TempDir(), "catalog.db")
	openTestDB := func() (*gorm.DB, error) { return gorm.Open("sqlite3", dbPath) }
	db, err := openTestDB()
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	for _, query := range []string{
		`CREATE TABLE scenes (id INTEGER PRIMARY KEY, title TEXT, cover_url TEXT, duration INTEGER, release_date DATETIME, is_hidden BOOLEAN, is_available BOOLEAN, deleted_at DATETIME)`,
		`INSERT INTO scenes VALUES (1,'Available','cover.jpg',60,'2026-03-20',0,1,NULL), (2,'Hidden','',20,'2026-04-10',1,1,NULL), (3,'Missing video','',30,'2026-03-20',0,0,NULL), (4,'Removed','',20,'2026-04-01',0,1,'2026-04-01')`,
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
			ID        int    `json:"id"`
			Title     string `json:"title"`
			Thumbnail string `json:"thumbnailImage"`
			Duration  int    `json:"duration"`
		}
		NextOffset *int `json:"nextOffset"`
	}
	requestPage := func(query, credentials string) catalog {
		t.Helper()
		response := questLibraryRequest(server, "/heresphere/quest/catalog"+query, credentials)
		if response.Code != http.StatusOK {
			t.Fatalf("catalog HTTP %d: %s", response.Code, response.Body)
		}
		var page catalog
		if err := json.Unmarshal(response.Body.Bytes(), &page); err != nil {
			t.Fatal(err)
		}
		return page
	}

	pending := requestPage("", `{}`)
	denied := requestPage("", `{"username":"viewer","password":"wrong"}`)
	if pending.Access != 0 || denied.Access != -1 || len(pending.Scenes)+len(denied.Scenes) != 0 {
		t.Fatalf("catalog exposed without valid player credentials: %+v %+v", pending, denied)
	}

	const login = `{"username":"viewer","password":"test-password"}`
	first := requestPage("?offset=0&limit=1", login)
	if first.Access != 1 || len(first.Scenes) != 1 || first.Scenes[0].ID != 1 || first.Scenes[0].Duration != 3_600_000 ||
		!strings.Contains(first.Scenes[0].Thumbnail, "/imghm/1/") || first.NextOffset == nil || *first.NextOffset != 1 {
		t.Fatalf("first page mismatch: %+v", first)
	}
	second := requestPage("?offset=1&limit=1", login)
	if second.Access != 1 || len(second.Scenes) != 1 || second.Scenes[0].Title != "Missing video" || second.NextOffset != nil {
		t.Fatalf("second page mismatch: %+v", second)
	}
	empty := requestPage("?offset=2&limit=1", login)
	if empty.Access != 1 || empty.Scenes == nil || len(empty.Scenes) != 0 || empty.NextOffset != nil {
		t.Fatalf("empty page mismatch: %+v", empty)
	}
}

func TestQuestSceneDetailsOfferOnlyPresentLocalStreams(t *testing.T) {
	directory := t.TempDir()
	if err := os.WriteFile(filepath.Join(directory, "video.mp4"), []byte("video bytes"), 0600); err != nil {
		t.Fatal(err)
	}
	dbPath := filepath.Join(directory, "catalog.db")
	openTestDB := func() (*gorm.DB, error) { return gorm.Open("sqlite3", dbPath) }
	db, err := openTestDB()
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	for _, query := range []string{
		`CREATE TABLE scenes (id INTEGER PRIMARY KEY, title TEXT, cover_url TEXT, duration INTEGER, studio TEXT, synopsis TEXT, deleted_at DATETIME)`,
		`CREATE TABLE scene_cast (scene_id INTEGER, actor_id INTEGER)`,
		`CREATE TABLE actors (id INTEGER PRIMARY KEY, name TEXT, deleted_at DATETIME)`,
		`CREATE TABLE volumes (id INTEGER PRIMARY KEY, type TEXT, deleted_at DATETIME)`,
		`CREATE TABLE files (id INTEGER PRIMARY KEY, volume_id INTEGER, scene_id INTEGER, type TEXT, path TEXT, filename TEXT, video_height INTEGER, video_projection TEXT, video_duration REAL)`,
		`INSERT INTO scenes VALUES (1,'Playable','',60,'Studio','Scene description',NULL), (2,'Unavailable','image.jpg',30,'Studio','No local video',NULL)`,
		`INSERT INTO actors VALUES (1,'Performer',NULL)`,
		`INSERT INTO scene_cast VALUES (2,1)`,
		`INSERT INTO volumes VALUES (1,'local',NULL), (2,'putio',NULL)`,
	} {
		if err := db.Exec(query).Error; err != nil {
			t.Fatal(err)
		}
	}
	if err := db.Exec(`INSERT INTO files VALUES (8,1,1,'video',?,'video.mp4',1080,'flat',95.25), (9,1,2,'video',?,'missing.mp4',720,'flat',123), (10,2,2,'video','10','remote.mp4',720,'flat',150)`, directory, directory).Error; err != nil {
		t.Fatal(err)
	}
	previous := config.Config.Interfaces.DeoVR
	t.Cleanup(func() { config.Config.Interfaces.DeoVR = previous })
	config.Config.Interfaces.DeoVR.Enabled = true
	config.Config.Interfaces.DeoVR.AuthEnabled = false
	config.Config.Interfaces.DeoVR.TrackWatchTime = false
	server := questLibraryTestServer(openTestDB)

	type details struct {
		Title       string   `json:"title"`
		Duration    int      `json:"duration"`
		Description string   `json:"description"`
		Thumbnail   string   `json:"thumbnailImage"`
		Studio      string   `json:"studio"`
		Performers  []string `json:"performers"`
		Media       []struct {
			Sources []struct {
				URL        string `json:"url"`
				Projection string `json:"videoProjection"`
				Version    string `json:"version"`
			} `json:"sources"`
		} `json:"media"`
	}
	load := func(id string) details {
		t.Helper()
		response := questLibraryRequest(server, "/heresphere/quest/scenes/"+id, `{}`)
		if response.Code != http.StatusOK {
			t.Fatalf("details HTTP %d: %s", response.Code, response.Body)
		}
		var scene details
		if err := json.Unmarshal(response.Body.Bytes(), &scene); err != nil {
			t.Fatal(err)
		}
		return scene
	}
	playable := load("1")
	if playable.Title != "Playable" || playable.Duration != 95_250 || len(playable.Media) != 1 || len(playable.Media[0].Sources) != 1 {
		t.Fatalf("expected available video: %+v", playable)
	}
	if stream := playable.Media[0].Sources[0]; stream.URL != "/api/dms/file/8?dnt=true" || stream.Projection != "flat" || stream.Version == "" {
		t.Fatalf("expected a versioned XBVR stream: %+v", stream)
	}
	missing := load("2")
	if missing.Title != "Unavailable" || missing.Duration != 1_800_000 || missing.Description != "No local video" || missing.Studio != "Studio" ||
		len(missing.Performers) != 1 || missing.Performers[0] != "Performer" ||
		!strings.Contains(missing.Thumbnail, "/imghm/2/") || missing.Media == nil || len(missing.Media) != 0 {
		t.Fatalf("expected details and no playable stream for offline files: %+v", missing)
	}
	unknown := questLibraryRequest(server, "/heresphere/quest/scenes/999", `{}`)
	if unknown.Code != http.StatusNotFound {
		t.Fatalf("expected HTTP 404 for an unknown scene, got %d: %s", unknown.Code, unknown.Body)
	}
}

func questLibraryTestServer(openDB func() (*gorm.DB, error)) http.Handler {
	ws := new(restful.WebService).Path("/heresphere").Consumes(restful.MIME_JSON).Produces(restful.MIME_JSON)
	questLibraryResource{openDB: openDB}.routes(ws)
	container := restful.NewContainer()
	container.Add(ws)
	return container
}

func questLibraryRequest(server http.Handler, path, body string) *httptest.ResponseRecorder {
	req := httptest.NewRequest(http.MethodPost, path, strings.NewReader(body))
	req.Header.Set("Content-Type", "application/json")
	response := httptest.NewRecorder()
	server.ServeHTTP(response, req)
	return response
}

func migrateQuestCatalogFixture(t *testing.T, db *gorm.DB) {
	t.Helper()
	if err := db.AutoMigrate(&models.Scene{}, &models.File{}, &models.Volume{}, &models.History{}).Error; err != nil {
		t.Fatal(err)
	}
}
