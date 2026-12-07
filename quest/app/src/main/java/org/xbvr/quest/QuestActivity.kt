package org.xbvr.quest

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.os.Bundle
import android.util.LruCache
import android.view.Surface
import android.widget.FrameLayout
import androidx.media3.common.MediaItem
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.exoplayer.ExoPlayer
import com.meta.spatial.core.Entity
import com.meta.spatial.core.Pose
import com.meta.spatial.core.Quaternion
import com.meta.spatial.core.SpatialFeature
import com.meta.spatial.core.Vector3
import com.meta.spatial.runtime.ReferenceSpace
import com.meta.spatial.runtime.SessionState
import com.meta.spatial.runtime.StereoMode
import com.meta.spatial.toolkit.AppSystemActivity
import com.meta.spatial.toolkit.DpDisplayOptions
import com.meta.spatial.toolkit.Equirect180ShapeOptions
import com.meta.spatial.toolkit.Equirect360ShapeOptions
import com.meta.spatial.toolkit.LayoutXMLPanelRegistration
import com.meta.spatial.toolkit.MediaPanelRenderOptions
import com.meta.spatial.toolkit.MediaPanelSettings
import com.meta.spatial.toolkit.Panel
import com.meta.spatial.toolkit.PanelRegistration
import com.meta.spatial.toolkit.PixelDisplayOptions
import com.meta.spatial.toolkit.QuadShapeOptions
import com.meta.spatial.toolkit.Transform
import com.meta.spatial.toolkit.UIPanelSettings
import com.meta.spatial.toolkit.VideoSurfacePanelRegistration
import com.meta.spatial.toolkit.Visible
import com.meta.spatial.vr.VRFeature
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.ByteArrayOutputStream
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URI
import kotlin.math.atan2

