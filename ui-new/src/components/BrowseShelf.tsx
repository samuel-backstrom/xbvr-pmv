import { createContext, memo, useContext, useEffect, useId, useMemo, useRef, useState, type ReactNode, type Dispatch, type SetStateAction } from 'react'
import { Link } from 'react-router-dom'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { ArrowRight, CheckCircle2, ChevronLeft, ChevronRight, Film, Info, Loader2, Pause, Play, X } from 'lucide-react'
import SceneGallerySlideshow, { sceneGalleryUrls } from './SceneGallerySlideshow'
import { getScene, imageUrl, type Scene } from '../api/client'
import { useAppStore } from '../store'

type RailSelection = { railId: string; sceneId: number | null; expanded: boolean } | null
type RailCoordinator = { selection: RailSelection; setSelection: Dispatch<SetStateAction<RailSelection>> }
const RailSelectionContext = createContext<RailCoordinator | null>(null)

export function BrowseShelfSelectionProvider({ children }: { children: ReactNode }) {
  const [selection, setSelection] = useState<RailSelection>(null)
  const value = useMemo(() => ({ selection, setSelection }), [selection])
  return <RailSelectionContext.Provider value={value}>{children}</RailSelectionContext.Provider>
}

export function useBrowseShelfSelection() { return useContext(RailSelectionContext) }

export interface BrowseItem {
  id: number; title: string; subtitle: string; cover: string; duration?: number; progress?: number | null; synopsis?: string
  cast?: string[]; releaseDate?: string; rating?: number; images?: string
}

const Poster = memo(function Poster({ scene }: { scene: BrowseItem }) {
  return scene.cover ? <img src={imageUrl(scene.cover, '700x')} alt="" loading="lazy" className="h-full w-full object-cover" onError={event => { event.currentTarget.onerror = null; event.currentTarget.src = '/ui/images/blank.png' }} /> : <div className="flex h-full items-center justify-center bg-gradient-to-br from-accent/30 to-surface-950"><Film className="h-12 w-12 text-accent-hover/30" /></div>
})

