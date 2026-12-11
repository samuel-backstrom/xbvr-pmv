package org.xbvr.quest

internal class PlaybackBookmark(val startPositionMs: Long?, private val persist: (Long?) -> Unit) {
    private var ready = false
    private var savedPositionMs = startPositionMs

    fun onReady() {
        ready = true
    }

    fun record(positionMs: Long) {
        if (ready && positionMs >= 0 && positionMs != savedPositionMs) {
            persist(positionMs)
            savedPositionMs = positionMs
        }
    }

    fun onEnded() {
        ready = false
        if (savedPositionMs != null) {
            persist(null)
            savedPositionMs = null
        }
    }
}
