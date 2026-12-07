package session

import (
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"strings"
	"sync"
	"time"
	"unicode"

	"github.com/jinzhu/gorm"
	"github.com/xbapps/xbvr/pkg/models"
)

// Resolve unknown SLR IDs asynchronously so a network request never blocks the
// remote heartbeat. Only a unique, exact title and studio match is accepted.
var slrResolution = struct {
	sync.Mutex
	entries map[string]slrResolutionEntry
}{entries: make(map[string]slrResolutionEntry)}

type slrResolutionEntry struct {
	sceneID    uint
	retryAfter time.Time
	pending    bool
}

var slrHTTPClient = &http.Client{Timeout: 5 * time.Second}

func resolveSLRScene(id string) uint {
	slrResolution.Lock()
	entry, ok := slrResolution.entries[id]
	if ok && (entry.pending || time.Now().Before(entry.retryAfter)) {
		slrResolution.Unlock()
		return entry.sceneID
	}
	slrResolution.entries[id] = slrResolutionEntry{pending: true}
	slrResolution.Unlock()
	go func() {
		sceneID := lookupSLRScene(id)
		delay := time.Minute
		if sceneID != 0 {
			delay = time.Hour
		}
		slrResolution.Lock()
		slrResolution.entries[id] = slrResolutionEntry{sceneID: sceneID, retryAfter: time.Now().Add(delay)}
		slrResolution.Unlock()
	}()
	return 0
}

func lookupSLRScene(id string) uint {
	var body struct {
		Data struct {
			ID     int    `json:"id"`
			Title  string `json:"title"`
			Studio struct {
				Name string `json:"name"`
			} `json:"studio"`
		} `json:"data"`
	}
	for _, project := range []string{"1", "0", "3", "4"} {
		req, err := http.NewRequest(http.MethodGet, "https://api.sexlikereal.com/v3/scenes/"+id, nil)
		if err != nil {
			return 0
		}
		req.Header.Set("User-Agent", "Mozilla/5.0")
		req.Header.Set("Client-Type", "web")
		req.Header.Set("project", project)
		resp, err := slrHTTPClient.Do(req)
		if err != nil {
			return 0
		}
		if resp.StatusCode == http.StatusOK {
			err = json.NewDecoder(io.LimitReader(resp.Body, 2<<20)).Decode(&body)
			resp.Body.Close()
			if err != nil {
				return 0
			}
			break
		}
		resp.Body.Close()
		if resp.StatusCode != http.StatusNotFound {
			return 0
		}
	}
	if fmt.Sprint(body.Data.ID) != id || body.Data.Title == "" || body.Data.Studio.Name == "" {
		return 0
	}
	db, err := models.GetDB()
	if err != nil {
		return 0
	}
	defer db.Close()
	return matchSLRScene(db, body.Data.Title, body.Data.Studio.Name)
}

func matchSLRScene(db *gorm.DB, title, studio string) uint {
	var scenes []models.Scene
	if db.Where("lower(title) = lower(?)", title).Find(&scenes).Error != nil {
		return 0
	}
	normalized := normalizeStudio(studio)
	if normalized == "" {
		return 0
	}
	var id uint
	for _, scene := range scenes {
		if normalizeStudio(scene.Site) != normalized && normalizeStudio(scene.Studio) != normalized {
			continue
		}
		if id != 0 && id != scene.ID {
			return 0
		}
		id = scene.ID
	}
	return id
}

func normalizeStudio(name string) string {
	return strings.Map(func(r rune) rune {
		if unicode.IsLetter(r) || unicode.IsNumber(r) {
			return unicode.ToLower(r)
		}
		return -1
	}, name)
}

// existingSLRScene combines direct IDs and approved alternate links. Different
// links to the same scene are harmless; conflicting scenes are ambiguous.
func existingSLRScene(db *gorm.DB, id string) (uint, bool) {
	ids := []string{"slr-" + id, "slr-gay-" + id, "slr-trans-" + id}
	var scenes []models.Scene
	if err := db.Where("scene_id IN (?)", ids).Find(&scenes).Error; err != nil {
		return 0, true
	}
	matches := map[uint]bool{}
	for _, scene := range scenes {
		matches[scene.ID] = true
	}
	var links []models.ExternalReferenceLink
	if err := db.Where("internal_table = ? AND external_id IN (?) AND external_source LIKE ? AND match_type <> ?", "scenes", ids, "alternate scene %", -1).Find(&links).Error; err != nil {
		return 0, true
	}
	for _, link := range links {
		var scene models.Scene
		if db.Select("id").Where("id = ?", link.InternalDbId).First(&scene).Error == nil {
			matches[scene.ID] = true
		}
	}
	if len(matches) != 1 {
		return 0, len(matches) > 1
	}
	for id := range matches {
		return id, false
	}
	return 0, false
}
