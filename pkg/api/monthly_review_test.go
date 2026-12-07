package api

import (
	"math"
	"testing"
	"time"

	"github.com/jinzhu/gorm"
	_ "github.com/jinzhu/gorm/dialects/sqlite"
)

func TestMonthlyReview(t *testing.T) {
	db, err := gorm.Open("sqlite3", ":memory:")
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	for _, q := range []string{
		`CREATE TABLE scenes (id INTEGER PRIMARY KEY, deleted_at DATETIME, site TEXT, studio TEXT, title TEXT, cover_url TEXT, is_hidden INTEGER DEFAULT 0, star_rating REAL DEFAULT 0)`,
		`CREATE TABLE histories (scene_id INTEGER, time_start DATETIME, duration REAL, source TEXT)`,
		`CREATE TABLE actors (id INTEGER PRIMARY KEY, name TEXT, image_url TEXT)`,
		`CREATE TABLE tags (id INTEGER PRIMARY KEY, name TEXT)`,
		`CREATE TABLE scene_cast (scene_id INTEGER, actor_id INTEGER)`,
		`CREATE TABLE scene_tags (scene_id INTEGER, tag_id INTEGER)`,
		`INSERT INTO scenes VALUES (1,NULL,'Test','Studio B','First','',0,4),(2,NULL,'Test','Studio A','Second','',0,5),(3,NULL,'CustomVR','Studio A','Custom','',0,5),(4,'2026-10-01','Test','Studio A','Deleted','',0,5)`,
		`INSERT INTO actors VALUES (1,'Zoe',''),(2,'Amy',''),(3,'New Face','')`,
		`INSERT INTO tags VALUES (1,'roleplay'),(2,'role play'),(3,'blowjob')`,
		`INSERT INTO scene_cast VALUES (1,1),(1,2),(2,1),(2,2),(1,3),(2,3)`,
		`INSERT INTO scene_tags VALUES (1,1),(1,2),(2,1),(2,2),(1,3),(2,3)`,
		`INSERT INTO histories VALUES (1,'2026-09-30 23:59:00',100,'deovr'),(1,'2026-10-01 00:00:00',30,'deovr'),(1,'2026-10-02 00:00:00',60,'deovr'),(2,'2026-10-03 00:00:00',60,'deovr'),(2,'2026-10-04 00:00:00',4,'deovr'),(3,'2026-10-05 00:00:00',100,'deovr'),(4,'2026-10-06 00:00:00',100,'deovr'),(2,'2026-11-01 00:00:00',100,'deovr')`,
	} {
		if err := db.Exec(q).Error; err != nil {
			t.Fatal(err)
		}
	}
	got, err := loadMonthlyReview(db, time.Date(2026, 10, 15, 0, 0, 0, 0, time.UTC))
	if err != nil {
		t.Fatal(err)
	}
	if math.Abs(got.Current.WatchSeconds-150) > 0.01 || got.Current.Scenes != 2 || got.Current.ActiveDays != 3 || got.Previous.WatchSeconds != 100 || got.Previous.Scenes != 1 {
		t.Fatalf("unexpected totals: %+v previous %+v", got.Current, got.Previous)
	}
	if got.Highlights.Sessions != 3 || got.Highlights.LongestSessionSeconds != 60 || got.Highlights.Performers != 3 || got.Highlights.Studios != 2 || got.Highlights.RatedScenes != 2 || got.Highlights.AverageRating != 4.5 || got.Highlights.HighRatedScenes != 2 || got.Highlights.FiveStarScenes != 1 || got.Highlights.TopRatingTies != 1 || got.Highlights.MultiScenePerformers != 3 || got.Highlights.PeakHour != 0 {
		t.Fatalf("unexpected highlights: %+v", got.Highlights)
	}
	if len(got.Performers) != 3 || got.Performers[0].Name != "Amy" || got.Performers[0].Scenes != 2 || len(got.Tags) != 1 || got.Tags[0].Name != "roleplay" || got.Tags[0].Current != 2 || got.Tags[0].Previous != 1 || len(got.Studios) != 2 || got.Studios[0].Name != "Studio A" {
		t.Fatalf("unexpected rankings: %+v %+v %+v", got.Performers, got.Tags, got.Studios)
	}
	if len(got.MonthlyHistory) != 2 || got.MonthlyHistory[0].Month != "2026-09" || got.MonthlyHistory[0].WatchSeconds != 100 || got.MonthlyHistory[1].Month != "2026-10" || got.MonthlyHistory[1].WatchSeconds != 150 {
		t.Fatalf("unexpected monthly timeline: %+v", got.MonthlyHistory)
	}
	// The twelve-month window crosses the year boundary and excludes older playback.
	if err := db.Exec(`INSERT INTO histories VALUES (1,'2025-10-31 23:59:00',10,'deovr'),(2,'2025-11-01 00:00:00',20,'deovr')`).Error; err != nil {
		t.Fatal(err)
	}
	timeline, err := loadMonthlyReview(db, time.Date(2026, 10, 1, 0, 0, 0, 0, time.UTC))
	if err != nil {
		t.Fatal(err)
	}
	if len(timeline.MonthlyHistory) != 3 || timeline.MonthlyHistory[0].Month != "2025-11" || timeline.MonthlyHistory[0].WatchSeconds != 20 {
		t.Fatalf("unexpected year-boundary timeline: %+v", timeline.MonthlyHistory)
	}
	if err := db.Exec(`DELETE FROM histories WHERE time_start<'2026-01-01'`).Error; err != nil {
		t.Fatal(err)
	}
	if got.Pair == nil || got.Pair.Scenes != 2 {
		t.Fatalf("unexpected shared-cast pair: %+v", got.Pair)
	}
	if len(got.Discoveries) != 0 {
		t.Fatalf("actors with previous playback cannot be discoveries: %+v", got.Discoveries)
	}
	if len(got.Scenes) != 2 || got.Scenes[0].ID != 2 {
		t.Fatalf("unexpected scenes: %+v", got.Scenes)
	}
	// Add a new face across two scenes, a returning performer whose interest
	// increased, and aliases plus an AI-only passthrough scene.
	for _, q := range []string{
		`DELETE FROM scene_cast WHERE actor_id=3 AND scene_id=1`,
		`INSERT INTO scenes VALUES (5,NULL,'Test','Studio B','Third','',0,5)`,
		`INSERT INTO histories VALUES (5,'2026-10-10 00:00:00',90,'deovr')`,
		`INSERT INTO scene_cast VALUES (5,1),(5,3)`,
		`INSERT INTO tags VALUES (4,'passthrough'),(5,'passthrough ai'),(6,'4k')`,
		`INSERT INTO scene_tags VALUES (5,2),(2,4),(5,4),(5,5),(2,6),(5,6)`,
	} {
		if err := db.Exec(q).Error; err != nil {
			t.Fatal(err)
		}
	}
	trends, err := loadMonthlyReview(db, time.Date(2026, 10, 1, 0, 0, 0, 0, time.UTC))
	if err != nil {
		t.Fatal(err)
	}
	if trends.Highlights.FiveStarScenes != 2 || trends.Highlights.TopRatingTies != 2 || trends.Highlights.DiscoveryCount != 1 || trends.Highlights.DiscoveryAppearances != 2 || trends.Highlights.RisingPerformerCount != 1 {
		t.Fatalf("unexpected insight totals: %+v", trends.Highlights)
	}
	if len(trends.TopRated) != 3 || trends.TopRated[0].ID != 5 || trends.TopRated[1].ID != 2 || trends.TopRated[2].ID != 1 {
		t.Fatalf("unexpected rated scene order: %+v", trends.TopRated)
	}
	if err := db.Exec(`UPDATE scenes SET star_rating=0 WHERE id=5`).Error; err != nil {
		t.Fatal(err)
	}
	unrated, err := loadMonthlyReview(db, time.Date(2026, 10, 1, 0, 0, 0, 0, time.UTC))
	if err != nil {
		t.Fatal(err)
	}
	if len(unrated.TopRated) != 2 || unrated.Highlights.RatedScenes != 2 {
		t.Fatalf("unrated scene included: %+v", unrated.TopRated)
	}
	if len(trends.Discoveries) != 1 || trends.Discoveries[0].Name != "New Face" || trends.Discoveries[0].Scenes != 2 {
		t.Fatalf("unexpected discoveries: %+v", trends.Discoveries)
	}
	if len(trends.RisingPerformers) != 1 || trends.RisingPerformers[0].Name != "Zoe" || trends.RisingPerformers[0].Current != 3 || trends.RisingPerformers[0].Previous != 1 {
		t.Fatalf("unexpected performer trends: %+v", trends.RisingPerformers)
	}
	if len(trends.Tags) != 1 || trends.Tags[0].Name != "roleplay" || trends.Tags[0].Current != 3 || trends.Tags[0].Previous != 1 {
		t.Fatalf("unexpected filtered tag trends: %+v", trends.Tags)
	}
	// The headline counts all qualifying performers, including those beyond the five shown.
	for _, q := range []string{
		`INSERT INTO actors VALUES (4,'D',''),(5,'E',''),(6,'F',''),(7,'G',''),(8,'H','')`,
		`INSERT INTO scene_cast VALUES (2,4),(5,4),(2,5),(5,5),(2,6),(5,6),(2,7),(5,7),(2,8),(5,8)`,
	} {
		if err := db.Exec(q).Error; err != nil {
			t.Fatal(err)
		}
	}
	many, err := loadMonthlyReview(db, time.Date(2026, 10, 1, 0, 0, 0, 0, time.UTC))
	if err != nil {
		t.Fatal(err)
	}
	if many.Highlights.DiscoveryCount != 6 || len(many.Discoveries) != 5 {
		t.Fatalf("discovery count must not be limited to visible results: %+v", many.Highlights)
	}
	empty, err := loadMonthlyReview(db, time.Date(2026, 8, 1, 0, 0, 0, 0, time.UTC))
	if err != nil || empty.Current.Scenes != 0 || empty.Highlights.PeakHour != -1 || len(empty.Scenes) != 0 || empty.Scenes == nil || len(empty.TopRated) != 0 || empty.TopRated == nil || empty.Pair != nil || empty.MonthlyHistory == nil {
		t.Fatalf("empty month: %+v, %v", empty, err)
	}
}
