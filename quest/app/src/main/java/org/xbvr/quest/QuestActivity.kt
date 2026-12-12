package org.xbvr.quest

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.os.Bundle
import android.util.LruCache
import android.view.Surface
import android.widget.FrameLayout
import android.widget.ImageView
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
    private val playbackPreferences by lazy { getSharedPreferences("xbvr_playback_bookmarks", MODE_PRIVATE) }
    private var libraryEntity: Entity? = null
    private var controlsEntity: Entity? = null
    private var videoEntity: Entity? = null
    private var libraryPanel: LibraryPanel? = null
    private var controlsPanel: ControlsPanel? = null
    private var client: XbvrClient? = null
    private var libraryView = LibraryView.CONNECTION
    private var catalog = CatalogLocation()
    private var searchDraft = ""
    private var legacyServer = false
    private var collections = emptyList<Collection>()
    private var collectionIndex = 0
    private var pageIndex = 0
    private var browseJob: Job? = null
    private var detailsView: Any? = null
    private val watchLaterPending = mutableSetOf<Long>()
    private val watchLaterRetries = mutableMapOf<Long, Boolean>()
    private val showingSceneCards: Boolean
        get() = libraryView == LibraryView.CATALOG && detailsView == null && !legacyServer
    private var playbackClock: Job? = null
    private var player: ExoPlayer? = null
    private var activePlayback: Playback? = null
    private var playbackError: String? = null
    private var resumeAfterFocus = false

    private enum class LibraryView { CONNECTION, CATALOG, FILTERS }

    private data class Playback(
        val title: String, val stream: Stream, val format: VideoFormat, val bookmark: PlaybackBookmark?,
    )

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
            when (libraryView) {
                LibraryView.CONNECTION -> showConnection()
                LibraryView.CATALOG -> returnToCatalog()
                LibraryView.FILTERS -> openCatalogFilters()
            }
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
        libraryView = LibraryView.CONNECTION
        detailsView = null
        libraryPanel?.connectionForm(
            savedAddress = preferences.getString("address", "").orEmpty(),
            connected = client != null,
            back = ::returnToCatalog,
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
        libraryPanel?.message("Connecting to XBVR…")
        browseJob = scope.launch {
            val result = fetch { next.catalog(limit = PAGE_SIZE) }
            val error = result.exceptionOrNull()
            if (error is XbvrHttpException && error.status == HttpURLConnection.HTTP_NOT_FOUND) {
                fetchCollections(next)
            } else if (error != null) {
                libraryPanel?.message(errorMessage(error), error = true)
            } else {
                rememberConnection(next)
                catalog = CatalogLocation(page = result.getOrThrow())
                searchDraft = ""
                legacyServer = false
                renderCatalog()
            }
        }
    }

    private fun rememberConnection(next: XbvrClient) {
        preferences.edit().putString("address", next.endpoint.toString()).apply()
        client = next
        watchLaterPending.clear()
        watchLaterRetries.clear()
    }

    private fun openCatalog(destination: CatalogDestination) {
        if (catalog.destination == destination) return
        rememberCatalogScroll()
        catalog = catalog.open(destination)
        renderCatalog()
    }

    private fun rememberCatalogScroll() {
        catalog = catalog.copy(scrollY = libraryPanel?.catalogScrollY ?: catalog.scrollY)
    }

    private fun submitSearch(query: String) {
        catalog = catalog.withQuery(query)
        searchDraft = catalog.query
        renderCatalog()
    }

    private fun selectCatalogSort(sort: CatalogSort) {
        if (catalog.criteria.sort == sort) return
        catalog = catalog.withSort(sort)
        renderCatalog()
    }

    private fun openCatalogFilters() {
        val api = client ?: return
        val panel = libraryPanel ?: return
        rememberCatalogScroll()
        browseJob?.cancel()
        libraryView = LibraryView.FILTERS
        panel.detailsState("Loading filter choices…", back = ::renderCatalog)
        browseJob = scope.launch {
            fetch { api.catalogFilterChoices() }.fold(
                onSuccess = { panel.editFilters(catalog.criteria.filters, it, ::renderCatalog, ::selectCatalogFilters) },
                onFailure = {
                    panel.detailsState(errorMessage(it), back = ::renderCatalog, retry = ::openCatalogFilters)
                },
            )
        }
    }

    private fun selectCatalogFilters(filters: CatalogFilters) {
        if (catalog.criteria.filters != filters) catalog = catalog.withFilters(filters)
        renderCatalog()
    }

    private fun renderCatalog() {
        browseJob?.cancel()
        detailsView = null
        libraryView = LibraryView.CATALOG
        val api = client ?: return
        showCatalogPage()
        val location = catalog
        if (location.page != null) return

        browseJob = scope.launch {
            val page = fetch {
                api.catalog(
                    offset = location.offset,
                    limit = PAGE_SIZE,
                    hidden = location.destination == CatalogDestination.HIDDEN,
                    query = location.query,
                    view = location.destination.view,
                    sort = location.criteria.sort,
                    filters = location.criteria.filters,
                )
            }
            page.fold(
                onSuccess = {
                    val previous = catalog.previousPage()
                    if (it.scenes.isEmpty() && previous != null && (location.destination.view != null || location.criteria.filters.active)) {
                        catalog = previous
                        renderCatalog()
                    } else {
                        catalog = catalog.copy(page = it)
                        showCatalogPage()
                    }
                },
                onFailure = { showCatalogPage(errorMessage(it)) },
            )
        }
    }

    private fun showCatalogPage(failure: String? = null) {
        val panel = libraryPanel ?: return
        val location = catalog
        val page = location.page
        val actions = buildList {
            if (location.destination == CatalogDestination.WATCH_LATER) {
                add(LibraryPanel.CatalogAction("Refresh") { refreshCatalog() })
            }
            add(LibraryPanel.CatalogAction("Server") {
                rememberCatalogScroll()
                showConnection()
            })
        }
        panel.catalogPage(
            destinations = CatalogDestination.entries.map { destination ->
                LibraryPanel.CatalogAction(destination.title, selected = location.destination == destination) {
                    openCatalog(destination)
                }
            },
            actions = actions,
            pageNumber = location.pageNumber,
            sceneCount = page?.scenes?.size ?: 0,
            scrollY = location.scrollY,
            previous = if (location.previousPage() != null) {
                { catalog.previousPage()?.let(::goToCatalogPage) }
            } else null,
            next = if (location.nextPage() != null) {
                { catalog.nextPage()?.let(::goToCatalogPage) }
            } else null,
            search = if (location.destination == CatalogDestination.SCENES) {
                LibraryPanel.SearchInput(searchDraft, { searchDraft = it }, ::submitSearch)
            } else null,
            sort = if (location.destination == CatalogDestination.SCENES) {
                LibraryPanel.SortInput(location.criteria.sort, ::selectCatalogSort)
            } else null,
            filters = if (location.destination == CatalogDestination.SCENES) {
                LibraryPanel.FilterInput(location.criteria.filters, ::openCatalogFilters) { selectCatalogFilters(CatalogFilters()) }
            } else null,
            cardSize = LibraryPanel.CardSizeInput(location.cardSize) { size -> catalog = catalog.copy(cardSize = size) },
        )
        when {
            failure != null -> panel.browseState(failure, retry = ::renderCatalog)
            page == null -> panel.browseState(if (location.query.isBlank()) "Loading scenes…" else "Searching XBVR…")
            page.scenes.isEmpty() -> panel.browseState(
                when {
                    location.criteria.filters.active -> "No scenes match your filters."
                    location.query.isNotBlank() -> "No scenes match your search."
                    else -> location.destination.emptyMessage
                },
            )
            else -> {
                val artwork = page.scenes.mapIndexed { index, scene ->
                    val watchLater = if (scene.watchLater != null) {
                        { toggleCardWatchLater(scene.id) }
                    } else null
                    panel.sceneCard(index, scene, watchLater) {
                        rememberCatalogScroll()
                        catalog = catalog.copy(focusedSceneId = scene.id)
                        openScene(scene.id)
                    } to scene.thumbnail
                }
                showCardWatchLaterStates(panel)
                location.focusedSceneId?.let(panel::focusScene)
                browseJob = scope.launch {
                    for ((image, thumbnail) in artwork) loadArtwork(image, thumbnail)
                }
            }
        }
    }

    private fun goToCatalogPage(location: CatalogLocation) {
        catalog = location
        renderCatalog()
    }

    private fun returnToCatalog() {
        when {
            legacyServer -> renderExportedCatalog()
            catalog.destination == CatalogDestination.WATCH_LATER -> refreshCatalog()
            else -> renderCatalog()
        }
    }

    private fun refreshCatalog() {
        catalog = catalog.copy(page = null)
        renderCatalog()
    }

    private fun fetchCollections(next: XbvrClient) {
        browseJob?.cancel()
        libraryPanel?.message("Connecting to XBVR…")
        browseJob = scope.launch {
            val result = fetch { next.library() }.getOrElse {
                libraryPanel?.message(errorMessage(it), error = true)
                return@launch
            }
            rememberConnection(next)
            legacyServer = true
            collections = result
            collectionIndex = 0
            pageIndex = 0
            renderExportedCatalog()
        }
    }

    private fun renderExportedCatalog() {
        browseJob?.cancel()
        detailsView = null
        libraryView = LibraryView.CATALOG
        val api = client ?: return
        val panel = libraryPanel ?: return
        val entries = collections.getOrNull(collectionIndex)?.entries.orEmpty()
        panel.catalog(
            collections, collectionIndex, pageIndex, (entries.size + PAGE_SIZE - 1) / PAGE_SIZE,
            settings = ::showConnection,
            refresh = { fetchCollections(api) },
            select = { collectionIndex = it; pageIndex = 0; renderExportedCatalog() },
            changePage = { pageIndex = it; renderExportedCatalog() },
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
                val subtitle = listOf(
                    item.format.label, item.durationMs.takeIf { it > 0 }?.let(::playbackTime).orEmpty(),
                ).filter(String::isNotBlank).joinToString("  ·  ")
                val artwork = panel.card(index, item.title, subtitle) { openDetails { api.scene(entry, playback = true) } }
                loadArtwork(artwork, item.thumbnail)
            }
            panel.message("${entries.size} ${if (entries.size == 1) "video" else "videos"}")
        }
    }

    private fun openScene(id: Long) {
        val api = client ?: return
        openDetails(id) { api.scene(id) }
    }

    private fun openDetails(id: Long? = null, request: () -> Scene) {
        browseJob?.cancel()
        val panel = libraryPanel ?: return
        detailsView = Any()
        panel.detailsState("Loading scene…", back = ::returnToCatalog)
        browseJob = scope.launch {
            val scene = fetch(request).getOrElse { error ->
                panel.detailsState(errorMessage(error), back = ::returnToCatalog, retry = { openDetails(id, request) })
                return@launch
            }
            showDetails(panel, scene, id)
        }
    }

    private fun CoroutineScope.showDetails(
        panel: LibraryPanel,
        scene: Scene,
        id: Long?,
        watchLaterError: Pair<String, () -> Unit>? = null,
    ) {
        val toggle = if (id != null && scene.watchLater != null) {
            { updateDetailsWatchLater(id, scene, !scene.watchLater) }
        } else null
        val artwork = panel.details(
            scene, back = ::returnToCatalog, watchLaterAction = toggle, watchLaterError = watchLaterError,
        ) { stream, format ->
            beginPlayback(Playback(scene.title, stream, format, loadBookmark(stream)))
        }
        loadArtwork(artwork, scene.thumbnail)
    }

    private fun toggleCardWatchLater(id: Long) {
        val saved = catalog.page?.scenes?.find { it.id == id }?.watchLater ?: return
        requestWatchLater(id, watchLaterRetries[id] ?: !saved)
    }

    private fun showCardWatchLaterStates(panel: LibraryPanel) {
        val cards = catalog.page?.scenes.orEmpty()
        for (card in cards) {
            panel.watchLaterState(card, card.id in watchLaterPending, card.id in watchLaterRetries)
        }
        val hasRetry = cards.any { it.id in watchLaterRetries }
        panel.message(if (hasRetry) "Could not update Watch Later. Select the bookmark to retry." else "", error = hasRetry)
    }

    private fun requestWatchLater(id: Long, saved: Boolean, complete: (WatchLaterUpdate) -> Unit = {}) {
        val api = client ?: return
        if (!watchLaterPending.add(id)) return
        watchLaterRetries.remove(id)
        if (showingSceneCards) libraryPanel?.let(::showCardWatchLaterStates)
        // The user can keep browsing while the update is confirmed.
        scope.launch {
            val result = fetch { api.updateWatchLater(id, saved) }.getOrElse { WatchLaterUpdate(null, it) }
            if (client !== api) return@launch
            watchLaterPending.remove(id)
            val confirmed = result.saved
            if (confirmed != saved) watchLaterRetries[id] = saved

            val previousPage = catalog.page
            catalog = catalog.reconcileWatchLater(id, confirmed)
            if (showingSceneCards) {
                if (confirmed != null && catalog.page == null) {
                    if (previousPage != null) rememberCatalogScroll()
                    renderCatalog()
                } else {
                    libraryPanel?.let(::showCardWatchLaterStates)
                }
            }
            complete(result)
        }
    }

    private fun updateDetailsWatchLater(id: Long, scene: Scene, saved: Boolean) {
        val panel = libraryPanel ?: return
        val details = detailsView ?: return
        if (id in watchLaterPending) return
        browseJob?.cancel()
        panel.detailsState("Updating Watch Later…", back = ::returnToCatalog)
        requestWatchLater(id, saved) { result ->
            if (detailsView !== details) return@requestWatchLater
            val confirmed = result.saved
            if (confirmed == null) {
                panel.detailsState(
                    "Could not confirm the Watch Later state.",
                    back = ::returnToCatalog,
                    retry = { updateDetailsWatchLater(id, scene, saved) },
                )
            } else {
                val updatedScene = scene.copy(watchLater = confirmed)
                val error = if (confirmed != saved) {
                    val message = listOfNotNull("Could not update Watch Later.", result.failure?.let(::errorMessage))
                        .joinToString(" ")
                    message to { updateDetailsWatchLater(id, updatedScene, saved) }
                } else null
                browseJob = scope.launch { showDetails(panel, updatedScene, id, watchLaterError = error) }
            }
        }
    }

    private fun CoroutineScope.loadArtwork(artwork: ImageView?, thumbnail: URI?) {
        if (artwork == null || thumbnail == null) return
        launch {
            val bitmap = withContext(Dispatchers.IO) {
                thumbnails.get(thumbnail) ?: loadThumbnail(thumbnail)?.also { thumbnails.put(thumbnail, it) }
            }
            bitmap?.let(artwork::setImageBitmap)
        }
    }

    private suspend fun <T> fetch(request: () -> T): Result<T> = try {
        Result.success(withContext(apiDispatcher) { request() })
    } catch (error: CancellationException) {
        throw error
    } catch (error: Exception) {
        Result.failure(error)
    }

    private fun errorMessage(error: Throwable): String = when (error) {
        is java.net.ConnectException, is java.net.SocketTimeoutException, is java.net.UnknownHostException ->
            "Could not reach XBVR. Check the address and Wi-Fi connection."
        is XbvrHttpException -> when (error.status) {
            HttpURLConnection.HTTP_UNAVAILABLE -> "Enable DeoVR/HereSphere in XBVR and try again."
            HttpURLConnection.HTTP_NOT_FOUND -> "XBVR could not find this item."
            else -> error.message.orEmpty()
        }
        is IOException -> error.message ?: "Could not read the XBVR response."
        else -> "That address did not return an XBVR response."
    }

    private fun loadBookmark(stream: Stream): PlaybackBookmark? {
        val key = client?.bookmarkKey(stream) ?: return null
        val position = playbackPreferences.getLong(key, -1).takeIf { it >= 0 }
        return PlaybackBookmark(position) { positionMs ->
            val editor = playbackPreferences.edit()
            if (positionMs == null) editor.remove(key) else editor.putLong(key, positionMs)
            editor.apply()
        }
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
        browseJob?.cancel()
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
                override fun onPlaybackStateChanged(playbackState: Int) {
                    when (playbackState) {
                        Player.STATE_READY -> playback.bookmark?.onReady()
                        Player.STATE_ENDED -> playback.bookmark?.onEnded()
                    }
                }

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
            val item = MediaItem.fromUri(playback.stream.url.toASCIIString())
            val startPosition = playback.bookmark?.startPositionMs
            if (startPosition == null) setMediaItem(item) else setMediaItem(item, startPosition)
            prepare()
            playWhenReady = true
        }
    }

    private fun togglePlayback() {
        val active = player ?: return
        if (active.playWhenReady && active.playbackState != Player.STATE_ENDED) {
            active.pause()
            savePlaybackPosition()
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
            savePlaybackPosition()
        }
    }

    private fun savePlaybackPosition() {
        val active = player ?: return
        if (active.playerError == null) activePlayback?.bookmark?.record(active.currentPosition)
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
        savePlaybackPosition()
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
        if (legacyServer) {
            returnToCatalog()
        } else {
            catalog = catalog.invalidateAfterPlayback()
            renderCatalog()
        }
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
                savePlaybackPosition()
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
        savePlaybackPosition()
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
