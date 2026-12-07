package session

import (
	"strings"
	"testing"
)

func TestRemoteSLRSceneID(t *testing.T) {
	tests := []struct {
		url string
		id  string
	}{
		{"https://api.sexlikereal.com/virtualreality/video/id/93616?token=secret", "93616"},
		{"https://cdn-vr.sexlikereal.com/full_videos_app/h265/93616_3840p.mp4?Signature=secret", "93616"},
		{"https://cdn-vr.sexlikereal.com/full_videos_app/h265_foo/29533_4000p.mp4", "29533"},
		{"https://evilsexlikereal.com/video/id/93616", ""},
		{"https://cdn-vr.sexlikereal.com/preview/93616_3840p.mp4", ""},
	}
	for _, tt := range tests {
		got, ok := remoteSLRSceneID(tt.url)
		if got != tt.id || ok != (tt.id != "") {
			t.Errorf("remoteSLRSceneID(%q) = %q, %t; want %q", tt.url, got, ok, tt.id)
		}
	}
}

func TestSanitizedRemotePathDoesNotLogCredentials(t *testing.T) {
	got := sanitizedRemotePath("https://cdn-vr.sexlikereal.com/private-secret/93616_3840p.mp4?Signature=secret-token")
	if strings.Contains(got, "secret") || strings.Contains(got, "Signature") {
		t.Fatalf("remote path contains a credential: %s", got)
	}
}

func TestPausedRemotePacketDoesNotStartHistory(t *testing.T) {
	packet := DeoPacket{
		Path:        "https://cdn-vr.sexlikereal.com/full_videos_app/h265/93616_3840p.mp4",
		Duration:    180,
		CurrentTime: 60,
		PlayerState: PAUSED,
	}
	TrackSessionFromRemote(packet)
	if HasActiveSession() {
		t.Fatal("paused DeoVR packet started a watch session")
	}
}
