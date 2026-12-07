import { RowsPreview } from '../components/LoadingPreview'
import { useCallback, useEffect, useState } from 'react'
import { Clock3, History, Loader2, Trash2 } from 'lucide-react'
import { formatDistanceToNow, isValid, parseISO } from 'date-fns'
import { deleteWatchHistoryEntry, getScene, getWatchHistory, imageUrl, type WatchHistoryEntry } from '../api/client'
import { useAppStore } from '../store'

const PAGE_SIZE = 50

export default function WatchHistory() {
  const openSceneDetail = useAppStore((s) => s.openSceneDetail)
  const [entries, setEntries] = useState<WatchHistoryEntry[]>([])
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)
  const [removing, setRemoving] = useState<number | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const response = await getWatchHistory(PAGE_SIZE)
      setEntries(response.entries)
      setTotal(response.total)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { void load() }, [load])

  async function loadMore() {
    setLoadingMore(true)
    try {
      const response = await getWatchHistory(PAGE_SIZE, entries.length)
      setEntries((current) => [...current, ...response.entries])
      setTotal(response.total)
    } finally {
      setLoadingMore(false)
    }
  }

  async function openEntry(entry: WatchHistoryEntry) {
    try {
      openSceneDetail(await getScene(entry.scene_id))
    } catch {
      // The history entry remains available even when the scene has been removed.
    }
  }

  async function removeEntry(event: React.MouseEvent<HTMLButtonElement>, entry: WatchHistoryEntry) {
    event.stopPropagation()
    setRemoving(entry.id)
    try {
      await deleteWatchHistoryEntry(entry.id)
      setEntries((current) => current.filter((item) => item.id !== entry.id))
      setTotal((current) => Math.max(0, current - 1))
    } finally {
      setRemoving(null)
    }
  }

  return (
    <div className="max-w-6xl mx-auto space-y-5">
      <div className="flex items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-surface-100">Watch History</h1>
          <p className="mt-1 text-sm text-surface-500">Recently opened scenes from HereSphere and recorded playback.</p>
        </div>
        <span className="text-sm text-surface-500">{total} scenes</span>
      </div>

      {loading ? (
        <RowsPreview label="Loading watch history" />
      ) : entries.length === 0 ? (
        <div className="border border-surface-700/50 bg-surface-900/30 py-20 text-center text-surface-500">
          <History className="mx-auto mb-3 w-8 h-8" />
          <p className="text-sm">No watch history yet.</p>
        </div>
      ) : (
        <div className="border border-surface-700/50 bg-surface-900/30 divide-y divide-surface-700/40">
          {entries.map((entry) => {
            const parsedDate = entry.opened_at ? parseISO(entry.opened_at) : null
            const openedAt = parsedDate && isValid(parsedDate) && parsedDate.getFullYear() > 1 ? parsedDate : null
            return (
              <div
                key={entry.scene_id}
                role="button"
                tabIndex={0}
                onClick={() => void openEntry(entry)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault()
                    void openEntry(entry)
                  }
                }}
                className="group flex w-full items-center gap-4 px-4 py-3 text-left hover:bg-surface-700/30 transition-colors"
              >
                <img
                  src={imageUrl(entry.cover_url)}
                  alt=""
                  className="h-14 w-24 flex-none object-cover bg-surface-800"
                  onError={(event) => { (event.target as HTMLImageElement).src = '/ui/images/blank.png' }}
                />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-medium text-surface-100 group-hover:text-white">{entry.title}</div>
                  <div className="mt-1 text-xs text-accent-hover">{entry.site || entry.studio || 'Unknown studio'}</div>
                </div>
                <div className="hidden sm:flex min-w-40 items-center gap-1.5 text-xs text-surface-500">
                  <Clock3 className="w-3.5 h-3.5" />
                  {openedAt ? formatDistanceToNow(openedAt, { addSuffix: true }) : 'Unknown time'}
                </div>
                {entry.id > 0 && <button
                  type="button"
                  onClick={(event) => void removeEntry(event, entry)}
                  disabled={removing === entry.id}
                  title="Remove this scene from history"
                  className="flex h-8 w-8 flex-none items-center justify-center text-surface-500 hover:text-cyber-red disabled:opacity-50"
                >
                  {removing === entry.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
                </button>}
              </div>
            )
          })}
          {entries.length < total && (
            <div className="flex justify-center px-4 py-3">
              <button
                type="button"
                onClick={() => void loadMore()}
                disabled={loadingMore}
                className="btn-ghost text-sm disabled:opacity-50"
              >
                {loadingMore ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Load more'}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
