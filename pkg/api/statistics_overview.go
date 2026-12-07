package api

import (
	"fmt"
	"net/http"
	"strconv"
	"time"

	"github.com/emicklei/go-restful/v3"
	"github.com/jinzhu/gorm"
	"github.com/xbapps/xbvr/pkg/models"
)

type overviewTotals struct {
	WatchSeconds float64 `json:"watch_seconds"`
	Scenes       int     `json:"scenes"`
	Sessions     int     `json:"sessions"`
}
type overviewBucket struct {
	Label        int     `json:"label"`
	WatchSeconds float64 `json:"watch_seconds"`
	Sessions     int     `json:"sessions"`
}
type overviewInsights struct {
	ActiveDays      int     `json:"active_days"`
	FirstTimeScenes int     `json:"first_time_scenes"`
	ReturningScenes int     `json:"returning_scenes"`
	LongestSession  float64 `json:"longest_session"`
}
type statisticsOverview struct {
	Insights      overviewInsights          `json:"insights"`
	Weekdays      []overviewBucket          `json:"weekdays"`
	Hours         []overviewBucket          `json:"hours"`
	TopScenes     []StatisticsActivityScene `json:"top_scenes"`
	Period        string                    `json:"period"`
	Start         string                    `json:"start"`
	End           string                    `json:"end"`
	Partial       bool                      `json:"partial"`
	Year          int                       `json:"activity_year"`
	Current       overviewTotals            `json:"current"`
	Previous      *overviewTotals           `json:"previous,omitempty"`
	MarkedWatched int                       `json:"marked_watched"`
	Performers    []StatisticsRankedItem    `json:"performers"`
	Sites         []StatisticsRankedItem    `json:"sites"`
	Tags          []StatisticsRankedItem    `json:"tags"`
	Activity      []StatisticsActivityDay   `json:"activity"`
}

