package tasks

import (
	"fmt"
	"io"
	"math"
	"os"
	"path/filepath"
	"strings"

	"github.com/xbapps/xbvr/pkg/models"
)

const badoinkOriginalSuffix = ".badoink-original"

type BadoinkFunscriptExtendRequest struct {
	PathPrefix string `json:"path_prefix,omitempty"`
	DryRun     bool   `json:"dry_run,omitempty"`
	Reapply    bool   `json:"reapply,omitempty"`
}

type BadoinkFunscriptExtendItem struct {
	FileID   uint   `json:"file_id"`
	Filename string `json:"filename"`
	Status   string `json:"status"`
	Error    string `json:"error,omitempty"`
}

type BadoinkFunscriptExtendResult struct {
	Scanned  int                          `json:"scanned"`
	Extended int                          `json:"extended"`
	Skipped  int                          `json:"skipped"`
	Errors   int                          `json:"errors"`
	Results  []BadoinkFunscriptExtendItem `json:"results"`
}

// needsBadoinkRangeExtension identifies Badoink scripts using the known 20..100 stroke range.
func needsBadoinkRangeExtension(actions []Action) bool {
	if len(actions) < 2 {
		return false
	}

	minPos, maxPos := actions[0].Pos, actions[0].Pos
	for _, action := range actions[1:] {
		if action.Pos < minPos {
			minPos = action.Pos
		}
		if action.Pos > maxPos {
			maxPos = action.Pos
		}
	}

	return minPos >= 15 && minPos <= 25 && maxPos >= 95
}

func extendBadoinkActionRange(actions []Action) []Action {
	out := make([]Action, len(actions))
	for i, action := range actions {
		out[i] = action
		// Badoink scripts use 20..90 for nearly all motion; 100 is only a rare accent.
		// Map the active band to the Handy's complete physical stroke.
		out[i].Pos = clampActionPos(int(math.Round((float64(action.Pos) - 20) * (100.0 / 70.0))))
	}
	return out
}

func badoinkOriginalPath(scriptPath string) string {
	return scriptPath + badoinkOriginalSuffix
}

func createBadoinkOriginalBackup(scriptPath string) error {
	backupPath := badoinkOriginalPath(scriptPath)
	if _, err := os.Stat(backupPath); err == nil {
		return nil
	} else if !os.IsNotExist(err) {
		return err
	}

	source, err := os.Open(scriptPath)
	if err != nil {
		return err
	}
	defer source.Close()

	backup, err := os.OpenFile(backupPath, os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0o644)
	if err != nil {
		return err
	}
	_, copyErr := io.Copy(backup, source)
	closeErr := backup.Close()
	if copyErr != nil {
		return copyErr
	}
	return closeErr
}

// ExtendBadoinkFunscript expands a single original Badoink script in place.
// It is safe to call during script attachment: already full-range scripts are skipped.
func ExtendBadoinkFunscript(scriptPath string) (bool, error) {
	script, err := LoadFunscriptData(scriptPath)
	if err != nil {
		return false, err
	}
	if !needsBadoinkRangeExtension(script.Actions) {
		return false, nil
	}
	if err := createBadoinkOriginalBackup(scriptPath); err != nil {
		return false, fmt.Errorf("create backup: %w", err)
	}

	script.Actions = extendBadoinkActionRange(script.Actions)
	if err := writeFunscriptData(scriptPath, script); err != nil {
		return false, fmt.Errorf("write extended script: %w", err)
	}
	return true, nil
}

func ExtendBadoinkFunscripts(req BadoinkFunscriptExtendRequest) (*BadoinkFunscriptExtendResult, error) {
	result := &BadoinkFunscriptExtendResult{}

	db, err := models.GetDB()
	if err != nil {
		return nil, err
	}
	defer db.Close()

	var files []models.File
	query := db.Preload("Volume").Where("type = ?", "script").Where("LOWER(filename) LIKE ?", "%badoink%")
	if prefix := strings.TrimSpace(req.PathPrefix); prefix != "" {
		query = query.Where("path LIKE ?", filepath.Clean(prefix)+"%")
	}
	if err := query.Order("path, filename").Find(&files).Error; err != nil {
		return nil, err
	}

	for _, file := range files {
		item := BadoinkFunscriptExtendItem{FileID: file.ID, Filename: file.Filename}
		result.Scanned++

		if file.Volume.Type != "local" || !strings.EqualFold(filepath.Ext(file.Filename), ".funscript") {
			item.Status = "skipped: not a local funscript"
			result.Skipped++
			result.Results = append(result.Results, item)
			continue
		}

		path := file.GetPath()
		script, err := LoadFunscriptData(path)
		if err != nil {
			item.Status = "error"
			item.Error = err.Error()
			result.Errors++
			result.Results = append(result.Results, item)
			continue
		}
		source := script
		if req.Reapply {
			backupPath := badoinkOriginalPath(path)
			if _, err := os.Stat(backupPath); err == nil {
				source, err = LoadFunscriptData(backupPath)
				if err != nil {
					item.Status = "error"
					item.Error = fmt.Sprintf("load original backup: %v", err)
					result.Errors++
					result.Results = append(result.Results, item)
					continue
				}
			}
		}
		if !needsBadoinkRangeExtension(source.Actions) {
			item.Status = "skipped: already full range"
			result.Skipped++
			result.Results = append(result.Results, item)
			continue
		}
		if req.DryRun {
			item.Status = "would extend 20..90 to 0..100"
			result.Extended++
			result.Results = append(result.Results, item)
			continue
		}
		if err := createBadoinkOriginalBackup(path); err != nil {
			item.Status = "error"
			item.Error = fmt.Sprintf("create backup: %v", err)
			result.Errors++
			result.Results = append(result.Results, item)
			continue
		}

		script.Actions = extendBadoinkActionRange(source.Actions)
		if err := writeFunscriptData(path, script); err != nil {
			item.Status = "error"
			item.Error = fmt.Sprintf("write extended script: %v", err)
			result.Errors++
			result.Results = append(result.Results, item)
			continue
		}

		file.HasHeatmap = false
		file.RefreshHeatmapCache = true
		if err := file.Save(); err != nil {
			item.Status = "extended (metadata refresh failed)"
			item.Error = err.Error()
			result.Errors++
		} else {
			item.Status = "extended"
		}
		result.Extended++
		result.Results = append(result.Results, item)
	}

	return result, nil
}
