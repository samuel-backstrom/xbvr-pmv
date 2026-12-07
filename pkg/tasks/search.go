package tasks

import (
	"encoding/json"
	"fmt"
	"path/filepath"
	"strings"
	"time"

	"github.com/blevesearch/bleve/v2"
	"github.com/blevesearch/bleve/v2/analysis/analyzer/simple"
	"github.com/blevesearch/bleve/v2/index/scorch"
	"github.com/sirupsen/logrus"
	"github.com/xbapps/xbvr/pkg/common"
	"github.com/xbapps/xbvr/pkg/config"
	"github.com/xbapps/xbvr/pkg/models"
)

type Index struct {
	Bleve bleve.Index
}

type SceneIndexed struct {
	Description string    `json:"description"`
	Title       string    `json:"title"`
	Cast        string    `json:"cast"`
	Site        string    `json:"site"`
	Id          string    `json:"id"`
	Released    time.Time `json:"released"`
	Added       time.Time `json:"added"`
	Duration    int       `json:"duration"`
}

func indexedSceneTitle(primaryTitle string, alternateTitles []string) string {
	titles := []string{primaryTitle}
	seen := map[string]struct{}{primaryTitle: {}}
	for _, title := range alternateTitles {
		if title == "" {
			continue
		}
		if _, ok := seen[title]; ok {
			continue
		}
		seen[title] = struct{}{}
		titles = append(titles, title)
	}
	return strings.Join(titles, " ")
}

func alternateSceneTitles(sceneIDs []uint) map[uint][]string {
	titles := make(map[uint][]string)
	if len(sceneIDs) == 0 {
		return titles
	}

	db, err := models.GetCommonDB()
	if err != nil {
		return titles
	}

	var refs []models.ExternalReferenceLink
	if err := db.Preload("ExternalReference").Where("internal_table = ? AND internal_db_id IN (?)", "scenes", sceneIDs).Find(&refs).Error; err != nil {
		return titles
	}

	for _, ref := range refs {
		if !strings.HasPrefix(ref.ExternalSource, "alternate scene ") {
			continue
		}

		var alternate models.SceneAlternateSource
		if err := json.Unmarshal([]byte(ref.ExternalReference.ExternalData), &alternate); err != nil {
			continue
		}
		if alternate.Scene.Title != "" {
			titles[ref.InternalDbId] = append(titles[ref.InternalDbId], alternate.Scene.Title)
		}
	}

	return titles
}

func NewIndex(name string) (*Index, error) {
	i := new(Index)

	path := filepath.Join(common.IndexDirV2, name)

	// the simple analyzer is more approriate for the title and cast
	// note this does not effect search unless the query includes cast: or title:
	titleFieldMapping := bleve.NewTextFieldMapping()
	titleFieldMapping.Analyzer = simple.Name
	castFieldMapping := bleve.NewTextFieldMapping()
	castFieldMapping.Analyzer = simple.Name
	releaseFieldMapping := bleve.NewDateTimeFieldMapping()
	addedFieldMapping := bleve.NewDateTimeFieldMapping()
	durationFieldMapping := bleve.NewNumericFieldMapping()
	sceneMapping := bleve.NewDocumentMapping()
	sceneMapping.AddFieldMappingsAt("title", titleFieldMapping)
	sceneMapping.AddFieldMappingsAt("cast", castFieldMapping)
	sceneMapping.AddFieldMappingsAt("released", releaseFieldMapping)
	sceneMapping.AddFieldMappingsAt("added", addedFieldMapping)
	sceneMapping.AddFieldMappingsAt("duration", durationFieldMapping)

	mapping := bleve.NewIndexMapping()
	mapping.AddDocumentMapping("_default", sceneMapping)

	idx, err := bleve.NewUsing(path, mapping, scorch.Name, scorch.Name, nil)
	if err != nil && err == bleve.ErrorIndexPathExists {
		idx, err = bleve.Open(path)
	}
	if err != nil {
		return nil, err
	}

	i.Bleve = idx
	return i, nil
}

func (i *Index) Exist(id string) bool {
	d, err := i.Bleve.Document(id)
	if err != nil || d == nil {
		return false
	}
	return true
}

func (i *Index) PutScene(scene models.Scene) error {
	return i.putScene(scene, nil)
}

func (i *Index) putScene(scene models.Scene, alternateTitles []string) error {
	cast := ""
	castConcat := ""
	for _, c := range scene.Cast {
		cast = cast + " " + c.Name
		castConcat = castConcat + " " + strings.Replace(c.Name, " ", "", -1)
	}

	rd := time.Date(scene.ReleaseDate.Year(), scene.ReleaseDate.Month(), scene.ReleaseDate.Day(), 0, 0, 0, 0, &time.Location{})
	si := SceneIndexed{
		Title:       indexedSceneTitle(fmt.Sprintf("%v", scene.Title), alternateTitles),
		Description: fmt.Sprintf("%v", scene.Synopsis),
		Cast:        fmt.Sprintf("%v %v", cast, castConcat),
		Site:        fmt.Sprintf("%v", scene.Site),
		Id:          fmt.Sprintf("%v", scene.SceneID),
		Released:    rd,                                       // only index the date, not the time
		Added:       scene.CreatedAt.Truncate(24 * time.Hour), // only index the date, not the time
		Duration:    scene.Duration,
	}

	if err := i.Bleve.Index(scene.SceneID, si); err != nil {
		return err
	}

	return nil
}

