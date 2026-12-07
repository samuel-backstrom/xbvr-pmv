package api

import (
	"github.com/jinzhu/gorm"
	"github.com/xbapps/xbvr/pkg/models"
	"testing"
)

func homeTestDB(t *testing.T) *gorm.DB {
	t.Helper()
	db, err := gorm.Open("sqlite3", ":memory:")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { db.Close() })
	for _, q := range []string{
		`CREATE TABLE scenes (id INTEGER PRIMARY KEY, deleted_at DATETIME, site TEXT, studio TEXT, title TEXT, cover_url TEXT, release_date_text TEXT, is_hidden BOOLEAN, is_watched BOOLEAN)`,
		`CREATE TABLE histories (scene_id INTEGER, time_start DATETIME, duration REAL, source TEXT)`,
		`CREATE TABLE actors (id INTEGER PRIMARY KEY, name TEXT, image_url TEXT, gender TEXT)`,
		`CREATE TABLE scene_cast (scene_id INTEGER, actor_id INTEGER)`,
		`CREATE TABLE kvs (key TEXT PRIMARY KEY, value TEXT)`,
		`INSERT INTO scenes VALUES
 (1,NULL,'Site','Favourite','Newest','',date('now'),0,1),
 (2,NULL,'Site','Favourite','Hidden','',date('now'),1,1),
 (3,NULL,'Site','Favourite','Future','',date('now','+1 days'),0,0),
 (4,datetime('now'),'Site','Favourite','Deleted','',date('now'),0,0),
 (5,NULL,'CustomVR','Favourite','PMV','',date('now'),0,0),
 (6,NULL,'Site','Favourite','Older','',date('now','-2 days'),0,1),
 (7,NULL,'Site','Other','Other studio','',date('now'),0,1),
 (8,NULL,'Site','Favourite','Unknown date','','',0,0)`,
		`INSERT INTO actors VALUES (1,'Actress A','','Female'),(2,'Male performer','','Male'),(3,'Unknown performer','',''),(4,'Actress B','','female'),(5,'Actress C','','Female'),(6,'Actress D','','Female')`,
		`INSERT INTO scene_cast VALUES (1,1),(6,1),(7,1),(1,2),(6,2),(7,2),(1,3),(6,3),(7,3),(1,4),(6,4),(1,5),(1,6)`,
		`ALTER TABLE actors ADD COLUMN favourite BOOLEAN DEFAULT 0`,
		`INSERT INTO histories VALUES (1,datetime('now','-1 days'),90,'deovr'),(1,datetime('now','-2 days'),90,'deovr')`,
	} {
		if err := db.Exec(q).Error; err != nil {
			t.Fatal(err)
		}
	}
	return db
}

func TestDiscoveryBroadCategoriesCountsDistinctScenesAcrossAliases(t *testing.T) {
	db := homeTestDB(t)
	for _, query := range []string{
		`CREATE TABLE tags (id INTEGER PRIMARY KEY, name TEXT)`,
		`CREATE TABLE scene_tags (scene_id INTEGER, tag_id INTEGER)`,
		`WITH RECURSIVE n(x) AS (SELECT 100 UNION ALL SELECT x+1 FROM n WHERE x < 199) INSERT INTO scenes (id, site, is_hidden) SELECT x, 'Site', 0 FROM n`,
		`INSERT INTO tags VALUES (1,'amateur'),(2,'homemade'),(3,'cosplay'),(4,'passthrough')`,
		`INSERT INTO scene_tags SELECT id, 1 FROM scenes WHERE id BETWEEN 100 AND 119`,
		`INSERT INTO scene_tags SELECT id, 2 FROM scenes WHERE id BETWEEN 100 AND 119`,
		`INSERT INTO scene_tags SELECT id, 3 FROM scenes WHERE id BETWEEN 100 AND 129`,
		`INSERT INTO scene_tags SELECT id, 4 FROM scenes WHERE id BETWEEN 100 AND 199`,
	} {
		if err := db.Exec(query).Error; err != nil {
			t.Fatal(err)
		}
	}
	broad, err := discoveryBroadCategories(db, map[string][]string{
		"amateur": {"amateur", "homemade"}, "cosplay": {"cosplay"}, "passthrough": {"passthrough"},
	})
	if err != nil {
		t.Fatal(err)
	}
	if broad["amateur"] || !broad["cosplay"] || broad["passthrough"] || !broad["pov"] {
		t.Fatalf("unexpected broad categories: %+v", broad)
	}
}

