package org.xbvr.quest

import org.json.JSONArray
import org.json.JSONObject
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URI
import java.net.URLEncoder

internal data class Collection(val name: String, val entries: List<URI>)

internal data class CatalogScene(
    val id: Long,
    val title: String,
    val thumbnail: URI?,
    val durationMs: Long,
    val studio: String = "",
    val dateReleased: String = "",
    val localVideoAvailable: Boolean = false,
    val watched: Boolean = false,
    val inProgress: Boolean = false,
    val hidden: Boolean = false,
    val watchLater: Boolean? = null,
)
internal data class CatalogPage(val scenes: List<CatalogScene>, val nextOffset: Int?)
internal data class WatchLaterUpdate(val saved: Boolean?, val failure: Throwable?)
internal class XbvrHttpException(val status: Int) : IOException("XBVR returned HTTP $status.")

internal enum class VideoFormat(val label: String) {
    FLAT("Flat"), VR180_MONO("VR180 mono"), VR180_SBS("VR180 side by side"),
    VR360_MONO("VR360 mono"), VR360_TB("VR360 top and bottom"),
    UNKNOWN("Choose projection"), UNSUPPORTED("Unsupported projection")
}

internal data class Stream(val url: URI, val name: String, val format: VideoFormat, val version: String? = null)

internal data class Scene(
    val title: String,
    val thumbnail: URI?,
    val durationMs: Long,
    val format: VideoFormat,
    val streams: List<Stream>,
    val description: String = "",
    val studio: String = "",
    val performers: List<String> = emptyList(),
    val dateReleased: String = "",
    val watchLater: Boolean? = null,
)

internal class XbvrClient(server: String, private val username: String, private val password: String) {
    val endpoint: URI = normalizeEndpoint(server)
    private val serverRoot = endpoint.resolve("../")
    private val bookmarkServer = URI(
        endpoint.scheme, null, endpoint.host.lowercase(), effectivePort(endpoint),
        endpoint.path, null, null,
    ).normalize().toASCIIString()

    fun bookmarkKey(stream: Stream): String? =
        stream.version?.let { "$bookmarkServer|$it" }

    fun catalog(
        offset: Int = 0,
        limit: Int = 6,
        hidden: Boolean = false,
        query: String = "",
        view: String? = null,
        sort: CatalogSort = CatalogSort.RELEASE,
        filters: CatalogFilters = CatalogFilters(),
    ): CatalogPage {
        require(offset >= 0 && limit in 1..100)
        val parameters = buildString {
            append("offset=$offset&limit=$limit")
            if (hidden) append("&hidden=true")
            if (query.isNotBlank()) append("&q=${URLEncoder.encode(query, Charsets.UTF_8.name())}")
            if (view != null) append("&view=${URLEncoder.encode(view, Charsets.UTF_8.name())}")
            sort.parameter?.let { append("&sort=$it") }
            filters.availability?.let { append("&availability=${it.parameter}") }
            filters.watched?.let { append("&watched=$it") }
            filters.inProgress?.let { append("&inProgress=$it") }
            filters.watchLater?.let { append("&watchLater=$it") }
            filters.studios.forEach { append("&studio=${URLEncoder.encode(it, Charsets.UTF_8.name())}") }
            filters.tags.forEach { append("&tag=${URLEncoder.encode(it, Charsets.UTF_8.name())}") }
        }
        val data = request(endpoint.resolve("quest/catalog?$parameters"))
        val scenes = data.getJSONArray("scenes").objects().map { scene ->
            CatalogScene(
                id = scene.getLong("id"),
                title = scene.optString("title").ifBlank { "Untitled scene" },
                thumbnail = resolveLibraryAsset(scene.optString("thumbnailImage")),
                durationMs = scene.optLong("duration"),
                studio = scene.optString("studio"),
                dateReleased = scene.optString("dateReleased"),
                localVideoAvailable = scene.optBoolean("localVideoAvailable"),
                watched = scene.optBoolean("watched"),
                inProgress = scene.optBoolean("inProgress"),
                hidden = scene.optBoolean("hidden"),
                watchLater = if (scene.isNull("watchLater")) null else scene.getBoolean("watchLater"),
            )
        }.toList()
        val nextOffset = if (data.isNull("nextOffset")) null else data.getInt("nextOffset")
        if (nextOffset != null && nextOffset <= offset) throw IOException("XBVR returned an invalid catalog page.")
        return CatalogPage(scenes, nextOffset)
    }