func SearchIndex() {
	if !models.CheckLock("index") {
		models.CreateLock("index")
		defer models.RemoveLock("index")

		tlog := log.WithFields(logrus.Fields{"task": "scrape"})

		idx, err := NewIndex("scenes")
		if err != nil {
			log.Error(err)
			models.RemoveLock("index")
			return
		}

		db, _ := models.GetDB()
		defer db.Close()

		total := 0
		offset := 0
		current := 0
		var scenes []models.Scene
		tx := db.Model(models.Scene{}).Preload("Cast").Preload("Tags")
		tx.Count(&total)

		tlog.Infof("Building search index...")

		for {
			tx.Offset(offset).Limit(100).Find(&scenes)
			if len(scenes) == 0 {
				break
			}
			sceneIDs := make([]uint, 0, len(scenes))
			for i := range scenes {
				sceneIDs = append(sceneIDs, scenes[i].ID)
			}
			alternateTitles := alternateSceneTitles(sceneIDs)

			for i := range scenes {
				if idx.Exist(scenes[i].SceneID) {
					idx.Bleve.Delete(scenes[i].SceneID)
				}
				err := idx.putScene(scenes[i], alternateTitles[scenes[i].ID])
				if err != nil {
					log.Error(err)
				}
				current = current + 1
			}
			tlog.Infof("Indexed %v/%v scenes", current, total)

			// Update migration status if migration is running
			if config.State.Migration.IsRunning {
				msg := fmt.Sprintf("Reindexing scenes: %v/%v", current, total)
				config.UpdateMigrationStatus(config.State.Migration.Current, current, total, msg)
			}

			offset = offset + 100
		}

		idx.Bleve.Close()

		tlog.Infof("Search index built!")
	}
}

/**
 * Update search index for all of the specified scenes.
 */
func IndexScenes(scenes *[]models.Scene) {
	if !models.CheckLock("index") {
		models.CreateLock("index")
		defer models.RemoveLock("index")

		tlog := log.WithFields(logrus.Fields{"task": "scrape"})

		idx, err := NewIndex("scenes")
		if err != nil {
			log.Error(err)
			models.RemoveLock("index")
			return
		}

		tlog.Infof("Adding scraped scenes to search index...")

		total := 0
		lastMessage := time.Now()
		sceneIDs := make([]uint, 0, len(*scenes))
		for i := range *scenes {
			sceneIDs = append(sceneIDs, (*scenes)[i].ID)
		}
		alternateTitles := alternateSceneTitles(sceneIDs)
		for i := range *scenes {
			if time.Since(lastMessage) > time.Duration(config.Config.Advanced.ProgressTimeInterval)*time.Second {
				tlog.Infof("Indexed %v of %v scenes", total, len(*scenes))
				lastMessage = time.Now()
			}
			scene := (*scenes)[i]
			if idx.Exist(scene.SceneID) {
				// Remove old index, as data may have been updated
				idx.Bleve.Delete(scene.SceneID)
			}

			err := idx.putScene(scene, alternateTitles[scene.ID])
			if err != nil {
				log.Error(err)
			} else {
				// log.Debugln("Indexed " + scene.SceneID)
				total += 1
			}
		}

		idx.Bleve.Close()

		tlog.Infof("Indexed %v scenes", total)
	}
}

func DeleteIndexScenes(scenes *[]models.Scene) {
	if !models.CheckLock("index") {
		models.CreateLock("index")
		defer models.RemoveLock("index")

		tlog := log.WithFields(logrus.Fields{"task": "scrape"})

		idx, err := NewIndex("scenes")
		if err != nil {
			log.Error(err)
			models.RemoveLock("index")
			return
		}

		tlog.Infof("Deleting scenes from search index...")

		total := 0
		lastMessage := time.Now()
		for i := range *scenes {
			if time.Since(lastMessage) > time.Duration(config.Config.Advanced.ProgressTimeInterval)*time.Second {
				tlog.Infof("Deleting scene index %v of %v scenes", total, len(*scenes))
				lastMessage = time.Now()
			}
			scene := (*scenes)[i]
			if idx.Exist(scene.SceneID) {
				// Remove old index, as data may have been updated
				idx.Bleve.Delete(scene.SceneID)
			}
		}

		idx.Bleve.Close()

		tlog.Infof("Indexed %v scenes", total)
	}
}

/**
 * Update search index for all of the specified scrapedScenes.
 * This method will first read the scraped scenes from the DB, after
 * which it calls IndexScenes.
 */
func IndexScrapedScenes(scrapedScenes *[]models.ScrapedScene) {
	// Map scrapedScenes to Scenes
	var scenes []models.Scene
	for i := range *scrapedScenes {
		var scene models.Scene
		scrapedScene := (*scrapedScenes)[i]
		// Read scraped scene from db, as we don't want to index it
		// if it doesn't exist in there
		err := scene.GetIfExist(scrapedScene.SceneID)
		if err == nil {
			scenes = append(scenes, scene)
		}
	}

	// Now update search index
	IndexScenes(&scenes)
}
