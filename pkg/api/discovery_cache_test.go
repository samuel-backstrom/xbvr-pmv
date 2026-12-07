package api

import (
	"encoding/json"
	"testing"
	"time"
)

func TestDiscoveryCacheExpiryScopeAndCurrentState(t *testing.T) {
	db := homeTestDB(t)
	for _, q := range []string{
		`ALTER TABLE scenes ADD COLUMN is_available BOOLEAN DEFAULT 0`,
		`ALTER TABLE scenes ADD COLUMN watchlist BOOLEAN DEFAULT 0`,
		`UPDATE scenes SET is_watched=0,is_available=1,watchlist=1 WHERE id=1`,
		`INSERT INTO histories VALUES (1,datetime('now'),200,'deovr')`,
	} {
		if err := db.Exec(q).Error; err != nil {
			t.Fatal(err)
		}
	}
	now := time.Date(2026, 10, 28, 10, 0, 0, 0, time.UTC)
	cache := discoveryCache{Items: []json.RawMessage{json.RawMessage(`{"id":1,"reason":"Because you liked a scene"}`), json.RawMessage(`{"id":999}`)}, InProgressIDs: []uint{1}}
	if err := saveDiscoveryCache(db, false, cache, now); err != nil {
		t.Fatal(err)
	}
	got, err := loadDiscoveryCache(db, false, now.Add(23*time.Hour))
	if err != nil || got == nil || len(got.Items) != 2 || len(got.States) != 1 || !got.States[0].Available || !got.States[0].Watchlist || !got.States[0].InProgress {
		t.Fatalf("cache or current state: %+v, %v", got, err)
	}
	if other, err := loadDiscoveryCache(db, true, now.Add(time.Hour)); err != nil || other != nil {
		t.Fatalf("filter cache leaked: %+v, %v", other, err)
	}
	if expired, err := loadDiscoveryCache(db, false, now.Add(24*time.Hour)); err != nil || expired != nil {
		t.Fatalf("cache should expire: %+v, %v", expired, err)
	}
	if err := db.Exec(`UPDATE scenes SET is_hidden=1,is_watched=1 WHERE id=1`).Error; err != nil {
		t.Fatal(err)
	}
	got, err = loadDiscoveryCache(db, false, now.Add(time.Hour))
	if err != nil || !got.States[0].Hidden || !got.States[0].Watched || got.States[0].InProgress {
		t.Fatalf("stale scene state: %+v, %v", got, err)
	}
	bytes, err := json.Marshal(got)
	if err != nil {
		t.Fatal(err)
	}
	var body map[string]json.RawMessage
	if err := json.Unmarshal(bytes, &body); err != nil || body["items"] == nil || body["created_at"] == nil || body["states"] == nil {
		t.Fatalf("response missing fields: %s %v", bytes, err)
	}
}
