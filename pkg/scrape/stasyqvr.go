package scrape

import "github.com/xbapps/xbvr/pkg/models"

const stasyQVRStudioURL = "https://www.sexlikereal.com/studios/stasyqvr-79"

// StasyQVR uses the SexLikeReal studio feed as its primary scene source.
func StasyQVR(wg *models.ScrapeWG, updateSite bool, knownScenes []string, out chan<- models.ScrapedScene, singleSceneURL string, singeScrapeAdditionalInfo string, limitScraping bool) error {
	return SexLikeReal(wg, updateSite, knownScenes, out, singleSceneURL, "stasyqvr", "StasyQVR", "StasyQVR", stasyQVRStudioURL, singeScrapeAdditionalInfo, limitScraping, "")
}

func init() {
	registerScraper("stasyqvr", "StasyQVR", "https://cdn-vr.sexlikereal.com/images/studio_creatives/logotypes/1/79/logo_crop_1760700315.png", "sexlikereal.com", StasyQVR)
}