func TestHomeFavouritesAndReleases(t *testing.T) {
	db := homeTestDB(t)
	if err := db.Save(&models.KV{Key: "other.preference", Value: "preserve"}).Error; err != nil {
		t.Fatal(err)
	}
	initial, err := loadHome(db)
	if err != nil {
		t.Fatal(err)
	}
	if len(initial.Releases) != 0 {
		t.Fatalf("unselected releases: %+v", initial.Releases)
	}
	for n := 0; n < 2; n++ {
		if err := setFavouriteStudio(db, HomeStudio{Name: "Favourite", Favourite: true}); err != nil {
			t.Fatal(err)
		}
	}
	// Reopen through a new ORM session to verify this is a stored preference.
	data, err := loadHome(db.New())
	if err != nil {
		t.Fatal(err)
	}
	if len(data.Releases) != 2 || data.Releases[0].ID != 1 || data.Releases[1].ID != 6 {
		t.Fatalf("release filtering/order: %+v", data.Releases)
	}
	if !data.Studios[0].Favourite || data.Studios[0].Name != "Favourite" {
		t.Fatalf("stored favourites: %+v", data.Studios)
	}
	var count int
	db.Model(&models.KV{}).Where("key = ?", favouriteStudioPrefix+"Favourite").Count(&count)
	if count != 1 {
		t.Fatalf("idempotent selection produced %d preferences", count)
	}
	if err := setFavouriteStudio(db, HomeStudio{Name: "Missing", Favourite: true}); err != gorm.ErrRecordNotFound {
		t.Fatalf("unknown studio error: %v", err)
	}
	if err := setFavouriteStudio(db, HomeStudio{Name: "Favourite", Favourite: false}); err != nil {
		t.Fatal(err)
	}
	data, err = loadHome(db)
	if err != nil || len(data.Releases) != 0 {
		t.Fatalf("unfavourite releases: %+v, %v", data.Releases, err)
	}
	var untouched models.KV
	if err := db.Where("key = ?", "other.preference").First(&untouched).Error; err != nil || untouched.Value != "preserve" {
		t.Fatal("unrelated preference changed")
	}
}

func TestHomeActressPodium(t *testing.T) {
	data, err := loadHome(homeTestDB(t))
	if err != nil {
		t.Fatal(err)
	}
	if len(data.Actresses) != 3 {
		t.Fatalf("podium count: %+v", data.Actresses)
	}
	for n, want := range []uint{1, 4, 5} {
		if data.Actresses[n].ID != want {
			t.Fatalf("podium order/gender: %+v", data.Actresses)
		}
	}
	if data.Actresses[0].Scenes != 3 {
		t.Fatalf("repeat views inflated unique scenes: %+v", data.Actresses)
	}
}

