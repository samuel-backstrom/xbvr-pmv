import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useIsPresent, useReducedMotion } from 'framer-motion'
import { imageUrl } from '../api/client'

export function sceneGalleryUrls(images: string | undefined, cover: string): string[] {
  if (!images) return []
  try {
    const parsed: unknown = JSON.parse(images)
    if (!Array.isArray(parsed)) return []
    const seen = new Set<string>()
    return parsed.flatMap(image => {
      if (!image || typeof image !== 'object' || typeof image.url !== 'string' || image.type === 'cover') return []
      const url = image.url.trim()
      if (!url || url === cover.trim() || seen.has(url)) return []
      seen.add(url)
      return [url]
    })
  } catch { return [] }
}

function shuffle(urls: string[], previous?: string) {
  const deck = [...urls]
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[deck[i], deck[j]] = [deck[j], deck[i]]
  }
  // Exhaust every image before repeating, including across reshuffles.
  if (deck.length > 1 && deck[0] === previous) [deck[0], deck[1]] = [deck[1], deck[0]]
  return deck
}

type Slot = 0 | 1
type Layer = { url: string; ready: boolean }
type PendingSlide = { deck: string[]; index: number; url: string; slot: Slot }
type GalleryState = {
  deck: string[]; index: number; front: Slot
  layers: [Layer | null, Layer | null]; pending: PendingSlide | null
}

