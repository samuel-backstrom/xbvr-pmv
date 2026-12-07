package scrape

import "testing"

func TestIsSinsVRStudio(t *testing.T) {
	if !isSinsVRStudio("By: VRGirlz - Digital-Creators") {
		t.Fatal("VRGirlz - Digital-Creators should be included in SinsVR scraping")
	}
	if isSinsVRStudio("By: unrelated studio") {
		t.Fatal("unrelated studios should not be included in SinsVR scraping")
	}
}