    fun catalogFilterChoices(): CatalogFilterChoices {
        val data = request(endpoint.resolve("quest/catalog/filters"))
        fun names(key: String): List<String> {
            val values = data.getJSONArray(key)
            return List(values.length()) { values.getString(it) }
        }
        return CatalogFilterChoices(names("studios"), names("tags"))
    }

    fun scene(id: Long): Scene {
        require(id > 0) { "Invalid XBVR scene ID." }
        val data = request(endpoint.resolve("quest/scenes/$id"))
        val streams = data.getJSONArray("media").objects().flatMap { media ->
            media.optJSONArray("sources").objects().mapNotNull { source ->
                val url = resolveLibraryAsset(source.optString("url")) ?: return@mapNotNull null
                if (!DMS_FILE_PATH.matches(serverRoot.relativize(url).rawPath)) return@mapNotNull null
                Stream(
                    url, media.optString("name").ifBlank { "Video" },
                    localVideoFormat(source.optString("videoProjection")),
                    source.optString("version").ifBlank { null },
                )
            }
        }.distinctBy { it.url }.toList()
        val performers = data.optJSONArray("performers") ?: JSONArray()
        return Scene(
            title = data.optString("title").ifBlank { "Untitled scene" },
            thumbnail = resolveLibraryAsset(data.optString("thumbnailImage")),
            durationMs = data.optLong("duration"),
            format = streams.firstOrNull()?.format ?: VideoFormat.UNKNOWN,
            streams = streams,
            description = data.optString("description"),
            studio = data.optString("studio"),
            performers = List(performers.length()) { performers.getString(it) },
            dateReleased = data.optString("dateReleased"),
            watchLater = if (data.isNull("watchLater")) null else data.getBoolean("watchLater"),
        )
    }

    fun updateWatchLater(id: Long, saved: Boolean): WatchLaterUpdate {
        require(id > 0) { "Invalid XBVR scene ID." }
        val write = runCatching {
            request(endpoint.resolve("quest/scenes/$id/watch-later"), watchLater = saved).getBoolean("watchLater")
        }
        return write.fold(
            onSuccess = { WatchLaterUpdate(it, null) },
            onFailure = { error ->
                // The server can commit the write before the response fails.
                val confirmed = runCatching { scene(id).watchLater }.getOrNull()
                WatchLaterUpdate(confirmed, error)
            },
        )
    }

    private fun resolveLibraryAsset(url: String): URI? {
        // The Quest route returns paths relative to XBVR's root. Keep the configured proxy prefix.
        val path = if (url.startsWith('/') && !url.startsWith("//")) url.drop(1) else url
        return resolve(serverRoot, path)?.takeIf { uri ->
            sameOrigin(uri) && uri.rawFragment == null && !serverRoot.relativize(uri).isAbsolute
        }
    }

    fun library(): List<Collection> {
        val data = request(endpoint)
        return data.optJSONArray("library").objects().map { group ->
            val list = group.optJSONArray("list")
            val entries = (0 until (list?.length() ?: 0)).mapNotNull { index ->
                resolve(endpoint, list!!.optString(index))?.takeIf(::isApiEntry)
            }.distinct()
            Collection(group.optString("name", "Library"), entries)
        }.filter { it.entries.isNotEmpty() }.toList()
    }

    fun scene(entry: URI, playback: Boolean = false): Scene {
        require(isApiEntry(entry)) { "Invalid XBVR scene link." }
        val data = request(entry, playback)
        val title = data.optString("title").ifBlank { "Untitled video" }
        val format = videoFormat(data.optString("projection"), data.optString("stereo"))
        val streams = data.optJSONArray("media").objects().flatMap { media ->
            media.optJSONArray("sources").objects().mapNotNull { source ->
                val url = resolve(entry, source.optString("url"))?.takeIf(::sameOrigin) ?: return@mapNotNull null
                Stream(url, media.optString("name").ifBlank { "Video" }, format)
            }
        }.distinctBy { it.url }.toList()
        return Scene(
            title,
            resolve(entry, data.optString("thumbnailImage")),
            data.optLong("duration"),
            format,
            streams,
            description = data.optString("description"),
            dateReleased = data.optString("dateReleased"),
        )
    }

    private fun isApiEntry(uri: URI): Boolean {
        val remainder = uri.rawPath.removePrefix(endpoint.rawPath)
        return sameOrigin(uri) && uri.rawPath.startsWith(endpoint.rawPath) && ENTRY_PATTERN.matches(remainder)
    }

