import { useEffect, useRef, useState } from 'react'
import { useReducedMotion } from 'framer-motion'
import { imageUrl } from '../api/client'

type Slot = 0 | 1
type Layer = { url: string; ready: boolean }

// Keep the outgoing image opaque underneath the incoming image. Neither buffer
// is removed at the end of a fade, so cleanup cannot expose the background.
export default function FeaturedArtwork({ cover }: { cover?: string }) {
  const reducedMotion = useReducedMotion()
  const [layers, setLayers] = useState<[Layer | null, Layer | null]>([null, null])
  const [front, setFront] = useState<Slot>(0)
  const frontRef = useRef<Slot>(0)
  const lastReveal = useRef(0)
  const images = useRef<(HTMLImageElement | null)[]>([null, null])
  const url = cover ? imageUrl(cover, '1400x') : '/ui/images/blank.png'
  useEffect(() => {
    let cancelled = false
    let frame = 0
    let settleTimer: ReturnType<typeof setTimeout> | undefined
    const slot: Slot = frontRef.current === 0 ? 1 : 0
    const preload = new Image()
    const load = async () => {
      try { await preload.decode() } catch { /* onload still confirms a usable image. */ }
      // Rapid clicks must not overwrite the opaque backing buffer while the
      // current front is still fading in.
      const remaining = 850 - (performance.now() - lastReveal.current)
      if (remaining > 0 && !reducedMotion) await new Promise<void>(resolve => { settleTimer = setTimeout(resolve, remaining) })
      if (cancelled) return
      setLayers(previous => {
        const next = [...previous] as [Layer | null, Layer | null]
        next[slot] = { url: preload.src, ready: false }
        return next
      })
      // Wait for React to commit the hidden buffer and decode that element too.
      const reveal = async () => {
        const image = images.current[slot]
        if (cancelled) return
        if (!image || image.src !== preload.src) { frame = requestAnimationFrame(() => void reveal()); return }
        try { await image.decode() } catch { return }
        if (cancelled) return
        void getComputedStyle(image).opacity
        frame = requestAnimationFrame(() => {
          if (cancelled) return
          lastReveal.current = performance.now()
          frontRef.current = slot
          setFront(slot)
          setLayers(previous => {
            const next = [...previous] as [Layer | null, Layer | null]
            next[slot] = { url: preload.src, ready: true }
            return next
          })
        })
      }
      frame = requestAnimationFrame(() => void reveal())
    }
    preload.onload = () => void load()
    preload.onerror = () => {
      if (!cancelled && preload.getAttribute('src') !== '/ui/images/blank.png') preload.src = '/ui/images/blank.png'
    }
    preload.src = url
    return () => { cancelled = true; cancelAnimationFrame(frame); clearTimeout(settleTimer); preload.onload = null; preload.onerror = null }
  }, [url, reducedMotion])
  return <div aria-hidden="true" className="absolute inset-0 -z-20 bg-gradient-to-br from-accent/30 via-surface-800 to-surface-950" data-featured-artwork>
    {([0, 1] as Slot[]).map(slot => <img key={slot} ref={image => { images.current[slot] = image }} src={layers[slot]?.url} alt="" className="absolute inset-0 h-full w-full object-cover object-center" data-featured-slot={slot} data-featured-current={slot === front && layers[slot]?.ready ? 'true' : undefined} style={{ opacity: layers[slot]?.ready ? 1 : 0, zIndex: slot === front ? 2 : 1, transition: layers[slot]?.ready && !reducedMotion ? 'opacity 850ms ease-in-out' : 'none', willChange: 'opacity' }} />)}
  </div>
}
