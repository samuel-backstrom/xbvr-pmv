package api

import (
	"fmt"
	"net/http"
	"strconv"
	"time"

	restfulspec "github.com/emicklei/go-restful-openapi/v2"
	"github.com/emicklei/go-restful/v3"
	"github.com/jinzhu/gorm"
	"github.com/xbapps/xbvr/pkg/models"
)

type StatisticsSummary struct {
	TotalWatchSeconds float64 `gorm:"column:total_watch_seconds" json:"total_watch_seconds"`
	Last7WatchSeconds float64 `gorm:"column:last_7_watch_seconds" json:"last_7_watch_seconds"`
	WatchSessions     int     `gorm:"column:watch_sessions" json:"watch_sessions"`
	WatchedScenes     int     `gorm:"column:watched_scenes" json:"watched_scenes"`
	WatchedLast30Days int     `gorm:"column:watched_last_30_days" json:"watched_last_30_days"`
	Today             string  `json:"today"`
	CurrentStreak     int     `json:"current_streak"`
}

type StatisticsRankedItem struct {
	ID       uint   `json:"id"`
	Name     string `json:"name"`
	ImageURL string `json:"image_url"`
	Scenes   int    `json:"scenes"`
}

type StatisticsActivityScene struct {
	ID           uint    `json:"id"`
	Title        string  `json:"title"`
	Site         string  `json:"site"`
	CoverURL     string  `json:"cover_url"`
	WatchSeconds float64 `json:"watch_seconds"`
}

type StatisticsActivityDay struct {
	Date          string                    `json:"date"`
	WatchSeconds  float64                   `json:"watch_seconds"`
	Scenes        int                       `json:"scenes"`
	Sessions      int                       `json:"sessions"`
	WatchedScenes []StatisticsActivityScene `json:"watched_scenes"`
}

type StatisticsTrendMetric struct {
	ID       string  `json:"id"`
	Label    string  `json:"label"`
	Current  float64 `json:"current"`
	Previous float64 `json:"previous"`
	Unit     string  `json:"unit"`
}

type StatisticsTrending struct {
	Tags       []DashboardTag          `json:"tags"`
	Metrics    []StatisticsTrendMetric `json:"metrics"`
	Performers []StatisticsRankedItem  `json:"performers"`
	Studios    []StatisticsRankedItem  `json:"studios"`
	Sites      []StatisticsRankedItem  `json:"sites"`
}

type statisticsTrendTotals struct {
	CurrentWatchSeconds    float64 `gorm:"column:current_watch_seconds"`
	PreviousWatchSeconds   float64 `gorm:"column:previous_watch_seconds"`
	CurrentLongestSession  float64 `gorm:"column:current_longest_session"`
	PreviousLongestSession float64 `gorm:"column:previous_longest_session"`
	CurrentSession         float64 `gorm:"column:current_session"`
	PreviousSession        float64 `gorm:"column:previous_session"`
	CurrentVideos          float64 `gorm:"column:current_videos"`
	PreviousVideos         float64 `gorm:"column:previous_videos"`
	CurrentActiveDays      float64 `gorm:"column:current_active_days"`
	PreviousActiveDays     float64 `gorm:"column:previous_active_days"`
}

type statisticsDate struct {
	Date string `gorm:"column:date"`
}

type statisticsActivitySceneRow struct {
	Date         string  `gorm:"column:date"`
	SceneID      uint    `gorm:"column:scene_id"`
	Title        string  `gorm:"column:title"`
	Site         string  `gorm:"column:site"`
	CoverURL     string  `gorm:"column:cover_url"`
	WatchSeconds float64 `gorm:"column:watch_seconds"`
}

type StatisticsResponse struct {
	Summary    StatisticsSummary       `json:"summary"`
	Studios    []StatisticsRankedItem  `json:"studios"`
	Sites      []StatisticsRankedItem  `json:"sites"`
	Genres     []StatisticsRankedItem  `json:"genres"`
	HairColors []StatisticsRankedItem  `json:"hair_colors"`
	CupSizes   []StatisticsRankedItem  `json:"cup_sizes"`
	AgeStyles  []StatisticsRankedItem  `json:"age_styles"`
	Positions  []StatisticsRankedItem  `json:"positions"`
	Performers []StatisticsRankedItem  `json:"performers"`
	Activity   []StatisticsActivityDay `json:"activity"`
	Trending   StatisticsTrending      `json:"trending"`
}

