package api

import (
	"github.com/jinzhu/gorm"
	"sort"
)

func loadMonthlyTrends(db *gorm.DB, prev, start, end string, out *MonthlyReview) error {
	actorSQL := playbackHistorySQL + `, actor_period AS (
 SELECT sc.actor_id, p.scene_id, CASE WHEN julianday(p.time_start) >= julianday(?) THEN 1 ELSE 0 END AS is_current
 FROM playback_intervals p JOIN scene_cast sc ON sc.scene_id=p.scene_id
 WHERE julianday(p.time_start) >= julianday(?) AND julianday(p.time_start) < julianday(?)
 ) SELECT actors.id, actors.name, actors.image_url,
 COUNT(DISTINCT CASE WHEN actor_period.is_current=1 THEN actor_period.scene_id END) AS current,
 COUNT(DISTINCT CASE WHEN actor_period.is_current=0 THEN actor_period.scene_id END) AS previous
 FROM actor_period JOIN actors ON actors.id=actor_period.actor_id
 WHERE TRIM(COALESCE(actors.name,'')) != '' GROUP BY actors.id, actors.name, actors.image_url
 HAVING current >= 2 ORDER BY current DESC, actors.name COLLATE NOCASE, actors.id`
	var actors []MonthlyPerformerTrend
	if err := db.Raw(actorSQL, start, prev, end).Scan(&actors).Error; err != nil {
		return err
	}
	for _, actor := range actors {
		var earlier int
		if err := db.Raw(playbackHistorySQL+` SELECT COUNT(*) FROM playback_intervals p JOIN scene_cast sc ON sc.scene_id=p.scene_id WHERE sc.actor_id=? AND julianday(p.time_start)<julianday(?)`, actor.ID, start).Row().Scan(&earlier); err != nil {
			return err
		}
		if earlier == 0 {
			out.Highlights.DiscoveryCount++
			out.Highlights.DiscoveryAppearances += actor.Current
			if len(out.Discoveries) < 5 {
				out.Discoveries = append(out.Discoveries, StatisticsRankedItem{ID: actor.ID, Name: actor.Name, ImageURL: actor.ImageURL, Scenes: actor.Current})
			}
		} else if actor.Current-actor.Previous >= 2 {
			out.Highlights.RisingPerformerCount++
			if len(out.RisingPerformers) < 5 {
				out.RisingPerformers = append(out.RisingPerformers, actor)
			}
		}
	}
	var catalog []string
	if err := db.Table("tags").Pluck("name", &catalog).Error; err != nil {
		return err
	}
	aliases := map[string][]string{}
	for _, name := range catalog {
		if category := dashboardTagName(name); category != "" {
			aliases[category] = append(aliases[category], name)
		}
	}
	broad, err := discoveryBroadCategories(db, aliases)
	if err != nil {
		return err
	}
	var rows []struct {
		Name    string
		SceneID uint
		Period  int
		IsAI    int
	}
	err = db.Raw(playbackHistorySQL+` SELECT DISTINCT tags.name, p.scene_id,
 CASE WHEN julianday(p.time_start)>=julianday(?) THEN 1 ELSE 0 END AS period,
 EXISTS(SELECT 1 FROM scene_tags st JOIN tags t ON t.id=st.tag_id WHERE st.scene_id=p.scene_id AND lower(trim(t.name)) IN ('passthrough ai','ai passthrough')) AS is_ai
 FROM playback_intervals p JOIN scene_tags ON scene_tags.scene_id=p.scene_id JOIN tags ON tags.id=scene_tags.tag_id
 WHERE julianday(p.time_start)>=julianday(?) AND julianday(p.time_start)<julianday(?)`, start, prev, end).Scan(&rows).Error
	if err != nil {
		return err
	}
	type counts struct{ current, previous map[uint]bool }
	grouped := map[string]*counts{}
	for _, row := range rows {
		name := dashboardTagName(row.Name)
		if name == "" || broad[name] || (name == "passthrough" && row.IsAI != 0) {
			continue
		}
		if grouped[name] == nil {
			grouped[name] = &counts{map[uint]bool{}, map[uint]bool{}}
		}
		if row.Period == 1 {
			grouped[name].current[row.SceneID] = true
		} else {
			grouped[name].previous[row.SceneID] = true
		}
	}
	for name, c := range grouped {
		if len(c.current) < 2 {
			continue
		}
		names := append([]string{}, aliases[name]...)
		sort.Strings(names)
		out.Tags = append(out.Tags, DashboardTag{Name: name, Current: len(c.current), Previous: len(c.previous), SearchTags: names})
	}
	sort.Slice(out.Tags, func(i, j int) bool {
		a, b := out.Tags[i], out.Tags[j]
		if a.Current-a.Previous != b.Current-b.Previous {
			return a.Current-a.Previous > b.Current-b.Previous
		}
		if a.Current != b.Current {
			return a.Current > b.Current
		}
		return a.Name < b.Name
	})
	return nil
}