func TestHomeFavouriteActressReleases(t *testing.T) {
	db := homeTestDB(t)
	data, err := loadHome(db)
	if err != nil {
		t.Fatal(err)
	}
	if len(data.ActressReleases) != 0 || data.FavouriteActressCount != 0 {
		t.Fatal("unselected actresses produced releases")
	}
	// Two favourite actresses share scene 1; it must appear only once. Include
	// hidden, future, deleted, PMV and undated scenes to exercise shelf filters.
	for _, q := range []string{
		`UPDATE actors SET favourite = 1 WHERE id IN (1,4)`,
		`INSERT INTO scene_cast VALUES (2,1),(3,1),(4,1),(5,1),(8,1)`,
	} {
		if err := db.Exec(q).Error; err != nil {
			t.Fatal(err)
		}
	}
	data, err = loadHome(db)
	if err != nil {
		t.Fatal(err)
	}
	if data.FavouriteActressCount != 2 {
		t.Fatalf("favourite count = %d", data.FavouriteActressCount)
	}
	if len(data.ActressReleases) != 3 {
		t.Fatalf("filtered/deduplicated releases: %+v", data.ActressReleases)
	}
	for i, want := range []uint{7, 1, 6} {
		if data.ActressReleases[i].ID != want {
			t.Fatalf("release order: %+v", data.ActressReleases)
		}
	}
	if len(data.Releases) != 0 {
		t.Fatal("actress favourites affected studio shelf")
	}
	if err := db.Exec(`UPDATE actors SET favourite = 0`).Error; err != nil {
		t.Fatal(err)
	}
	data, err = loadHome(db)
	if err != nil || len(data.ActressReleases) != 0 {
		t.Fatalf("unfavourited actress still in shelf: %+v, %v", data.ActressReleases, err)
	}
}

func TestOldFavouritesUseDistinctScenesAndLastWatch(t *testing.T) {
	db := homeTestDB(t)
	for _, q := range []string{
		`DELETE FROM histories`,
		`INSERT INTO histories VALUES (1,datetime('now','-50 days'),90,'deovr'),(1,datetime('now','-49 days'),90,'deovr'),(6,datetime('now','-48 days'),90,'deovr'),(7,datetime('now','-47 days'),90,'deovr')`,
	} {
		if err := db.Exec(q).Error; err != nil {
			t.Fatal(err)
		}
	}
	got, err := loadOldFavourites(db)
	if err != nil {
		t.Fatal(err)
	}
	if len(got) != 1 || got[0].Name != "Actress A" || got[0].Scenes != 3 {
		t.Fatalf("old favourites: %+v", got)
	}
	if err := db.Exec(`INSERT INTO histories VALUES (1,datetime('now','-2 days'),90,'deovr')`).Error; err != nil {
		t.Fatal(err)
	}
	got, err = loadOldFavourites(db)
	if err != nil || len(got) != 0 {
		t.Fatalf("recent viewing must exclude actress: %+v, %v", got, err)
	}
}

func TestDiscoveryCategoriesCountScenesAndAliases(t *testing.T) {
	db := homeTestDB(t)
	for _, q := range []string{
		`CREATE TABLE tags (id INTEGER PRIMARY KEY, name TEXT)`,
		`CREATE TABLE scene_tags (scene_id INTEGER, tag_id INTEGER)`,
		`INSERT INTO tags VALUES (1,'threesome'),(2,'3 some'),(3,'teasing'),(4,'sex toy scripts')`,
		`INSERT INTO scene_tags VALUES (1,1),(1,3),(1,4),(6,2),(6,3),(7,3)`,
		`INSERT INTO histories VALUES (6,datetime('now','-3 days'),90,'deovr'),(7,datetime('now','-4 days'),90,'deovr')`,
	} {
		if err := db.Exec(q).Error; err != nil {
			t.Fatal(err)
		}
	}
	pairs, err := loadDiscoveryCategories(db)
	if err != nil {
		t.Fatal(err)
	}
	if len(pairs) != 2 || pairs[0].Scenes != 3 || pairs[0].Names[0] != "teasing" || pairs[1].Scenes != 2 || pairs[1].Names[0] != "threesome" || len(pairs[1].Groups[0]) != 2 {
		t.Fatalf("unexpected pairs: %+v", pairs)
	}
}

