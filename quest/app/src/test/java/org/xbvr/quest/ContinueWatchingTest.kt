package org.xbvr.quest

import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertNull
import org.junit.Test
import java.net.URI

class ContinueWatchingTest {
    @Test
    fun loadsUnfinishedSceneThroughSharedDetails() = MockWebServer().use { server ->
        server.enqueue(MockResponse().setBody("""{"access":1,"scenes":[{"id":7,"title":"Unfinished"}],"nextOffset":12}"""))
        server.enqueue(MockResponse().setBody("""{"access":1,"id":7,"title":"Unfinished","media":[
            {"name":"Video","sources":[{"url":"/api/dms/file/8","videoProjection":"flat","version":"file-8"}]}
        ]}"""))

        val xbvr = XbvrClient(server.url("/library/").toString(), "viewer", "password")
        val page = xbvr.catalog(offset = 6, view = "in-progress")
        val details = xbvr.scene(page.scenes.single().id)
        assertEquals(12, page.nextOffset)
        assertEquals("Unfinished", details.title)
        assertEquals(server.url("/library/api/dms/file/8").toUri(), details.streams.single().url)
        assertEquals("/library/heresphere/quest/catalog?offset=6&limit=6&view=in-progress", server.takeRequest().path)
        assertEquals("/library/heresphere/quest/scenes/7", server.takeRequest().path)
    }

    @Test
    fun identifiesBookmarksByServerAndVideoVersion() {
        val xbvr = XbvrClient("http://example.test/one", "viewer", "password")
        val sameServer = XbvrClient("http://EXAMPLE.test:80/one/heresphere/", "viewer", "new password")
        val otherServer = XbvrClient("http://example.test/two", "", "")
        val otherPort = XbvrClient("http://example.test:9999/one", "", "")
        val stream = Stream(URI("http://example.test/one/api/dms/file/8"), "Video", VideoFormat.FLAT, "file-8")

        val key = xbvr.bookmarkKey(stream)
        assertEquals(key, sameServer.bookmarkKey(stream.copy(url = URI("${stream.url}?dnt=true"))))
        assertNotEquals(key, otherServer.bookmarkKey(stream))
        assertNotEquals(key, otherPort.bookmarkKey(stream))
        assertNotEquals(key, xbvr.bookmarkKey(stream.copy(version = "updated-file-8")))
        assertNull(xbvr.bookmarkKey(stream.copy(version = null)))
    }

    @Test
    fun restoresTheExactPositionFromThePreviousPlayback() {
        var savedPosition: Long? = null
        fun openVideo() = PlaybackBookmark(savedPosition) { savedPosition = it }

        val firstPlayback = openVideo()
        assertNull(firstPlayback.startPositionMs)
        firstPlayback.onReady()
        firstPlayback.record(127_483)
        firstPlayback.record(41_276) // Seek backwards before leaving.

        val reopened = openVideo()
        assertEquals(41_276L, reopened.startPositionMs)
        reopened.record(0)
        assertEquals(41_276L, openVideo().startPositionMs)
        reopened.onReady()
        reopened.record(0)
        assertEquals(0L, openVideo().startPositionMs)
    }

    @Test
    fun completionClearsTheBookmarkEvenWhenExitingAtTheEnd() {
        var savedPosition: Long? = 127_483
        val playback = PlaybackBookmark(savedPosition) { savedPosition = it }
        playback.onReady()
        playback.onEnded()
        playback.record(180_000)

        assertNull(PlaybackBookmark(savedPosition) {}.startPositionMs)
    }
}
