package api

import (
	"testing"

	"github.com/jinzhu/gorm"
	_ "github.com/jinzhu/gorm/dialects/sqlite"
)

func TestWatchHistoryRequiresMoreThanOneMinute(t *testing.T) {
	db, err := gorm.Open("sqlite3", ":memory:")
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	for _, sql := range []string{
		`CREATE TABLE scenes (id INTEGER PRIMARY KEY, deleted_at DATETIME, site TEXT, studio TEXT, title TEXT, cover_url TEXT, is_watched BOOLEAN)`,
		`CREATE TABLE histories (id INTEGER PRIMARY KEY, scene_id INTEGER, time_start DATETIME, duration REAL)`,
		`INSERT INTO scenes (id, site, is_watched) VALUES (1, 'Test', 0), (2, 'Test', 0), (3, 'Test', 0), (4, 'Test', 1), (5, 'CustomVR', 0), (6, 'Test', 0), (7, 'Test', 0)`,
		`UPDATE scenes SET deleted_at = '2026-10-27' WHERE id = 6`,
		`INSERT INTO histories VALUES
			(1, 1, '2026-10-27 10:00:00', 0),
			(2, 2, '2026-10-27 10:00:00', 60),
			(3, 3, '2026-10-27 10:00:00', 60.1),
			(4, 3, '2026-10-27 11:00:00', 90),
			(5, 3, '2026-10-27 12:00:00', 5),
			(6, 4, '2026-10-27 10:00:00', 10),
			(7, 5, '2026-10-27 10:00:00', 120),
			(8, 6, '2026-10-27 10:00:00', 120),
			(9, 7, '2026-10-27 10:00:00', 60.1),
			(10, 2, '2026-10-27 11:00:00', 30)`,
	} {
		if err := db.Exec(sql).Error; err != nil {
			t.Fatal(err)
		}
	}

	first, err := listWatchHistory(db, 1, 0)
	if err != nil {
		t.Fatal(err)
	}
	if first.Total != 2 || len(first.Entries) != 1 {
		t.Fatalf("first page = %+v, want two scenes total and one entry", first)
	}
	if entry := first.Entries[0]; entry.SceneID != 3 || entry.ID != 4 || entry.Duration != 90 {
		t.Fatalf("latest qualifying entry = %+v, want history 4 for scene 3", entry)
	}
	second, err := listWatchHistory(db, 1, 1)
	if err != nil {
		t.Fatal(err)
	}
	if second.Total != 2 || len(second.Entries) != 1 || second.Entries[0].SceneID != 7 {
		t.Fatalf("second page = %+v, want scene 7 (60.1 seconds qualifies)", second)
	}
}