class QuestActivity : AppSystemActivity() {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main)
    // XBVR's HereSphere handlers share a POST body buffer, so keep our metadata requests serial.
    private val apiDispatcher = Dispatchers.IO.limitedParallelism(1)
    private val thumbnails = object : LruCache<URI, Bitmap>(12 * 1024 * 1024) {
        override fun sizeOf(key: URI, value: Bitmap) = value.allocationByteCount
    }
    private val preferences by lazy { getSharedPreferences("xbvr_connection", MODE_PRIVATE) }
    private var libraryEntity: Entity? = null
    private var controlsEntity: Entity? = null
    private var videoEntity: Entity? = null
    private var libraryPanel: LibraryPanel? = null
    private var controlsPanel: ControlsPanel? = null
    private var client: XbvrClient? = null
    private var collections = emptyList<Collection>()
    private var collectionIndex = 0
    private var pageIndex = 0
    private var browseJob: Job? = null
    private var playbackClock: Job? = null
    private var player: ExoPlayer? = null
    private var activePlayback: Playback? = null
    private var playbackError: String? = null
    private var resumeAfterFocus = false

    private data class Playback(val title: String, val stream: Stream, val format: VideoFormat)

    override fun registerFeatures(): List<SpatialFeature> = listOf(VRFeature(this)) + developmentFeatures()

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.addFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
    }

    override fun onSceneReady() {
        super.onSceneReady()
        scene.setReferenceSpace(ReferenceSpace.LOCAL)
        val forward = viewerForward()
        libraryEntity = Entity.create(Panel(R.id.library_panel), Transform(forward.offset(0f, 1.65f)))
        controlsEntity = Entity.create(
            Panel(R.id.controls_panel), Transform(forward.offset(-0.49f, 1.35f)), Visible(false),
        )
    }

    override fun registerPanels(): List<PanelRegistration> = listOf(
        uiPanel(R.id.library_panel, 1000f, 620f, 1.68f, 1.04f) { root ->
            libraryPanel = LibraryPanel(root)
            if (client == null) showConnection() else renderCatalog()
        },
        uiPanel(R.id.controls_panel, 580f, 127f, 1.10f, 0.24f) { root ->
            controlsPanel = ControlsPanel(root, ::backToLibrary, ::togglePlayback, ::recenter, ::seekTo)
            updateControls()
        },
        mediaPanel(R.id.video_flat, VideoFormat.FLAT, StereoMode.None),
        mediaPanel(R.id.video_180_mono, VideoFormat.VR180_MONO, StereoMode.None),
        mediaPanel(R.id.video_180_sbs, VideoFormat.VR180_SBS, StereoMode.LeftRight),
        mediaPanel(R.id.video_360_mono, VideoFormat.VR360_MONO, StereoMode.None),
        mediaPanel(R.id.video_360_tb, VideoFormat.VR360_TB, StereoMode.UpDown),
    )

    private fun uiPanel(id: Int, dpWidth: Float, dpHeight: Float, width: Float, height: Float,
                        setup: (FrameLayout) -> Unit): PanelRegistration = LayoutXMLPanelRegistration(
        id,
        layoutIdCreator = { R.layout.panel },
        settingsCreator = {
            UIPanelSettings(QuadShapeOptions(width = width, height = height), DpDisplayOptions(dpWidth, dpHeight))
        },
        panelSetupWithRootView = { root, _, _ -> setup(root as FrameLayout) },
    )

    private fun mediaPanel(id: Int, format: VideoFormat, stereo: StereoMode): PanelRegistration =
        VideoSurfacePanelRegistration(
            id,
            surfaceConsumer = { entity, surface ->
                // Post until after Entity.create has returned and assigned videoEntity.
                scope.launch { if (entity == videoEntity) attachSurface(surface) }
            },
            settingsCreator = {
                val shape = when (format) {
                    VideoFormat.FLAT -> QuadShapeOptions(width = 3.2f, height = 1.8f)
                    VideoFormat.VR180_MONO, VideoFormat.VR180_SBS -> Equirect180ShapeOptions(radius = 50f)
                    else -> Equirect360ShapeOptions(radius = 50f)
                }
                MediaPanelSettings(
                    shape = shape,
                    display = PixelDisplayOptions(width = 1920, height = 1080),
                    rendering = MediaPanelRenderOptions(stereoMode = stereo, zIndex = -1),
                )
            },
        )

    private fun showConnection() {
        browseJob?.cancel()
        libraryPanel?.connectionForm(
            savedAddress = preferences.getString("address", "").orEmpty(),
            connected = client != null,
            back = ::renderCatalog,
            connect = ::connect,
        )
    }

    private fun connect(address: String, username: String, password: String) {
        browseJob?.cancel()
        val next = try {
            XbvrClient(address, username.trim(), password)
        } catch (error: IllegalArgumentException) {
            libraryPanel?.message(error.message.orEmpty(), error = true)
            return
        }
        fetchCollections(next)
    }

    private fun fetchCollections(next: XbvrClient) {
        browseJob?.cancel()
        libraryPanel?.message("Connecting to XBVR…")
        browseJob = scope.launch {
            val result = apiRequest { next.library() } ?: return@launch
            preferences.edit().putString("address", next.endpoint.toString()).apply()
            client = next
            collections = result
            collectionIndex = 0
            pageIndex = 0
            renderCatalog()
        }
    }

    private fun renderCatalog() {
        browseJob?.cancel()
        val api = client ?: return
        val panel = libraryPanel ?: return
        val entries = collections.getOrNull(collectionIndex)?.entries.orEmpty()
        panel.catalog(
            collections, collectionIndex, pageIndex, (entries.size + PAGE_SIZE - 1) / PAGE_SIZE,
            settings = ::showConnection,
            refresh = { fetchCollections(api) },
            select = { collectionIndex = it; pageIndex = 0; renderCatalog() },
            changePage = { pageIndex = it; renderCatalog() },
        )
        val page = entries.drop(pageIndex * PAGE_SIZE).take(PAGE_SIZE)
        if (page.isEmpty()) return
        panel.message("Loading videos…")
        browseJob = scope.launch {
            for ((index, entry) in page.withIndex()) {
                val metadata = fetch { api.scene(entry) }
                if (metadata.isFailure) {
                    panel.unavailableCard(index)
                    continue
                }
                val item = metadata.getOrThrow()
                val image = panel.card(index, item) { open(entry) }
                val thumbnail = item.thumbnail ?: continue
                launch(Dispatchers.IO) {
                    val bitmap = thumbnails.get(thumbnail) ?: loadThumbnail(thumbnail)?.also {
                        thumbnails.put(thumbnail, it)
                    }
                    if (bitmap != null) withContext(Dispatchers.Main) { image?.setImageBitmap(bitmap) }
                }
            }
            panel.message("${entries.size} ${if (entries.size == 1) "video" else "videos"}")
        }
    }

    private fun open(entry: URI) {
        browseJob?.cancel()
        val api = client ?: return
        libraryPanel?.message("Loading video…")
        browseJob = scope.launch {
            val item = apiRequest { api.scene(entry, playback = true) } ?: return@launch
            libraryPanel?.details(item, back = ::renderCatalog) { stream, format ->
                beginPlayback(Playback(item.title, stream, format))
            }
        }
    }

    private suspend fun <T> fetch(request: () -> T): Result<T> = try {
        Result.success(withContext(apiDispatcher) { request() })
    } catch (error: CancellationException) {
        throw error
    } catch (error: Exception) {
        Result.failure(error)
    }

    private suspend fun <T> apiRequest(request: () -> T): T? = fetch(request).getOrElse { error ->
        val text = when (error) {
            is java.net.ConnectException, is java.net.SocketTimeoutException, is java.net.UnknownHostException ->
                "Could not reach XBVR. Check the address and Wi-Fi connection."
            is IOException -> error.message ?: "Could not read the XBVR response."
            else -> "That address did not return an XBVR response."
        }
        libraryPanel?.message(text, error = true)
        null
    }

    private fun beginPlayback(playback: Playback) {
        val panelId = when (playback.format) {
            VideoFormat.FLAT -> R.id.video_flat
            VideoFormat.VR180_MONO -> R.id.video_180_mono
            VideoFormat.VR180_SBS -> R.id.video_180_sbs
            VideoFormat.VR360_MONO -> R.id.video_360_mono
            VideoFormat.VR360_TB -> R.id.video_360_tb
            else -> return
        }
        stopPlayback()
        activePlayback = playback
        libraryEntity?.setComponent(Visible(false))
        controlsEntity?.setComponent(Visible(true))
        val forward = viewerForward()
        videoEntity = Entity.create(Panel(panelId), Transform(videoPose(forward, playback.format)))
        controlsEntity?.setComponent(Transform(forward.offset(-0.49f, 1.35f)))
        updateControls()
        playbackClock = scope.launch {
            val surfaceDeadline = android.os.SystemClock.elapsedRealtime() + 10_000
            while (true) {
                delay(250)
                if (player == null && android.os.SystemClock.elapsedRealtime() >= surfaceDeadline) {
                    playbackError = "Video surface unavailable"
                }
                updateControls()
            }
        }
    }

    private fun attachSurface(surface: Surface) {
        val playback = activePlayback ?: return
        if (!surface.isValid) return
        player?.let {
            it.setVideoSurface(surface)
            return
        }
        playbackError = null
        player = ExoPlayer.Builder(this).build().apply {
            setVideoSurface(surface)
            addListener(object : Player.Listener {
                override fun onPlayerError(error: PlaybackException) {
                    playbackError = when (error.errorCode) {
                        PlaybackException.ERROR_CODE_DECODER_INIT_FAILED,
                        PlaybackException.ERROR_CODE_DECODING_FORMAT_UNSUPPORTED,
                        PlaybackException.ERROR_CODE_DECODING_FORMAT_EXCEEDS_CAPABILITIES -> "Video format exceeds headset support"
                        else -> "Playback failed (${error.errorCodeName})"
                    }
                    updateControls()
                }
            })
            setMediaItem(MediaItem.fromUri(playback.stream.url.toASCIIString()))
            prepare()
            playWhenReady = true
        }
    }

    private fun togglePlayback() {
        val active = player ?: return
        if (active.playWhenReady && active.playbackState != Player.STATE_ENDED) {
            active.pause()
        } else {
            if (active.playbackState == Player.STATE_ENDED) active.seekTo(0)
            active.play()
        }
        updateControls()
    }

    private fun seekTo(progress: Int) {
        val active = player ?: return
        if (active.isCurrentMediaItemSeekable && active.duration > 0) {
            active.seekTo(active.duration * progress / 1000)
        }
    }

    private fun updateControls() {
        val playback = activePlayback ?: return
        val active = player
        val state = active?.playbackState
        val status = playbackError ?: when (state) {
            null, Player.STATE_IDLE -> "Opening video…"
            Player.STATE_BUFFERING -> "Buffering…"
            else -> null
        }
        controlsPanel?.update(
            playback.title, active?.playWhenReady == true && state != Player.STATE_ENDED,
            active != null && playbackError == null, active?.isCurrentMediaItemSeekable == true,
            active?.currentPosition ?: 0, active?.duration ?: 0, status,
        )
    }

    private fun stopPlayback() {
        playbackClock?.cancel()
        player?.release()
        player = null
        videoEntity?.destroy()
        videoEntity = null
        activePlayback = null
        playbackError = null
        resumeAfterFocus = false
    }

    private fun backToLibrary() {
        stopPlayback()
        controlsEntity?.setComponent(Visible(false))
        libraryEntity?.setComponent(Transform(viewerForward().offset(0f, 1.65f)))
        libraryEntity?.setComponent(Visible(true))
        renderCatalog()
    }

    override fun onRecenter(isUserInitiated: Boolean) {
        super.onRecenter(isUserInitiated)
        if (activePlayback != null) {
            recenter()
        } else {
            libraryEntity?.setComponent(Transform(viewerForward().offset(0f, 1.65f)))
        }
    }

    private fun recenter() {
        val playback = activePlayback ?: return
        val forward = viewerForward()
        videoEntity?.setComponent(Transform(videoPose(forward, playback.format)))
        controlsEntity?.setComponent(Transform(forward.offset(-0.49f, 1.35f)))
    }

    private fun videoPose(forward: Pose, format: VideoFormat): Pose =
        if (format == VideoFormat.FLAT) forward.offset(0.10f, 2.6f) else forward

    private fun viewerForward(): Pose {
        val head = scene.getViewerPose()
        val forward = (head * Vector3(0f, 0f, 1f)) - head.t
        val yaw = Math.toDegrees(atan2(forward.x, forward.z).toDouble()).toFloat()
        return Pose(head.t, Quaternion(0f, yaw, 0f))
    }

    private fun Pose.offset(up: Float, forward: Float): Pose = Pose(this * Vector3(0f, up, forward), q)

    override fun onSessionStateChanged(state: SessionState) {
        super.onSessionStateChanged(state)
        when (state) {
            SessionState.VISIBLE -> {
                resumeAfterFocus = player?.playWhenReady == true
                player?.pause()
            }
            SessionState.FOCUSED -> {
                if (resumeAfterFocus) player?.play()
                resumeAfterFocus = false
            }
            else -> Unit
        }
    }

    override fun onPause() {
        player?.pause()
        super.onPause()
    }

    override fun onDestroy() {
        scope.cancel()
        stopPlayback()
        super.onDestroy()
    }

    private fun loadThumbnail(uri: URI): Bitmap? = runCatching {
        val connection = uri.toURL().openConnection() as HttpURLConnection
        try {
            connection.connectTimeout = 5_000
            connection.readTimeout = 7_000
            if (connection.responseCode !in 200..299) return null
            val bytes = connection.inputStream.use { input ->
                val output = ByteArrayOutputStream()
                val buffer = ByteArray(8192)
                while (true) {
                    val count = input.read(buffer)
                    if (count < 0) break
                    if (output.size() + count > 4 * 1024 * 1024) return null
                    output.write(buffer, 0, count)
                }
                output.toByteArray()
            }
            val sizes = BitmapFactory.Options().apply { inJustDecodeBounds = true }
            BitmapFactory.decodeByteArray(bytes, 0, bytes.size, sizes)
            var sample = 1
            while (maxOf(sizes.outWidth, sizes.outHeight) / sample > 768) sample *= 2
            BitmapFactory.decodeByteArray(bytes, 0, bytes.size, BitmapFactory.Options().apply { inSampleSize = sample })
        } finally {
            connection.disconnect()
        }
    }.getOrNull()

    private companion object {
        const val PAGE_SIZE = 6
    }
}