type StatisticsResource struct{ OpenDB func() (*gorm.DB, error) }

// Recorded file-request durations are estimates; gaps between requests do not
// establish playback. Trim overlaps to avoid counting the same time twice.
const playbackHistorySQL = `
WITH playback_markers AS (
	SELECT histories.time_start, histories.scene_id, histories.duration, COALESCE(histories.source, '') AS source,
		LEAD(histories.time_start) OVER (ORDER BY histories.time_start) AS next_time,
		LAG(histories.time_start) OVER (ORDER BY histories.time_start) AS previous_time
	FROM histories
	JOIN scenes ON scenes.id = histories.scene_id AND scenes.deleted_at IS NULL
	WHERE ((histories.source = 'deovr' AND histories.duration >= 5)
		OR (COALESCE(histories.source, '') != 'deovr' AND histories.duration >= 55))
		AND scenes.site != 'CustomVR'
), session_markers AS (
	SELECT time_start, scene_id, duration, source, next_time,
		CASE WHEN previous_time IS NULL OR (julianday(time_start) - julianday(previous_time)) * 86400 > 5400 THEN 1 ELSE 0 END AS starts_session
	FROM playback_markers
), playback_intervals AS (
	SELECT time_start, scene_id,
		SUM(starts_session) OVER (ORDER BY time_start) AS session_id,
		CASE
			WHEN source = 'deovr' THEN duration
			WHEN next_time IS NOT NULL
				AND (julianday(next_time) - julianday(time_start)) * 86400 <= 5400
			THEN MIN(duration, MAX(0, (julianday(next_time) - julianday(time_start)) * 86400))
			ELSE duration
		END AS watch_seconds
	FROM session_markers
)`

func (i StatisticsResource) WebService() *restful.WebService {
	ws := new(restful.WebService)
	ws.Path("/api/statistics").Consumes(restful.MIME_JSON).Produces(restful.MIME_JSON)
	ws.Route(ws.GET("/overview").To(i.overview))
	ws.Route(ws.GET("/monthly-review").To(i.monthlyReview).Writes(MonthlyReview{}))
	ws.Route(ws.GET("/").To(i.get).
		Metadata(restfulspec.KeyOpenAPITags, []string{"Statistics"}).
		Writes(StatisticsResponse{}))
	return ws
}

func loadMostWatchedPerformers(db *gorm.DB) ([]StatisticsRankedItem, error) {
	performers := []StatisticsRankedItem{}
	err := db.Raw(`
		SELECT actors.id, actors.name, actors.image_url, COUNT(DISTINCT scenes.id) AS scenes
		FROM scene_cast
		JOIN actors ON actors.id = scene_cast.actor_id
		JOIN scenes ON scenes.id = scene_cast.scene_id
		JOIN (
			SELECT scene_id FROM histories WHERE duration > ?
			UNION
			SELECT id AS scene_id FROM scenes WHERE is_watched = 1
		) watched ON watched.scene_id = scenes.id
		WHERE scenes.deleted_at IS NULL AND scenes.is_hidden = 0
			AND COALESCE(scenes.site, '') <> 'CustomVR' AND TRIM(actors.name) <> ''
		GROUP BY actors.id, actors.name, actors.image_url
		ORDER BY scenes DESC, actors.name ASC LIMIT 8`, models.WatchHistoryThresholdSeconds).Scan(&performers).Error
	return performers, err
}