    private fun sameOrigin(uri: URI): Boolean =
        uri.scheme == endpoint.scheme && uri.host.equals(endpoint.host, ignoreCase = true) &&
            effectivePort(uri) == effectivePort(endpoint) && uri.rawUserInfo == null

    private fun request(uri: URI, playback: Boolean? = null, watchLater: Boolean? = null): JSONObject {
        val connection = uri.toURL().openConnection() as HttpURLConnection
        try {
            connection.connectTimeout = 7_000
            connection.readTimeout = 12_000
            // XBVR credentials are sent only to the configured XBVR origin.
            connection.instanceFollowRedirects = false
            connection.setRequestProperty("Accept", "application/json")
            connection.requestMethod = "POST"
            connection.setRequestProperty("Content-Type", "application/json; charset=utf-8")
            val payload = JSONObject()
            if (username.isNotBlank()) payload.put("username", username).put("password", password)
            if (playback != null) payload.put("needsMediaSource", playback)
            if (watchLater != null) payload.put("watchLater", watchLater)
            connection.doOutput = true
            connection.outputStream.use { it.write(payload.toString().toByteArray(Charsets.UTF_8)) }
            val status = connection.responseCode
            if (status !in 200..299) throw XbvrHttpException(status)
            val body = connection.inputStream.bufferedReader(Charsets.UTF_8).use { it.readText() }
            if (body.isBlank()) throw IOException("XBVR returned an empty response. Check that DeoVR/HereSphere is enabled.")
            val data = JSONObject(body)
            when (data.optInt("access", 0)) {
                1 -> return data
                -1 -> throw IOException("XBVR rejected the username or password.")
                else -> throw IOException("Enter your XBVR player username and password.")
            }
        } finally {
            connection.disconnect()
        }
    }

    companion object {
        private val ENTRY_PATTERN = Regex("(?:file/)?[0-9]+/?")
        private val DMS_FILE_PATH = Regex("api/dms/file/[1-9][0-9]*")

        fun normalizeEndpoint(server: String): URI {
            val address = server.trim()
            val value = if (address.contains("://")) address else "http://$address"
            val uri = runCatching { URI(value) }.getOrNull()
            require(uri?.host != null && uri.scheme in listOf("http", "https") &&
                uri.rawUserInfo == null && uri.rawQuery == null && uri.rawFragment == null) {
                "Enter an XBVR address such as http://192.168.1.20:9999."
            }
            val path = uri.path.trimEnd('/')
            val endpoint = if (path.endsWith("/heresphere")) path else "$path/heresphere"
            return URI(uri.scheme, null, uri.host, uri.port, "$endpoint/", null, null)
        }

        private fun effectivePort(uri: URI): Int = when {
            uri.port != -1 -> uri.port
            uri.scheme == "https" -> 443
            else -> 80
        }

        private fun resolve(base: URI, url: String): URI? {
            if (url.isBlank()) return null
            return runCatching { base.resolve(url) }.getOrNull()?.takeIf {
                it.scheme in listOf("http", "https") && it.host != null && it.rawUserInfo == null
            }
        }

        private fun JSONArray?.objects(): Sequence<JSONObject> = sequence {
            for (index in 0 until (this@objects?.length() ?: 0)) {
                this@objects?.optJSONObject(index)?.let { yield(it) }
            }
        }

        private fun localVideoFormat(projection: String): VideoFormat = when (projection) {
            "flat" -> VideoFormat.FLAT
            "180_mono" -> VideoFormat.VR180_MONO
            "180_sbs" -> VideoFormat.VR180_SBS
            "360_mono" -> VideoFormat.VR360_MONO
            "360_tb" -> VideoFormat.VR360_TB
            "" -> VideoFormat.UNKNOWN
            else -> VideoFormat.UNSUPPORTED
        }

        private fun videoFormat(projection: String, stereo: String): VideoFormat = when (projection.lowercase()) {
            "perspective" -> if (stereo.equals("mono", true)) VideoFormat.FLAT else VideoFormat.UNSUPPORTED
            "equirectangular" -> when (stereo.lowercase()) {
                "sbs" -> VideoFormat.VR180_SBS
                "mono" -> VideoFormat.VR180_MONO
                else -> VideoFormat.UNSUPPORTED
            }
            "equirectangular360" -> when (stereo.lowercase()) {
                "tb" -> VideoFormat.VR360_TB
                "mono" -> VideoFormat.VR360_MONO
                else -> VideoFormat.UNSUPPORTED
            }
            "" -> VideoFormat.UNKNOWN
            else -> VideoFormat.UNSUPPORTED
        }
    }
}
