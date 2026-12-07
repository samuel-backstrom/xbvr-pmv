package models

import "testing"

func TestSceneUpdateInProgress(t *testing.T) {
	tests := []struct {
		name     string
		watched  bool
		history  []History
		duration int
		expected bool
		percent  int
	}{
		{name: "below threshold", history: []History{{Duration: InProgressWatchThresholdSeconds - 1}}, expected: false, percent: -1},
		{name: "at threshold", history: []History{{Duration: InProgressWatchThresholdSeconds}}, duration: 10, expected: true, percent: 30},
		{name: "several sessions", history: []History{{Duration: 80}, {Duration: 100}}, duration: 3, expected: true, percent: 100},
		{name: "completed scene", watched: true, history: []History{{Duration: 300}}, duration: 10, expected: false, percent: -1},
	}

	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			scene := Scene{IsWatched: test.watched, History: test.history, Duration: test.duration}
			scene.UpdateInProgress()
			if scene.IsInProgress != test.expected {
				t.Fatalf("IsInProgress = %v, want %v", scene.IsInProgress, test.expected)
			}
			if test.percent < 0 && scene.WatchProgressPercent != nil {
				t.Fatalf("WatchProgressPercent = %v, want nil", *scene.WatchProgressPercent)
			}
			if test.percent >= 0 && (scene.WatchProgressPercent == nil || *scene.WatchProgressPercent != test.percent) {
				t.Fatalf("WatchProgressPercent = %v, want %d", scene.WatchProgressPercent, test.percent)
			}
		})
	}
}