func overviewBounds(period string, now time.Time) (time.Time, time.Time, time.Time, error) {
	now = now.UTC()
	today := time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, time.UTC)
	switch period {
	case "week":
		start := today.AddDate(0, 0, -(int(today.Weekday())+6)%7)
		return start, start.AddDate(0, 0, 7), start.AddDate(0, 0, -7), nil
	case "month":
		start := time.Date(now.Year(), now.Month(), 1, 0, 0, 0, 0, time.UTC)
		return start, start.AddDate(0, 1, 0), start.AddDate(0, -1, 0), nil
	case "year":
		start := time.Date(now.Year(), 1, 1, 0, 0, 0, 0, time.UTC)
		return start, start.AddDate(1, 0, 0), start.AddDate(-1, 0, 0), nil
	case "all":
		return time.Date(1, 1, 1, 0, 0, 0, 0, time.UTC), today.AddDate(0, 0, 1), time.Time{}, nil
	default:
		return time.Time{}, time.Time{}, time.Time{}, fmt.Errorf("invalid period")
	}
}
func overviewLoad(db *gorm.DB, period string, now time.Time, activityYear int) (statisticsOverview, error) {
	start, end, prev, err := overviewBounds(period, now)
	out := statisticsOverview{Period: period, Performers: []StatisticsRankedItem{}, Sites: []StatisticsRankedItem{}, Tags: []StatisticsRankedItem{}, Activity: []StatisticsActivityDay{}, Weekdays: []overviewBucket{}, Hours: []overviewBucket{}, TopScenes: []StatisticsActivityScene{}}
	if err != nil {
		return out, err
	}
	now = now.UTC()
	out.Start = start.Format("2006-01-02")
	out.End = end.Format("2006-01-02")
	out.Partial = period != "all"
	out.Year = activityYear
	date := func(t time.Time) string { return t.Format("2006-01-02 15:04:05") }
	totals := func(a, b time.Time) (overviewTotals, error) {
		var v overviewTotals
		err := db.Raw(playbackHistorySQL+` SELECT COALESCE(SUM(watch_seconds),0) AS watch_seconds, COUNT(DISTINCT scene_id) AS scenes, COUNT(DISTINCT session_id) AS sessions FROM playback_intervals WHERE time_start >= ? AND time_start < ?`, date(a), date(b)).Scan(&v).Error
		return v, err
	}
	if out.Current, err = totals(start, end); err != nil {
		return out, err
	}
	if period != "all" {
		v, e := totals(prev, start)
		if e != nil {
			return out, e
		}
		out.Previous = &v
	}
	if err = db.Raw(`SELECT COUNT(*) FROM scenes WHERE deleted_at IS NULL AND site != 'CustomVR' AND is_watched = 1`).Row().Scan(&out.MarkedWatched); err != nil {
		return out, err
	}
	base := playbackHistorySQL + `, selected AS (SELECT DISTINCT scene_id FROM playback_intervals WHERE time_start >= ? AND time_start < ?) `
	queries := []struct {
		dst *[]StatisticsRankedItem
		q   string
	}{
		{&out.Performers, `SELECT actors.id, actors.name, actors.image_url, COUNT(DISTINCT scenes.id) AS scenes FROM selected JOIN scenes ON scenes.id=selected.scene_id JOIN scene_cast ON scene_cast.scene_id=scenes.id JOIN actors ON actors.id=scene_cast.actor_id WHERE TRIM(actors.name) != '' GROUP BY actors.id,actors.name,actors.image_url ORDER BY scenes DESC, actors.name LIMIT 8`},
		{&out.Sites, `SELECT scenes.site AS name, COUNT(DISTINCT scenes.id) AS scenes FROM selected JOIN scenes ON scenes.id=selected.scene_id WHERE TRIM(scenes.site) != '' GROUP BY scenes.site ORDER BY scenes DESC, scenes.site LIMIT 8`},
		{&out.Tags, `SELECT tags.name AS name, COUNT(DISTINCT scenes.id) AS scenes FROM selected JOIN scenes ON scenes.id=selected.scene_id JOIN scene_tags ON scene_tags.scene_id=scenes.id JOIN tags ON tags.id=scene_tags.tag_id WHERE TRIM(tags.name) != '' GROUP BY tags.id,tags.name ORDER BY scenes DESC,tags.name LIMIT 8`}}
	for _, q := range queries {
		if err = db.Raw(base+q.q, date(start), date(end)).Scan(q.dst).Error; err != nil {
			return out, err
		}
	}
	// All period-based insights use the same recorded intervals as the totals.
	selected := playbackHistorySQL + `, selected AS (SELECT * FROM playback_intervals WHERE time_start >= ? AND time_start < ?) `
	if err = db.Raw(selected+`SELECT COUNT(DISTINCT date(time_start)) AS active_days FROM selected`, date(start), date(end)).Scan(&out.Insights).Error; err != nil {
		return out, err
	}
	var discovery struct {
		FirstTimeScenes int
		ReturningScenes int
	}
	if err = db.Raw(selected+`, first_seen AS (SELECT scene_id, MIN(time_start) AS first_at FROM playback_intervals GROUP BY scene_id), selected_scenes AS (SELECT DISTINCT scene_id FROM selected) SELECT COALESCE(SUM(CASE WHEN first_seen.first_at >= ? THEN 1 ELSE 0 END),0) AS first_time_scenes, COALESCE(SUM(CASE WHEN first_seen.first_at < ? THEN 1 ELSE 0 END),0) AS returning_scenes FROM selected_scenes JOIN first_seen ON first_seen.scene_id=selected_scenes.scene_id`, date(start), date(end), date(start), date(start)).Scan(&discovery).Error; err != nil {
		return out, err
	}
	out.Insights.FirstTimeScenes, out.Insights.ReturningScenes = discovery.FirstTimeScenes, discovery.ReturningScenes
	if err = db.Raw(selected+`SELECT COALESCE(MAX(seconds),0) FROM (SELECT SUM(watch_seconds) AS seconds FROM selected GROUP BY session_id)`, date(start), date(end)).Row().Scan(&out.Insights.LongestSession); err != nil {
		return out, err
	}
	for _, bucket := range []struct {
		dst    *[]overviewBucket
		format string
	}{{&out.Weekdays, "%w"}, {&out.Hours, "%H"}} {
		q := selected + `SELECT CAST(strftime('` + bucket.format + `', time_start) AS INTEGER) AS label, SUM(watch_seconds) AS watch_seconds, COUNT(DISTINCT session_id) AS sessions FROM selected GROUP BY label ORDER BY label`
		if err = db.Raw(q, date(start), date(end)).Scan(bucket.dst).Error; err != nil {
			return out, err
		}
	}
	if err = db.Raw(selected+`SELECT scenes.id, scenes.title, scenes.site, scenes.cover_url, SUM(selected.watch_seconds) AS watch_seconds FROM selected JOIN scenes ON scenes.id=selected.scene_id GROUP BY scenes.id ORDER BY watch_seconds DESC, scenes.id LIMIT 8`, date(start), date(end)).Scan(&out.TopScenes).Error; err != nil {
		return out, err
	}
	a, b := start, end
	if period == "all" {
		a = time.Date(activityYear, 1, 1, 0, 0, 0, 0, time.UTC)
		b = a.AddDate(1, 0, 0)
	}
	if err = db.Raw(playbackHistorySQL+` SELECT date(time_start) AS date, SUM(watch_seconds) AS watch_seconds, COUNT(DISTINCT scene_id) AS scenes, COUNT(DISTINCT session_id) AS sessions FROM playback_intervals WHERE time_start >= ? AND time_start < ? GROUP BY date(time_start) ORDER BY date`, date(a), date(b)).Scan(&out.Activity).Error; err != nil {
		return out, err
	}
	var rows []statisticsActivitySceneRow
	if err = db.Raw(playbackHistorySQL+` SELECT date(p.time_start) AS date, scenes.id AS scene_id, scenes.title, scenes.site, scenes.cover_url, SUM(p.watch_seconds) AS watch_seconds FROM playback_intervals p JOIN scenes ON scenes.id=p.scene_id WHERE p.time_start >= ? AND p.time_start < ? GROUP BY date(p.time_start),scenes.id ORDER BY watch_seconds DESC`, date(a), date(b)).Scan(&rows).Error; err != nil {
		return out, err
	}
	scenes := map[string][]StatisticsActivityScene{}
	for _, row := range rows {
		scenes[row.Date] = append(scenes[row.Date], StatisticsActivityScene{ID: row.SceneID, Title: row.Title, Site: row.Site, CoverURL: row.CoverURL, WatchSeconds: row.WatchSeconds})
	}
	for i := range out.Activity {
		out.Activity[i].WatchedScenes = scenes[out.Activity[i].Date]
		if out.Activity[i].WatchedScenes == nil {
			out.Activity[i].WatchedScenes = []StatisticsActivityScene{}
		}
	}
	return out, nil
}
func (i StatisticsResource) overview(req *restful.Request, resp *restful.Response) {
	period := req.QueryParameter("period")
	if period == "" {
		period = "week"
	}
	now := time.Now().UTC()
	year := now.Year()
	if raw := req.QueryParameter("year"); raw != "" {
		y, e := strconv.Atoi(raw)
		if e != nil || y < 1 || y > now.Year() {
			resp.WriteErrorString(http.StatusBadRequest, "Invalid year")
			return
		}
		year = y
	}
	open := i.OpenDB
	if open == nil {
		open = models.GetDB
	}
	db, err := open()
	if err != nil {
		APIError(req, resp, http.StatusInternalServerError, err)
		return
	}
	defer db.Close()
	result, err := overviewLoad(db, period, now, year)
	if err != nil {
		if _, _, _, e := overviewBounds(period, now); e != nil {
			resp.WriteErrorString(http.StatusBadRequest, e.Error())
			return
		}
		APIError(req, resp, http.StatusInternalServerError, err)
		return
	}
	resp.WriteHeaderAndEntity(http.StatusOK, result)
}
