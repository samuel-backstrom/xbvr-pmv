package org.xbvr.quest

import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test

class QuestSearchTest {
    @Test
    fun keepsTheQueryAndSortWhenPagingAndRetryingSearchResults() = MockWebServer().use { server ->
        server.enqueue(MockResponse().setBody(
            """{"access":1,"scenes":[{"id":42,"title":"Moon + River"}],"nextOffset":1}""",
        ))
        server.enqueue(MockResponse().setBody("""{"access":1,"title":"Moon + River","media":[]}"""))
        server.enqueue(MockResponse().setResponseCode(503))
        server.enqueue(MockResponse().setBody("""{"access":1,"scenes":[]}"""))

        val client = XbvrClient(server.url("/xbvr/").toString(), "", "")
        val query = "Moon + River & Café #?"
        val first = client.catalog(limit = 1, query = query, sort = CatalogSort.DURATION)
        val scene = client.scene(first.scenes.single().id)
        assertEquals("Moon + River", scene.title)
        assertTrue(scene.streams.isEmpty())

        val nextOffset = first.nextOffset!!
        val failure = assertThrows(XbvrHttpException::class.java) {
            client.catalog(offset = nextOffset, limit = 1, query = query, sort = CatalogSort.DURATION)
        }
        assertEquals(503, failure.status)
        assertTrue(client.catalog(offset = nextOffset, limit = 1, query = query, sort = CatalogSort.DURATION).scenes.isEmpty())

        val firstRequest = server.takeRequest()
        assertEquals("POST", firstRequest.method)
        assertEquals("/xbvr/heresphere/quest/catalog", firstRequest.requestUrl!!.encodedPath)
        assertEquals("0", firstRequest.requestUrl!!.queryParameter("offset"))
        assertEquals(query, firstRequest.requestUrl!!.queryParameter("q"))
        assertEquals("duration", firstRequest.requestUrl!!.queryParameter("sort"))
        assertEquals("/xbvr/heresphere/quest/scenes/42", server.takeRequest().path)
        val nextRequest = server.takeRequest()
        assertEquals("1", nextRequest.requestUrl!!.queryParameter("offset"))
        assertEquals(query, nextRequest.requestUrl!!.queryParameter("q"))
        assertEquals("duration", nextRequest.requestUrl!!.queryParameter("sort"))
        assertEquals(nextRequest.path, server.takeRequest().path)
    }

    @Test
    fun keepsSearchSortPageAndSceneWhenReturningFromDetailsOrPlayback() {
        val scene = CatalogScene(42, "Moon + River", null, 0)
        val firstPage = CatalogPage(emptyList(), nextOffset = 6)
        val secondPage = CatalogPage(listOf(scene), nextOffset = null)
        val first = CatalogLocation().withQuery(" Moon + River ").withSort(CatalogSort.TITLE)
        val selected = first.copy(page = firstPage).nextPage()!!
            .copy(page = secondPage, scrollY = 92, focusedSceneId = scene.id)
        assertEquals(2, selected.pageNumber)
        assertEquals(42L, selected.focusedSceneId)
        assertEquals(secondPage, selected.page)
        assertEquals("Moon + River", selected.query)
        assertEquals(CatalogSort.TITLE, selected.criteria.sort)

        val afterPlaybackReload = selected.copy(page = null).copy(page = secondPage)
        assertEquals(selected, afterPlaybackReload)

        val cleared = selected.withQuery("")
        assertEquals(1, cleared.pageNumber)
        assertEquals("", cleared.query)
        assertEquals(CatalogSort.TITLE, cleared.criteria.sort)
        assertNull(cleared.focusedSceneId)

        val sorted = selected.withSort(CatalogSort.ADDED)
        assertEquals(1, sorted.pageNumber)
        assertEquals("Moon + River", sorted.query)
        assertEquals(CatalogSort.ADDED, sorted.criteria.sort)
        assertNull(sorted.focusedSceneId)
    }
}
