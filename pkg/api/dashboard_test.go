package api

import (
	"github.com/jinzhu/gorm"
	"testing"
)

func TestDashboardTags(t *testing.T) {
	db, err := gorm.Open("sqlite3", ":memory:")
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	for _, q := range []string{
		`CREATE TABLE scenes (id INTEGER PRIMARY KEY, deleted_at DATETIME, site TEXT)`,
		`CREATE TABLE histories (scene_id INTEGER, time_start DATETIME, duration REAL, source TEXT)`,
		`CREATE TABLE tags (id INTEGER PRIMARY KEY, name TEXT)`,
		`CREATE TABLE scene_tags (scene_id INTEGER, tag_id INTEGER)`,
		`INSERT INTO scenes VALUES (1,NULL,'Test'),(2,NULL,'Test'),(3,NULL,'Test'),(4,NULL,'CustomVR'),(5,datetime('now'),'Test')`,
		`INSERT INTO tags VALUES (1,'Role Play'),(2,'roleplay'),(3,'4K'),(4,'120fps'),(5,'rare tag'),(6,'role-play'),(7,'sex toy scripts (ai)')`,
		`INSERT INTO scene_tags VALUES (1,1),(1,2),(2,2),(3,1),(4,1),(5,1),(1,3),(2,3),(3,3),(1,4),(2,4),(3,4),(1,5),(1,7),(2,7),(3,7)`,
		`INSERT INTO histories VALUES (1,datetime('now','-1 days'),60,'deovr'),(1,datetime('now','-2 days'),60,'deovr'),(2,datetime('now','-3 days'),60,'deovr'),(3,datetime('now','-4 days'),60,'deovr'),(1,datetime('now','-35 days'),60,'deovr'),(4,datetime('now','-5 days'),60,'deovr'),(5,datetime('now','-5 days'),60,'deovr')`,
	} {
		if err := db.Exec(q).Error; err != nil {
			t.Fatal(err)
		}
	}
	tags, err := loadDashboardTags(db)
	if err != nil {
		t.Fatal(err)
	}
	if len(tags) != 1 || tags[0].Name != "roleplay" || tags[0].Current != 3 || tags[0].Previous != 1 {
		t.Fatalf("unexpected trends: %+v", tags)
	}
	if len(tags[0].SearchTags) != 3 {
		t.Fatalf("expected all catalogue aliases, got %+v", tags[0].SearchTags)
	}
}

func TestDashboardTagNames(t *testing.T) {
	for _, name := range []string{"4k", "8K VR", "3840p", "H.265", "180°", "60 FPS", "SBS", "Ultra HD", "vr 180", "sex toy scripts", "sex toy scripts (ai)", "passthrough ai", "ai passthrough", "video", ""} {
		if got := dashboardTagName(name); got != "" {
			t.Errorf("technical tag %q retained as %q", name, got)
		}
	}
	for _, name := range []string{"passthrough", "ar passthrough", "passthrough ar"} {
		if got := dashboardTagName(name); got != "passthrough" {
			t.Errorf("passthrough alias %q = %q", name, got)
		}
	}
	for _, name := range []string{"Role Play", "role-play", "roleplay"} {
		if got := dashboardTagName(name); got != "roleplay" {
			t.Errorf("alias %q = %q", name, got)
		}
	}
}
