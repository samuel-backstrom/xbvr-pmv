package api

import (
	"sort"
	"strings"

	"github.com/jinzhu/gorm"
)

type DashboardTag struct {
	Name       string   `json:"name"`
	Current    int      `json:"current"`
	Previous   int      `json:"previous"`
	SearchTags []string `json:"search_tags"`
}

// Only curated content categories are used for trends. Scraper tags often
// include technical features, marketing labels and arbitrary metadata.
// This classification never changes the underlying scene tags.
var dashboardCategories = map[string][]string{
	"amateur":         {"amateur", "homemade"},
	"anal":            {"anal", "anal sex"},
	"asmr":            {"asmr"},
	"bdsm":            {"bdsm", "bondage"},
	"blowjob":         {"blowjob"},
	"couples":         {"couple", "couples", "actual couple"},
	"cowgirl":         {"cowgirl"},
	"cosplay":         {"cosplay"},
	"creampie":        {"creampie"},
	"cunnilingus":     {"cunnilingus", "pussy licking", "eating pussy"},
	"dirty talk":      {"dirty talk"},
	"doggystyle":      {"doggy style", "doggy", "doggystyle"},
	"fetish":          {"fetish"},
	"foot fetish":     {"foot fetish", "foot worship", "feet worship"},
	"group":           {"group", "group sex", "orgy"},
	"handjob":         {"handjob", "hand job"},
	"interracial":     {"interracial"},
	"joi":             {"joi"},
	"kissing":         {"kissing"},
	"lesbian":         {"lesbian", "girl girl", "girl girl action"},
	"lingerie":        {"lingerie"},
	"massage":         {"massage"},
	"masturbation":    {"masturbation", "solo masturbation"},
	"milf":            {"milf"},
	"missionary":      {"missionary"},
	"mature":          {"mature"},
	"outdoor":         {"outdoor", "outdoors", "outdoor sex"},
	"parody":          {"parody"},
	"passthrough":     {"passthrough", "ar passthrough", "passthrough ar", "passthrough (native)"},
	"pov":             {"pov", "p.o.v.", "point of view"},
	"reverse cowgirl": {"reverse cowgirl"},
	"roleplay":        {"role play", "roleplay"},
	"romantic":        {"romantic", "romance"},
	"sex toys":        {"sex toys", "toys / dildos", "vaginal toys"},
	"softcore":        {"softcore"},
	"solo":            {"solo"},
	"spanking":        {"spanking"},
	"squirting":       {"squirting"},
	"stockings":       {"stockings", "stocking", "nylon", "nylons", "pantyhose"},
	"striptease":      {"striptease", "strip tease"},
	"teasing":         {"teasing", "tease"},
	"threesome":       {"threesome", "3 some", "3some"},
	"voyeur":          {"voyeur", "voyeurism"},
}

func dashboardTagName(name string) string {
	name = strings.ToLower(strings.TrimSpace(name))
	name = strings.Join(strings.Fields(strings.NewReplacer("_", " ", "-", " ").Replace(name)), " ")
	for category, aliases := range dashboardCategories {
		for _, alias := range aliases {
			if name == alias {
				return category
			}
		}
	}
	return ""
}

func loadDashboardTags(db *gorm.DB) ([]DashboardTag, error) {
	var rows []struct {
		Name    string
		SceneID uint
		Period  string
	}
	// Count distinct scenes per period, using the same qualified playback as the
	// streak. Repeat plays and multiple synonymous tags cannot inflate a trend.
	err := db.Raw(playbackHistorySQL + `
 SELECT DISTINCT tags.name AS name, playback_intervals.scene_id AS scene_id,
  CASE WHEN date(time_start) >= date('now', '-29 days') THEN 'current' ELSE 'previous' END AS period
 FROM playback_intervals
 JOIN scene_tags ON scene_tags.scene_id = playback_intervals.scene_id
 JOIN tags ON tags.id = scene_tags.tag_id
 WHERE date(time_start) >= date('now', '-59 days') AND date(time_start) <= date('now')`).Scan(&rows).Error
	if err != nil {
		return nil, err
	}
	type counts struct {
		current, previous map[uint]bool
		names             map[string]bool
	}
	byName := map[string]*counts{}
	for _, row := range rows {
		name := dashboardTagName(row.Name)
		if name == "" {
			continue
		}
		if byName[name] == nil {
			byName[name] = &counts{map[uint]bool{}, map[uint]bool{}, map[string]bool{}}
		}
		byName[name].names[row.Name] = true
		if row.Period == "current" {
			byName[name].current[row.SceneID] = true
		} else {
			byName[name].previous[row.SceneID] = true
		}
	}
	var catalogNames []string
	if err := db.Table("tags").Pluck("name", &catalogNames).Error; err != nil {
		return nil, err
	}
	for _, original := range catalogNames {
		if count := byName[dashboardTagName(original)]; count != nil {
			count.names[original] = true
		}
	}
	tags := []DashboardTag{}
	for name, count := range byName {
		if len(count.current) >= 3 {
			names := []string{}
			for original := range count.names {
				names = append(names, original)
			}
			sort.Strings(names)
			tags = append(tags, DashboardTag{Name: name, Current: len(count.current), Previous: len(count.previous), SearchTags: names})
		}
	}
	sort.Slice(tags, func(i, j int) bool {
		a, b := tags[i], tags[j]
		if a.Current-a.Previous != b.Current-b.Previous {
			return a.Current-a.Previous > b.Current-b.Previous
		}
		if a.Current != b.Current {
			return a.Current > b.Current
		}
		return a.Name < b.Name
	})
	if len(tags) > 6 {
		tags = tags[:6]
	}
	return tags, nil
}
