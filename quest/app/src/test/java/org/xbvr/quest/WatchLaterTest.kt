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
    fun loadsTheQueueAndReconcilesARejectedRemovalBeforeRetrying() = MockWebServer().use { server ->
        server.enqueue(MockResponse().setBody("""{"access":1,"scenes":[{"id":42,"title":"Queued"}]}"""))
        server.enqueue(MockResponse().setResponseCode(500))
        server.enqueue(MockResponse().setBody("""{"access":1,"id":42,"watchLater":true,"media":[]}"""))
        server.enqueue(MockResponse().setBody("""{"access":1,"watchLater":false}"""))
        server.enqueue(MockResponse().setBody("""{"access":1,"id":42,"watchLater":false,"media":[]}"""))

        val client = XbvrClient(server.url("/xbvr/").toString(), "viewer", "test-password")
        val item = client.catalog(view = "watch-later").scenes.single()
        assertEquals(42L, item.id)
        val rejected = client.updateWatchLater(item.id, saved = false)
        assertEquals(500, (rejected.failure as XbvrHttpException).status)
        assertEquals(true, rejected.scene?.watchLater)
        assertTrue(rejected.scene!!.streams.isEmpty())
        val retried = client.updateWatchLater(item.id, saved = false)
        assertNull(retried.failure)
        assertEquals(false, retried.scene?.watchLater)

        assertEquals("/xbvr/heresphere/quest/catalog?offset=0&limit=6&view=watch-later", server.takeRequest().path)
        repeat(2) {
            val update = server.takeRequest()
            val payload = JSONObject(update.body.readUtf8())
            assertEquals("POST", update.method)
            assertEquals("/xbvr/heresphere/quest/scenes/42/watch-later", update.path)
            assertEquals("viewer", payload.getString("username"))
            assertEquals("test-password", payload.getString("password"))
            assertFalse(payload.getBoolean("watchLater"))
            assertEquals("/xbvr/heresphere/quest/scenes/42", server.takeRequest().path)
        }
    }
}
