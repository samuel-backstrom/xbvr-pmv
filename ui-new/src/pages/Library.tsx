import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { AlertTriangle, ArrowDown, ArrowUp, CheckCircle2, Clock3, FileWarning, Film, ListOrdered, RefreshCw, ScanSearch } from 'lucide-react'
import { formatDistanceToNow, parseISO } from 'date-fns'
import { getFileHealth, getScenes, getSites, imageUrl, reorderWatchQueue, runScrape, type FileHealth, type Scene, type Site } from '../api/client'
import { useAppStore } from '../store'

function SceneRow({ scene, action }: { scene: Scene; action?: ReactNode }) {
  const openScene = useAppStore((s) => s.openSceneDetail)
  return (
    <div className="flex items-center gap-3 rounded-xl border border-surface-700/40 bg-surface-800/35 p-2.5">
      <button type="button" onClick={() => openScene(scene)} className="h-14 w-24 flex-none overflow-hidden rounded-lg bg-surface-900">
        <img src={imageUrl(scene.cover_url, '300x')} alt="" className="h-full w-full object-cover" onError={(e) => { (e.target as HTMLImageElement).src = '/ui/images/blank.png' }} />
      </button>
      <button type="button" onClick={() => openScene(scene)} className="min-w-0 flex-1 text-left">
        <div className="truncate text-sm font-medium text-surface-100">{scene.title}</div>
        <div className="mt-1 flex flex-wrap gap-1.5 text-xs text-surface-500">
          {scene.site && <span>{scene.site}</span>}
          {typeof scene.watch_progress_percent === 'number' && <span className="text-cyber-amber">{scene.watch_progress_percent}% watched</span>}
          {scene.duration > 0 && <span>{scene.duration} min</span>}
        </div>
      </button>
      {action}
    </div>
  )
}