export default function SceneGallerySlideshow({ urls, paused, title, fallback }: { urls: string[]; paused: boolean; title: string; fallback: ReactNode }) {
  const reducedMotion = useReducedMotion()
  const isPresent = useIsPresent()
  const alive = useRef(true)
  const paintFrames = useRef(new Set<number>())
  const buffers = useRef<(HTMLImageElement | null)[]>([null, null])
  const [slide, setSlide] = useState<GalleryState>(() => {
    const deck = shuffle(urls)
    return { deck, index: 0, front: 0, layers: [deck[0] ? { url: deck[0], ready: false } : null, null], pending: null }
  })
  useEffect(() => {
    alive.current = true
    return () => { alive.current = false; paintFrames.current.forEach(frame => cancelAnimationFrame(frame)) }
  }, [])
  const current = slide.deck[slide.index]
  const frontReady = slide.layers[slide.front]?.ready === true
  const removeFailed = (url: string) => setSlide(previous => {
    const deck = previous.deck.filter(value => value !== url)
    const active = previous.layers[previous.front]?.url
    const position = active ? deck.indexOf(active) : -1
    const index = position >= 0 ? position : Math.max(0, Math.min(previous.index, deck.length - 1))
    const layers = previous.layers.map(layer => layer?.url === url ? null : layer) as GalleryState['layers']
    if (!layers[previous.front] && deck[index]) layers[previous.front] = { url: deck[index], ready: false }
    let pending = previous.pending
    if (pending?.url === url) pending = null
    else if (pending) {
      const nextDeck = pending.deck.filter(value => value !== url)
      pending = { ...pending, deck: nextDeck, index: nextDeck.indexOf(pending.url) }
    }
    return { ...previous, deck, index, layers, pending }
  })
  const loaded = async (image: HTMLImageElement, slot: Slot, url: string) => {
    try { await image.decode() } catch { /* The load event can precede explicit decoding support. */ }
    if (!alive.current || image.getAttribute('src') !== imageUrl(url, '700x')) return
    // Flush the hidden buffer's zero opacity before starting its fade, including
    // cache hits that load before the browser's next paint.
    void getComputedStyle(image).opacity
    const frame = requestAnimationFrame(() => {
      paintFrames.current.delete(frame)
      if (!alive.current) return
      setSlide(previous => {
        if (previous.layers[slot]?.url !== url || previous.layers[slot]?.ready) return previous
        const layers = [...previous.layers] as GalleryState['layers']
        layers[slot] = { url, ready: true }
        if (previous.pending?.slot === slot && previous.pending.url === url) {
          return { ...previous, deck: previous.pending.deck, index: previous.pending.index, front: slot, layers, pending: null }
        }
        return { ...previous, layers }
      })
    })
    paintFrames.current.add(frame)
  }
  useEffect(() => {
    const pending = slide.pending
    const image = pending ? buffers.current[pending.slot] : null
    // A buffer can already contain the next URL after reshuffling. Its src does
    // not change in that case, so the browser will not emit another load event.
    if (pending && image?.complete && image.naturalWidth > 0 && image.getAttribute('src') === imageUrl(pending.url, '700x')) void loaded(image, pending.slot, pending.url)
  }, [slide.pending])
  useEffect(() => {
    if (paused || !isPresent || slide.deck.length < 2 || !frontReady || slide.pending) return
    let timer: number | undefined
    let cancelled = false, ready = false, due = false
    const deck = slide.index + 1 < slide.deck.length ? slide.deck : shuffle(slide.deck, current)
    const index = slide.index + 1 < slide.deck.length ? slide.index + 1 : 0
    const url = deck[index]
    const nextImage = new Image()
    const advance = () => {
      if (cancelled || !ready || !due || document.hidden) return
      setSlide(previous => {
        if (previous.pending) return previous
        const slot: Slot = previous.front === 0 ? 1 : 0
        const layers = [...previous.layers] as GalleryState['layers']
        layers[slot] = { url, ready: false }
        return { ...previous, layers, pending: { deck, index, url, slot } }
      })
    }
    nextImage.onload = async () => {
      try { await nextImage.decode() } catch { /* Retain the visible buffer until the new element loads. */ }
      ready = true
      advance()
    }
    nextImage.onerror = () => { if (!cancelled) removeFailed(url) }
    nextImage.src = imageUrl(url, '700x')
    const schedule = () => {
      window.clearTimeout(timer); due = false
      if (!document.hidden) timer = window.setTimeout(() => { due = true; advance() }, 3000)
    }
    schedule()
    document.addEventListener('visibilitychange', schedule)
    return () => {
      cancelled = true; window.clearTimeout(timer)
      nextImage.onload = null; nextImage.onerror = null
      document.removeEventListener('visibilitychange', schedule)
    }
  }, [slide.deck, slide.index, slide.front, slide.pending, current, frontReady, paused, isPresent])
  return <div className="relative isolate h-full w-full" style={{ transform: 'translateZ(0)', backfaceVisibility: 'hidden' }} role="img" aria-label={`Gallery for ${title}`}>
    {fallback}
    {/* Two permanent image elements: no removal, reordering, source change or
        state update occurs when the fade finishes. The old buffer stays opaque. */}
    {([0, 1] as Slot[]).map(slot => {
      const layer = slide.layers[slot]
      return <img key={slot} ref={image => { buffers.current[slot] = image }} data-gallery-slot={slot} data-gallery-frame={layer?.url} data-gallery-current={slot === slide.front && layer?.ready ? 'true' : undefined} src={layer?.url ? imageUrl(layer.url, '700x') : undefined} alt="" className="absolute inset-0 h-full w-full object-cover" style={{ opacity: layer?.ready ? 1 : 0, zIndex: slot === slide.front ? 2 : 1, transition: layer?.ready && !reducedMotion ? 'opacity 600ms ease-in-out' : 'none', willChange: 'opacity', transform: 'translateZ(0)', backfaceVisibility: 'hidden' }} onLoad={event => { if (layer) void loaded(event.currentTarget, slot, layer.url) }} onError={() => { if (layer) removeFailed(layer.url) }} />
    })}
    {current && <span aria-hidden="true" className="absolute left-2 top-2 z-[3] rounded-full bg-black/65 px-2 py-1 text-[9px] text-white/90">Gallery · {slide.index + 1}/{slide.deck.length}</span>}
  </div>
}
