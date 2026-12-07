import { ShelvesPreview } from '../components/LoadingPreview'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import { Link } from 'react-router-dom'
import { Compass, Info, Loader2, RefreshCw, Pause, Play } from 'lucide-react'
import { getScene, getScenes, getStatistics, getHomeSites, getDiscoveryCache, saveDiscoveryCache, getDiscoveryCategories, getOldFavourites, getOldSites, imageUrl, type Scene } from '../api/client'
import Shelf, { BrowseShelfSelectionProvider, useBrowseShelfSelection } from '../components/BrowseShelf'
import { useAppStore } from '../store'
import { similarRecommendations } from '../lib/discovery-similar'
import { diversify, preferRecent } from '../lib/discovery-variety'
import { rankDiscovery } from '../lib/discovery-ranked'
import Home from './Home'
import { sceneItem as item, restoreDiscoveryCache, type Recommendation } from '../lib/discovery-cache'
import FeaturedArtwork from '../components/FeaturedArtwork'


export default function Discovery() {
  return <BrowseShelfSelectionProvider><DiscoveryPage /></BrowseShelfSelectionProvider>
}

function DiscoveryPage() {
  const railSelection = useBrowseShelfSelection()
  const railMode = useAppStore(state => state.railMode)
  const reducedMotion = useReducedMotion()
  const rootRef = useRef<HTMLDivElement>(null)
  const [heroHeight, setHeroHeight] = useState(() => Math.max(0, window.innerHeight - 400))
  const [rotating, setRotating] = useState(true)
  const [selectionVersion, setSelectionVersion] = useState(0)
  const detailsOpen = useAppStore(s => s.selectedScene !== null || s.selectedActor !== null)
  const [items, setItems] = useState<Recommendation[]>([])
  const [selectedId, setSelectedId] = useState<number | null>(null)
  const [availableOnly, setAvailableOnly] = useState(false)
  const [revision, setRevision] = useState(0)
  const forceRefresh = useRef(false)
  const [cacheExpiresAt, setCacheExpiresAt] = useState<number | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [opening, setOpening] = useState(false)
  const [openError, setOpenError] = useState(false)
  const openSceneDetail = useAppStore(s => s.openSceneDetail)
  const sceneRevision = useAppStore(s => s.sceneListRevision)
  const actorRevision = useAppStore(s => s.actorListRevision)
  useEffect(() => {
    let active = true
    const force = forceRefresh.current
    forceRefresh.current = false
    setLoading(true); setError('')
    const filters = { is_watched: false, is_in_progress: false, ...(availableOnly ? { is_available: true } : {}), sort: 'random', limit: 24 }
    const load = async () => {
      if (!force) {
        try {
          const cache = await getDiscoveryCache<Recommendation>(availableOnly)
          if (!active) return
          if (cache) {
            const [progress, saved] = await Promise.allSettled([
              getScenes({ is_in_progress: true, sort: 'last_opened', limit: 12, ...(availableOnly ? { is_available: true } : {}) }),
              getScenes({ watchlist: true, sort: 'watchlist_added', limit: 12, ...(availableOnly ? { is_available: true } : {}) }),
            ])
            if (!active) return
            const restored = restoreDiscoveryCache(cache, progress.status === 'fulfilled' ? progress.value.scenes || [] : null, saved.status === 'fulfilled' ? saved.value.scenes || [] : null, availableOnly)
            setItems(restored)
            setSelectedId(current => current !== null && restored.some(scene => scene.id === current) ? current : restored[0]?.id ?? null)
            setCacheExpiresAt(Date.parse(cache.created_at) + 24 * 60 * 60 * 1000)
            if (progress.status === 'rejected' || saved.status === 'rejected') setError('Could not update Continue Watching or Watch Later.')
            setLoading(false)
            return
          }
        } catch {
          // A failed cache read should not prevent fresh recommendations.
        }
      }
      const [favourites, pairs, random, oldFavourites, oldSites, likedSeeds, watchedSeeds, home, statistics, newest, older, inProgress, watchLater, newActressReleases] = await Promise.allSettled([getScenes({ ...filters, has_favourite_actor: true }), getDiscoveryCategories(), getScenes(filters), getOldFavourites(), getOldSites(), getScenes({ list: 'favourite', sort: 'random', limit: 3 }), getScenes({ is_watched: true, sort: 'random', limit: 1 }), getHomeSites(), getStatistics(), getScenes({ ...filters, sort: 'added_date', limit: 80 }), getScenes({ ...filters, sort: 'release_date_text', order: 'asc', limit: 80 }), getScenes({ is_in_progress: true, sort: 'last_opened', limit: 12, ...(availableOnly ? { is_available: true } : {}) }), getScenes({ watchlist: true, sort: 'watchlist_added', limit: 12, ...(availableOnly ? { is_available: true } : {}) }), getScenes({ ...filters, has_favourite_actor: true, sort: 'release_date_text', limit: 80 })])
      const tags = pairs.status === 'fulfilled' ? pairs.value.slice(0, 6) : []
      const trends = await Promise.allSettled(tags.map(tag => getScenes({ ...filters, tag_groups: tag.groups, tags: (tag.exclude_tags || []).map(name => `!${name}`) })))
      const progressScenes = inProgress.status === 'fulfilled' ? inProgress.value.scenes || [] : []
      const savedScenes = watchLater.status === 'fulfilled' ? watchLater.value.scenes || [] : []
      const intentScenes = [...new Map([...progressScenes, ...savedScenes].map(scene => [scene.id, scene])).values()]
      const seedScenes = [...(likedSeeds.status === 'fulfilled' ? (likedSeeds.value.scenes || []).slice(0, 2) : []), ...progressScenes.slice(0, 1), ...savedScenes.slice(0, 1), ...(watchedSeeds.status === 'fulfilled' ? watchedSeeds.value.scenes || [] : [])]
      const seeds = [...new Map(seedScenes.map(scene => [scene.id, scene])).values()].slice(0, 5)
      const lessRecent = {
        actresses: new Set(oldFavourites.status === 'fulfilled' ? oldFavourites.value.map(actor => actor.name) : []),
        sites: new Set(oldSites.status === 'fulfilled' ? oldSites.value.map(studio => studio.name) : []),
      }
      const favouriteSites = new Set(home.status === 'fulfilled' ? home.value.filter(site => site.favourite).map(site => site.name) : [])
      const [similar, siteCandidates, newSiteReleases] = await Promise.all([
        Promise.allSettled([similarRecommendations(seeds, tags, availableOnly, lessRecent, { inProgress: new Set(progressScenes.map(s => s.id)), watchLater: new Set(savedScenes.map(s => s.id)) })]),
        favouriteSites.size ? Promise.allSettled([getScenes({ ...filters, sites: [...favouriteSites], limit: 80 })]) : Promise.resolve([]),
        favouriteSites.size ? Promise.allSettled([getScenes({ ...filters, sites: [...favouriteSites], sort: 'release_date_text', limit: 80 })]) : Promise.resolve([]),
      ])
      const candidatePool = [
        ...(newActressReleases.status === 'fulfilled' ? newActressReleases.value.scenes || [] : []),
        ...(newSiteReleases[0]?.status === 'fulfilled' ? newSiteReleases[0].value.scenes || [] : []),
        ...(favourites.status === 'fulfilled' ? favourites.value.scenes || [] : []),
        ...(random.status === 'fulfilled' ? random.value.scenes || [] : []),
        ...(newest.status === 'fulfilled' ? newest.value.scenes || [] : []),
        ...(older.status === 'fulfilled' ? older.value.scenes || [] : []),
        ...(siteCandidates[0]?.status === 'fulfilled' ? siteCandidates[0].value.scenes || [] : []),
        ...trends.flatMap(result => result.status === 'fulfilled' ? result.value.scenes || [] : []),
      ]
      const rankedGroups = rankDiscovery(candidatePool, { categories: tags, favouriteSites, oldActresses: lessRecent.actresses, oldSites: lessRecent.sites, stats: statistics.status === 'fulfilled' ? statistics.value : null, intentScenes })
      if (!active) return
      const groups: Recommendation[][] = [
        progressScenes.map(s => item(s, 'Continue watching')),
        savedScenes.map(s => item(s, 'Saved to Watch Later')),
        ...(similar[0]?.status === 'fulfilled' ? [similar[0].value] : []),
        ...rankedGroups,
        (random.status === 'fulfilled' ? random.value.scenes || [] : []).map(s => item(s, 'Something new to discover')),
      ]
      // Rotate the source order on each refresh while preserving the relevance
      // ordering within each source and keeping all sources represented.
      for (let i = groups.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1))
        ;[groups[i], groups[j]] = [groups[j], groups[i]]
      }
      const seen = new Set<number>(), mixed: Recommendation[] = []
      while (mixed.length < 30 && groups.some(group => group.length)) {
        for (const group of groups) {
          while (group.length && seen.has(group[0].id)) group.shift()
          const next = group.shift()
          if (next && mixed.length < 30) { seen.add(next.id); mixed.push(next) }
        }
      }
      // Ensure a few qualifying new releases survive the mixed-source sampling.
      const newReleases = rankedGroups[0] || []
      const newById = new Map(newReleases.map(scene => [scene.id, scene]))
      for (const scene of newReleases.slice(0, 6)) {
        if (seen.has(scene.id)) continue
        if (mixed.length >= 30) {
          let replace = mixed.length - 1
          while (replace >= 0 && (mixed[replace].reason === 'Continue watching' || mixed[replace].reason === 'Saved to Watch Later' || newById.has(mixed[replace].id))) replace--
          if (replace < 0) break
          seen.delete(mixed[replace].id); mixed.splice(replace, 1)
        }
        mixed.push(scene); seen.add(scene.id)
      }
      const enriched = mixed.map(scene => scene.reason === 'Continue watching' || scene.reason === 'Saved to Watch Later' ? scene : newById.get(scene.id) || scene)
      const varied = preferRecent(diversify(enriched))
      const failed = favourites.status === 'rejected' || pairs.status === 'rejected' || random.status === 'rejected' || trends.some(result => result.status === 'rejected') || oldFavourites.status === 'rejected' || oldSites.status === 'rejected' || likedSeeds.status === 'rejected' || watchedSeeds.status === 'rejected' || similar[0]?.status === 'rejected' || home.status === 'rejected' || statistics.status === 'rejected' || newest.status === 'rejected' || older.status === 'rejected' || siteCandidates[0]?.status === 'rejected' || inProgress.status === 'rejected' || watchLater.status === 'rejected' || newActressReleases.status === 'rejected' || newSiteReleases[0]?.status === 'rejected'
      if (!failed) {
        try {
          await saveDiscoveryCache(availableOnly, varied, progressScenes.map(scene => scene.id), savedScenes.map(scene => scene.id))
          if (active) setCacheExpiresAt(Date.now() + 24 * 60 * 60 * 1000)
        } catch {
          if (active) { setCacheExpiresAt(null); setError('Suggestions loaded, but could not be cached.') }
        }
      } else if (active) {
        setCacheExpiresAt(null)
        setError('Some suggestions could not be loaded. Try refreshing.')
      }
      if (!active) return
      setItems(varied); setSelectedId(varied[0]?.id ?? null)
      setLoading(false)
    }
    void load()
    return () => { active = false }
  }, [availableOnly, revision, sceneRevision, actorRevision])
  useEffect(() => {
    if (cacheExpiresAt === null || !Number.isFinite(cacheExpiresAt)) return
    const refreshIfExpired = () => {
      if (Date.now() >= cacheExpiresAt) { setCacheExpiresAt(null); setRevision(value => value + 1) }
    }
    const timer = window.setTimeout(refreshIfExpired, Math.max(0, cacheExpiresAt - Date.now()))
    window.addEventListener('focus', refreshIfExpired)
    return () => { window.clearTimeout(timer); window.removeEventListener('focus', refreshIfExpired) }
  }, [cacheExpiresAt])
  // Refresh lightweight scene state in the background; this never reranks a
  // valid cached mix and lets playback from another device update the rail.
  useEffect(() => {
    if (cacheExpiresAt === null || loading) return
    let active = true, requesting = false
    const update = async () => {
      if (requesting || document.hidden) return
      requesting = true
      try {
        const cache = await getDiscoveryCache<Recommendation>(availableOnly)
        if (!active) return
        if (!cache) { setCacheExpiresAt(null); setRevision(value => value + 1); return }
        const [progress, saved] = await Promise.allSettled([
          getScenes({ is_in_progress: true, sort: 'last_opened', limit: 12, ...(availableOnly ? { is_available: true } : {}) }),
          getScenes({ watchlist: true, sort: 'watchlist_added', limit: 12, ...(availableOnly ? { is_available: true } : {}) }),
        ])
        if (!active) return
        const restored = restoreDiscoveryCache(cache, progress.status === 'fulfilled' ? progress.value.scenes || [] : null, saved.status === 'fulfilled' ? saved.value.scenes || [] : null, availableOnly)
        setItems(restored)
        setSelectedId(current => current !== null && restored.some(scene => scene.id === current) ? current : restored[0]?.id ?? null)
        const expires = Date.parse(cache.created_at) + 24 * 60 * 60 * 1000
        if (Number.isFinite(expires) && expires !== cacheExpiresAt) setCacheExpiresAt(expires)
      } catch {
        // Keep the existing view if a background status check fails.
      } finally { requesting = false }
    }
    const onVisible = () => { if (!document.hidden) void update() }
    const timer = window.setInterval(onVisible, 60000)
    window.addEventListener('focus', onVisible)
    document.addEventListener('visibilitychange', onVisible)
    return () => { active = false; window.clearInterval(timer); window.removeEventListener('focus', onVisible); document.removeEventListener('visibilitychange', onVisible) }
  }, [availableOnly, cacheExpiresAt, loading])
  useLayoutEffect(() => {
    if (loading) return
    const root = rootRef.current, main = root?.closest('main')
    const hero = root?.querySelector<HTMLElement>('section[aria-label="Featured recommendation"]')
    const shelf = root?.querySelector<HTMLElement>('section[aria-label="Recommended for you"]')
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
  }, [loading, error, openError])
  const itemKey = items.map(scene => scene.id).join(',')
  useEffect(() => {
    const ids = itemKey ? itemKey.split(',').map(Number) : []
    if (ids.length < 2 || !rotating || opening || detailsOpen || railSelection?.selection?.expanded === true) return
    let timer: number | undefined
    const schedule = () => {
      window.clearTimeout(timer)
      if (!document.hidden) timer = window.setTimeout(() => setSelectedId(current => {
        const index = current === null ? 0 : Math.max(0, ids.indexOf(current))
        return ids[(index + 1) % ids.length]
      }), 10000)
    }
    schedule()
    document.addEventListener('visibilitychange', schedule)
    return () => { window.clearTimeout(timer); document.removeEventListener('visibilitychange', schedule) }
  }, [itemKey, selectedId, selectionVersion, rotating, opening, detailsOpen, railSelection?.selection?.expanded])
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || detailsOpen || opening) return
      const target = event.target instanceof Element ? event.target : null
      if (target?.closest('input, textarea, select, [contenteditable="true"], [role="dialog"], [role="slider"], [role="listbox"]')) return
      if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
        const currentButton = target?.closest<HTMLElement>('[data-rail-scene]')
        if (target?.closest('button, a, [role="button"]') && !currentButton) return
        const shelves = Array.from(rootRef.current?.querySelectorAll<HTMLElement>('[data-browse-shelf]') || [])
          .filter(shelf => shelf.querySelector('[data-rail-scene]:not([disabled])'))
        if (!shelves.length) return
        const selectedButton = currentButton || rootRef.current?.querySelector<HTMLElement>(`[data-feature-scene="${selectedId}"]`)
        const currentShelf = selectedButton?.closest<HTMLElement>('[data-browse-shelf]')
        const shelfIndex = Math.max(0, shelves.findIndex(shelf => shelf === currentShelf))
        const direction = event.key === 'ArrowDown' ? 1 : -1
        const nextShelf = !currentShelf ? (direction > 0 ? shelves[0] : undefined) : shelves[shelfIndex + direction]
        event.preventDefault()
        if (!nextShelf) return
        const currentCards = currentShelf ? Array.from(currentShelf.querySelectorAll<HTMLElement>('[data-rail-scene]:not([disabled])')) : []
        const cardIndex = Math.max(0, selectedButton ? currentCards.indexOf(selectedButton) : 0)
        const nextCards = Array.from(nextShelf.querySelectorAll<HTMLElement>('[data-rail-scene]:not([disabled])'))
        const next = nextCards[Math.min(cardIndex, nextCards.length - 1)]
        if (next) {
          next.focus({ preventScroll: true })
          if (next.hasAttribute('data-feature-scene')) {
            if (railMode !== 'desktop') next.click()
            const rail = next.closest<HTMLElement>('[data-browse-rail]')
            if (rail) {
              const card = next.getBoundingClientRect(), bounds = rail.getBoundingClientRect()
              if (card.left < bounds.left || card.right > bounds.right) rail.scrollBy({ left: card.left < bounds.left ? card.left - bounds.left - 24 : card.right - bounds.right + 24, behavior: reducedMotion ? 'auto' : 'smooth' })
            }
            rootRef.current?.closest('main')?.scrollTo({ top: 0, behavior: reducedMotion ? 'auto' : 'smooth' })
          } else {
            next.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: reducedMotion ? 'auto' : 'smooth' })
          }
        }
        return
      }
      if (loading || items.length < 2 || (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight')) return
      const featureButton = target?.closest<HTMLElement>('[data-feature-scene]')
      if (target?.closest('button, a, [role="button"]') && !featureButton) return
      event.preventDefault()
      const current = Math.max(0, items.findIndex(scene => scene.id === selectedId))
      const next = items[(current + (event.key === 'ArrowRight' ? 1 : -1) + items.length) % items.length]
      setSelectedId(next.id); setSelectionVersion(value => value + 1); setOpenError(false)
      const button = rootRef.current?.querySelector<HTMLElement>(`[data-feature-scene="${next.id}"]`)
      const rail = button?.closest<HTMLElement>('[data-browse-rail]')
      if (button && rail) {
        const card = button.getBoundingClientRect(), bounds = rail.getBoundingClientRect()
        if (card.left < bounds.left || card.right > bounds.right) rail.scrollBy({ left: card.left < bounds.left ? card.left - bounds.left - 24 : card.right - bounds.right + 24, behavior: reducedMotion ? 'auto' : 'smooth' })
        if (featureButton) button.focus({ preventScroll: true })
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [items, selectedId, detailsOpen, opening, loading, reducedMotion, railMode])
  const selected = items.find(s => s.id === selectedId) || items[0]
  const nextCover = items.length > 1 ? items[(Math.max(0, items.findIndex(scene => scene.id === selected?.id)) + 1) % items.length].cover : ''
  useEffect(() => {
    if (!nextCover) return
    const image = new Image()
    image.src = imageUrl(nextCover, '1400x')
  }, [nextCover])
  const compactHero = heroHeight < 400
  const shortHero = heroHeight < 240
  const open = async () => {
    if (!selected || opening) return
    setOpening(true); setOpenError(false)
    try { openSceneDetail(await getScene(selected.id)) } catch { setOpenError(true) } finally { setOpening(false) }
  }
  return <div ref={rootRef} className="-m-6 min-h-screen min-w-0 overflow-hidden bg-surface-950 pb-12">
    <header className="relative z-10 flex flex-wrap items-center justify-between gap-3 px-6 py-5 sm:px-8 lg:px-10">
      <div className="flex items-baseline gap-5"><h1 className="text-xl font-bold tracking-tight text-surface-50">Discover</h1><Link to="/scenes" className="text-sm text-surface-200 hover:text-white">Browse scenes</Link></div>
      <div className="flex flex-wrap items-center gap-4"><label className="flex cursor-pointer items-center gap-2 text-xs text-surface-200"><input type="checkbox" checked={availableOnly} onChange={e => setAvailableOnly(e.target.checked)} className="accent-accent" />Only scenes with a video file</label><button type="button" onClick={() => { forceRefresh.current = true; setCacheExpiresAt(null); setRevision(v => v + 1) }} disabled={loading} className="flex items-center gap-2 rounded-full border border-surface-700 bg-surface-900 px-4 py-2 text-xs text-surface-100 hover:border-accent/50 disabled:opacity-50"><RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />Refresh suggestions</button></div>
    </header>
    {(error || openError) && <p role="status" className="px-6 py-2 text-sm text-cyber-amber sm:px-8 lg:px-10">{openError ? 'Could not open this scene. Please try again.' : error}</p>}
    {loading ? <ShelvesPreview label="Loading discovery suggestions" /> : <>
      <section aria-label="Featured recommendation" style={{ height: heroHeight }} className="relative isolate overflow-hidden">
        {items.length > 1 && <button type="button" onClick={() => setRotating(value => !value)} aria-label={rotating ? 'Pause featured rotation' : 'Resume featured rotation'} className="absolute right-6 top-6 z-10 flex items-center gap-2 rounded-full bg-black/50 px-3 py-2 text-xs text-white/90 hover:bg-black/70 sm:right-8 lg:right-10">{rotating ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}<span>{rotating ? 'Pause rotation' : 'Resume rotation'}</span></button>}
        <FeaturedArtwork cover={selected?.cover} />
        <div className="absolute inset-0 -z-10 bg-gradient-to-r from-surface-950 via-surface-950/65 to-surface-950/5" /><div className="absolute inset-0 -z-10 bg-gradient-to-t from-surface-950 via-transparent to-surface-950/10" />
        <div className={`absolute inset-x-0 max-w-2xl px-6 sm:px-8 lg:px-10 ${shortHero ? 'bottom-3' : compactHero ? 'bottom-6' : 'bottom-10 sm:bottom-14'}`}><p className={`${shortHero ? 'hidden' : 'flex'} items-center gap-2 text-xs font-semibold uppercase tracking-[.2em] text-accent-hover`}><Compass className="h-4 w-4" />{selected?.reason || 'Find something new'}</p><motion.div key={selected?.id || 'empty'} initial={{ opacity: reducedMotion ? 1 : 0, y: reducedMotion ? 0 : 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: reducedMotion ? 0 : .45, delay: reducedMotion ? 0 : .1, ease: [.22, 1, .36, 1] }}><h2 className={`font-bold leading-tight tracking-tight text-white ${shortHero ? 'line-clamp-1 text-2xl sm:text-3xl' : compactHero ? 'mt-2 line-clamp-2 text-3xl sm:text-4xl' : 'mt-4 line-clamp-3 text-4xl sm:text-5xl lg:text-6xl'}`}>{selected?.title || 'Your next favourite is waiting.'}</h2>{selected && <p className={`${shortHero ? 'hidden' : compactHero ? 'mt-2' : 'mt-4'} text-sm text-surface-100`}>{[selected.subtitle, selected.duration ? `${selected.duration} min` : '', selected.progress != null && selected.reason === 'Continue watching' ? `${selected.progress}% watched` : '', selected.cast?.join(', ')].filter(Boolean).join(' · ')}</p>}<p className={`${compactHero ? 'hidden' : 'mt-4 line-clamp-3'} max-w-lg text-sm leading-relaxed text-surface-200`}>{selected?.synopsis?.replace(/<[^>]*>/g, '') || (selected ? 'Explore this scene and find something new in your collection.' : 'Explore your library and find something new.')}</p></motion.div><div className={`${compactHero ? 'mt-3' : 'mt-6'} flex flex-wrap gap-3`}>{selected && <button type="button" onClick={() => void open()} disabled={opening} className="flex items-center gap-2 rounded-md bg-white px-6 py-3 text-sm font-semibold text-surface-950 hover:bg-white/80 disabled:opacity-60">{opening ? <Loader2 className="h-4 w-4 animate-spin" /> : <Info className="h-4 w-4" />}Scene details</button>}<Link to="/library" className="flex items-center gap-2 rounded-md bg-white/10 px-5 py-3 text-sm font-medium text-white backdrop-blur-sm hover:bg-white/20">My Watch Later</Link></div></div>
      </section>
      <Shelf title="Recommended for you" subtitle="" items={items} mode="resume" to="/scenes" action="Browse all scenes" selectedId={selected?.id} disabled={opening} onOpen={s => { setSelectedId(s.id); setSelectionVersion(value => value + 1); setOpenError(false) }} onOpenDetails={s => { if (!opening) { setOpening(true); setOpenError(false); getScene(s.id).then(openSceneDetail).catch(() => setOpenError(true)).finally(() => setOpening(false)) } }} emptyMessage="No scenes found for this selection." />
      <Home supplementary />
    </>}
  </div>
}