export default function Library() {
  const sceneListRevision = useAppStore((s) => s.sceneListRevision)
  const [resume, setResume] = useState<Scene[]>([])
  const [queue, setQueue] = useState<Scene[]>([])
  const [health, setHealth] = useState<FileHealth>({ unmatched_videos: 0, unmatched_scripts: 0, duplicate_groups: 0, duplicate_files: 0, scenes_without_video: 0 })
  const [sites, setSites] = useState<Site[]>([])
  const [loading, setLoading] = useState(true)
  const [queueSaving, setQueueSaving] = useState(false)
  const [scraping, setScraping] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const [resumeData, queueData, healthData, siteData] = await Promise.all([
        getScenes({ is_in_progress: true, sort: 'last_opened', order: 'desc', limit: 12 }),
        getScenes({ watchlist: true, sort: 'queue', order: 'asc', limit: 100 }),
        getFileHealth(),
        getSites(),
      ])
      setResume([...(resumeData.scenes || [])].sort((a, b) => (
        (b.watch_progress_percent ?? -1) - (a.watch_progress_percent ?? -1)
      )))
      setQueue(queueData.scenes || [])
      setHealth(healthData)
      setSites(siteData || [])
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { void load() }, [load, sceneListRevision])

  const moveQueueItem = async (index: number, direction: -1 | 1) => {
    const target = index + direction
    if (target < 0 || target >= queue.length || queueSaving) return
    const next = [...queue]
    ;[next[index], next[target]] = [next[target], next[index]]
    setQueue(next)
    setQueueSaving(true)
    try {
      await reorderWatchQueue(next.map((scene) => scene.id))
    } catch {
      setQueue(queue)
    } finally {
      setQueueSaving(false)
    }
  }

  const scrapeSite = async (site: Site) => {
    if (scraping) return
    setScraping(site.id)
    try { await runScrape(site.id) } finally { setScraping('') }
  }

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-surface-100">Library hub</h1>
          <p className="mt-1 text-sm text-surface-500">Pick up where you left off, manage your queue, and keep the library healthy.</p>
        </div>
        <button type="button" onClick={() => void load()} disabled={loading} className="btn-ghost flex items-center gap-1.5 disabled:opacity-60">
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} /> Refresh
        </button>
      </div>

      <section>
        <div className="mb-2 flex items-center justify-between"><h2 className="flex items-center gap-2 text-base font-semibold text-surface-100"><Clock3 className="h-4 w-4 text-cyber-amber" /> Resume watching</h2><Link to="/scenes?inProgress=1&sort=last_opened&order=desc" className="text-xs text-accent hover:text-accent-hover">View all</Link></div>
        {resume.length === 0 && !loading ? <div className="rounded-xl border border-dashed border-surface-700/50 p-7 text-center text-sm text-surface-500">Nothing is currently in progress.</div> : <div className="grid gap-2 md:grid-cols-2">{resume.map((scene) => <SceneRow key={scene.id} scene={scene} />)}</div>}
      </section>

      <section>
        <div className="mb-2 flex items-center justify-between"><h2 className="flex items-center gap-2 text-base font-semibold text-surface-100"><ListOrdered className="h-4 w-4 text-cyber-amber" /> Watch Later queue</h2><Link to="/scenes?watchLater=1" className="text-xs text-accent hover:text-accent-hover">Browse queue</Link></div>
        {queue.length === 0 && !loading ? <div className="rounded-xl border border-dashed border-surface-700/50 p-7 text-center text-sm text-surface-500">Add scenes to Watch Later to build a queue.</div> : <div className="space-y-2">{queue.map((scene, index) => <SceneRow key={scene.id} scene={scene} action={<div className="flex flex-col gap-1"><button type="button" aria-label="Move up" disabled={index === 0 || queueSaving} onClick={() => void moveQueueItem(index, -1)} className="rounded p-1 text-surface-400 hover:bg-surface-700 hover:text-white disabled:opacity-30"><ArrowUp className="h-4 w-4" /></button><button type="button" aria-label="Move down" disabled={index === queue.length - 1 || queueSaving} onClick={() => void moveQueueItem(index, 1)} className="rounded p-1 text-surface-400 hover:bg-surface-700 hover:text-white disabled:opacity-30"><ArrowDown className="h-4 w-4" /></button></div>} />)}</div>}
      </section>

      <section>
        <h2 className="mb-2 flex items-center gap-2 text-base font-semibold text-surface-100"><FileWarning className="h-4 w-4 text-cyber-pink" /> File health</h2>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {[
            ['Unmatched videos', health.unmatched_videos],
            ['Unmatched scripts', health.unmatched_scripts],
            ['Duplicate groups', health.duplicate_groups],
            ['Files in duplicate groups', health.duplicate_files],
            ['Scenes without attached video', health.scenes_without_video],
          ].map(([label, count]) => <Link key={String(label)} to="/files" className="glass rounded-xl p-4 transition-colors hover:border-accent/40"><div className="text-2xl font-semibold text-surface-100">{count}</div><div className="mt-1 text-xs text-surface-500">{label}</div></Link>)}
        </div>
      </section>

      <section>
        <div className="mb-2 flex items-center justify-between"><h2 className="flex items-center gap-2 text-base font-semibold text-surface-100"><ScanSearch className="h-4 w-4 text-cyber-teal" /> Scraper health</h2><Link to="/settings" className="text-xs text-accent hover:text-accent-hover">Manage sites</Link></div>
        <div className="overflow-hidden rounded-xl border border-surface-700/40">
          {sites.filter((site) => site.is_enabled).sort((a, b) => String(a.last_update).localeCompare(String(b.last_update))).slice(0, 12).map((site) => {
            const hasUpdate = site.last_update && site.last_update !== '0001-01-01T00:00:00Z'
            return <div key={site.id} className="flex items-center gap-3 border-b border-surface-700/30 px-4 py-3 last:border-0"><img src={site.avatar_url || '/ui/images/blank.png'} alt="" className="h-7 w-7 rounded object-cover" /><div className="min-w-0 flex-1"><div className="text-sm text-surface-200">{site.name}</div><div className="text-xs text-surface-500">{hasUpdate ? `Last scrape ${formatDistanceToNow(parseISO(site.last_update), { addSuffix: true })}` : 'Not scraped yet'}</div></div><button type="button" disabled={Boolean(scraping)} onClick={() => void scrapeSite(site)} className="btn-ghost text-xs disabled:opacity-50">{scraping === site.id ? 'Starting…' : 'Retry'}</button>{hasUpdate ? <CheckCircle2 className="h-4 w-4 text-cyber-teal" /> : <AlertTriangle className="h-4 w-4 text-cyber-amber" />}</div>
          })}
        </div>
      </section>
    </div>
  )
}
