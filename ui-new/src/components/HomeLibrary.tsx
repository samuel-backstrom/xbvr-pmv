import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, Bookmark, CheckCircle2, Clock3, Film, Loader2, Play } from 'lucide-react'
import { getScene, getScenes, imageUrl, type Scene } from '../api/client'
import { useAppStore } from '../store'
import { previewLibrary } from '../lib/home-preview'

export type LibraryScene = Pick<Scene, 'id' | 'title' | 'site' | 'cover_url' | 'duration' | 'watch_progress_percent'>
export interface HomeLibraryData { resume: LibraryScene[]; completed: LibraryScene[]; queue: LibraryScene[]; queueTotal: number }
const panel = 'rounded-3xl border border-surface-700/70 bg-surface-900/70 p-6 sm:p-8'

function Cover({ scene }: { scene: LibraryScene }) {
  return scene.cover_url ? <img src={imageUrl(scene.cover_url, '300x')} alt="" className="h-full w-full object-cover" onError={event => { event.currentTarget.onerror = null; event.currentTarget.src = '/ui/images/blank.png' }} /> : <div className="flex h-full items-center justify-center bg-gradient-to-br from-accent/20 to-surface-800"><Film className="h-8 w-8 text-accent-hover/50" /></div>
}

export default function HomeLibrary({ preview }: { preview: boolean }) {
  const [data, setData] = useState<HomeLibraryData>(preview ? previewLibrary : { resume: [], completed: [], queue: [], queueTotal: 0 })
  const [loading, setLoading] = useState(!preview)
  const [failed, setFailed] = useState<string[]>([])
  const [opening, setOpening] = useState<number | null>(null)
  const [openError, setOpenError] = useState(false)
  const sceneListRevision = useAppStore(state => state.sceneListRevision)
  const openSceneDetail = useAppStore(state => state.openSceneDetail)
  useEffect(() => {
    if (preview) return
    let active = true, requesting = false
    const refresh = async () => {
      if (requesting || document.hidden) return
      requesting = true
      const results = await Promise.allSettled([
        getScenes({ is_in_progress: true, sort: 'last_opened', order: 'desc', limit: 4 }),
        getScenes({ is_watched: true, sort: 'last_opened', order: 'desc', limit: 4 }),
        getScenes({ watchlist: true, sort: 'queue', order: 'asc', limit: 6 }),
      ])
      if (active) {
        setData(current => ({
          resume: results[0].status === 'fulfilled' ? results[0].value.scenes || [] : current.resume,
          completed: results[1].status === 'fulfilled' ? results[1].value.scenes || [] : current.completed,
          queue: results[2].status === 'fulfilled' ? results[2].value.scenes || [] : current.queue,
          queueTotal: results[2].status === 'fulfilled' ? results[2].value.results : current.queueTotal,
        }))
        setFailed(results.flatMap((result, index) => result.status === 'rejected' ? [['resume', 'completed', 'queue'][index]] : []))
        setLoading(false)
      }
      requesting = false
    }
    void refresh()
    const onVisible = () => { if (!document.hidden) void refresh() }
    window.addEventListener('focus', onVisible)
    document.addEventListener('visibilitychange', onVisible)
    const timer = window.setInterval(onVisible, 60000)
    return () => { active = false; window.clearInterval(timer); window.removeEventListener('focus', onVisible); document.removeEventListener('visibilitychange', onVisible) }
  }, [preview, sceneListRevision])
  const open = async (scene: LibraryScene) => {
    if (preview || opening !== null) return
    setOpening(scene.id); setOpenError(false)
    try { openSceneDetail(await getScene(scene.id)) } catch { setOpenError(true) } finally { setOpening(null) }
  }
  const empty = (key: string, message: string) => <p role={failed.includes(key) ? 'status' : undefined} className="py-10 text-center text-sm text-surface-300">{loading ? 'Loading your library…' : failed.includes(key) ? 'Could not refresh this section. Please try again shortly.' : message}</p>
  return <div className="space-y-5">
    {openError && <p role="status" className="text-sm text-cyber-amber">Could not open this scene. Please try again.</p>}
    <div className="grid items-start gap-5 xl:grid-cols-3">
      <div className="space-y-5 xl:col-span-2">
      <section className={panel}>
        <div className="flex flex-wrap items-center justify-between gap-3"><div><p className="text-[10px] font-semibold uppercase tracking-[.2em] text-surface-300">Pick up where you left off</p><h2 className="mt-1 flex items-center gap-2 text-xl font-semibold tracking-tight text-surface-100"><Clock3 className="h-5 w-5 text-cyber-amber" />Resume watching</h2></div><Link to="/library" className="flex items-center gap-1 text-xs text-accent-hover">View all<ArrowRight className="h-3.5 w-3.5" /></Link></div>
        <p className="mt-2 text-xs text-surface-300">Recently viewed · still in progress</p>
        {data.resume.length ? <div className="mt-5 grid gap-4 sm:grid-cols-2 2xl:grid-cols-4">{data.resume.map(scene => <button type="button" key={scene.id} onClick={() => void open(scene)} disabled={preview || opening !== null} aria-label={`Open ${scene.title} to continue watching`} className="group overflow-hidden rounded-2xl border border-surface-700/70 bg-surface-800/40 text-left transition enabled:hover:border-accent/60 disabled:cursor-default">
          <div className="relative aspect-video"><Cover scene={scene} /><span className="absolute bottom-2 right-2 flex h-8 w-8 items-center justify-center rounded-full bg-surface-950/80 text-surface-100">{opening === scene.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-3.5 w-3.5" fill="currentColor" />}</span></div>
          <div className="p-3"><p className="truncate text-[10px] uppercase tracking-wider text-accent-hover">{scene.site}</p><h3 className="mt-1 truncate text-sm font-semibold text-surface-100" title={scene.title}>{scene.title}</h3>{scene.watch_progress_percent !== null && <><div role="progressbar" aria-label={`${scene.title} watched`} aria-valuenow={Math.max(0, Math.min(100, scene.watch_progress_percent))} aria-valuemin={0} aria-valuemax={100} className="mt-3 h-1.5 overflow-hidden rounded-full bg-surface-700"><div className="h-full rounded-full bg-cyber-amber" style={{ width: `${Math.max(0, Math.min(100, scene.watch_progress_percent))}%` }} /></div><p className="mt-2 text-[11px] text-surface-300">{scene.watch_progress_percent}% watched</p></>}</div>
        </button>)}</div> : empty('resume', 'Nothing in progress yet. Your unfinished scenes will appear here.')}
      </section>
    <section className={panel}>
      <div className="flex flex-wrap items-center justify-between gap-3"><div><p className="text-[10px] font-semibold uppercase tracking-[.2em] text-surface-300">Off the list</p><h2 className="mt-1 flex items-center gap-2 text-xl font-semibold tracking-tight text-surface-100"><CheckCircle2 className="h-5 w-5 text-cyber-teal" />Recently completed scenes</h2></div><Link to="/scenes?watched=1" className="flex items-center gap-1 text-xs text-accent-hover">All completed scenes<ArrowRight className="h-3.5 w-3.5" /></Link></div>
      <p className="mt-2 text-xs text-surface-300">Marked watched · ordered by latest viewing</p>
      {data.completed.length ? <div className="mt-5 grid gap-4 sm:grid-cols-2 2xl:grid-cols-4">{data.completed.map(scene => <button type="button" key={scene.id} onClick={() => void open(scene)} disabled={preview || opening !== null} className="overflow-hidden rounded-2xl border border-surface-700/70 bg-surface-800/40 text-left enabled:hover:border-cyber-teal/40 disabled:cursor-default"><div className="relative aspect-video"><Cover scene={scene} /><span className="absolute bottom-2 left-2 flex items-center gap-1 rounded-full bg-surface-950/85 px-2 py-1 text-[10px] text-cyber-teal"><CheckCircle2 className="h-3 w-3" />Completed</span></div><div className="p-3"><p className="truncate text-[10px] uppercase tracking-wider text-accent-hover">{scene.site}</p><h3 className="mt-1 truncate text-sm font-semibold text-surface-100" title={scene.title}>{scene.title}</h3></div></button>)}</div> : empty('completed', 'Your completed scenes will appear here.')}
    </section>
      </div>
      <section className={panel}>
        <div className="flex flex-wrap items-center justify-between gap-3"><div><p className="text-[10px] font-semibold uppercase tracking-[.2em] text-surface-300">Up next</p><h2 className="mt-1 flex items-center gap-2 text-xl font-semibold tracking-tight text-surface-100"><Bookmark className="h-5 w-5 text-accent-hover" />Watch Later queue</h2></div><Link to="/library" className="flex items-center gap-1 text-xs text-accent-hover">Manage queue<ArrowRight className="h-3.5 w-3.5" /></Link></div>
        <p className="mt-2 text-xs text-surface-300">{data.queueTotal} {data.queueTotal === 1 ? 'scene' : 'scenes'} saved · in your queue order</p>
        {data.queue.length ? <ol className="mt-5 space-y-2">{data.queue.map((scene, index) => <li key={scene.id}><button type="button" onClick={() => void open(scene)} disabled={preview || opening !== null} className="flex w-full items-center gap-3 rounded-xl bg-surface-800/45 p-2 text-left enabled:hover:bg-accent/10 disabled:cursor-default"><span className="w-4 shrink-0 text-center text-xs text-accent-hover">{index + 1}</span><div className="aspect-video w-20 shrink-0 overflow-hidden rounded-lg"><Cover scene={scene} /></div><div className="min-w-0"><h3 className="truncate text-xs font-medium text-surface-100" title={scene.title}>{scene.title}</h3><p className="mt-1 truncate text-[10px] text-surface-300">{scene.site}{scene.duration > 0 ? ` · ${scene.duration} min` : ''}</p></div></button></li>)}</ol> : empty('queue', 'Save scenes to Watch Later to build your queue.')}
        {data.queueTotal > data.queue.length && <Link to="/library" className="mt-4 inline-block text-xs text-accent-hover">View all {data.queueTotal} queued scenes</Link>}
      </section>
    </div>
  </div>
}
