package session

import (
	"github.com/xbapps/xbvr/pkg/models"
	"testing"
	"time"
)

func TestNonPlaybackTransfersPreserveSession(t *testing.T) {
	oldSource, oldID, oldScene, oldEnd := sessionSource, lastSessionID, lastSessionSceneID, lastSessionEnd
	defer func() {
		sessionSource, lastSessionID, lastSessionSceneID, lastSessionEnd = oldSource, oldID, oldScene, oldEnd
	}()
	sessionSource, lastSessionID, lastSessionSceneID = "deovr", 123, 456
	lastSessionEnd = time.Unix(1000, 0)
	for _, kind := range []string{"script", "subtitle", "hsp", ""} {
		TrackSessionFromFile(models.File{Type: kind, SceneID: 789}, "")
		FinishTrackingFromFile("true")
		if sessionSource != "deovr" || lastSessionID != 123 || lastSessionSceneID != 456 || !lastSessionEnd.Equal(time.Unix(1000, 0)) {
			t.Fatalf("%s transfer changed active session", kind)
		}
	}
	TrackSessionFromFile(models.File{Type: "video", SceneID: 789}, "true")
	FinishTrackingFromFile("true")
	if sessionSource != "deovr" || lastSessionID != 123 || !lastSessionEnd.Equal(time.Unix(1000, 0)) {
		t.Fatal("untracked video changed active session")
	}
}
