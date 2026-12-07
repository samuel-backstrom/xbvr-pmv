package api

import (
	"math"
	"testing"
	"time"

	"github.com/jinzhu/gorm"
	_ "github.com/jinzhu/gorm/dialects/sqlite"
)

func TestMostWatchedPerformersCountDistinctQualifiedScenes(t *testing.T) {
	db, err := gorm.Open("sqlite3", ":memory:")
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	for _, statement := range []string{
		`CREATE TABLE scenes (id INTEGER PRIMARY KEY, deleted_at DATETIME, site TEXT, is_hidden BOOLEAN, is_watched BOOLEAN)`,
		`CREATE TABLE histories (scene_id INTEGER, duration REAL)`,
		`CREATE TABLE actors (id INTEGER PRIMARY KEY, name TEXT, image_url TEXT)`,
		`CREATE TABLE scene_cast (scene_id INTEGER, actor_id INTEGER)`,
		`INSERT INTO actors VALUES (1, 'Actor A', 'a.jpg'), (2, 'Actor B', ''), (3, 'Actor C', '')`,
		`INSERT INTO scenes VALUES (1,NULL,'Test',0,1),(2,NULL,'Test',0,1),(3,NULL,'Test',0,0),(4,NULL,'Test',0,0),
			(5,NULL,'Test',0,0),(6,NULL,'Test',1,1),(7,'2020-01-01','Test',0,1),(8,NULL,'CustomVR',0,1)`,
		`INSERT INTO histories VALUES (1,120),(1,180),(3,60.1),(4,0),(5,60),(6,240),(7,240),(8,240)`,
		`INSERT INTO scene_cast VALUES (1,1),(1,1),(2,1),(3,1),(4,1),(5,1),(6,1),(7,1),(8,1),(1,2),(3,2),(4,3)`,
	} {
		if err := db.Exec(statement).Error; err != nil {
			t.Fatal(err)
		}
	}
	performers, err := loadMostWatchedPerformers(db)
	if err != nil {
		t.Fatal(err)
	}
	if len(performers) != 2 || performers[0].ID != 1 || performers[0].Scenes != 3 || performers[1].ID != 2 || performers[1].Scenes != 2 {
		t.Fatalf("unexpected performer totals: %+v", performers)
	}
}

func TestDeoVRStatisticsUseMeasuredDuration(t *testing.T) {
	db, err := gorm.Open("sqlite3", ":memory:")
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	for _, statement := range []string{
		`CREATE TABLE scenes (id INTEGER PRIMARY KEY, deleted_at DATETIME, site TEXT)`,
		`CREATE TABLE histories (scene_id INTEGER, time_start DATETIME, duration REAL, source TEXT)`,
		`INSERT INTO scenes (id, site) VALUES (1, 'Test'), (2, 'Test')`,
		`INSERT INTO histories (scene_id, time_start, duration, source) VALUES
			(1, '2026-09-28 08:00:00', 60, NULL),
			(2, '2026-09-28 08:01:00', 30, 'deovr'),
			(1, '2026-09-28 08:02:00', 20, NULL)`,
	} {
		if err := db.Exec(statement).Error; err != nil {
			t.Fatal(err)
		}
	}
	var result struct {
		Seconds float64 `gorm:"column:seconds"`
	}
	if err := db.Raw(playbackHistorySQL + ` SELECT watch_seconds AS seconds FROM playback_intervals WHERE scene_id = 2`).Scan(&result).Error; err != nil {
		t.Fatal(err)
	}
	if result.Seconds != 30 {
		t.Fatalf("DeoVR watch seconds = %.1f, want 30", result.Seconds)
	}
}

func TestCurrentStatisticsStreak(t *testing.T) {
	now := time.Date(2026, time.August, 14, 18, 0, 0, 0, time.Local)
	tests := []struct {
		name string
		days []statisticsDate
		want int
	}{
		{name: "empty", want: 0},
		{name: "continues today", days: []statisticsDate{{Date: "2026-08-12"}, {Date: "2026-08-13"}, {Date: "2026-08-14"}}, want: 3},
		{name: "continues from yesterday", days: []statisticsDate{{Date: "2026-08-11"}, {Date: "2026-08-12"}, {Date: "2026-08-13"}}, want: 3},
		{name: "stops at gap", days: []statisticsDate{{Date: "2026-08-10"}, {Date: "2026-08-12"}, {Date: "2026-08-13"}}, want: 2},
		{name: "expired", days: []statisticsDate{{Date: "2026-08-11"}, {Date: "2026-08-12"}}, want: 0},
	}

	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			if got := currentStatisticsStreak(test.days, now); got != test.want {
				t.Fatalf("currentStatisticsStreak() = %d, want %d", got, test.want)
			}
		})
	}
}

