package org.xbvr.quest

internal enum class CatalogAvailability(val parameter: String, val label: String) {
    LOCAL("local", "Local video available"),
    MISSING("missing", "No local video"),
}

internal data class CatalogFilters(
    val availability: CatalogAvailability? = null,
    val watched: Boolean? = null,
    val inProgress: Boolean? = null,
    val watchLater: Boolean? = null,
    val studios: Set<String> = emptySet(),
    val tags: Set<String> = emptySet(),
) {
    val active: Boolean get() = this != CatalogFilters()

    fun activeLabels(): List<String> = buildList {
        availability?.let { add(it.label) }
        watched?.let { add(if (it) "Watched" else "Unwatched") }
        inProgress?.let { add(if (it) "In Progress" else "Not in Progress") }
        watchLater?.let { add(if (it) "On Watch Later" else "Not on Watch Later") }
        if (studios.isNotEmpty()) add("Studio · ${studios.joinToString()}")
        if (tags.isNotEmpty()) add("Tags · ${tags.joinToString()}")
    }
}

internal data class CatalogFilterChoices(val studios: List<String>, val tags: List<String>)
