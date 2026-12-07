package org.xbvr.quest

import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class HiddenCatalogTest {
    @Test
    fun opensHiddenSceneWithoutVideoThroughSharedDetailsAndReturnsToOrdinaryCatalog() = MockWebServer().use { server ->
        val ordinaryPage = """{"access":1,"scenes":[{"id":1,"title":"Ordinary scene"}]}"""
        for (body in listOf(
            ordinaryPage,
            """{"access":1,"scenes":[{"id":2,"title":"Hidden scene"}]}""",
            """{"access":1,"id":2,"title":"Hidden scene","description":"No local video","media":[]}""",
            ordinaryPage,
        )) {
            server.enqueue(MockResponse().setHeader("Content-Type", "application/json").setBody(body))
        }

        val client = XbvrClient(server.url("/xbvr/").toString(), "", "")
        assertEquals(1L, client.catalog().scenes.single().id)
        val hiddenScene = client.catalog(hidden = true).scenes.single()
        val details = client.scene(hiddenScene.id)
        assertEquals("Hidden scene", details.title)
        assertEquals("No local video", details.description)
        assertTrue(details.streams.isEmpty())
        assertEquals(1L, client.catalog().scenes.single().id)

        val ordinaryPath = "/xbvr/heresphere/quest/catalog?offset=0&limit=6"
        assertEquals(ordinaryPath, server.takeRequest().path)
        assertEquals("$ordinaryPath&hidden=true", server.takeRequest().path)
        assertEquals("/xbvr/heresphere/quest/scenes/2", server.takeRequest().path)
        assertEquals(ordinaryPath, server.takeRequest().path)
    }
}
