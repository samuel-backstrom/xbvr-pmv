package api

import (
	"fmt"
	"net/http"
	"time"

	"github.com/emicklei/go-restful/v3"
	"github.com/jinzhu/gorm"
	"github.com/xbapps/xbvr/pkg/models"
)

type MonthlyReviewTotals struct {
	WatchSeconds float64 `json:"watch_seconds" gorm:"column:watch_seconds"`
	Scenes       int     `json:"scenes" gorm:"column:scenes"`
	ActiveDays   int     `json:"active_days" gorm:"column:active_days"`
}
type MonthlyReviewScene struct {
	ID       uint   `json:"id"`
	Title    string `json:"title"`
	Site     string `json:"site"`
	CoverURL string `json:"cover_url" gorm:"column:cover_url"`
}
type MonthlyRatedScene struct {
	MonthlyReviewScene
	StarRating float64 `json:"star_rating" gorm:"column:star_rating"`
}
type MonthlyReviewHighlights struct {
	Sessions              int     `json:"sessions" gorm:"column:sessions"`
	LongestSessionSeconds float64 `json:"longest_session_seconds" gorm:"column:longest_session_seconds"`
	Performers            int     `json:"performers" gorm:"column:performers"`
	Studios               int     `json:"studios" gorm:"column:studios"`
	RatedScenes           int     `json:"rated_scenes" gorm:"column:rated_scenes"`
	AverageRating         float64 `json:"average_rating" gorm:"column:average_rating"`
	HighRatedScenes       int     `json:"high_rated_scenes" gorm:"column:high_rated_scenes"`
	DiscoveryAppearances  int     `json:"discovery_appearances"`
	FiveStarScenes        int     `json:"five_star_scenes" gorm:"column:five_star_scenes"`
	TopRatingTies         int     `json:"top_rating_ties" gorm:"column:top_rating_ties"`
	MultiScenePerformers  int     `json:"multi_scene_performers" gorm:"column:multi_scene_performers"`
	DiscoveryCount        int     `json:"discovery_count"`
	RisingPerformerCount  int     `json:"rising_performer_count"`
	PeakHour              int     `json:"peak_hour" gorm:"column:peak_hour"`
}
type MonthlyPerformerTrend struct {
	ID       uint   `json:"id"`
	Name     string `json:"name"`
	ImageURL string `json:"image_url" gorm:"column:image_url"`
	Current  int    `json:"current"`
	Previous int    `json:"previous"`
}
type MonthlyPerformerPair struct {
	FirstID     uint   `json:"first_id" gorm:"column:first_id"`
	FirstName   string `json:"first_name" gorm:"column:first_name"`
	FirstImage  string `json:"first_image" gorm:"column:first_image"`
	SecondID    uint   `json:"second_id" gorm:"column:second_id"`
	SecondName  string `json:"second_name" gorm:"column:second_name"`
	SecondImage string `json:"second_image" gorm:"column:second_image"`
	Scenes      int    `json:"scenes"`
}
type MonthlyReviewMonth struct {
	Month        string  `json:"month"`
	WatchSeconds float64 `json:"watch_seconds" gorm:"column:watch_seconds"`
	Scenes       int     `json:"scenes"`
}
type MonthlyReview struct {
	Pair             *MonthlyPerformerPair   `json:"pair"`
	Highlights       MonthlyReviewHighlights `json:"highlights"`
	Month            string                  `json:"month"`
	Current          MonthlyReviewTotals     `json:"current"`
	Previous         MonthlyReviewTotals     `json:"previous"`
	Performers       []StatisticsRankedItem  `json:"performers"`
	Studios          []StatisticsRankedItem  `json:"studios"`
	Tags             []DashboardTag          `json:"tags"`
	Discoveries      []StatisticsRankedItem  `json:"discoveries"`
	RisingPerformers []MonthlyPerformerTrend `json:"rising_performers"`
	Scenes           []MonthlyReviewScene    `json:"scenes"`
	TopRated         []MonthlyRatedScene     `json:"top_rated"`
	Activity         []StatisticsActivityDay `json:"activity"`
	MonthlyHistory   []MonthlyReviewMonth    `json:"monthly_history"`
}