func TestDiscoveryCategoriesExcludeCommonCategories(t *testing.T) {
	db := homeTestDB(t)
	for _, q := range []string{
		`CREATE TABLE tags (id INTEGER PRIMARY KEY, name TEXT)`,
		`CREATE TABLE scene_tags (scene_id INTEGER, tag_id INTEGER)`,
		`INSERT INTO tags VALUES (1,'blowjob'),(2,'teasing'),(3,'threesome'),(4,'passthrough')`,
		`WITH RECURSIVE nums(n) AS (VALUES(10) UNION ALL SELECT n+1 FROM nums WHERE n<109) INSERT INTO scenes(id,site,is_hidden) SELECT n,'Site',0 FROM nums`,
		`INSERT INTO scene_tags SELECT id,1 FROM scenes WHERE id BETWEEN 10 AND 70`,
		`INSERT INTO scene_tags SELECT id,4 FROM scenes WHERE id BETWEEN 10 AND 70`,
		`INSERT INTO scene_tags VALUES (1,1),(1,2),(1,3),(6,1),(6,2),(6,3),(1,4),(6,4)`,
		`INSERT INTO histories VALUES (6,datetime('now','-3 days'),90,'deovr')`,
	} {
		if err := db.Exec(q).Error; err != nil {
			t.Fatal(err)
		}
	}
	pairs, err := loadDiscoveryCategories(db)
	if err != nil {
		t.Fatal(err)
	}
	if len(pairs) != 3 || pairs[0].Names[0] != "passthrough" || pairs[1].Names[0] != "teasing" || pairs[2].Names[0] != "threesome" {
		t.Fatalf("unexpected pairs: %+v", pairs)
	}
}

func TestOldStudiosDistinctScenesAndRecentViewing(t *testing.T) {
	db := homeTestDB(t)
	for _, q := range []string{
		`DELETE FROM histories`,
		`UPDATE scenes SET studio='Favourite' WHERE id=7`,
		`INSERT INTO histories VALUES (1,datetime('now','-50 days'),90,'deovr'),(1,datetime('now','-49 days'),90,'deovr'),(6,datetime('now','-48 days'),90,'deovr'),(7,datetime('now','-47 days'),90,'deovr')`,
	} {
		if err := db.Exec(q).Error; err != nil {
			t.Fatal(err)
		}
	}
	got, err := loadOldStudios(db)
	if err != nil || len(got) != 1 || got[0].Name != "Favourite" || got[0].Scenes != 3 {
		t.Fatalf("old studios: %+v, %v", got, err)
	}
	if err := db.Exec(`INSERT INTO histories VALUES (1,datetime('now','-2 days'),90,'deovr')`).Error; err != nil {
		t.Fatal(err)
	}
	got, err = loadOldStudios(db)
	if err != nil || len(got) != 0 {
		t.Fatalf("recent viewing must exclude studio: %+v, %v", got, err)
	}
}

func TestDiscoveryPassthroughExcludesAITaggedScenes(t *testing.T) {
	db := homeTestDB(t)
	for _, q := range []string{
		`CREATE TABLE tags (id INTEGER PRIMARY KEY, name TEXT)`,
		`CREATE TABLE scene_tags (scene_id INTEGER, tag_id INTEGER)`,
		`INSERT INTO tags VALUES (1,'passthrough'),(2,'passthrough ai')`,
		`INSERT INTO scene_tags VALUES (1,1),(1,2),(6,1),(7,1)`,
		`INSERT INTO histories VALUES (6,datetime('now','-3 days'),90,'deovr'),(7,datetime('now','-4 days'),90,'deovr')`,
	} {
		if err := db.Exec(q).Error; err != nil {
			t.Fatal(err)
		}
	}
	categories, err := loadDiscoveryCategories(db)
	if err != nil || len(categories) != 1 || categories[0].Scenes != 2 || categories[0].Names[0] != "passthrough" || len(categories[0].ExcludeTags) != 2 {
		t.Fatalf("unexpected passthrough categories: %+v %v", categories, err)
	}
}

