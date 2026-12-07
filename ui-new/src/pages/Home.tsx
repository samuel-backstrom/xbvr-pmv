import { ShelvesPreview } from '../components/LoadingPreview'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import { Link, useSearchParams } from 'react-router-dom'
import { ArrowRight, Bookmark, LayoutDashboard, Loader2, Pause, Play, Sparkles } from 'lucide-react'
import { getHome, getHomeReleases, getScene, getScenes, imageUrl } from '../api/client'
import FeaturedArtwork from '../components/FeaturedArtwork'
import Shelf, { type BrowseItem } from '../components/BrowseShelf'
import { useAppStore } from '../store'
import { previewHome, previewLibrary } from '../lib/home-preview'

interface BrowseData { resume: BrowseItem[]; queue: BrowseItem[]; completed: BrowseItem[]; studioReleases: BrowseItem[]; actressReleases: BrowseItem[]; latest: BrowseItem[]; queueTotal: number }
const empty: BrowseData = { resume: [], queue: [], completed: [], studioReleases: [], actressReleases: [], latest: [], queueTotal: 0 }

function item(scene: { id: number; title: string; site?: string; studio?: string; cover_url: string; duration?: number; watch_progress_percent?: number | null; synopsis?: string; cast?: { name: string }[]; release_date_text?: string; images?: string }): BrowseItem {
  return { id: scene.id, title: scene.title, subtitle: scene.studio || scene.site || '', cover: scene.cover_url, duration: scene.duration, progress: scene.watch_progress_percent, synopsis: scene.synopsis, cast: scene.cast?.map(actor => actor.name), releaseDate: scene.release_date_text, images: scene.images }
}

