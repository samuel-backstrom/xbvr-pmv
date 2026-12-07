package scrape

import (
	"fmt"
	"html"
	"net/url"
	"strconv"
	"strings"

	"github.com/go-resty/resty/v2"
	"github.com/thoas/go-funk"
	"github.com/tidwall/gjson"
	"github.com/xbapps/xbvr/pkg/models"
)

const vrBangersFallbackAPI = "https://spicyvr.com/wp-json/wp/v2"

// SpicyVR republishes a small, current VRBangers catalog with links back to
// the studio. It is useful when VRBangers blocks the scraper's IP address.
func scrapeVRBangersFallback(knownScenes []string, out chan<- models.ScrapedScene, limitScraping bool) (int, error) {
	client := resty.New()
	response, err := client.R().Get(vrBangersFallbackAPI + "/categories?slug=vrbangers&_fields=id,slug")
	if err != nil {
		return 0, err
	}
	if response.StatusCode() != 200 {
		return 0, fmt.Errorf("VRBangers fallback category returned HTTP %d", response.StatusCode())
	}
	category := gjson.Get(response.String(), "0.id").Int()
	if category == 0 {
		return 0, fmt.Errorf("VRBangers fallback category is missing")
	}

	db, err := models.GetCommonDB()
	if err != nil {
		return 0, err
	}

	count := 0
	for page := 1; ; page++ {
		apiURL := fmt.Sprintf("%s/posts?categories=%d&per_page=50&page=%d&orderby=date&order=desc&_fields=id,slug,title,date_gmt,acf,featured_image_src_large,yoast_head_json,tag_info", vrBangersFallbackAPI, category, page)
		response, err = client.R().Get(apiURL)
		if err != nil {
			return count, err
		}
		if response.StatusCode() != 200 {
			return count, fmt.Errorf("VRBangers fallback page %d returned HTTP %d", page, response.StatusCode())
		}
		posts := gjson.Parse(response.String()).Array()
		for _, post := range posts {
			scene, ok := vrBangersFallbackScene(post)
			if !ok {
				continue
			}
			// A scene removed by the user must stay removed, even if the fallback
			// catalog still lists it. Refresh an imported fallback scene only if
			// it is missing its cover; leave all other existing scenes alone.
			var existing models.Scene
			if db.Unscoped().Where("scene_url = ?", scene.HomepageURL).First(&existing).Error == nil {
				if existing.DeletedAt != nil || !strings.HasPrefix(existing.SceneID, "vrbangers-spicyvr-") || existing.CoverURL != "" || len(scene.Covers) == 0 {
					continue
				}
				scene.SceneID = existing.SceneID
			} else if funk.ContainsString(knownScenes, scene.HomepageURL) {
				continue
			}
			out <- scene
			count++
		}
		totalPages, _ := strconv.Atoi(response.Header().Get("X-WP-TotalPages"))
		if limitScraping || page >= totalPages || len(posts) == 0 {
			break
		}
	}
	return count, nil
}

func vrBangersFallbackScene(post gjson.Result) (models.ScrapedScene, bool) {
	id := post.Get("id").Int()
	title := strings.TrimSpace(html.UnescapeString(post.Get("title.rendered").String()))
	rawSource := post.Get("acf.affiliate_link").String()
	parsed, err := url.Parse(rawSource)
	if err != nil || parsed.Hostname() != "vrbangers.com" || !strings.HasPrefix(parsed.Path, "/video/") || id <= 0 || title == "" {
		return models.ScrapedScene{}, false
	}
	sceneURL := "https://vrbangers.com" + strings.TrimRight(parsed.Path, "/") + "/"
	released := strings.Split(post.Get("date_gmt").String(), "T")[0]
	scene := models.ScrapedScene{
		SceneID:     fmt.Sprintf("vrbangers-spicyvr-%d", id),
		ScraperID:   "vrbangers",
		SiteID:      fmt.Sprintf("spicyvr-%d", id),
		SceneType:   "VR",
		Title:       title,
		Studio:      "VRBangers",
		Site:        "VRBangers",
		HomepageURL: sceneURL,
		Released:    released,
		Synopsis:    strings.TrimSpace(html.UnescapeString(post.Get("acf.scene_summary").String())),
	}
	cover := post.Get("yoast_head_json.og_image.0.url").String()
	if cover == "" {
		cover = post.Get("featured_image_src_large.0").String()
	}
	if strings.HasPrefix(cover, "https://") {
		scene.Covers = []string{cover}
	}
	for _, tag := range post.Get("tag_info").Array() {
		name := strings.TrimSpace(html.UnescapeString(tag.Get("name").String()))
		if name != "" {
			scene.Tags = append(scene.Tags, name)
		}
	}
	return scene, true
}