func (i StatisticsResource) get(req *restful.Request, resp *restful.Response) {
	openDB := i.OpenDB
	if openDB == nil {
		openDB = models.GetDB
	}
	db, err := openDB()
	if err != nil {
		APIError(req, resp, http.StatusInternalServerError, err)
		return
	}
	defer db.Close()

	response := StatisticsResponse{
		Studios:    []StatisticsRankedItem{},
		Sites:      []StatisticsRankedItem{},
		Genres:     []StatisticsRankedItem{},
		HairColors: []StatisticsRankedItem{},
		CupSizes:   []StatisticsRankedItem{},
		AgeStyles:  []StatisticsRankedItem{},
		Positions:  []StatisticsRankedItem{},
		Activity:   []StatisticsActivityDay{},
		Trending: StatisticsTrending{
			Metrics:    []StatisticsTrendMetric{},
			Performers: []StatisticsRankedItem{},
			Studios:    []StatisticsRankedItem{},
			Sites:      []StatisticsRankedItem{},
		},
	}
	const watchedScenes = `SELECT DISTINCT histories.scene_id FROM histories JOIN scenes ON scenes.id = histories.scene_id WHERE scenes.site != 'CustomVR'
		UNION
		SELECT id AS scene_id FROM scenes WHERE site != 'CustomVR' AND is_watched = 1`
	if err := db.Raw(playbackHistorySQL + `
		SELECT
			COALESCE((SELECT SUM(watch_seconds) FROM playback_intervals), 0) AS total_watch_seconds,
			COALESCE((SELECT SUM(watch_seconds) FROM playback_intervals WHERE time_start >= datetime('now', '-6 days')), 0) AS last_7_watch_seconds,
			(SELECT COUNT(DISTINCT session_id) FROM playback_intervals) AS watch_sessions,
			(SELECT COUNT(*) FROM (` + watchedScenes + `)) AS watched_scenes,
			COUNT(DISTINCT CASE WHEN scenes.site != 'CustomVR' AND date(histories.time_start) >= date('now', '-30 days') THEN histories.scene_id END) AS watched_last_30_days
		FROM histories
		JOIN scenes ON scenes.id = histories.scene_id`).
		Scan(&response.Summary).Error; err != nil {
		APIError(req, resp, http.StatusInternalServerError, err)
		return
	}

	rankedQueries := []struct {
		destination *[]StatisticsRankedItem
		query       string
	}{
		{&response.Studios, "SELECT scenes.studio AS name, COUNT(*) AS scenes FROM scenes JOIN (" + watchedScenes + ") watched ON watched.scene_id = scenes.id WHERE scenes.deleted_at IS NULL AND TRIM(scenes.studio) != '' GROUP BY scenes.studio ORDER BY scenes DESC, name ASC LIMIT 8"},
		{&response.Sites, "SELECT scenes.site AS name, COUNT(*) AS scenes FROM scenes JOIN (" + watchedScenes + ") watched ON watched.scene_id = scenes.id WHERE scenes.deleted_at IS NULL AND TRIM(scenes.site) != '' GROUP BY scenes.site ORDER BY scenes DESC, name ASC LIMIT 8"},
		{&response.Genres, "SELECT tags.name AS name, COUNT(DISTINCT scenes.id) AS scenes FROM scene_tags JOIN tags ON tags.id = scene_tags.tag_id JOIN scenes ON scenes.id = scene_tags.scene_id JOIN (" + watchedScenes + ") watched ON watched.scene_id = scenes.id WHERE scenes.deleted_at IS NULL AND TRIM(tags.name) != '' GROUP BY tags.id, tags.name ORDER BY scenes DESC, name ASC LIMIT 8"},
		{&response.HairColors, "SELECT CASE lower(trim(actors.hair_color)) WHEN 'blond' THEN 'Blonde' WHEN 'blonde' THEN 'Blonde' WHEN 'brown' THEN 'Brown' WHEN 'brunette' THEN 'Brown' WHEN 'black' THEN 'Black' WHEN 'red' THEN 'Red' WHEN 'redhead' THEN 'Red' WHEN 'auburn' THEN 'Auburn' WHEN 'dark blond' THEN 'Dark blonde' WHEN 'chestnut' THEN 'Chestnut' END AS name, COUNT(DISTINCT actors.id) AS scenes FROM scene_cast JOIN actors ON actors.id = scene_cast.actor_id JOIN scenes ON scenes.id = scene_cast.scene_id JOIN (" + watchedScenes + ") watched ON watched.scene_id = scenes.id WHERE scenes.deleted_at IS NULL AND lower(trim(actors.hair_color)) IN ('blond', 'blonde', 'brown', 'brunette', 'black', 'red', 'redhead', 'auburn', 'dark blond', 'chestnut') GROUP BY CASE lower(trim(actors.hair_color)) WHEN 'blond' THEN 'Blonde' WHEN 'blonde' THEN 'Blonde' WHEN 'brown' THEN 'Brown' WHEN 'brunette' THEN 'Brown' WHEN 'black' THEN 'Black' WHEN 'red' THEN 'Red' WHEN 'redhead' THEN 'Red' WHEN 'auburn' THEN 'Auburn' WHEN 'dark blond' THEN 'Dark blonde' WHEN 'chestnut' THEN 'Chestnut' END ORDER BY scenes DESC, name ASC LIMIT 8"},
		{&response.CupSizes, "SELECT upper(trim(actors.cup_size)) AS name, COUNT(DISTINCT scenes.id) AS scenes FROM scene_cast JOIN actors ON actors.id = scene_cast.actor_id JOIN scenes ON scenes.id = scene_cast.scene_id JOIN (" + watchedScenes + ") watched ON watched.scene_id = scenes.id WHERE scenes.deleted_at IS NULL AND upper(trim(actors.cup_size)) IN ('AA', 'A', 'B', 'C', 'D', 'DD', 'E', 'F', 'G', 'GG', 'H') GROUP BY upper(trim(actors.cup_size)) ORDER BY scenes DESC, name ASC LIMIT 8"},
		{&response.AgeStyles, "SELECT CASE WHEN lower(tags.name) LIKE '%milf%' OR lower(tags.name) LIKE '%mature%' OR lower(tags.name) LIKE '%mom%' OR lower(tags.name) LIKE '%stepmom%' THEN 'Mature / MILF' WHEN lower(tags.name) LIKE '%teen%' OR lower(tags.name) LIKE '%young%' THEN 'Young / Teen' WHEN lower(tags.name) LIKE '%college%' THEN 'College age' END AS name, COUNT(DISTINCT scenes.id) AS scenes FROM scene_tags JOIN tags ON tags.id = scene_tags.tag_id JOIN scenes ON scenes.id = scene_tags.scene_id JOIN (" + watchedScenes + ") watched ON watched.scene_id = scenes.id WHERE scenes.deleted_at IS NULL AND (lower(tags.name) LIKE '%milf%' OR lower(tags.name) LIKE '%mature%' OR lower(tags.name) LIKE '%mom%' OR lower(tags.name) LIKE '%stepmom%' OR lower(tags.name) LIKE '%teen%' OR lower(tags.name) LIKE '%young%' OR lower(tags.name) LIKE '%college%') GROUP BY CASE WHEN lower(tags.name) LIKE '%milf%' OR lower(tags.name) LIKE '%mature%' OR lower(tags.name) LIKE '%mom%' OR lower(tags.name) LIKE '%stepmom%' THEN 'Mature / MILF' WHEN lower(tags.name) LIKE '%teen%' OR lower(tags.name) LIKE '%young%' THEN 'Young / Teen' WHEN lower(tags.name) LIKE '%college%' THEN 'College age' END ORDER BY scenes DESC, name ASC LIMIT 8"},
		{&response.Positions, "SELECT tags.name AS name, COUNT(DISTINCT scenes.id) AS scenes FROM scene_tags JOIN tags ON tags.id = scene_tags.tag_id JOIN scenes ON scenes.id = scene_tags.scene_id JOIN (" + watchedScenes + ") watched ON watched.scene_id = scenes.id WHERE scenes.deleted_at IS NULL AND lower(tags.name) IN ('doggystyle', 'cowgirl', 'reverse cowgirl', 'missionary', 'spooning', 'standing', '69', 'blowjob', 'pussy licking') GROUP BY tags.id, tags.name ORDER BY scenes DESC, name ASC LIMIT 8"},
	}
	for _, ranked := range rankedQueries {
		if err := db.Raw(ranked.query).Scan(ranked.destination).Error; err != nil {
			APIError(req, resp, http.StatusInternalServerError, err)
			return
		}
	}
	response.Performers, err = loadMostWatchedPerformers(db)
	if err != nil {
		APIError(req, resp, http.StatusInternalServerError, err)
		return
	}
	activityQuery := `
		SELECT substr(time_start, 1, 10) AS date, COALESCE(SUM(watch_seconds), 0) AS watch_seconds, COUNT(DISTINCT scene_id) AS scenes, COUNT(DISTINCT session_id) AS sessions
		FROM playback_intervals
		WHERE date(time_start) >= date('now', '-6 days')
		GROUP BY substr(time_start, 1, 10)
		ORDER BY substr(time_start, 1, 10) ASC`
	activityScenesQuery := `
		SELECT substr(playback_intervals.time_start, 1, 10) AS date, scenes.id AS scene_id, scenes.title, scenes.site, scenes.cover_url,
			COALESCE(SUM(playback_intervals.watch_seconds), 0) AS watch_seconds
		FROM playback_intervals
		JOIN scenes ON scenes.id = playback_intervals.scene_id
		WHERE date(playback_intervals.time_start) >= date('now', '-6 days')
		GROUP BY substr(playback_intervals.time_start, 1, 10), scenes.id, scenes.title, scenes.site, scenes.cover_url
		ORDER BY substr(playback_intervals.time_start, 1, 10) ASC, watch_seconds DESC, scenes.title ASC`
	var activityArgs []interface{}
	now := time.Now().UTC()
	calendarWeek := req.QueryParameter("period") == "week" && req.QueryParameter("month") == ""
	if calendarWeek {
		start, _, end := calendarWeekBounds(now)
		activityQuery = `SELECT date(time_start) AS date, COALESCE(SUM(watch_seconds), 0) AS watch_seconds, COUNT(DISTINCT scene_id) AS scenes, COUNT(DISTINCT session_id) AS sessions FROM playback_intervals WHERE time_start >= ? AND time_start < ? GROUP BY date(time_start) ORDER BY date(time_start)`
		activityScenesQuery = `SELECT date(playback_intervals.time_start) AS date, scenes.id AS scene_id, scenes.title, scenes.site, scenes.cover_url, COALESCE(SUM(playback_intervals.watch_seconds), 0) AS watch_seconds FROM playback_intervals JOIN scenes ON scenes.id = playback_intervals.scene_id WHERE playback_intervals.time_start >= ? AND playback_intervals.time_start < ? GROUP BY date(playback_intervals.time_start), scenes.id, scenes.title, scenes.site, scenes.cover_url ORDER BY date(playback_intervals.time_start), watch_seconds DESC, scenes.title ASC`
		activityArgs = []interface{}{start, end}
	}
	if month := req.QueryParameter("month"); month != "" {
		start, err := time.Parse("2006-01", month)
		if err != nil || start.Format("2006-01") != month {
			if err == nil {
				err = fmt.Errorf("month must use YYYY-MM format")
			}
			APIError(req, resp, http.StatusBadRequest, err)
			return
		}
		months := 1
		if value := req.QueryParameter("months"); value != "" {
			months, err = strconv.Atoi(value)
			if err != nil || months < 1 || months > 12 {
				APIError(req, resp, http.StatusBadRequest, fmt.Errorf("months must be between 1 and 12"))
				return
			}
		}
		start = start.AddDate(0, 1-months, 0)
		end := start.AddDate(0, months, 0)
		activityQuery = `
			SELECT date(time_start) AS date, COALESCE(SUM(watch_seconds), 0) AS watch_seconds, COUNT(DISTINCT scene_id) AS scenes, COUNT(DISTINCT session_id) AS sessions
			FROM playback_intervals
			WHERE time_start >= ? AND time_start < ?
			GROUP BY date(time_start)
			ORDER BY date(time_start) ASC`
		activityScenesQuery = `
			SELECT date(playback_intervals.time_start) AS date, scenes.id AS scene_id, scenes.title, scenes.site, scenes.cover_url,
				COALESCE(SUM(playback_intervals.watch_seconds), 0) AS watch_seconds
			FROM playback_intervals
			JOIN scenes ON scenes.id = playback_intervals.scene_id
			WHERE playback_intervals.time_start >= ? AND playback_intervals.time_start < ?
			GROUP BY date(playback_intervals.time_start), scenes.id, scenes.title, scenes.site, scenes.cover_url
			ORDER BY date(playback_intervals.time_start) ASC, watch_seconds DESC, scenes.title ASC`
		activityArgs = []interface{}{start, end}
	}
	if err := db.Raw(playbackHistorySQL+activityQuery, activityArgs...).Scan(&response.Activity).Error; err != nil {
		APIError(req, resp, http.StatusInternalServerError, err)
		return
	}
	activityIndex := make(map[string]int, len(response.Activity))
	for index := range response.Activity {
		response.Activity[index].WatchedScenes = []StatisticsActivityScene{}
		activityIndex[response.Activity[index].Date] = index
	}
	var activitySceneRows []statisticsActivitySceneRow
	if err := db.Raw(playbackHistorySQL+activityScenesQuery, activityArgs...).Scan(&activitySceneRows).Error; err != nil {
		APIError(req, resp, http.StatusInternalServerError, err)
		return
	}
	for _, row := range activitySceneRows {
		index, exists := activityIndex[row.Date]
		if !exists {
			continue
		}
		response.Activity[index].WatchedScenes = append(response.Activity[index].WatchedScenes, StatisticsActivityScene{
			ID:           row.SceneID,
			Title:        row.Title,
			Site:         row.Site,
			CoverURL:     row.CoverURL,
			WatchSeconds: row.WatchSeconds,
		})
	}

	var streakDates []statisticsDate
	if err := db.Raw(playbackHistorySQL + ` SELECT DISTINCT date(time_start) AS date FROM playback_intervals ORDER BY date ASC`).Scan(&streakDates).Error; err != nil {
		APIError(req, resp, http.StatusInternalServerError, err)
		return
	}
	response.Summary.CurrentStreak = currentStatisticsStreak(streakDates, now)
	response.Summary.Today = now.Format("2006-01-02")
	response.Trending.Tags, err = loadDashboardTags(db)
	if err != nil {
		APIError(req, resp, http.StatusInternalServerError, err)
		return
	}

	var trendTotals statisticsTrendTotals
	if calendarWeek {
		start, previous, end := calendarWeekBounds(now)
		trendTotals, err = loadCalendarWeekTrendTotals(db, previous, start, end)
	} else {
		trendTotals, err = loadStatisticsTrendTotals(db)
	}
	if err != nil {
		APIError(req, resp, http.StatusInternalServerError, err)
		return
	}
	response.Trending.Metrics = []StatisticsTrendMetric{
		{ID: "watch_time", Label: "Weekly watch time", Current: trendTotals.CurrentWatchSeconds, Previous: trendTotals.PreviousWatchSeconds, Unit: "seconds"},
		{ID: "session_length", Label: "Average session", Current: trendTotals.CurrentSession, Previous: trendTotals.PreviousSession, Unit: "seconds"},
		{ID: "longest_session", Label: "Longest session", Current: trendTotals.CurrentLongestSession, Previous: trendTotals.PreviousLongestSession, Unit: "seconds"},
		{ID: "videos", Label: "Videos watched", Current: trendTotals.CurrentVideos, Previous: trendTotals.PreviousVideos, Unit: "count"},
		{ID: "active_days", Label: "Active days", Current: trendTotals.CurrentActiveDays, Previous: trendTotals.PreviousActiveDays, Unit: "count"},
	}

	recentQueries := []struct {
		destination *[]StatisticsRankedItem
		query       string
	}{
		{&response.Trending.Performers, "SELECT actors.id AS id, actors.name AS name, actors.image_url AS image_url, COUNT(DISTINCT scenes.id) AS scenes FROM histories JOIN scenes ON scenes.id = histories.scene_id JOIN scene_cast ON scene_cast.scene_id = scenes.id JOIN actors ON actors.id = scene_cast.actor_id WHERE scenes.deleted_at IS NULL AND scenes.site != 'CustomVR' AND histories.time_start >= datetime('now', '-30 days') GROUP BY actors.id, actors.name, actors.image_url ORDER BY scenes DESC, MAX(histories.time_start) DESC LIMIT 5"},
		{&response.Trending.Studios, "SELECT scenes.studio AS name, COUNT(DISTINCT scenes.id) AS scenes FROM histories JOIN scenes ON scenes.id = histories.scene_id WHERE scenes.deleted_at IS NULL AND scenes.site != 'CustomVR' AND TRIM(scenes.studio) != '' AND histories.time_start >= datetime('now', '-30 days') GROUP BY scenes.studio ORDER BY scenes DESC, MAX(histories.time_start) DESC LIMIT 5"},
		{&response.Trending.Sites, "SELECT scenes.site AS name, COUNT(DISTINCT scenes.id) AS scenes FROM histories JOIN scenes ON scenes.id = histories.scene_id WHERE scenes.deleted_at IS NULL AND scenes.site != 'CustomVR' AND TRIM(scenes.site) != '' AND histories.time_start >= datetime('now', '-30 days') GROUP BY scenes.site ORDER BY scenes DESC, MAX(histories.time_start) DESC LIMIT 5"},
	}
	if calendarWeek {
		start, _, end := calendarWeekBounds(now)
		recentQueries[0].query = playbackHistorySQL + ` SELECT actors.id AS id, actors.name AS name, actors.image_url AS image_url, COUNT(DISTINCT scenes.id) AS scenes FROM playback_intervals JOIN scenes ON scenes.id = playback_intervals.scene_id JOIN scene_cast ON scene_cast.scene_id = scenes.id JOIN actors ON actors.id = scene_cast.actor_id WHERE playback_intervals.time_start >= ? AND playback_intervals.time_start < ? GROUP BY actors.id, actors.name, actors.image_url ORDER BY scenes DESC, MAX(playback_intervals.time_start) DESC`
		recentQueries[1].query = playbackHistorySQL + ` SELECT scenes.studio AS name, COUNT(DISTINCT scenes.id) AS scenes FROM playback_intervals JOIN scenes ON scenes.id = playback_intervals.scene_id WHERE playback_intervals.time_start >= ? AND playback_intervals.time_start < ? AND TRIM(scenes.studio) != '' GROUP BY scenes.studio ORDER BY scenes DESC, MAX(playback_intervals.time_start) DESC`
		recentQueries[2].query = playbackHistorySQL + ` SELECT scenes.site AS name, COUNT(DISTINCT scenes.id) AS scenes FROM playback_intervals JOIN scenes ON scenes.id = playback_intervals.scene_id WHERE playback_intervals.time_start >= ? AND playback_intervals.time_start < ? AND TRIM(scenes.site) != '' GROUP BY scenes.site ORDER BY scenes DESC, MAX(playback_intervals.time_start) DESC`
		for _, recent := range recentQueries {
			if err := db.Raw(recent.query, start, end).Scan(recent.destination).Error; err != nil {
				APIError(req, resp, http.StatusInternalServerError, err)
				return
			}
		}
	} else {
		for _, recent := range recentQueries {
			if err := db.Raw(recent.query).Scan(recent.destination).Error; err != nil {
				APIError(req, resp, http.StatusInternalServerError, err)
				return
			}
		}

	}

	resp.WriteHeaderAndEntity(http.StatusOK, response)
}

