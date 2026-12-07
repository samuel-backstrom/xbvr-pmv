package scrape

import (
	"testing"

	"github.com/tidwall/gjson"
)

func TestVRBangersFallbackSceneUsesCanonicalStudioURL(t *testing.T) {
	post := gjson.Parse(`{
		"id":16489,
		"date_gmt":"2026-09-18T21:45:01",
		"title":{"rendered":"Oktober-Smashed"},
		"acf":{"affiliate_link":"https://vrbangers.com/video/oktober-smashed?link_data=tracking","scene_summary":"A scene with Yaya &amp; McKenzie."},
		"featured_image_src_large":[],
		"yoast_head_json":{"og_image":[{"url":"https://spicyvr.com/cover.webp"}]},
		"tag_info":[{"name":"Threesome"}]
	}`)
	scene, ok := vrBangersFallbackScene(post)
	if !ok {
		t.Fatal("expected a VRBangers scene")
	}
	if scene.SceneID != "vrbangers-spicyvr-16489" || scene.HomepageURL != "https://vrbangers.com/video/oktober-smashed/" || scene.Released != "2026-09-18" {
		t.Fatalf("unexpected identity: id=%q url=%q released=%q", scene.SceneID, scene.HomepageURL, scene.Released)
	}
	if scene.Synopsis != "A scene with Yaya & McKenzie." || len(scene.Covers) != 1 || scene.Covers[0] != "https://spicyvr.com/cover.webp" {
		t.Fatalf("unexpected metadata: synopsis=%q covers=%v", scene.Synopsis, scene.Covers)
	}
}

func TestVRBangersFallbackSceneRejectsOtherStudios(t *testing.T) {
	post := gjson.Parse(`{"id":1,"title":{"rendered":"Wrong studio"},"acf":{"affiliate_link":"https://other.example/video/wrong"}}`)
	if _, ok := vrBangersFallbackScene(post); ok {
		t.Fatal("expected a non-VRBangers URL to be rejected")
	}
}
