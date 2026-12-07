package api

import (
	"net/http"
	"time"

	restfulspec "github.com/emicklei/go-restful-openapi/v2"
	"github.com/emicklei/go-restful/v3"
	"github.com/jinzhu/gorm"
	"github.com/xbapps/xbvr/pkg/models"
)

type AchievementMetric struct {
	ID          string  `json:"id"`
	Title       string  `json:"title"`
	Description string  `json:"description"`
	Current     float64 `json:"current"`
	Milestones  []int   `json:"milestones"`
}

type AchievementRecord struct {
	ID          string  `json:"id"`
	Title       string  `json:"title"`
	Description string  `json:"description"`
	Value       float64 `json:"value"`
}

type AchievementsResponse struct {
	Metrics []AchievementMetric `json:"metrics"`
	Records []AchievementRecord `json:"records"`
}

type achievementTotals struct {
	WatchedScenes     int     `gorm:"column:watched_scenes"`
	WatchedPerformers int     `gorm:"column:watched_performers"`
	WatchSeconds      float64 `gorm:"column:watch_seconds"`
	LongestSession    float64 `gorm:"column:longest_session"`
	MostWatchSeconds  float64 `gorm:"column:most_watch_seconds"`
	MostDailySessions int     `gorm:"column:most_daily_sessions"`
	CompletedScenes   int     `gorm:"column:completed_scenes"`
}

type achievementDay struct {
	Date string `gorm:"column:date"`
}

type AchievementsResource struct{}

func (i AchievementsResource) WebService() *restful.WebService {
	ws := new(restful.WebService)
	ws.Path("/api/achievements").Consumes(restful.MIME_JSON).Produces(restful.MIME_JSON)
	ws.Route(ws.GET("/").To(i.get).
		Metadata(restfulspec.KeyOpenAPITags, []string{"Achievements"}).
		Writes(AchievementsResponse{}))
	return ws
}

func (i AchievementsResource) get(req *restful.Request, resp *restful.Response) {
	db, err := models.GetDB()
	if err != nil {
		APIError(req, resp, http.StatusInternalServerError, err)
		return
	}
	defer db.Close()

	totals, err := loadAchievementTotals(db)
	if err != nil {
		APIError(req, resp, http.StatusInternalServerError, err)
		return
	}

	var days []achievementDay
	if err := db.Raw(playbackHistorySQL + ` SELECT DISTINCT date(time_start) AS date FROM playback_intervals ORDER BY date ASC`).Scan(&days).Error; err != nil {
		APIError(req, resp, http.StatusInternalServerError, err)
		return
	}

	response := AchievementsResponse{
		Metrics: []AchievementMetric{
			{ID: "videos", Title: "Video Explorer", Description: "Unique non-PMV videos watched", Current: float64(totals.WatchedScenes), Milestones: []int{10, 50, 100, 250, 500, 1000, 10000}},
			{ID: "performers", Title: "Performer Explorer", Description: "Unique performers across watched scenes", Current: float64(totals.WatchedPerformers), Milestones: []int{10, 50, 100, 250, 500, 1000, 10000}},
			{ID: "watch_time", Title: "Time Invested", Description: "Recorded playback time", Current: totals.WatchSeconds / 3600, Milestones: []int{10, 25, 50, 100, 250, 500, 1000, 10000}},
			{ID: "completed", Title: "Finisher", Description: "Scenes marked watched", Current: float64(totals.CompletedScenes), Milestones: []int{10, 50, 100, 250, 500, 1000, 10000}},
		},
		Records: []AchievementRecord{
			{ID: "streak", Title: "Longest Daily Streak", Description: "Consecutive days with recorded playback", Value: float64(longestAchievementStreak(days))},
			{ID: "session", Title: "Longest Session", Description: "Continuous playback before a 90-minute break", Value: totals.LongestSession},
			{ID: "day", Title: "Best Day", Description: "Most recorded playback in one day", Value: totals.MostWatchSeconds},
			{ID: "daily_sessions", Title: "Most Sessions in One Day", Description: "Most distinct viewing sessions recorded in one day", Value: float64(totals.MostDailySessions)},
		},
	}
	resp.WriteHeaderAndEntity(http.StatusOK, response)
}

func loadAchievementTotals(db *gorm.DB) (achievementTotals, error) {
	var totals achievementTotals
	err := db.Raw(playbackHistorySQL + `
		, daily_totals AS (
			SELECT date(time_start) AS date,
				SUM(watch_seconds) AS watch_seconds,
				COUNT(DISTINCT session_id) AS sessions
			FROM playback_intervals
			GROUP BY date(time_start)
		), session_totals AS (
			SELECT session_id, SUM(watch_seconds) AS watch_seconds FROM playback_intervals GROUP BY session_id
		)
		SELECT
			(SELECT COUNT(*) FROM (SELECT DISTINCT histories.scene_id FROM histories JOIN scenes ON scenes.id = histories.scene_id WHERE scenes.site != 'CustomVR' UNION SELECT id AS scene_id FROM scenes WHERE site != 'CustomVR' AND is_watched = 1)) AS watched_scenes,
			(SELECT COUNT(DISTINCT scene_cast.actor_id) FROM scene_cast JOIN (SELECT DISTINCT histories.scene_id FROM histories JOIN scenes ON scenes.id = histories.scene_id WHERE scenes.site != 'CustomVR' UNION SELECT id AS scene_id FROM scenes WHERE site != 'CustomVR' AND is_watched = 1) watched ON watched.scene_id = scene_cast.scene_id) AS watched_performers,
			COALESCE((SELECT SUM(watch_seconds) FROM playback_intervals), 0) AS watch_seconds,
			COALESCE((SELECT MAX(watch_seconds) FROM session_totals), 0) AS longest_session,
			COALESCE((SELECT MAX(watch_seconds) FROM daily_totals), 0) AS most_watch_seconds,
			COALESCE((SELECT MAX(sessions) FROM daily_totals), 0) AS most_daily_sessions,
			(SELECT COUNT(*) FROM scenes WHERE deleted_at IS NULL AND site != 'CustomVR' AND is_watched = 1) AS completed_scenes`).Scan(&totals).Error
	return totals, err
}

func longestAchievementStreak(days []achievementDay) int {
	longest, current := 0, 0
	var previous time.Time
	for _, day := range days {
		date, err := time.Parse("2006-01-02", day.Date)
		if err != nil {
			continue
		}
		if !previous.IsZero() && date.Sub(previous).Hours() == 24 {
			current++
		} else {
			current = 1
		}
		if current > longest {
			longest = current
		}
		previous = date
	}
	return longest
}
