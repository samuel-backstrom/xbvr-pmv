package org.xbvr.quest

import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.IOException
import java.net.URI

class XbvrClientTest {
    @Test
    fun normalizesServerAddresses() {
        assertEquals("http://192.168.0.4:9999/heresphere/", XbvrClient.normalizeEndpoint("192.168.0.4:9999").toString())
        assertEquals("https://xbvr.example/prefix/heresphere/", XbvrClient.normalizeEndpoint("https://xbvr.example/prefix/heresphere/").toString())
        assertThrows(IllegalArgumentException::class.java) { XbvrClient.normalizeEndpoint("http://user:pass@xbvr.example") }
    }

    @Test
    fun browsesAndRequestsPlaybackWithTheXbvrPostContract() = MockWebServer().use { server ->
        val base = server.url("/").toString().trimEnd('/')
        server.enqueueJson("""
            {"access":1,"library":[
              {"name":"PMV","list":["$base/heresphere/42","/heresphere/file/7","https://other.invalid/heresphere/6"]},
              {"name":"Empty","list":null}
            ]}
        """)
        val scene = JSONObject("""{"access":1,"title":"Stereo test","thumbnailImage":"/cover.png","duration":60000,"projection":"equirectangular","stereo":"sbs"}""")
        server.enqueueJson(scene.toString())
        val media = org.json.JSONArray("""[{"name":"1080p","sources":[{"url":"/api/dms/file/8?dnt=true"}]}]""")
        server.enqueueJson(scene.put("media", media).toString())
        server.enqueueJson("""{"access":1,"title":"Unmatched test","projection":"","stereo":""}""")

        val client = XbvrClient(base, "viewer", "test-password")
        val group = client.library().single()
        assertEquals("PMV", group.name)
        assertEquals(listOf(URI("$base/heresphere/42"), URI("$base/heresphere/file/7")), group.entries)
        val item = client.scene(group.entries[0])
        assertEquals(VideoFormat.VR180_SBS, item.format)
        assertEquals("$base/cover.png", item.thumbnail.toString())
        assertEquals(60_000L, item.durationMs)
        assertTrue(item.streams.isEmpty())
        val playback = client.scene(group.entries[0], playback = true)
        assertEquals("$base/api/dms/file/8?dnt=true", playback.streams.single().url.toString())
        assertEquals(VideoFormat.UNKNOWN, client.scene(group.entries[1]).format)
        assertThrows(IllegalArgumentException::class.java) {
            client.scene(URI("https://other.invalid/heresphere/6"))
        }

        val expectedRequests = listOf(
            "/heresphere/" to null, "/heresphere/42" to false,
            "/heresphere/42" to true, "/heresphere/file/7" to false,
        )
        for ((path, playbackRequested) in expectedRequests) {
            val request = server.takeRequest()
            val payload = JSONObject(request.body.readUtf8())
            assertEquals(path, request.path)
            assertEquals("POST", request.method)
            assertEquals("viewer", payload.getString("username"))
            assertEquals("test-password", payload.getString("password"))
            if (playbackRequested == null) {
                assertFalse(payload.has("needsMediaSource"))
            } else {
                assertEquals(playbackRequested, payload.getBoolean("needsMediaSource"))
            }
        }
    }

    @Test
    fun browsesCatalogPagesAndOpensDetailsWithoutDependingOnPlayback() = MockWebServer().use { server ->
        val base = server.url("/xbvr/")
        server.enqueueJson("""
            {"access":1,"scenes":[{"id":42,"title":"Playable","thumbnailImage":"/imghm/42/image.jpg","duration":60000}],"nextOffset":1}
        """)
        server.enqueueJson("""
            {"access":1,"scenes":[{"id":43,"title":"Missing file"}]}
        """)
        server.enqueueJson("""
            {"access":1,"id":43,"title":"Missing file","description":"Description","studio":"Studio","performers":["Performer"],"media":[]}
        """)
        server.enqueueJson("""
            {"access":1,"id":42,"title":"Playable","media":[
                {"name":"1080p","sources":[{"url":"/api/dms/file/8?dnt=true","videoProjection":"180_sbs","version":"v1"}]},
                {"name":"Trailer","sources":[{"url":"https://external.invalid/api/dms/file/9"}]},
                {"name":"Other route","sources":[{"url":"/redirect"}]}
            ]}
        """)

        val client = XbvrClient(base.toString(), "viewer", "test-password")
        val first = client.catalog(limit = 1)
        assertEquals(42L, first.scenes.single().id)
        assertEquals("${base}imghm/42/image.jpg", first.scenes.single().thumbnail.toString())
        assertEquals(1, first.nextOffset)
        val second = client.catalog(offset = first.nextOffset!!, limit = 1)
        assertEquals("Missing file", second.scenes.single().title)
        assertEquals(null, second.nextOffset)
        val missing = client.scene(second.scenes.single().id)
        assertEquals("Description", missing.description)
        assertEquals("Studio", missing.studio)
        assertEquals(listOf("Performer"), missing.performers)
        assertTrue(missing.streams.isEmpty())
        val stream = client.scene(first.scenes.single().id).streams.single()
        assertEquals("${base}api/dms/file/8?dnt=true", stream.url.toString())
        assertEquals(VideoFormat.VR180_SBS, stream.format)
        assertEquals("v1", stream.version)

        for (path in listOf(
            "/xbvr/heresphere/quest/catalog?offset=0&limit=1",
            "/xbvr/heresphere/quest/catalog?offset=1&limit=1",
            "/xbvr/heresphere/quest/scenes/43",
            "/xbvr/heresphere/quest/scenes/42",
        )) {
            val request = server.takeRequest()
            assertEquals(path, request.path)
            assertEquals("POST", request.method)
            val payload = JSONObject(request.body.readUtf8())
            assertEquals("viewer", payload.getString("username"))
            assertEquals("test-password", payload.getString("password"))
        }
    }

    @Test
    fun reportsInvalidCredentialsAndRefusesRedirects() = MockWebServer().use { server ->
        val base = server.url("/").toString()
        server.enqueueJson("""{"access":-1,"library":[{"name":"Login Failed"}]}""")
        server.enqueue(MockResponse().setResponseCode(307).setHeader("Location", "${base}redirected"))
        server.enqueue(MockResponse().setResponseCode(204))
        assertEquals("XBVR rejected the username or password.", assertThrows(IOException::class.java) {
            XbvrClient(base, "viewer", "wrong-password").library()
        }.message)
        assertEquals("XBVR returned HTTP 307.", assertThrows(IOException::class.java) {
            XbvrClient(base, "viewer", "password").library()
        }.message)
        assertEquals(2, server.requestCount)
    }

    private fun MockWebServer.enqueueJson(body: String) {
        enqueue(MockResponse().setHeader("Content-Type", "application/json").setBody(body.trimIndent()))
    }
}