func TestHomeReleasePages(t *testing.T) {
	db := homeTestDB(t)
	for _, q := range []string{
		`UPDATE actors SET favourite=1 WHERE id=1`,
		`INSERT INTO kvs(key,value) VALUES ('home.favourite-studio:Favourite','Favourite')`,
		`WITH RECURSIVE nums(n) AS (VALUES(100) UNION ALL SELECT n+1 FROM nums WHERE n<139) INSERT INTO scenes(id,site,studio,title,cover_url,release_date_text,is_hidden,is_watched) SELECT n,'Site','Favourite','Test','',date('now','-3 days'),0,0 FROM nums`,
		`INSERT INTO scene_cast SELECT id,1 FROM scenes WHERE id BETWEEN 100 AND 139`,
	} {
		if err := db.Exec(q).Error; err != nil {
			t.Fatal(err)
		}
	}
	for _, source := range []string{"actress", "studio"} {
		first, err := loadHomeReleasePage(db, source, 24, 0)
		if err != nil {
			t.Fatal(err)
		}
		second, err := loadHomeReleasePage(db, source, 24, 24)
		if err != nil {
			t.Fatal(err)
		}
		if len(first.Releases) != 24 || !first.HasMore || len(second.Releases) < 16 || second.HasMore {
			t.Fatalf("%s paging: first=%d more=%v second=%d more=%v", source, len(first.Releases), first.HasMore, len(second.Releases), second.HasMore)
		}
		seen := map[uint]bool{}
		for _, release := range append(first.Releases, second.Releases...) {
			if seen[release.ID] || release.ID == 2 || release.ID == 3 || release.ID == 4 || release.ID == 5 {
				t.Fatalf("%s duplicate or filtered scene: %+v", source, release)
			}
			seen[release.ID] = true
		}
	}
}

func TestHomeSiteFavourites(t *testing.T) {
	db := homeTestDB(t)
	if err := setFavouriteStudio(db, HomeStudio{Name: "Favourite", Favourite: true}); err != nil {
		t.Fatal(err)
	}
	if err := setFavouriteSite(db, HomeStudio{Name: "Site", Favourite: true}); err != nil {
		t.Fatal(err)
	}
	sites, err := loadHomeSites(db.New())
	if err != nil || len(sites) != 1 || sites[0].Name != "Site" || !sites[0].Favourite {
		t.Fatalf("site preferences: %+v, %v", sites, err)
	}
	page, err := loadHomeReleasePage(db, "site", 2, 0)
	if err != nil || len(page.Releases) != 2 || !page.HasMore {
		t.Fatalf("site releases: %+v, %v", page, err)
	}
	next, err := loadHomeReleasePage(db, "site", 2, 2)
	if err != nil || len(next.Releases) != 1 || next.HasMore {
		t.Fatalf("site release pagination: %+v, %v", next, err)
	}
	if err := setFavouriteSite(db, HomeStudio{Name: "Missing", Favourite: true}); err != gorm.ErrRecordNotFound {
		t.Fatalf("unknown site: %v", err)
	}
	if err := setFavouriteSite(db, HomeStudio{Name: "Site", Favourite: false}); err != nil {
		t.Fatal(err)
	}
	data, err := loadHome(db)
	if err != nil || len(data.Releases) != 2 || !data.Studios[0].Favourite {
		t.Fatalf("studio preferences changed: %+v, %v", data, err)
	}
}

func TestOldSitesDistinctScenesAndRecentViewing(t *testing.T) {
	db := homeTestDB(t)
	if err := db.Exec(`DELETE FROM histories`).Error; err != nil {
		t.Fatal(err)
	}
	if err := db.Exec(`INSERT INTO histories VALUES (1,datetime('now','-50 days'),90,'deovr'),(1,datetime('now','-49 days'),90,'deovr'),(6,datetime('now','-48 days'),90,'deovr'),(7,datetime('now','-47 days'),90,'deovr')`).Error; err != nil {
		t.Fatal(err)
	}
	got, err := loadOldSites(db)
	if err != nil || len(got) != 1 || got[0].Name != "Site" || got[0].Scenes != 3 {
		t.Fatalf("old sites: %+v, %v", got, err)
	}
	if err := db.Exec(`INSERT INTO histories VALUES (1,datetime('now','-2 days'),90,'deovr')`).Error; err != nil {
		t.Fatal(err)
	}
	got, err = loadOldSites(db)
	if err != nil || len(got) != 0 {
		t.Fatalf("recent site: %+v, %v", got, err)
	}
}