func currentStatisticsStreak(days []statisticsDate, now time.Time) int {
	if len(days) == 0 {
		return 0
	}
	today := time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, now.Location())
	last, err := time.ParseInLocation("2006-01-02", days[len(days)-1].Date, now.Location())
	if err != nil || last.Before(today.AddDate(0, 0, -1)) {
		return 0
	}

	streak := 1
	current := last
	for index := len(days) - 2; index >= 0; index-- {
		previous, err := time.ParseInLocation("2006-01-02", days[index].Date, now.Location())
		if err != nil {
			continue
		}
		if !previous.Equal(current.AddDate(0, 0, -1)) {
			break
		}
		streak++
		current = previous
	}
	return streak
}

func loadStatisticsTrendTotals(db *gorm.DB) (statisticsTrendTotals, error) {
	var totals statisticsTrendTotals
	err := db.Raw(playbackHistorySQL + `
		, session_totals AS (
			SELECT session_id, MIN(time_start) AS time_start, SUM(watch_seconds) AS watch_seconds
			FROM playback_intervals GROUP BY session_id
		)
		SELECT
			COALESCE((SELECT SUM(watch_seconds) FROM playback_intervals WHERE date(time_start) >= date('now', '-6 days')), 0) AS current_watch_seconds,
			COALESCE((SELECT SUM(watch_seconds) FROM playback_intervals WHERE date(time_start) >= date('now', '-13 days') AND date(time_start) < date('now', '-6 days')), 0) AS previous_watch_seconds,
			COALESCE((SELECT MAX(watch_seconds) FROM session_totals WHERE date(time_start) >= date('now', '-6 days')), 0) AS current_longest_session,
			COALESCE((SELECT MAX(watch_seconds) FROM session_totals WHERE date(time_start) >= date('now', '-13 days') AND date(time_start) < date('now', '-6 days')), 0) AS previous_longest_session,
			COALESCE((SELECT AVG(watch_seconds) FROM session_totals WHERE date(time_start) >= date('now', '-6 days')), 0) AS current_session,
			COALESCE((SELECT AVG(watch_seconds) FROM session_totals WHERE date(time_start) >= date('now', '-13 days') AND date(time_start) < date('now', '-6 days')), 0) AS previous_session,
			COALESCE((SELECT COUNT(DISTINCT scene_id) FROM playback_intervals WHERE date(time_start) >= date('now', '-6 days')), 0) AS current_videos,
			COALESCE((SELECT COUNT(DISTINCT scene_id) FROM playback_intervals WHERE date(time_start) >= date('now', '-13 days') AND date(time_start) < date('now', '-6 days')), 0) AS previous_videos,
			COALESCE((SELECT COUNT(DISTINCT date(time_start)) FROM playback_intervals WHERE date(time_start) >= date('now', '-6 days')), 0) AS current_active_days,
			COALESCE((SELECT COUNT(DISTINCT date(time_start)) FROM playback_intervals WHERE date(time_start) >= date('now', '-13 days') AND date(time_start) < date('now', '-6 days')), 0) AS previous_active_days`).Scan(&totals).Error
	return totals, err
}

