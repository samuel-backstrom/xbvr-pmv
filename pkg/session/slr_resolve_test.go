package session

import (
	"github.com/jinzhu/gorm"
	_ "github.com/jinzhu/gorm/dialects/sqlite"
	"testing"
)

func TestMatchSLRSceneRequiresUniqueTitleAndStudio(t *testing.T) {
	db, err := gorm.Open("sqlite3", ":memory:")
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	for _, q := range []string{
		`CREATE TABLE scenes (id INTEGER PRIMARY KEY, title TEXT, site TEXT, studio TEXT, deleted_at DATETIME)`,
		`INSERT INTO scenes(id,title,site,studio) VALUES (1,'Example','VRSpy','VRSpy'),(2,'Example','Other','Other'),(3,'Deleted','VRSpy','VRSpy')`,
		`UPDATE scenes SET deleted_at='2026-01-01' WHERE id=3`,
	} {
		if err := db.Exec(q).Error; err != nil {
			t.Fatal(err)
		}
	}
	if got := matchSLRScene(db, "Example", "VR Spy!"); got != 1 {
		t.Fatalf("normalized studio: got %d", got)
	}
	if got := matchSLRScene(db, "Example", "vrspy"); got != 1 {
		t.Fatalf("got %d, want 1", got)
	}
	if got := matchSLRScene(db, "Example", "missing"); got != 0 {
		t.Fatalf("unmatched studio got %d", got)
	}
	if got := matchSLRScene(db, "Deleted", "VRSpy"); got != 0 {
		t.Fatalf("deleted scene got %d", got)
	}
	if err := db.Exec(`INSERT INTO scenes(id,title,site,studio) VALUES (4,'Example','VRSpy','VRSpy')`).Error; err != nil {
		t.Fatal(err)
	}
	if got := matchSLRScene(db, "Example", "VRSpy"); got != 0 {
		t.Fatalf("ambiguous title got %d", got)
	}
}

func TestExistingSLRSceneLinksAndAmbiguity(t *testing.T) {
	db, err := gorm.Open("sqlite3", ":memory:")
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	for _, q := range []string{
		`CREATE TABLE scenes (id INTEGER PRIMARY KEY, scene_id TEXT, deleted_at DATETIME)`,
		`CREATE TABLE external_reference_links (id INTEGER PRIMARY KEY, internal_table TEXT, internal_db_id INTEGER, external_id TEXT, external_source TEXT, match_type INTEGER)`,
		`INSERT INTO scenes(id,scene_id) VALUES (1,'vrspy-1'),(2,'other-2'),(3,'slr-gay-456')`,
		`INSERT INTO external_reference_links(id,internal_table,internal_db_id,external_id,external_source,match_type) VALUES (1,'scenes',1,'slr-123','alternate scene slr',99999),(2,'scenes',1,'slr-123','alternate scene other',10000),(3,'scenes',2,'slr-123','alternate scene ignored',-1)`,
	} {
		if err := db.Exec(q).Error; err != nil {
			t.Fatal(err)
		}
	}
	if got, ambiguous := existingSLRScene(db, "123"); got != 1 || ambiguous {
		t.Fatalf("manual and duplicate links: %d %v", got, ambiguous)
	}
	if got, ambiguous := existingSLRScene(db, "456"); got != 3 || ambiguous {
		t.Fatalf("catalog direct ID: %d %v", got, ambiguous)
	}
	if err := db.Exec(`INSERT INTO external_reference_links(id,internal_table,internal_db_id,external_id,external_source,match_type) VALUES (4,'scenes',2,'slr-123','alternate scene conflict',10000)`).Error; err != nil {
		t.Fatal(err)
	}
	if got, ambiguous := existingSLRScene(db, "123"); got != 0 || !ambiguous {
		t.Fatalf("conflicting links: %d %v", got, ambiguous)
	}
}
