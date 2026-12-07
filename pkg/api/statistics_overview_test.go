package api

import (
	"github.com/jinzhu/gorm"
	"testing"
	"time"
)

func TestOverviewCalendarBounds(t *testing.T) {
	now := time.Date(2026, 1, 1, 12, 0, 0, 0, time.UTC)
	for _, tc := range []struct{ period, start, end, previous string }{{"week", "2025-12-29", "2026-01-05", "2025-12-22"}, {"month", "2026-01-01", "2026-02-01", "2025-12-01"}, {"year", "2026-01-01", "2027-01-01", "2025-01-01"}} {
		a, b, p, e := overviewBounds(tc.period, now)
		if e != nil || a.Format("2006-01-02") != tc.start || b.Format("2006-01-02") != tc.end || p.Format("2006-01-02") != tc.previous {
			t.Fatalf("%s: %v %v %v %v", tc.period, a, b, p, e)
		}
	}
}
func TestOverviewPeriodsAndRankings(t *testing.T) {
	db, err := gorm.Open("sqlite3", ":memory:")
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	for _, q := range []string{`CREATE TABLE scenes(id INTEGER PRIMARY KEY, deleted_at DATETIME, site TEXT, is_watched BOOLEAN, title TEXT, cover_url TEXT)`, `CREATE TABLE histories(scene_id INTEGER,time_start DATETIME,duration REAL,source TEXT)`, `CREATE TABLE actors(id INTEGER PRIMARY KEY,name TEXT,image_url TEXT)`, `CREATE TABLE scene_cast(scene_id INTEGER,actor_id INTEGER)`, `CREATE TABLE tags(id INTEGER PRIMARY KEY,name TEXT)`, `CREATE TABLE scene_tags(scene_id INTEGER,tag_id INTEGER)`, `INSERT INTO scenes VALUES(1,NULL,'Site A',0,'One',''),(2,NULL,'Site B',1,'Two',''),(3,NULL,'Site A',1,'Three','')`, `INSERT INTO actors VALUES(1,'Alice','')`, `INSERT INTO scene_cast VALUES(1,1),(2,1)`, `INSERT INTO tags VALUES(1,'Theme')`, `INSERT INTO scene_tags VALUES(1,1)`, `INSERT INTO histories VALUES(1,'2026-01-01 12:00:00',60,'deovr'),(1,'2026-01-01 12:01:00',30,'deovr'),(2,'2025-12-30 12:00:00',90,'deovr')`} {
		if err = db.Exec(q).Error; err != nil {
			t.Fatal(err)
		}
	}
	out, err := overviewLoad(db, "month", time.Date(2026, 1, 2, 0, 0, 0, 0, time.UTC), 2026)
	if err != nil {
		t.Fatal(err)
	}
	if out.Current.WatchSeconds != 90 || out.Current.Scenes != 1 || out.Previous.Scenes != 1 || out.MarkedWatched != 2 || len(out.Performers) != 1 || out.Performers[0].Scenes != 1 || len(out.Sites) != 1 || out.Sites[0].Name != "Site A" || len(out.Activity) != 1 || len(out.Activity[0].WatchedScenes) != 1 {
		t.Fatalf("unexpected overview: %+v", out)
	}
	if out.Insights.ActiveDays != 1 || out.Insights.FirstTimeScenes != 1 || out.Insights.ReturningScenes != 0 || out.Insights.LongestSession != 90 || len(out.Weekdays) != 1 || out.Weekdays[0].Label != 4 || len(out.Hours) != 1 || out.Hours[0].Label != 12 || len(out.TopScenes) != 1 || out.TopScenes[0].ID != 1 || out.TopScenes[0].WatchSeconds != 90 {
		t.Fatalf("unexpected insights: %+v weekdays=%+v hours=%+v scenes=%+v", out.Insights, out.Weekdays, out.Hours, out.TopScenes)
	}
	if err = db.Exec(`INSERT INTO histories VALUES(2,'2026-01-02 12:00:00',60,'deovr')`).Error; err != nil {
		t.Fatal(err)
	}
	out, err = overviewLoad(db, "month", time.Date(2026, 1, 2, 13, 0, 0, 0, time.UTC), 2026)
	if err != nil || out.Insights.FirstTimeScenes != 1 || out.Insights.ReturningScenes != 1 || out.Insights.ActiveDays != 2 {
		t.Fatalf("unexpected returning scene insights: %+v, %v", out.Insights, err)
	}
	empty, err := overviewLoad(db, "year", time.Date(2024, 1, 2, 0, 0, 0, 0, time.UTC), 2024)
	if err != nil || empty.Current.Scenes != 0 || len(empty.Sites) != 0 {
		t.Fatalf("empty: %+v %v", empty, err)
	}
}
