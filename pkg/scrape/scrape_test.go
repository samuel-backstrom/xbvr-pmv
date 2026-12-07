package scrape

import "testing"

func TestCreateCollectorDoesNotUseDiskCache(t *testing.T) {
	collector := createCollector("example.com")
	if collector.CacheDir != "" {
		t.Fatalf("CacheDir = %q, want no disk cache", collector.CacheDir)
	}
}

func TestUnCacheAllowsDisabledCache(t *testing.T) {
	unCache("https://example.com/video", "")
}