func TestPlaybackHistoryDoesNotCountGaps(t *testing.T) {
	db, err := gorm.Open("sqlite3", ":memory:")
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	for _, q := range []string{
		`CREATE TABLE scenes (id INTEGER PRIMARY KEY, deleted_at DATETIME, site TEXT)`,
		`CREATE TABLE histories (scene_id INTEGER, time_start DATETIME, duration REAL, source TEXT)`,
		`INSERT INTO scenes VALUES (1, NULL, 'Test')`,
		`INSERT INTO histories VALUES (1, '2026-10-26 21:48:46', 766, NULL), (1, '2026-10-26 23:02:37', 914, NULL)`,
	} {
		if err := db.Exec(q).Error; err != nil {
			t.Fatal(err)
		}
	}
	var result struct{ Seconds float64 }
	if err := db.Raw(playbackHistorySQL + ` SELECT SUM(watch_seconds) AS seconds FROM playback_intervals`).Scan(&result).Error; err != nil {
		t.Fatal(err)
	}
	if math.Abs(result.Seconds-1680) > 0.01 {
		t.Fatalf("seconds = %v, want 1680", result.Seconds)
	}
}

func TestWeeklyLongestSession(t *testing.T) {
	db, err := gorm.Open("sqlite3", ":memory:")
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	for _, q := range []string{
		`CREATE TABLE scenes (id INTEGER PRIMARY KEY, deleted_at DATETIME, site TEXT)`,
		`CREATE TABLE histories (scene_id INTEGER, time_start DATETIME, duration REAL, source TEXT)`,
		`INSERT INTO scenes VALUES (1,NULL,'Test')`,
	} {
		if err := db.Exec(q).Error; err != nil {
			t.Fatal(err)
		}
	}
	totals, err := loadStatisticsTrendTotals(db)
	if err != nil {
		t.Fatal(err)
	}
	if totals.CurrentLongestSession != 0 || totals.PreviousLongestSession != 0 {
		t.Fatal("empty weekly maximum must be zero")
	}
	if err := db.Exec(`INSERT INTO histories VALUES
  (1,datetime(date('now','-1 days') || ' 12:00:00'),300,'deovr'),
  (1,datetime(date('now','-1 days') || ' 12:10:00'),400,'deovr'),
  (1,datetime(date('now','-3 days') || ' 12:00:00'),600,'deovr'),
  (1,datetime(date('now','-8 days') || ' 12:00:00'),900,'deovr')`).Error; err != nil {
		t.Fatal(err)
	}
	totals, err = loadStatisticsTrendTotals(db)
	if err != nil {
		t.Fatal(err)
	}
	if math.Abs(totals.CurrentLongestSession-700) > .01 || math.Abs(totals.PreviousLongestSession-900) > .01 {
		t.Fatalf("weekly session maxima: current=%v previous=%v, want 700 and 900", totals.CurrentLongestSession, totals.PreviousLongestSession)
	}
	if math.Abs(totals.CurrentSession-650) > .01 {
		t.Fatalf("average session changed: %v", totals.CurrentSession)
	}
}

func TestCalendarWeekBounds(t *testing.T) {
	for _, tc := range []struct{ now, start, previous, end string }{
		{"2026-10-25T23:59:00Z", "2026-10-19", "2026-10-12", "2026-10-26"},
		{"2026-10-26T00:00:00Z", "2026-10-26", "2026-10-19", "2026-10-27"},
		{"2027-01-01T12:00:00Z", "2026-12-28", "2026-12-21", "2027-01-02"},
	} {
		now, err := time.Parse(time.RFC3339, tc.now)
		if err != nil {
			t.Fatal(err)
		}
		start, previous, end := calendarWeekBounds(now)
		if start != tc.start || previous != tc.previous || end != tc.end {
			t.Errorf("%s: got %s %s %s", tc.now, start, previous, end)
		}
	}
}

func TestCalendarWeekTrendTotals(t *testing.T) {
	db, err := gorm.Open("sqlite3", ":memory:")
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	for _, q := range []string{
		`CREATE TABLE scenes (id INTEGER PRIMARY KEY, deleted_at DATETIME, site TEXT)`,
		`CREATE TABLE histories (scene_id INTEGER, time_start DATETIME, duration REAL, source TEXT)`,
		`INSERT INTO scenes VALUES (1,NULL,'Test'),(2,NULL,'Test')`,
		`INSERT INTO histories VALUES (1,'2026-10-18 12:00:00',100,'deovr'),(1,'2026-10-25 12:00:00',200,'deovr'),(2,'2026-10-26 12:00:00',300,'deovr'),(2,'2026-10-27 12:00:00',400,'deovr')`,
	} {
		if err := db.Exec(q).Error; err != nil {
			t.Fatal(err)
		}
	}
	totals, err := loadCalendarWeekTrendTotals(db, "2026-10-19", "2026-10-26", "2026-10-27")
	if err != nil {
		t.Fatal(err)
	}
	if totals.CurrentWatchSeconds != 300 || totals.PreviousWatchSeconds != 200 || totals.CurrentVideos != 1 || totals.PreviousVideos != 1 || totals.CurrentLongestSession != 300 || totals.PreviousLongestSession != 200 {
		t.Fatalf("unexpected calendar totals: %+v", totals)
	}
}
