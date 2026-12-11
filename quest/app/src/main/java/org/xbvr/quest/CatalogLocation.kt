package org.xbvr.quest

internal enum class CatalogDestination(val title: String, val emptyMessage: String, val view: String? = null) {
    SCENES("Scenes", "There are no scenes in this catalog."),
    CONTINUE_WATCHING("Continue Watching", "There are no unfinished scenes.", view = "in-progress"),
    WATCH_LATER("Watch Later", "Save scenes to Watch Later using the bookmark on a scene card.", view = "watch-later"),
    HIDDEN("Hidden", "There are no hidden scenes."),
}

internal data class CatalogLocation(
    val destination: CatalogDestination = CatalogDestination.SCENES,
    val offset: Int = 0,
    val previousOffsets: List<Int> = emptyList(),
    val page: CatalogPage? = null,
    val ordinaryCatalog: CatalogLocation? = null,
    val query: String = "",
    val scrollY: Int = 0,
) {
    val pageNumber: Int get() = previousOffsets.size + 1

    fun open(target: CatalogDestination): CatalogLocation {
        if (target == destination) return this
        val ordinary = if (destination == CatalogDestination.SCENES) this else ordinaryCatalog ?: CatalogLocation()
        return if (target == CatalogDestination.SCENES) ordinary else CatalogLocation(target, ordinaryCatalog = ordinary)
    }

    fun withQuery(text: String): CatalogLocation =
        copy(offset = 0, previousOffsets = emptyList(), page = null, query = text.trim(), scrollY = 0)

    fun reconcileWatchLater(id: Long, saved: Boolean?): CatalogLocation {
        if (saved == null) return this
        val updatedPage = page?.let { current ->
            val card = current.scenes.find { it.id == id }
            if (destination == CatalogDestination.WATCH_LATER && card?.watchLater != saved) {
                // Refetch the shelf to let XBVR fill gaps and return a fresh pagination cursor.
                null
            } else {
                current.copy(scenes = current.scenes.map { if (it.id == id) it.copy(watchLater = saved) else it })
            }
        }
        return copy(page = updatedPage, ordinaryCatalog = ordinaryCatalog?.reconcileWatchLater(id, saved))
    }

    fun previousPage(): CatalogLocation? = previousOffsets.lastOrNull()?.let { previous ->
        copy(offset = previous, previousOffsets = previousOffsets.dropLast(1), page = null, scrollY = 0)
    }

    fun nextPage(): CatalogLocation? = page?.nextOffset?.let { next ->
        copy(offset = next, previousOffsets = previousOffsets + offset, page = null, scrollY = 0)
    }
}
