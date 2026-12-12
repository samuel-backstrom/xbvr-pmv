package org.xbvr.quest

internal enum class CatalogDestination(val title: String, val emptyMessage: String, val view: String? = null) {
    SCENES("Scenes", "There are no scenes in this catalog."),
    CONTINUE_WATCHING("Continue Watching", "There are no unfinished scenes.", view = "in-progress"),
    WATCH_LATER("Watch Later", "Save scenes to Watch Later using the bookmark on a scene card.", view = "watch-later"),
    HIDDEN("Hidden", "There are no hidden scenes."),
}

internal enum class CatalogSort(val label: String, val parameter: String? = null) {
    RELEASE("Newest release"),
    ADDED("Recently added", "added"),
    TITLE("Title A–Z", "title"),
    DURATION("Duration", "duration"),
}

internal data class CatalogCriteria(
    val query: String = "",
    val sort: CatalogSort = CatalogSort.RELEASE,
    val filters: CatalogFilters = CatalogFilters(),
)

internal enum class SceneCardSize(val shorthand: String, val label: String, val columns: Int) {
    SMALL("S", "Small cards", 4),
    MEDIUM("M", "Medium cards", 3),
    LARGE("L", "Large cards", 2),
}

internal data class CatalogLocation(
    val destination: CatalogDestination = CatalogDestination.SCENES,
    val offset: Int = 0,
    val previousOffsets: List<Int> = emptyList(),
    val page: CatalogPage? = null,
    val ordinaryCatalog: CatalogLocation? = null,
    val criteria: CatalogCriteria = CatalogCriteria(),
    val scrollY: Int = 0,
    val focusedSceneId: Long? = null,
    val cardSize: SceneCardSize = SceneCardSize.MEDIUM,
) {
    val pageNumber: Int get() = previousOffsets.size + 1
    val query: String get() = criteria.query

    fun open(target: CatalogDestination): CatalogLocation {
        if (target == destination) return this
        val ordinary = if (destination == CatalogDestination.SCENES) this else ordinaryCatalog ?: CatalogLocation()
        return if (target == CatalogDestination.SCENES) {
            ordinary.copy(cardSize = cardSize)
        } else {
            CatalogLocation(target, ordinaryCatalog = ordinary, cardSize = cardSize)
        }
    }

    fun withQuery(text: String): CatalogLocation = withCriteria(criteria.copy(query = text.trim()))

    fun withSort(sort: CatalogSort): CatalogLocation = withCriteria(criteria.copy(sort = sort))

    fun withFilters(filters: CatalogFilters): CatalogLocation = withCriteria(criteria.copy(filters = filters))

    fun withCriteria(criteria: CatalogCriteria): CatalogLocation =
        copy(offset = 0, previousOffsets = emptyList(), page = null, criteria = criteria, scrollY = 0, focusedSceneId = null)

    fun reconcileWatchLater(id: Long, saved: Boolean?): CatalogLocation {
        if (saved == null) return this
        val updatedPage = page?.let { current ->
            val card = current.scenes.find { it.id == id }
            val watchLaterFilter = if (destination == CatalogDestination.WATCH_LATER) true else criteria.filters.watchLater
            if (watchLaterFilter != null && card?.watchLater != saved) {
                // Refetch the page so XBVR can fill gaps and update the next offset.
                null
            } else {
                current.copy(scenes = current.scenes.map { if (it.id == id) it.copy(watchLater = saved) else it })
            }
        }
        return copy(page = updatedPage, ordinaryCatalog = ordinaryCatalog?.reconcileWatchLater(id, saved))
    }

    fun invalidateAfterPlayback(): CatalogLocation =
        copy(page = null, ordinaryCatalog = ordinaryCatalog?.copy(page = null))

    fun previousPage(): CatalogLocation? = previousOffsets.lastOrNull()?.let { previous ->
        copy(offset = previous, previousOffsets = previousOffsets.dropLast(1), page = null, scrollY = 0, focusedSceneId = null)
    }

    fun nextPage(): CatalogLocation? = page?.nextOffset?.let { next ->
        copy(offset = next, previousOffsets = previousOffsets + offset, page = null, scrollY = 0, focusedSceneId = null)
    }
}
