package org.xbvr.quest

import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class WatchLaterTest {
    @Test
    fun successfulWriteConfirmsWatchLaterWhenSceneDetailsAreUnavailable() = MockWebServer().use { server ->
        server.enqueue(MockResponse().setBody("""{"access":1,"watchLater":true}"""))
        server.enqueue(MockResponse().setResponseCode(503))

        val client = XbvrClient(server.url("/xbvr/").toString(), "", "")
        val result = client.updateWatchLater(42, saved = true)

        assertNull(result.failure)
        assertEquals(true, result.saved)
        assertEquals(1, server.requestCount)
    }

    @Test
    fun metadataOnlyCardCanBeSavedAndRemovedWithoutLeavingItsSearchPage() = MockWebServer().use { server ->
        server.enqueue(MockResponse().setBody(
            """{"access":1,"scenes":[{"id":42,"title":"Metadata only","watchLater":false}],"nextOffset":12}""",
        ))
        server.enqueue(MockResponse().setResponseCode(500))
        server.enqueue(MockResponse().setResponseCode(503))
        server.enqueue(MockResponse().setBody("""{"access":1,"watchLater":true}"""))
        server.enqueue(MockResponse().setBody("""{"access":1,"scenes":[{"id":42,"watchLater":true}]}"""))
        server.enqueue(MockResponse().setBody("""{"access":1,"watchLater":false}"""))
        server.enqueue(MockResponse().setBody("""{"access":1,"scenes":[]}"""))

        val client = XbvrClient(server.url("/xbvr/").toString(), "", "")
        val initial = CatalogLocation(
            criteria = CatalogCriteria("Metadata", CatalogSort.TITLE),
            offset = 6,
            previousOffsets = listOf(0),
            scrollY = 100,
        )
            .let { it.copy(page = client.catalog(offset = it.offset, query = it.query, sort = it.criteria.sort)) }
        val card = initial.page!!.scenes.single()
        assertFalse(card.localVideoAvailable)
        assertEquals(false, card.watchLater)

        val rejected = client.updateWatchLater(card.id, saved = true)
        assertEquals(500, (rejected.failure as XbvrHttpException).status)
        assertNull(rejected.saved)
        assertEquals(initial, initial.reconcileWatchLater(card.id, rejected.saved))

        val added = client.updateWatchLater(card.id, saved = true)
        assertNull(added.failure)
        val grid = initial.reconcileWatchLater(card.id, added.saved)
        assertEquals("Metadata", grid.query)
        assertEquals(CatalogSort.TITLE, grid.criteria.sort)
        assertEquals(2, grid.pageNumber)
        assertEquals(100, grid.scrollY)
        assertEquals(12, grid.nextPage()?.offset)
        assertEquals(listOf(card.copy(watchLater = true)), grid.page?.scenes)

        val queue = grid.open(CatalogDestination.WATCH_LATER).copy(page = client.catalog(view = "watch-later"))
        assertEquals(card.id, queue.page?.scenes?.single()?.id)
        val removed = client.updateWatchLater(card.id, saved = false)
        assertNull(removed.failure)
        val refreshedQueue = queue.reconcileWatchLater(card.id, removed.saved)
        assertNull(refreshedQueue.page)
        assertTrue(client.catalog(view = "watch-later").scenes.isEmpty())
        val restored = refreshedQueue.open(CatalogDestination.SCENES)
        assertEquals(initial, restored)

        assertEquals("/xbvr/heresphere/quest/catalog?offset=6&limit=6&q=Metadata&sort=title", server.takeRequest().path)
        for ((attempt, saved) in listOf(true, true, false).withIndex()) {
            if (!saved) assertTrue(server.takeRequest().path!!.endsWith("view=watch-later"))
            val update = server.takeRequest()
            assertEquals("/xbvr/heresphere/quest/scenes/42/watch-later", update.path)
            assertEquals(saved, JSONObject(update.body.readUtf8()).getBoolean("watchLater"))
            if (attempt == 0) assertEquals("/xbvr/heresphere/quest/scenes/42", server.takeRequest().path)
        }
        assertTrue(server.takeRequest().path!!.endsWith("view=watch-later"))
    }

    @Test
    fun loadsTheQueueAndReconcilesARejectedRemovalBeforeRetrying() = MockWebServer().use { server ->
        server.enqueue(MockResponse().setBody("""{"access":1,"scenes":[{"id":42,"title":"Queued"}]}"""))
        server.enqueue(MockResponse().setResponseCode(500))
        server.enqueue(MockResponse().setBody("""{"access":1,"id":42,"watchLater":true,"media":[]}"""))
        server.enqueue(MockResponse().setBody("""{"access":1,"watchLater":false}"""))

        val client = XbvrClient(server.url("/xbvr/").toString(), "viewer", "test-password")
        val item = client.catalog(view = "watch-later").scenes.single()
        assertEquals(42L, item.id)
        val rejected = client.updateWatchLater(item.id, saved = false)
        assertEquals(500, (rejected.failure as XbvrHttpException).status)
        assertEquals(true, rejected.saved)
        val retried = client.updateWatchLater(item.id, saved = false)
        assertNull(retried.failure)
        assertEquals(false, retried.saved)

        assertEquals("/xbvr/heresphere/quest/catalog?offset=0&limit=6&view=watch-later", server.takeRequest().path)
        repeat(2) { attempt ->
            val update = server.takeRequest()
            val payload = JSONObject(update.body.readUtf8())
            assertEquals("POST", update.method)
            assertEquals("/xbvr/heresphere/quest/scenes/42/watch-later", update.path)
            assertEquals("viewer", payload.getString("username"))
            assertEquals("test-password", payload.getString("password"))
            assertFalse(payload.getBoolean("watchLater"))
            if (attempt == 0) assertEquals("/xbvr/heresphere/quest/scenes/42", server.takeRequest().path)
        }
    }
}
