package org.xbvr.quest

import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class QuestFiltersTest {
    @Test
    fun sendsSearchSortAndAllFiltersTogetherAndCanClearOnlyTheFilters() = MockWebServer().use { server ->
        server.enqueue(MockResponse().setBody("""{"access":1,"studios":["A & B","Café"],"tags":["Tag + One","Two"]}"""))
        server.enqueue(MockResponse().setBody("""{"access":1,"scenes":[{"id":42}],"nextOffset":1}"""))
        server.enqueue(MockResponse().setBody("""{"access":1,"scenes":[{"id":84,"watchLater":true}]}"""))
        server.enqueue(MockResponse().setBody("""{"access":1,"scenes":[{"id":12}]}"""))
        val client = XbvrClient(server.url("/xbvr/").toString(), "", "")
        val choices = client.catalogFilterChoices()
        val criteria = CatalogLocation().withQuery("Moon + Rivers").withSort(CatalogSort.TITLE)
            .withFilters(CatalogFilters(
                availability = CatalogAvailability.MISSING, watched = false, inProgress = false, watchLater = true,
                studios = choices.studios.toSet(), tags = choices.tags.toSet(),
            ))
        fun page(location: CatalogLocation): CatalogPage = client.catalog(
            offset = location.offset, limit = 1, query = location.query, sort = location.criteria.sort,
            filters = location.criteria.filters,
        )

        val firstLocation = criteria.copy(page = page(criteria))
        val next = firstLocation.nextPage()!!
        val secondLocation = next.copy(page = page(next), focusedSceneId = 84, scrollY = 92)
        val returned = secondLocation.open(CatalogDestination.HIDDEN).open(CatalogDestination.SCENES)
        assertEquals(secondLocation, returned)
        val afterBookmark = returned.reconcileWatchLater(84, false)
        assertEquals(1, afterBookmark.offset)
        assertNull(afterBookmark.page)
        val cleared = returned.withFilters(CatalogFilters())
        assertEquals(12L, page(cleared).scenes.single().id)

        assertEquals("/xbvr/heresphere/quest/catalog/filters", server.takeRequest().path)
        for (offset in listOf("0", "1")) {
            val url = server.takeRequest().requestUrl!!
            assertEquals(offset, url.queryParameter("offset"))
            assertEquals("Moon + Rivers", url.queryParameter("q"))
            assertEquals("title", url.queryParameter("sort"))
            assertEquals("missing", url.queryParameter("availability"))
            assertEquals("false", url.queryParameter("watched"))
            assertEquals("false", url.queryParameter("inProgress"))
            assertEquals("true", url.queryParameter("watchLater"))
            assertEquals(listOf("A & B", "Café"), url.queryParameterValues("studio"))
            assertEquals(listOf("Tag + One", "Two"), url.queryParameterValues("tag"))
        }
        val url = server.takeRequest().requestUrl!!
        assertEquals(setOf("offset", "limit", "q", "sort"), url.queryParameterNames)
        assertEquals("0", url.queryParameter("offset"))
        assertEquals("Moon + Rivers", url.queryParameter("q"))
        assertEquals("title", url.queryParameter("sort"))
    }
}