func loadMonthlyReview(db *gorm.DB, month time.Time) (MonthlyReview, error) {
	month = time.Date(month.Year(), month.Month(), 1, 0, 0, 0, 0, time.UTC)
	start, end, prev := month.Format(time.RFC3339), month.AddDate(0, 1, 0).Format(time.RFC3339), month.AddDate(0, -1, 0).Format(time.RFC3339)
	out := MonthlyReview{Month: month.Format("2006-01"), Performers: []StatisticsRankedItem{}, Studios: []StatisticsRankedItem{}, Tags: []DashboardTag{}, Discoveries: []StatisticsRankedItem{}, RisingPerformers: []MonthlyPerformerTrend{}, Scenes: []MonthlyReviewScene{}, TopRated: []MonthlyRatedScene{}, MonthlyHistory: []MonthlyReviewMonth{}, Activity: []StatisticsActivityDay{}}
	totals := playbackHistorySQL + ` SELECT COALESCE(SUM(watch_seconds),0) AS watch_seconds, COUNT(DISTINCT scene_id) AS scenes, COUNT(DISTINCT date(time_start)) AS active_days FROM playback_intervals WHERE julianday(time_start) >= julianday(?) AND julianday(time_start) < julianday(?)`
	if err := db.Raw(totals, start, end).Scan(&out.Current).Error; err != nil {
		return out, err
	}
	if err := db.Raw(totals, prev, start).Scan(&out.Previous).Error; err != nil {
		return out, err
	}

	// Sessions are grouped using the same 90-minute gap rule as statistics. Only
	// playback within this month contributes to a session's monthly duration.
	highlightsQuery := playbackHistorySQL + `, monthly AS (
  SELECT * FROM playback_intervals WHERE julianday(time_start) >= julianday(?) AND julianday(time_start) < julianday(?)
 ), sessions AS (SELECT session_id, SUM(watch_seconds) AS seconds FROM monthly GROUP BY session_id)
 SELECT (SELECT COUNT(*) FROM sessions) AS sessions,
 COALESCE((SELECT MAX(seconds) FROM sessions),0) AS longest_session_seconds,
 (SELECT COUNT(DISTINCT sc.actor_id) FROM monthly m JOIN scene_cast sc ON sc.scene_id=m.scene_id JOIN actors a ON a.id=sc.actor_id WHERE TRIM(COALESCE(a.name,''))!='') AS performers,
 (SELECT COUNT(DISTINCT s.studio) FROM monthly m JOIN scenes s ON s.id=m.scene_id WHERE TRIM(COALESCE(s.studio,''))!='') AS studios,
 (SELECT COUNT(DISTINCT s.id) FROM monthly m JOIN scenes s ON s.id=m.scene_id WHERE s.star_rating>0) AS rated_scenes,
 (SELECT COUNT(*) FROM scenes WHERE id IN (SELECT DISTINCT scene_id FROM monthly) AND star_rating>=4) AS high_rated_scenes,
 (SELECT COUNT(*) FROM scenes WHERE id IN (SELECT DISTINCT scene_id FROM monthly) AND star_rating=5) AS five_star_scenes,
 (SELECT COUNT(*) FROM scenes WHERE id IN (SELECT DISTINCT scene_id FROM monthly) AND star_rating>0 AND star_rating=(SELECT MAX(star_rating) FROM scenes WHERE id IN (SELECT DISTINCT scene_id FROM monthly))) AS top_rating_ties,
 (SELECT COUNT(*) FROM (SELECT sc.actor_id FROM monthly m JOIN scene_cast sc ON sc.scene_id=m.scene_id JOIN actors a ON a.id=sc.actor_id WHERE TRIM(COALESCE(a.name,''))!='' GROUP BY sc.actor_id HAVING COUNT(DISTINCT m.scene_id)>=2)) AS multi_scene_performers,
 COALESCE((SELECT AVG(star_rating) FROM scenes WHERE id IN (SELECT DISTINCT scene_id FROM monthly) AND star_rating>0),0) AS average_rating,
 COALESCE((SELECT CAST(strftime('%H',time_start) AS INTEGER) FROM monthly GROUP BY strftime('%H',time_start) ORDER BY SUM(watch_seconds) DESC, strftime('%H',time_start) ASC LIMIT 1),-1) AS peak_hour`
	if err := db.Raw(highlightsQuery, start, end).Scan(&out.Highlights).Error; err != nil {
		return out, err
	}
	// Derive the scene set once per query from qualifying playback, not from opens or all-time watched flags.
	base := playbackHistorySQL + `, month_scenes AS (SELECT scene_id, MAX(time_start) AS last_played FROM playback_intervals WHERE julianday(time_start) >= julianday(?) AND julianday(time_start) < julianday(?) GROUP BY scene_id) `
	queries := []struct {
		dest interface{}
		sql  string
	}{
		{&out.Performers, `SELECT actors.id, actors.name, actors.image_url, COUNT(DISTINCT month_scenes.scene_id) AS scenes FROM month_scenes JOIN scene_cast ON scene_cast.scene_id=month_scenes.scene_id JOIN actors ON actors.id=scene_cast.actor_id WHERE TRIM(COALESCE(actors.name,'')) != '' GROUP BY actors.id, actors.name, actors.image_url ORDER BY scenes DESC, actors.name COLLATE NOCASE ASC, actors.id ASC LIMIT 5`},
		{&out.Studios, `SELECT scenes.studio AS name, COUNT(DISTINCT month_scenes.scene_id) AS scenes FROM month_scenes JOIN scenes ON scenes.id=month_scenes.scene_id WHERE TRIM(COALESCE(scenes.studio,'')) != '' GROUP BY scenes.studio ORDER BY scenes DESC, name COLLATE NOCASE ASC LIMIT 5`},
		{&out.TopRated, `SELECT scenes.id, scenes.title, scenes.site, scenes.cover_url, scenes.star_rating FROM month_scenes JOIN scenes ON scenes.id=month_scenes.scene_id WHERE scenes.star_rating > 0 ORDER BY scenes.star_rating DESC, julianday(month_scenes.last_played) DESC, scenes.id ASC LIMIT 3`},
		{&out.Scenes, `SELECT scenes.id, scenes.title, scenes.site, scenes.cover_url FROM month_scenes JOIN scenes ON scenes.id=month_scenes.scene_id ORDER BY julianday(month_scenes.last_played) DESC, scenes.id ASC LIMIT 8`},
	}
	for _, q := range queries {
		if err := db.Raw(base+q.sql, start, end).Scan(q.dest).Error; err != nil {
			return out, err
		}
	}
	// A duo must appear together in at least two distinct watched scenes.
	var pair []MonthlyPerformerPair
	if err := db.Raw(base+` SELECT a.id AS first_id, a.name AS first_name, a.image_url AS first_image, b.id AS second_id, b.name AS second_name, b.image_url AS second_image, COUNT(DISTINCT month_scenes.scene_id) AS scenes FROM month_scenes JOIN scene_cast ca ON ca.scene_id=month_scenes.scene_id JOIN scene_cast cb ON cb.scene_id=month_scenes.scene_id AND ca.actor_id<cb.actor_id JOIN actors a ON a.id=ca.actor_id JOIN actors b ON b.id=cb.actor_id WHERE TRIM(COALESCE(a.name,''))!='' AND TRIM(COALESCE(b.name,''))!='' GROUP BY a.id,b.id HAVING COUNT(DISTINCT month_scenes.scene_id)>=2 ORDER BY scenes DESC, a.name COLLATE NOCASE, b.name COLLATE NOCASE, a.id, b.id LIMIT 1`, start, end).Scan(&pair).Error; err != nil {
		return out, err
	}
	if len(pair) > 0 {
		out.Pair = &pair[0]
	}
	if err := loadMonthlyTrends(db, prev, start, end, &out); err != nil {
		return out, err
	}
	if err := db.Raw(playbackHistorySQL+` SELECT date(time_start) AS date, SUM(watch_seconds) AS watch_seconds, COUNT(DISTINCT scene_id) AS scenes, COUNT(DISTINCT session_id) AS sessions FROM playback_intervals WHERE julianday(time_start) >= julianday(?) AND julianday(time_start) < julianday(?) GROUP BY date(time_start) ORDER BY date(time_start)`, start, end).Scan(&out.Activity).Error; err != nil {
		return out, err
	}
	if err := db.Raw(playbackHistorySQL+` SELECT strftime('%Y-%m',time_start) AS month, SUM(watch_seconds) AS watch_seconds, COUNT(DISTINCT scene_id) AS scenes FROM playback_intervals WHERE julianday(time_start) >= julianday(?) AND julianday(time_start) < julianday(?) GROUP BY strftime('%Y-%m',time_start) ORDER BY month`, month.AddDate(0, -11, 0).Format(time.RFC3339), end).Scan(&out.MonthlyHistory).Error; err != nil {
		return out, err
	}
	return out, nil
}
func (i StatisticsResource) monthlyReview(req *restful.Request, resp *restful.Response) {
	value := req.QueryParameter("month")
	month, err := time.Parse("2006-01", value)
	if err != nil || month.Format("2006-01") != value || month.After(time.Now().UTC()) {
		APIError(req, resp, http.StatusBadRequest, fmt.Errorf("month must be a current or past UTC month in YYYY-MM format"))
		return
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
	result, err := loadMonthlyReview(db, month)
	if err != nil {
		APIError(req, resp, http.StatusInternalServerError, err)
		return
	}
	_ = resp.WriteEntity(result)
}