// calendarWeekBounds returns UTC Monday, the previous Monday and the exclusive
// end of today. Records dated after today are excluded from the current week.
func calendarWeekBounds(now time.Time) (string, string, string) {
	now = now.UTC()
	today := time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, time.UTC)
	monday := today.AddDate(0, 0, -(int(today.Weekday())+6)%7)
	return monday.Format("2006-01-02"), monday.AddDate(0, 0, -7).Format("2006-01-02"), today.AddDate(0, 0, 1).Format("2006-01-02")
}

func loadCalendarWeekTrendTotals(db *gorm.DB, previous, start, end string) (statisticsTrendTotals, error) {
	var totals statisticsTrendTotals
	err := db.Raw(playbackHistorySQL+`
 , bounds AS (SELECT ? AS previous_start, ? AS current_start, ? AS current_end),
 bounded_intervals AS (SELECT * FROM playback_intervals WHERE time_start < (SELECT current_end FROM bounds)),
 session_totals AS (SELECT session_id, MIN(time_start) AS time_start, SUM(watch_seconds) AS watch_seconds FROM bounded_intervals GROUP BY session_id)
 SELECT
 COALESCE((SELECT SUM(watch_seconds) FROM bounded_intervals WHERE time_start >= (SELECT current_start FROM bounds)),0) AS current_watch_seconds,
 COALESCE((SELECT SUM(watch_seconds) FROM bounded_intervals WHERE time_start >= (SELECT previous_start FROM bounds) AND time_start < (SELECT current_start FROM bounds)),0) AS previous_watch_seconds,
 COALESCE((SELECT MAX(watch_seconds) FROM session_totals WHERE time_start >= (SELECT current_start FROM bounds)),0) AS current_longest_session,
 COALESCE((SELECT MAX(watch_seconds) FROM session_totals WHERE time_start >= (SELECT previous_start FROM bounds) AND time_start < (SELECT current_start FROM bounds)),0) AS previous_longest_session,
 COALESCE((SELECT AVG(watch_seconds) FROM session_totals WHERE time_start >= (SELECT current_start FROM bounds)),0) AS current_session,
 COALESCE((SELECT AVG(watch_seconds) FROM session_totals WHERE time_start >= (SELECT previous_start FROM bounds) AND time_start < (SELECT current_start FROM bounds)),0) AS previous_session,
 COALESCE((SELECT COUNT(DISTINCT scene_id) FROM bounded_intervals WHERE time_start >= (SELECT current_start FROM bounds)),0) AS current_videos,
 COALESCE((SELECT COUNT(DISTINCT scene_id) FROM bounded_intervals WHERE time_start >= (SELECT previous_start FROM bounds) AND time_start < (SELECT current_start FROM bounds)),0) AS previous_videos,
 COALESCE((SELECT COUNT(DISTINCT date(time_start)) FROM bounded_intervals WHERE time_start >= (SELECT current_start FROM bounds)),0) AS current_active_days,
 COALESCE((SELECT COUNT(DISTINCT date(time_start)) FROM bounded_intervals WHERE time_start >= (SELECT previous_start FROM bounds) AND time_start < (SELECT current_start FROM bounds)),0) AS previous_active_days`, previous, start, end).Scan(&totals).Error
	return totals, err
}
