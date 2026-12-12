package org.xbvr.quest

import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class ScenesGridTest {
    @Test
    fun opensDirectDestinationsAndRestoresTheOrdinaryCatalogPage() {
        val firstPage = CatalogPage(emptyList(), nextOffset = 6)
        val secondPage = CatalogPage(listOf(CatalogScene(42, "Moon + River", null, 0)), nextOffset = null)
        val initial = CatalogLocation(page = firstPage)
        assertEquals(CatalogDestination.SCENES, initial.destination)

        val ordinary = initial.withQuery(" Moon + River ").copy(page = firstPage)
            .nextPage()!!.copy(page = secondPage, scrollY = 92)
        assertEquals(2, ordinary.pageNumber)
        assertEquals("Moon + River", ordinary.query)
        assertEquals(42L, ordinary.page!!.scenes.single().id)
        for (destination in listOf(
            CatalogDestination.HIDDEN, CatalogDestination.CONTINUE_WATCHING, CatalogDestination.WATCH_LATER,
        )) {
            val shelf = ordinary.open(destination)
            assertEquals(destination, shelf.destination)
            assertEquals(1, shelf.pageNumber)
            assertEquals("", shelf.query)
            assertEquals(ordinary, shelf.open(CatalogDestination.SCENES))
        }
        assertEquals(0, ordinary.previousPage()!!.offset)
    }

    @Test
    fun playbackFromAShelfInvalidatesBothPagesAndKeepsTheBrowseLocation() {
        val page = CatalogPage(listOf(CatalogScene(42, "Moon", null, 0)), nextOffset = 12)
        val ordinary = CatalogLocation()
            .withQuery("Moon").withSort(CatalogSort.TITLE)
            .withFilters(CatalogFilters(watchLater = true, inProgress = true))
            .copy(offset = 6, previousOffsets = listOf(0), page = page, scrollY = 92, focusedSceneId = 42)
        for (destination in listOf(CatalogDestination.CONTINUE_WATCHING, CatalogDestination.WATCH_LATER)) {
            val shelf = ordinary.open(destination)
                .copy(page = page, scrollY = 30, focusedSceneId = 42, cardSize = SceneCardSize.LARGE)
            val refreshed = shelf.invalidateAfterPlayback()
            assertEquals(shelf.copy(page = null, ordinaryCatalog = ordinary.copy(page = null)), refreshed)
            assertEquals(
                ordinary.copy(page = null, cardSize = SceneCardSize.LARGE),
                refreshed.open(CatalogDestination.SCENES),
            )
        }
    }

    @Test
    fun loadsCardMetadataAndOpensDetailsForEitherFileState() = MockWebServer().use { server ->
        server.enqueue(MockResponse().setBody(
            """{"access":1,"scenes":[
                {"id":41,"title":"Playable","thumbnailImage":"/imghm/41/cover","studio":"Studio One",
                 "dateReleased":"2026-03-20","duration":420000,"localVideoAvailable":true,
                 "inProgress":true,"watchLater":true},
                {"id":42,"title":"Metadata only","watched":true}
            ],"nextOffset":2}""",
        ))
        server.enqueue(MockResponse().setBody(
            """{"access":1,"title":"Playable","media":[{"name":"Video","sources":[
                {"url":"/api/dms/file/701","videoProjection":"flat"}
            ]}]}""",
        ))
        server.enqueue(MockResponse().setBody("""{"access":1,"title":"Metadata only","media":[]}"""))

        val client = XbvrClient(server.url("/xbvr/").toString(), "", "")
        val (playable, missing) = client.catalog().scenes
        assertEquals("Studio One", playable.studio)
        assertEquals("2026-03-20", playable.dateReleased)
        assertEquals(420_000L, playable.durationMs)
        assertEquals("/xbvr/imghm/41/cover", playable.thumbnail?.path)
        assertTrue(playable.localVideoAvailable)
        assertTrue(playable.inProgress)
        assertEquals(true, playable.watchLater)
        assertFalse(missing.localVideoAvailable)
        assertNull(missing.watchLater)
        assertTrue(missing.watched)
        assertEquals(VideoFormat.FLAT, client.scene(playable.id).streams.single().format)
        assertTrue(client.scene(missing.id).streams.isEmpty())

        assertEquals("/xbvr/heresphere/quest/catalog?offset=0&limit=6", server.takeRequest().path)
        assertEquals("/xbvr/heresphere/quest/scenes/41", server.takeRequest().path)
        assertEquals("/xbvr/heresphere/quest/scenes/42", server.takeRequest().path)
    }
}
