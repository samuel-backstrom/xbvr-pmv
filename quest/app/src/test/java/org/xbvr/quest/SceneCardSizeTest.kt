package org.xbvr.quest

import org.junit.Assert.assertEquals
import org.junit.Test

class SceneCardSizeTest {
    @Test
    fun changesArtworkSizeWithoutLeavingTheCurrentCatalogPage() {
        val firstPage = CatalogPage(emptyList(), nextOffset = 6)
        val secondPage = CatalogPage(listOf(CatalogScene(42, "Moon + River", null, 0)), nextOffset = null)
        val ordinary = CatalogLocation().withQuery("Moon + River").copy(page = firstPage)
            .nextPage()!!.copy(page = secondPage)
        assertEquals(SceneCardSize.MEDIUM, ordinary.cardSize)
        assertEquals(3, ordinary.cardSize.columns)

        val small = ordinary.copy(cardSize = SceneCardSize.SMALL)
        assertEquals(4, small.cardSize.columns)
        assertEquals(2, small.pageNumber)
        assertEquals("Moon + River", small.query)
        assertEquals(42L, small.page!!.scenes.single().id)

        val shelf = small.open(CatalogDestination.WATCH_LATER)
        assertEquals(SceneCardSize.SMALL, shelf.cardSize)
        val large = shelf.copy(cardSize = SceneCardSize.LARGE).open(CatalogDestination.SCENES)
        assertEquals(2, large.cardSize.columns)
        assertEquals(ordinary.copy(cardSize = SceneCardSize.LARGE), large)
    }
}
