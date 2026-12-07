package org.xbvr.quest

import org.json.JSONArray
import org.json.JSONObject
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URI

internal data class Collection(val name: String, val entries: List<URI>)

internal enum class VideoFormat(val label: String) {
    FLAT("Flat"), VR180_MONO("VR180 mono"), VR180_SBS("VR180 side by side"),
    VR360_MONO("VR360 mono"), VR360_TB("VR360 top and bottom"),
    UNKNOWN("Choose projection"), UNSUPPORTED("Unsupported projection")
}

internal data class Stream(val url: URI, val name: String)

internal data class Scene(
    val title: String,
    val thumbnail: URI?,
    val durationMs: Long,
    val format: VideoFormat,
    val streams: List<Stream>,
)

internal class XbvrClient(server: String, private val username: String, private val password: String) {
    val endpoint: URI = normalizeEndpoint(server)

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
        val streams = data.optJSONArray("media").objects().flatMap { media ->
            media.optJSONArray("sources").objects().mapNotNull { source ->
                val url = resolve(entry, source.optString("url")) ?: return@mapNotNull null
                Stream(url, media.optString("name").ifBlank { "Video" })
            }
        }.distinctBy { it.url }.toList()
        return Scene(
            title,
            resolve(entry, data.optString("thumbnailImage")),
            data.optLong("duration"),
            videoFormat(data.optString("projection"), data.optString("stereo")),
            streams,
        )
    }

    private fun isApiEntry(uri: URI): Boolean {
        val remainder = uri.rawPath.removePrefix(endpoint.rawPath)
        return uri.scheme == endpoint.scheme && uri.host.equals(endpoint.host, ignoreCase = true) &&
            effectivePort(uri) == effectivePort(endpoint) && uri.rawUserInfo == null &&
            uri.rawPath.startsWith(endpoint.rawPath) && ENTRY_PATTERN.matches(remainder)
    }

    private fun request(uri: URI, playback: Boolean? = null): JSONObject {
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
            connection.doOutput = true
            connection.outputStream.use { it.write(payload.toString().toByteArray(Charsets.UTF_8)) }
            val status = connection.responseCode
            if (status !in 200..299) throw IOException("XBVR returned HTTP $status.")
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
