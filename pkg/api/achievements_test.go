package api

import (
	"testing"

	"github.com/jinzhu/gorm"
	_ "github.com/jinzhu/gorm/dialects/sqlite"
)

func TestLoadAchievementTotalsMostDailySessions(t *testing.T) {
	db, err := gorm.Open("sqlite3", ":memory:")
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()

	statements := []string{
		`CREATE TABLE scenes (id INTEGER PRIMARY KEY, deleted_at DATETIME, site TEXT, is_watched BOOLEAN)`,
		`CREATE TABLE histories (scene_id INTEGER, time_start DATETIME, duration REAL, source TEXT)`,
		`CREATE TABLE scene_cast (scene_id INTEGER, actor_id INTEGER)`,
		`INSERT INTO scenes (id, site, is_watched) VALUES (1, 'Test', 0)`,
		`INSERT INTO histories (scene_id, time_start, duration) VALUES
			(1, '2026-08-14 08:00:00', 60),
			(1, '2026-08-14 08:01:00', 60),
			(1, '2026-08-14 10:00:00', 60),
			(1, '2026-08-14 10:01:00', 60),
			(1, '2026-08-14 13:00:00', 60),
			(1, '2026-08-14 13:01:00', 60),
			(1, '2026-08-15 09:00:00', 60)`,
	}
	for _, statement := range statements {
		if err := db.Exec(statement).Error; err != nil {
			t.Fatal(err)
		}
	}

	totals, err := loadAchievementTotals(db)
	if err != nil {
		t.Fatal(err)
	}
	if totals.MostDailySessions != 3 {
		t.Fatalf("MostDailySessions = %d, want 3", totals.MostDailySessions)
	}
}