// Opt-in sample artwork is deliberately abstract; real library covers are used
// unchanged outside the design preview.
function previewCover(index: number) {
  const colors = [['#513768', '#151c34', '#e4a98f'], ['#124d55', '#11253b', '#7dbdb1'], ['#7c4547', '#251832', '#e7b97d'], ['#373966', '#111d29', '#8aa6d4']][index % 4]
  return `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 675"><defs><linearGradient id="a" x2="1" y2="1"><stop stop-color="${colors[0]}"/><stop offset="1" stop-color="${colors[1]}"/></linearGradient></defs><rect width="1200" height="675" fill="url(#a)"/><circle cx="850" cy="220" r="135" fill="${colors[2]}" opacity=".35"/><path d="M0 490Q270 170 650 510T1200 370V675H0Z" fill="${colors[1]}" opacity=".7"/><path d="M0 610Q340 390 690 570T1200 480V675H0Z" fill="#060810" opacity=".6"/><path d="M980 0V675M1010 0V675" stroke="white" opacity=".08"/></svg>`)}`
}

function samples(): BrowseData {
  const decorate = (rows: Parameters<typeof item>[0][], offset: number) => rows.map((scene, index) => ({ ...item(scene), cover: previewCover(index + offset), images: JSON.stringify([1, 2, 3].map(step => ({ url: previewCover(index + offset + step), type: 'gallery' }))), cast: ['Alex', 'Jamie'], releaseDate: '2026-10-25', synopsis: 'A familiar face, an unexpected invitation, and an evening that takes a different turn. Sample scene details for this design preview.' }))
  return { resume: decorate(previewLibrary.resume, 0), queue: decorate([...previewLibrary.queue].reverse(), 1), completed: decorate(previewLibrary.completed, 2), studioReleases: decorate(previewHome.releases, 0), actressReleases: decorate(previewHome.actress_releases, 2), latest: decorate([...previewHome.releases].reverse(), 3), queueTotal: previewLibrary.queueTotal }
}

const shelfPageSize = 24
async function loadReleasePrefix(source: 'actress' | 'site', count: number) {
  const releases: Awaited<ReturnType<typeof getHomeReleases>>['releases'] = []
  let hasMore = true
  while (releases.length < count && hasMore) {
    const page = await getHomeReleases(source, Math.min(shelfPageSize, count - releases.length), releases.length)
    releases.push(...page.releases)
    hasMore = page.has_more
    if (!page.releases.length) break
  }
  return { releases, has_more: hasMore }
}

export default function Home({ supplementary = false }: { supplementary?: boolean }) {
  const reducedMotion = useReducedMotion()
  const homeRoot = useRef<HTMLDivElement>(null)
  const [heroHeight, setHeroHeight] = useState(() => Math.max(0, window.innerHeight - 400))
  const [params] = useSearchParams()
  const preview = params.get('preview') === '1'
  const [data, setData] = useState<BrowseData>(empty)
  const [loading, setLoading] = useState(true)
  const loadedCounts = useRef({ actress: shelfPageSize, studio: shelfPageSize, completed: shelfPageSize })
  const loadingMoreRef = useRef(false)
  const generation = useRef(0)
  const [loadingMore, setLoadingMore] = useState<string | null>(null)
  const [moreError, setMoreError] = useState('')
  const [hasMore, setHasMore] = useState({ actress: false, studio: false, completed: false })
  const [errors, setErrors] = useState<string[]>([])
  const [selectedId, setSelectedId] = useState<number | null>(null)
  const [selectionVersion, setSelectionVersion] = useState(0)
  const [rotating, setRotating] = useState(true)
  const detailsOpen = useAppStore(state => state.selectedScene !== null)
  const [opening, setOpening] = useState(false)
  const [openError, setOpenError] = useState(false)
  const sceneRevision = useAppStore(state => state.sceneListRevision)
  const actorRevision = useAppStore(state => state.actorListRevision)
  const openSceneDetail = useAppStore(state => state.openSceneDetail)
  useEffect(() => {
    if (preview) { setData(samples()); setLoading(false); setErrors([]); return }
    let active = true, requesting = false
    generation.current++
    const refresh = async () => {
      if (requesting || loadingMoreRef.current || document.hidden) return
      requesting = true
      const [home, resume, queue, completed, latest, actressPage, studioPage] = await Promise.allSettled([
        getHome(), supplementary ? Promise.resolve({ scenes: [], results: 0 }) : getScenes({ is_in_progress: true, sort: 'last_opened', order: 'desc', limit: 8 }),
        supplementary ? Promise.resolve({ scenes: [], results: 0 }) : getScenes({ watchlist: true, sort: 'watchlist_added', order: 'desc', limit: 12 }),
        getScenes({ is_watched: true, sort: 'last_opened', order: 'desc', limit: supplementary ? loadedCounts.current.completed : 8 }),
        getScenes({ sort: 'added_date', order: 'desc', limit: 12 }),
        supplementary ? loadReleasePrefix('actress', loadedCounts.current.actress) : Promise.resolve(null),
        loadReleasePrefix('site', supplementary ? loadedCounts.current.studio : 8),
      ])
      if (active && !loadingMoreRef.current) {
        setData(current => ({
          resume: resume.status === 'fulfilled' ? (resume.value.scenes || []).map(item) : current.resume,
          queue: queue.status === 'fulfilled' ? (queue.value.scenes || []).map(item) : current.queue,
          queueTotal: queue.status === 'fulfilled' ? queue.value.results : current.queueTotal,
          completed: completed.status === 'fulfilled' ? (completed.value.scenes || []).map(item) : current.completed,
          latest: latest.status === 'fulfilled' ? (latest.value.scenes || []).map(item) : current.latest,
          studioReleases: studioPage.status === 'fulfilled' && studioPage.value ? studioPage.value.releases.map(item) : current.studioReleases,
          actressReleases: supplementary && actressPage.status === 'fulfilled' && actressPage.value ? actressPage.value.releases.map(item) : !supplementary && home.status === 'fulfilled' ? home.value.actress_releases.map(item) : current.actressReleases,
        }))
        if (supplementary) setHasMore(current => ({
          actress: actressPage.status === 'fulfilled' && actressPage.value ? actressPage.value.has_more : current.actress,
          studio: studioPage.status === 'fulfilled' && studioPage.value ? studioPage.value.has_more : current.studio,
          completed: completed.status === 'fulfilled' ? completed.value.results > (completed.value.scenes || []).length : current.completed,
        }))
        setErrors([home, resume, queue, completed, latest, actressPage, studioPage].flatMap((result, index) => result.status === 'rejected' ? [['favourite releases', 'continue watching', 'Watch Later', 'completed scenes', 'recently added', 'actress releases', 'studio releases'][index]] : []))
        setLoading(false)
      }
      requesting = false
    }
    void refresh()
    const onVisible = () => { if (!document.hidden) void refresh() }
    window.addEventListener('focus', onVisible); document.addEventListener('visibilitychange', onVisible)
    const timer = window.setInterval(onVisible, 60000)
    return () => { active = false; window.clearInterval(timer); window.removeEventListener('focus', onVisible); document.removeEventListener('visibilitychange', onVisible) }
  }, [preview, supplementary, sceneRevision, actorRevision])
  // Reserve the actual height of the first shelf, including its artwork and
  // captions, so it stays visible even on a short or ultrawide viewport.
  useLayoutEffect(() => {
    if (loading) return
    const root = homeRoot.current
    const main = root?.closest('main')
    const hero = root?.querySelector<HTMLElement>('section[aria-label="Featured scene"]')
    const shelf = root?.querySelector<HTMLElement>('section[aria-label="Continue watching"]')
    const header = root?.querySelector('header')
    if (!root || !main || !hero || !shelf || !header) return
    const measure = () => {
      const top = hero.getBoundingClientRect().top - root.getBoundingClientRect().top
      setHeroHeight(Math.max(0, Math.floor(main.clientHeight - top - shelf.getBoundingClientRect().height - 16)))
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(main); observer.observe(header); observer.observe(shelf)
    return () => observer.disconnect()
  }, [loading, preview, errors.length, openError])
  const resumeKey = data.resume.map(scene => scene.id).join(',')
  useEffect(() => {
    const ids = resumeKey ? resumeKey.split(',').map(Number) : []
    if (ids.length < 2 || !rotating || opening || detailsOpen) return
    let timer: number | undefined
    const schedule = () => {
      window.clearTimeout(timer)
      if (!document.hidden) timer = window.setTimeout(() => {
        setSelectedId(current => {
          const index = current === null ? 0 : Math.max(0, ids.indexOf(current))
          return ids[(index + 1) % ids.length]
        })
      }, 30000)
    }
    schedule()
    document.addEventListener('visibilitychange', schedule)
    return () => { window.clearTimeout(timer); document.removeEventListener('visibilitychange', schedule) }
  }, [resumeKey, selectedId, selectionVersion, rotating, opening, detailsOpen])
  const open = async (scene: BrowseItem) => {
    if (opening || preview) return
    setOpening(true); setOpenError(false)
    try { openSceneDetail(await getScene(scene.id)) } catch { setOpenError(true) } finally { setOpening(false) }
  }
  const loadMore = async (type: 'actress' | 'studio' | 'completed') => {
    if (preview || loadingMoreRef.current) return
    loadingMoreRef.current = true; setLoadingMore(type); setMoreError('')
    const version = generation.current
    const field = type === 'actress' ? 'actressReleases' : type === 'studio' ? 'studioReleases' : 'completed'
    const offset = data[field].length
    try {
      const result = type === 'completed'
        ? await getScenes({ is_watched: true, sort: 'last_opened', order: 'desc', limit: shelfPageSize, offset }).then(page => ({ rows: (page.scenes || []).map(item), hasMore: offset + (page.scenes || []).length < page.results }))
        : await getHomeReleases(type === 'studio' ? 'site' : type, shelfPageSize, offset).then(page => ({ rows: page.releases.map(item), hasMore: page.has_more }))
      if (version !== generation.current) return
      setData(current => {
        const present = new Set(current[field].map(scene => scene.id))
        const combined = [...current[field], ...result.rows.filter(scene => !present.has(scene.id))]
        loadedCounts.current[type] = Math.max(shelfPageSize, combined.length)
        return { ...current, [field]: combined }
      })
      setHasMore(current => ({ ...current, [type]: result.hasMore }))
    } catch {
      if (version === generation.current) setMoreError('Could not load more scenes. Please try again.')
    } finally { loadingMoreRef.current = false; setLoadingMore(null) }
  }
  const suffix = preview ? '?preview=1' : ''
  const studioManagement = '/sites'
  const featured = data.resume.find(scene => scene.id === selectedId) || data.resume[0] || data.actressReleases[0] || data.studioReleases[0] || data.latest[0]
  const nextCover = data.resume.length > 1 ? data.resume[(Math.max(0, data.resume.findIndex(scene => scene.id === featured?.id)) + 1) % data.resume.length].cover : ''
  useEffect(() => {
    if (!nextCover) return
    const image = new Image()
    image.src = imageUrl(nextCover, '1400x')
  }, [nextCover])
  const selectFeatured = (scene: BrowseItem) => {
    setSelectedId(scene.id)
    setSelectionVersion(version => version + 1)
    setOpenError(false)
  }
  const compactHero = heroHeight < 400
  const shortHero = heroHeight < 240
  if (supplementary && loading) return <ShelvesPreview label="Loading more shelves" compact />
  if (supplementary) return <div className="space-y-9 pt-9">
    <Shelf preview={preview} title="New from your favourite actresses" subtitle="Their latest released scenes" items={data.actressReleases} onLoadMore={!preview && hasMore.actress ? () => void loadMore('actress') : undefined} loadingMore={loadingMore === 'actress'} loadMoreDisabled={loadingMore !== null} to="/actors" action="Manage favourites" disabled={opening} onOpen={scene => void open(scene)} emptyMessage="Favourite actresses on the Actors page to see their latest releases here." />
    <Shelf preview={preview} title="New from your favourite sites" subtitle="Fresh releases from the sites you follow" items={data.studioReleases} onLoadMore={!preview && hasMore.studio ? () => void loadMore('studio') : undefined} loadingMore={loadingMore === 'studio'} loadMoreDisabled={loadingMore !== null} to={studioManagement} action="Manage sites" disabled={opening} onOpen={scene => void open(scene)} emptyMessage="Choose favourite sites on the Sites page to follow their releases here." />
    <Shelf preview={preview} title="Recently added" subtitle="The latest arrivals in your library" items={data.latest} to="/scenes?sort=added_date&order=desc" disabled={opening} onOpen={scene => void open(scene)} emptyMessage="New additions to your library will appear here." />
    <Shelf preview={preview} title="Recently completed" subtitle="Marked watched · ordered by latest viewing" items={data.completed} mode="completed" onLoadMore={!preview && hasMore.completed ? () => void loadMore('completed') : undefined} loadingMore={loadingMore === 'completed'} loadMoreDisabled={loadingMore !== null} to="/scenes?watched=1" disabled={opening} onOpen={scene => void open(scene)} emptyMessage="Your completed scenes will appear here." />
    {moreError && <p role="status" className="px-6 text-xs text-cyber-amber">{moreError}</p>}
    {(errors.length > 0 || openError) && <p role="status" className="px-6 text-xs text-cyber-amber">{openError ? 'Could not open this scene. Please try again.' : `Could not refresh ${errors.join(', ')}.`}</p>}
  </div>
  return <div ref={homeRoot} className="-m-6 min-h-screen min-w-0 overflow-hidden bg-surface-950 pb-12">
    <header className="relative z-10 flex flex-wrap items-center justify-between gap-3 px-6 py-5 sm:px-8 lg:px-10"><div className="flex items-baseline gap-5"><h1 className="text-xl font-bold tracking-tight text-surface-50">Home</h1><Link to="/scenes" className="text-sm text-surface-200 hover:text-white">Browse scenes</Link></div><Link to={`/dashboard${suffix}`} className="flex items-center gap-2 text-xs text-surface-200 hover:text-accent-hover"><LayoutDashboard className="h-4 w-4" />Your dashboard<ArrowRight className="h-3.5 w-3.5" /></Link></header>
    {preview && <p className="mx-6 mb-3 flex items-center gap-2 text-xs text-accent-hover sm:mx-8 lg:mx-10"><Sparkles className="h-3.5 w-3.5" />Design preview · sample scenes<Link to="/home" className="ml-2 underline">Use my data</Link></p>}
    {errors.length > 0 && <p role="status" className="px-6 py-2 text-xs text-cyber-amber">Could not refresh {errors.join(', ')}. Other sections remain available.</p>}
    {openError && <p role="status" className="px-6 py-2 text-sm text-cyber-amber">Could not open this scene. Please try again.</p>}
    {loading ? <ShelvesPreview label="Loading Home" /> : <>
      <section aria-label="Featured scene" style={{ height: heroHeight }} className="relative isolate overflow-hidden">
        {data.resume.length > 1 && <button type="button" onClick={() => setRotating(value => !value)} aria-label={rotating ? 'Pause featured rotation' : 'Resume featured rotation'} className="absolute right-6 top-6 z-10 flex items-center gap-2 rounded-full bg-black/50 px-3 py-2 text-xs text-white/90 hover:bg-black/70 sm:right-8 lg:right-10">{rotating ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}<span>{rotating ? 'Pause rotation' : 'Resume rotation'}</span></button>}
        <FeaturedArtwork cover={featured?.cover} />
        <div className="absolute inset-0 -z-10 bg-gradient-to-r from-surface-950 via-surface-950/65 to-surface-950/5" /><div className="absolute inset-0 -z-10 bg-gradient-to-t from-surface-950 via-transparent to-surface-950/10" />
        <div className={`absolute inset-x-0 max-w-2xl px-6 sm:px-8 lg:px-10 ${shortHero ? 'bottom-3' : compactHero ? 'bottom-6' : 'bottom-10 sm:bottom-14'}`}><p className={`${shortHero ? 'hidden' : 'flex'} items-center gap-2 text-xs font-semibold uppercase tracking-[.2em] text-accent-hover`}><span className="h-1.5 w-1.5 rounded-full bg-accent-hover" />{data.resume.length ? 'Pick up where you left off' : 'Something to settle into'}</p><motion.div key={featured?.id || 'empty'} initial={{ opacity: reducedMotion ? 1 : 0, y: reducedMotion ? 0 : 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: reducedMotion ? 0 : .45, delay: reducedMotion ? 0 : .1, ease: [.22, 1, .36, 1] }}><h2 className={`font-bold leading-tight tracking-tight text-white ${shortHero ? 'line-clamp-1 text-2xl sm:text-3xl' : compactHero ? 'mt-2 line-clamp-2 text-3xl sm:text-4xl' : 'mt-4 line-clamp-3 text-4xl sm:text-5xl lg:text-6xl'}`}>{featured?.title || 'Your next favourite is waiting.'}</h2>{featured && <p className={`${shortHero ? 'hidden' : compactHero ? 'mt-2' : 'mt-4'} text-sm text-surface-100`}>{featured.subtitle}{featured.duration ? ` · ${featured.duration} min` : ''}{featured.progress != null ? ` · ${featured.progress}% watched` : ''}</p>}<p className={`${compactHero ? 'hidden' : 'mt-4 line-clamp-3'} max-w-lg text-sm leading-relaxed text-surface-200`}>{featured?.synopsis?.replace(/<[^>]*>/g, '') || (featured ? 'Return to a familiar favourite, or find something new in your collection.' : 'Explore your library, save scenes for later, and follow the performers and studios you love.')}</p></motion.div><div className={`${compactHero ? 'mt-3' : 'mt-6'} flex flex-wrap gap-3`}>{featured && <button type="button" disabled={preview || opening} onClick={() => void open(featured)} className="flex items-center gap-2 rounded-md bg-white px-6 py-3 text-sm font-semibold text-surface-950 transition enabled:hover:bg-white/80 disabled:cursor-default">{opening ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" fill="currentColor" />}Scene details</button>}<Link to="/library" className="flex items-center gap-2 rounded-md bg-white/10 px-5 py-3 text-sm font-medium text-white backdrop-blur-sm hover:bg-white/20"><Bookmark className="h-4 w-4" />My Watch Later</Link></div></div>
      </section>
      <div className="relative space-y-9">
        <Shelf preview={preview} title="Continue watching" subtitle="Your unfinished scenes, most recently viewed first" items={data.resume} mode="resume" to="/library" selectedId={featured?.id} disabled={opening} onOpen={selectFeatured} onOpenDetails={scene => void open(scene)} emptyMessage="Your unfinished scenes will appear here once you start watching." />
        <Shelf preview={preview} title="Your Watch Later" subtitle={`${data.queueTotal} scenes saved · most recently added first`} items={data.queue} mode="queue" to="/library" action="Manage queue" disabled={opening} onOpen={scene => void open(scene)} emptyMessage="Save scenes to Watch Later to build your own line-up." />
        <Shelf preview={preview} title="New from your favourite actresses" subtitle="Their latest released scenes" items={data.actressReleases} to="/actors" action="Manage favourites" disabled={opening} onOpen={scene => void open(scene)} emptyMessage="Favourite actresses on the Actors page to see their latest releases here." />
        <Shelf preview={preview} title="New from your favourite sites" subtitle="Fresh releases from the sites you follow" items={data.studioReleases} to={studioManagement} action="Manage sites" disabled={opening} onOpen={scene => void open(scene)} emptyMessage="Choose favourite sites on the Sites page to follow their releases here." />
        <Shelf preview={preview} title="Recently added" subtitle="The latest arrivals in your library" items={data.latest} to="/scenes?sort=added_date&order=desc" disabled={opening} onOpen={scene => void open(scene)} emptyMessage="New additions to your library will appear here." />
        <Shelf preview={preview} title="Recently completed" subtitle="Marked watched · ordered by latest viewing" items={data.completed} mode="completed" to="/scenes?watched=1" disabled={opening} onOpen={scene => void open(scene)} emptyMessage="Your completed scenes will appear here." />
      </div>
    </>}
  </div>
}
