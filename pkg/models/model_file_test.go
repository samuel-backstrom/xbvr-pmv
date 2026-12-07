package models

import (
	"testing"

	"github.com/jinzhu/gorm"
)

func TestSelectSceneScript(t *testing.T) {
	db, err := gorm.Open("sqlite3", ":memory:")
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	if err := db.AutoMigrate(&File{}).Error; err != nil {
		t.Fatal(err)
	}
	if err := db.Exec(`INSERT INTO files (id, scene_id, type, is_selected_script) VALUES
		(1,1,'script',1),(2,1,'script',0),(3,2,'script',1),(4,1,'video',0)`).Error; err != nil {
		t.Fatal(err)
	}
	if err := SelectSceneScript(db, 1, 2); err != nil {
		t.Fatal(err)
	}
	for _, id := range []uint{3, 4, 5} {
		if err := SelectSceneScript(db, 1, id); !gorm.IsRecordNotFoundError(err) {
			t.Fatalf("selecting ineligible file %d returned %v", id, err)
		}
	}
	var selected []uint
	if err := db.Model(&File{}).Where("is_selected_script = ?", true).Order("id").Pluck("id", &selected).Error; err != nil {
		t.Fatal(err)
	}
	if len(selected) != 2 || selected[0] != 2 || selected[1] != 3 {
		t.Fatalf("selected file IDs = %v, want [2, 3]", selected)
	}
}
