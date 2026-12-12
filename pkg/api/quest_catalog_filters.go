package api

import (
	"fmt"

	"github.com/emicklei/go-restful/v3"
	"github.com/jinzhu/gorm"
	"github.com/xbapps/xbvr/pkg/models"
)

// Match the studio displayed on Quest cards, including their site fallback.
const questCatalogStudio = "COALESCE(CASE WHEN TRIM(scenes.studio) != '' THEN scenes.studio ELSE scenes.site END, '')"

type questCatalogFilters struct {
	availability string
	watched      *bool
	inProgress   *bool
	watchLater   *bool
	studios      []string
	tags         []string
}

func parseQuestCatalogFilters(req *restful.Request) (questCatalogFilters, error) {
	filters := questCatalogFilters{
		availability: req.QueryParameter("availability"),
		studios:      req.QueryParameters("studio"),
		tags:         req.QueryParameters("tag"),
	}
	switch filters.availability {
	case "", "local", "missing":
	default:
		return filters, fmt.Errorf("invalid availability filter")
	}
	if len(filters.studios)+len(filters.tags) > 500 {
		return filters, fmt.Errorf("choose at most 500 studios and tags")
	}
	for name, filter := range map[string]**bool{
		"watched": &filters.watched, "inProgress": &filters.inProgress, "watchLater": &filters.watchLater,
	} {
		switch value := req.QueryParameter(name); value {
		case "":
		case "true", "false":
			selected := value == "true"
			*filter = &selected
		default:
			return filters, fmt.Errorf("invalid %s filter", name)
		}
	}
	return filters, nil
}

func (filters questCatalogFilters) apply(query *gorm.DB) *gorm.DB {
	if filters.watched != nil {
		query = query.Where("COALESCE(is_watched, 0) = ?", *filters.watched)
	}
	if filters.inProgress != nil {
		query = models.FilterScenesInProgress(query, *filters.inProgress)
	}
	if filters.watchLater != nil {
		query = query.Where("COALESCE(watchlist, 0) = ?", *filters.watchLater)
	}
	if len(filters.studios) > 0 {
		query = query.Where(questCatalogStudio+" IN (?)", filters.studios)
	}
	if len(filters.tags) > 0 {
		query = query.Where(`EXISTS (SELECT 1 FROM scene_tags JOIN tags ON tags.id = scene_tags.tag_id
			WHERE scene_tags.scene_id = scenes.id AND tags.name IN (?))`, filters.tags)
	}
	return query
}

func questCatalogResults(db, query *gorm.DB, availability string, offset, limit int) ([]questCatalogRow, error) {
	if availability == "" {
		var scenes []questCatalogRow
		err := query.Offset(offset).Limit(limit).Scan(&scenes).Error
		return scenes, err
	}

	// Filesystem presence has to be checked after SQL filters and before counting
	// a result toward the page. Batch candidates to bound the file lookup's bind count.
	const batchSize = 100
	results := make([]questCatalogRow, 0, limit)
	for scanned := 0; len(results) < limit; scanned += batchSize {
		var batch []questCatalogRow
		if err := query.Offset(scanned).Limit(batchSize).Scan(&batch).Error; err != nil {
			return nil, err
		}
		if len(batch) == 0 {
			break
		}
		local, err := questLocalVideoSceneIDs(questLocalVideoFiles(db).Where("scene_id IN (?)", questSceneIDs(batch)))
		if err != nil {
			return nil, err
		}
		for _, scene := range batch {
			if local[scene.ID] != (availability == "local") {
				continue
			}
			if offset > 0 {
				offset--
				continue
			}
			results = append(results, scene)
			if len(results) == limit {
				break
			}
		}
		if len(batch) < batchSize {
			break
		}
	}
	return results, nil
}

func questSceneIDs(scenes []questCatalogRow) []uint {
	ids := make([]uint, 0, len(scenes))
	for _, scene := range scenes {
		ids = append(ids, scene.ID)
	}
	return ids
}

type questCatalogFilterChoices struct {
	Access  int      `json:"access"`
	Studios []string `json:"studios"`
	Tags    []string `json:"tags"`
}

func (i questLibraryResource) catalogFilterChoices(_ *restful.Request, resp *restful.Response) {
	db, err := i.openDB()
	if err != nil {
		writeQuestLibraryError(resp, err)
		return
	}
	defer db.Close()

	choices := questCatalogFilterChoices{Access: 1, Studios: []string{}, Tags: []string{}}
	ordinary := db.Model(&models.Scene{}).Where("is_hidden = ?", false)
	if err := ordinary.Where("TRIM("+questCatalogStudio+") != ''").
		Select("DISTINCT "+questCatalogStudio+" AS name").Order("name").
		Pluck("name", &choices.Studios).Error; err != nil {
		writeQuestLibraryError(resp, err)
		return
	}
	if err := ordinary.Joins("JOIN scene_tags ON scene_tags.scene_id = scenes.id JOIN tags ON tags.id = scene_tags.tag_id").
		Where("TRIM(tags.name) != ''").Select("DISTINCT tags.name AS name").Order("name").
		Pluck("name", &choices.Tags).Error; err != nil {
		writeQuestLibraryError(resp, err)
		return
	}
	resp.WriteEntity(choices)
}
