package org.xbvr.quest

import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import org.junit.Assert.assertEquals
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test

class QuestSearchTest {
    @Test
    fun keepsTheQueryWhenPagingAndRetryingSearchResults() = MockWebServer().use { server ->
        server.enqueue(MockResponse().setBody(
            """{"access":1,"scenes":[{"id":42,"title":"Moon + River"}],"nextOffset":1}""",
        ))
        server.enqueue(MockResponse().setBody("""{"access":1,"title":"Moon + River","media":[]}"""))
        server.enqueue(MockResponse().setResponseCode(503))
        server.enqueue(MockResponse().setBody("""{"access":1,"scenes":[]}"""))

        val client = XbvrClient(server.url("/xbvr/").toString(), "", "")
        val query = "Moon + River & Café #?"
        val first = client.catalog(limit = 1, query = query)
        val scene = client.scene(first.scenes.single().id)
        assertEquals("Moon + River", scene.title)
        assertTrue(scene.streams.isEmpty())

        val nextOffset = first.nextOffset!!
        val failure = assertThrows(XbvrHttpException::class.java) {
            client.catalog(offset = nextOffset, limit = 1, query = query)
        }
        assertEquals(503, failure.status)
        assertTrue(client.catalog(offset = nextOffset, limit = 1, query = query).scenes.isEmpty())

        val firstRequest = server.takeRequest()
        assertEquals("POST", firstRequest.method)
        assertEquals("/xbvr/heresphere/quest/catalog", firstRequest.requestUrl!!.encodedPath)
        assertEquals("0", firstRequest.requestUrl!!.queryParameter("offset"))
        assertEquals(query, firstRequest.requestUrl!!.queryParameter("q"))
        assertEquals("/xbvr/heresphere/quest/scenes/42", server.takeRequest().path)
        val nextRequest = server.takeRequest()
        assertEquals("1", nextRequest.requestUrl!!.queryParameter("offset"))
        assertEquals(query, nextRequest.requestUrl!!.queryParameter("q"))
        assertEquals(nextRequest.path, server.takeRequest().path)
    }
}