export default function BrowseShelf({ title, subtitle, items, mode, to, action = 'View all', disabled, onOpen, emptyMessage, selectedId, preview = false, onOpenDetails }: {
  title: string; subtitle: string; items: BrowseItem[]; mode?: 'resume' | 'queue' | 'completed'; to: string; action?: string
  disabled: boolean; onOpen: (scene: BrowseItem) => void; emptyMessage: string; selectedId?: number; preview?: boolean; onLoadMore?: () => void; loadingMore?: boolean; loadMoreDisabled?: boolean; onOpenDetails?: (scene: BrowseItem) => void
}) {
  const desktop = useAppStore(state => state.railMode === 'desktop') && !preview
  const rail = useRef<HTMLDivElement>(null)
  const id = useId()
  const reducedMotion = useReducedMotion()
  const coordinator = useBrowseShelfSelection()
  const [localSelection, setLocalSelection] = useState<{ sceneId: number; expanded: boolean } | null>(null)
  const ownSelection = coordinator?.selection?.railId === id ? coordinator.selection : null
  const activeId = coordinator ? ownSelection?.sceneId ?? null : localSelection?.sceneId ?? null
  const expandedId = coordinator ? (ownSelection?.expanded ? ownSelection.sceneId : null) : (localSelection?.expanded ? localSelection.sceneId : null)
  const highlight = (sceneId: number) => {
    if (coordinator) coordinator.setSelection(current => current?.railId === id && current.sceneId === sceneId ? current : { railId: id, sceneId, expanded: false })
    else setLocalSelection(current => current?.sceneId === sceneId ? current : { sceneId, expanded: false })
  }
  const setExpandedId = (sceneId: number | null) => {
    if (coordinator) coordinator.setSelection(current => sceneId !== null ? { railId: id, sceneId, expanded: true } : current?.railId === id ? { ...current, expanded: false } : current)
    else setLocalSelection(current => sceneId !== null ? { sceneId, expanded: true } : current ? { ...current, expanded: false } : null)
  }
  const [scrollEdges, setScrollEdges] = useState({ left: false, right: false })
  const [galleryPaused, setGalleryPaused] = useState(false)
  const [sizes, setSizes] = useState({ poster: 280, expanded: 600 })
  const [details, setDetails] = useState<Record<number, Scene>>({})
  const [loadingId, setLoadingId] = useState<number | null>(null)
  const [failedId, setFailedId] = useState<number | null>(null)
  const userScrolling = useRef(false)
  const ignoreFocus = useRef(false)
  const scrollTimer = useRef<ReturnType<typeof setTimeout>>()
  const cards = useRef(new Map<number, HTMLDivElement>())
  const posterButtons = useRef(new Map<number, HTMLButtonElement>())
  useEffect(() => {
    const element = rail.current
    if (!element) return
    const measure = () => {
      const base = window.innerWidth >= 1536 ? 310 : window.innerWidth >= 640 ? 280 : 240
      const padding = parseFloat(getComputedStyle(element).paddingLeft)
      const available = Math.max(240, element.clientWidth - padding * 2)
      setSizes({ poster: Math.min(base, available), expanded: Math.min(base + 340, available) })
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [items.length])
  const updateScrollEdges = () => {
    const element = rail.current
    if (!element) return
    const left = element.scrollLeft > 1
    const right = element.scrollLeft + element.clientWidth < element.scrollWidth - 1
    setScrollEdges(current => current.left === left && current.right === right ? current : { left, right })
  }
  useEffect(() => {
    const element = rail.current
    if (!element) return
    const observer = new ResizeObserver(updateScrollEdges)
    observer.observe(element)
    Array.from(element.children).forEach(child => observer.observe(child))
    updateScrollEdges()
    return () => observer.disconnect()
  }, [items.length])
  useEffect(() => {
    return () => window.clearTimeout(scrollTimer.current)
  }, [])
  useEffect(() => {
    if (coordinator && coordinator.selection?.railId !== id) {
      userScrolling.current = false
      window.clearTimeout(scrollTimer.current)
    }
  }, [coordinator?.selection, id])
  useEffect(() => {
    if (expandedId === null || preview || details[expandedId]) return
    let active = true
    setLoadingId(expandedId); setFailedId(null)
    getScene(expandedId).then(scene => { if (active) setDetails(current => ({ ...current, [scene.id]: scene })) }).catch(() => { if (active) setFailedId(expandedId) }).finally(() => { if (active) setLoadingId(null) })
    return () => { active = false }
  }, [expandedId, preview])
  const align = (sceneId: number) => {
    const element = rail.current, card = cards.current.get(sceneId)
    if (!element || !card) return
    userScrolling.current = false
    const padding = parseFloat(getComputedStyle(element).paddingLeft)
    const left = card.offsetLeft - padding
    const right = card.offsetLeft + card.offsetWidth + padding
    if (left < element.scrollLeft || right > element.scrollLeft + element.clientWidth) element.scrollTo({ left: Math.max(0, left), behavior: reducedMotion ? 'auto' : 'smooth' })
  }
  const choose = (scene: BrowseItem) => {
    userScrolling.current = false
    if (mode === 'resume' || desktop) { coordinator?.setSelection({ railId: id, sceneId: null, expanded: false }); (desktop && onOpenDetails ? onOpenDetails : onOpen)(scene) }
    else { setExpandedId(scene.id); setGalleryPaused(false) }
  }
  const move = (direction: number) => {
    if (!rail.current) return
    if (mode === 'resume') { rail.current.scrollBy({ left: direction * rail.current.clientWidth * .8, behavior: reducedMotion ? 'auto' : 'smooth' }); return }
    const index = items.findIndex(scene => scene.id === activeId)
    const next = items[Math.max(0, Math.min(items.length - 1, index < 0 ? 0 : index + direction))]
    if (next) { highlight(next.id); posterButtons.current.get(next.id)?.focus({ preventScroll: true }); align(next.id) }
  }
  const onScroll = () => {
    updateScrollEdges()
    if (!userScrolling.current || mode === 'resume') return
    window.clearTimeout(scrollTimer.current)
    scrollTimer.current = setTimeout(() => {
      const element = rail.current
      if (!element || !userScrolling.current) return
      userScrolling.current = false
      const edge = element.scrollLeft + parseFloat(getComputedStyle(element).paddingLeft)
      const closest = items.reduce<BrowseItem | null>((best, scene) => {
        const distance = Math.abs((cards.current.get(scene.id)?.offsetLeft ?? Infinity) - edge)
        const previous = best ? Math.abs((cards.current.get(best.id)?.offsetLeft ?? Infinity) - edge) : Infinity
        return distance < previous ? scene : best
      }, null)
      if (closest) highlight(closest.id)
    }, 160)
  }
  return <section data-browse-shelf className="min-w-0" aria-label={title}>
    <div className="mb-3 flex flex-wrap items-end justify-between gap-3 px-6 sm:px-8 lg:px-10"><div><h2 className="text-lg font-semibold tracking-tight text-surface-50 sm:text-xl">{title}</h2>{subtitle && <p className="mt-1 text-xs text-surface-300">{subtitle}</p>}</div><div className="flex items-center gap-3"><Link to={to} className="flex items-center gap-1 text-xs text-surface-200 hover:text-accent-hover">{action}<ArrowRight className="h-3.5 w-3.5" /></Link>{items.length > 1 && <div className="flex gap-1"><button type="button" onClick={() => rail.current?.scrollBy({ left: -rail.current.clientWidth * .8, behavior: reducedMotion ? 'auto' : 'smooth' })} disabled={!scrollEdges.left} aria-label={`Scroll ${title} left`} className="rounded-full border border-surface-700 bg-surface-900/70 p-1.5 text-surface-200 enabled:hover:bg-surface-700 disabled:opacity-30"><ChevronLeft className="h-4 w-4" /></button><button type="button" onClick={() => rail.current?.scrollBy({ left: rail.current.clientWidth * .8, behavior: reducedMotion ? 'auto' : 'smooth' })} disabled={!scrollEdges.right} aria-label={`Scroll ${title} right`} className="rounded-full border border-surface-700 bg-surface-900/70 p-1.5 text-surface-200 enabled:hover:bg-surface-700 disabled:opacity-30"><ChevronRight className="h-4 w-4" /></button></div>}</div></div>
    {items.length ? <div ref={rail} data-browse-rail onWheel={() => { userScrolling.current = true }} onPointerDown={() => { userScrolling.current = true }} onScroll={onScroll} className="browse-rail relative flex gap-3 overflow-x-auto px-6 pb-3 pt-1 sm:px-8 lg:px-10">{items.map((scene, index) => {
      const expanded = !desktop && mode !== 'resume' && expandedId === scene.id
      const detail = details[scene.id]
      const gallery = sceneGalleryUrls(detail?.images || scene.images, scene.cover)
      const duration = detail?.duration || scene.duration
      const cast = detail?.cast?.map(actor => actor.name) || scene.cast || []
      const release = detail?.release_date_text || scene.releaseDate
      const synopsis = (detail?.synopsis || scene.synopsis || '').replace(/<[^>]*>/g, '').trim()
      const posterWidth = expanded ? Math.min(sizes.poster, Math.max(110, sizes.expanded * .48)) : sizes.poster
      return <motion.div key={scene.id} ref={element => { if (element) cards.current.set(scene.id, element); else cards.current.delete(scene.id) }} initial={false} style={mode === 'resume' ? { width: sizes.poster } : undefined} animate={mode === 'resume' ? undefined : { width: expanded ? sizes.expanded : sizes.poster }} transition={{ duration: reducedMotion ? 0 : .38, ease: [.22, 1, .36, 1] }} onAnimationComplete={() => { if (expanded) align(scene.id) }} onKeyDown={event => {
        if (mode !== 'resume' && (event.key === 'ArrowRight' || event.key === 'ArrowLeft')) { event.preventDefault(); move(event.key === 'ArrowRight' ? 1 : -1) }
        if (event.key === 'Escape' && expanded) { event.preventDefault(); ignoreFocus.current = true; setExpandedId(null); posterButtons.current.get(scene.id)?.focus({ preventScroll: true }); ignoreFocus.current = false }
      }} className="shrink-0">
        <div className={`relative flex h-[190px] overflow-hidden rounded-lg bg-surface-900 sm:h-[200px] 2xl:h-[210px] ${expanded ? 'ring-1 ring-accent/60' : ''}`}>
          <motion.button ref={element => { if (element) posterButtons.current.set(scene.id, element); else posterButtons.current.delete(scene.id) }} type="button" data-rail-scene={scene.id} data-feature-scene={mode === 'resume' ? scene.id : undefined} initial={false} style={mode === 'resume' ? { width: posterWidth } : undefined} animate={mode === 'resume' ? undefined : { width: posterWidth }} transition={{ duration: reducedMotion ? 0 : .38, ease: [.22, 1, .36, 1] }} onClick={() => choose(scene)} onFocus={() => { if (mode !== 'resume' && !ignoreFocus.current) highlight(scene.id) }} disabled={disabled} aria-label={`${desktop ? 'Scene details for' : mode === 'resume' ? 'Feature' : 'Expand'} ${scene.title}`} aria-pressed={!desktop && mode === 'resume' ? scene.id === selectedId : undefined} aria-expanded={!desktop && mode !== 'resume' ? expanded : undefined} aria-controls={!desktop && mode !== 'resume' ? `${id}-${scene.id}` : undefined} className="group relative h-full shrink-0 overflow-hidden text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent disabled:cursor-default">
            <Poster scene={scene} /><AnimatePresence>{expanded && gallery.length > 0 && <motion.div key={scene.id} initial={false} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: reducedMotion ? 0 : .38, ease: 'easeInOut' }} style={{ willChange: 'opacity', transform: 'translateZ(0)', backfaceVisibility: 'hidden' }} className="pointer-events-none absolute inset-0"><SceneGallerySlideshow urls={gallery} paused={galleryPaused} title={scene.title} fallback={null} /></motion.div>}</AnimatePresence><div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent" />{mode === 'queue' && <span className="absolute bottom-1 left-3 text-4xl font-black tabular-nums text-white/90 drop-shadow-lg">{String(index + 1).padStart(2, '0')}</span>}{mode === 'completed' && <span className="absolute bottom-2 left-2 flex items-center gap-1 rounded bg-black/60 px-2 py-1 text-[10px] text-cyber-teal"><CheckCircle2 className="h-3 w-3" />Completed</span>}{mode === 'resume' && scene.progress != null && <div className="absolute inset-x-0 bottom-0 h-1 bg-white/20" role="progressbar" aria-label={`${scene.title} watched`} aria-valuenow={Math.max(0, Math.min(100, scene.progress))} aria-valuemin={0} aria-valuemax={100}><div className="h-full bg-cyber-amber" style={{ width: `${Math.max(0, Math.min(100, scene.progress))}%` }} /></div>}
          </motion.button>
          {((mode === 'resume' && scene.id === selectedId) || (mode !== 'resume' && scene.id === activeId && !expanded)) && <span aria-hidden="true" className="pointer-events-none absolute inset-0 rounded-lg ring-1 ring-inset ring-accent/60" />}
          {expanded && <motion.div id={`${id}-${scene.id}`} initial={{ opacity: reducedMotion ? 1 : 0 }} animate={{ opacity: 1 }} transition={{ duration: reducedMotion ? 0 : .25, delay: reducedMotion ? 0 : .12 }} className="relative flex min-w-0 flex-1 flex-col p-3 sm:p-4">
            <button type="button" aria-label={`Collapse ${scene.title}`} onClick={() => setExpandedId(null)} className="absolute right-2 top-2 rounded-full bg-white/5 p-1 text-surface-200 hover:bg-white/15"><X className="h-3.5 w-3.5" /></button>
            {gallery.length > 1 && <button type="button" aria-label={`${galleryPaused ? 'Play' : 'Pause'} gallery for ${scene.title}`} onClick={() => setGalleryPaused(value => !value)} className="absolute right-8 top-2 rounded-full bg-white/5 p-1 text-surface-200 hover:bg-white/15">{galleryPaused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}</button>}
            <p className="truncate pr-12 text-[10px] uppercase tracking-wider text-accent-hover">{scene.subtitle}</p><h3 className="mt-1 line-clamp-2 pr-3 text-sm font-semibold leading-tight text-white">{scene.title}</h3>
            <p className="mt-1 text-[10px] text-surface-300">{[duration ? `${duration} min` : '', release].filter(Boolean).join(' · ')}</p>
            {cast.length > 0 && <p className="mt-2 truncate text-[11px] text-surface-200" title={cast.join(', ')}>{cast.join(', ')}</p>}
            <p className="mt-2 line-clamp-2 text-[11px] leading-relaxed text-surface-300">{loadingId === scene.id && !synopsis ? 'Loading details…' : synopsis || (failedId === scene.id ? 'Could not load more details. Try full scene details.' : 'No description available.')}</p>
            <button type="button" disabled={preview || disabled} onClick={() => onOpen(scene)} aria-label={`Scene details for ${scene.title}`} className="mt-auto flex items-center gap-1.5 self-start rounded-md bg-white px-3 py-1.5 text-[11px] font-semibold text-surface-950 enabled:hover:bg-white/80 disabled:opacity-60">{loadingId === scene.id ? <Loader2 className="h-3 w-3 animate-spin" /> : <Info className="h-3 w-3" />}Scene details</button>
          </motion.div>}
        </div>
        <p className="mt-2 truncate text-sm font-medium text-surface-100" title={scene.title}>{scene.title}</p><p className="mt-1 truncate text-[11px] text-surface-300">{scene.subtitle}{mode === 'resume' && scene.progress != null ? ` · ${scene.progress}% watched` : duration ? ` · ${duration} min` : ''}</p>
      </motion.div>
    })}</div> : <div className="mx-6 rounded-lg bg-surface-900/60 px-5 py-7 text-sm text-surface-300 sm:mx-8 lg:mx-10">{emptyMessage}</div>}
  </section>
}
