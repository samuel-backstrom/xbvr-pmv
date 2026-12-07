import type { DiscoveryCache, Scene } from '../api/client'
import type { BrowseItem } from '../components/BrowseShelf'

export type Recommendation = BrowseItem & { reason: string; diversitySite?: string; newFavourite?: boolean }
export function sceneItem(s: Scene, reason: string): Recommendation {
  return { id: s.id, title: s.title, subtitle: s.site || s.studio || '', cover: s.cover_url, duration: s.duration, progress: s.watch_progress_percent, synopsis: s.synopsis, cast: s.cast?.map(a => a.name), releaseDate: s.release_date_text, images: s.images, diversitySite: s.site, reason }
}

// Keep the recommendation order stable, while updating personal choices and
// removing scenes that have been hidden, deleted, watched or lost their file.
export function restoreDiscoveryCache(cache: DiscoveryCache<Recommendation>, progress: Scene[] | null, saved: Scene[] | null, availableOnly: boolean, now = Date.now()): Recommendation[] {
  const states = new Map(cache.states.map(state => [state.id, state]))
  const progressMap = new Map((progress || []).map(scene => [scene.id, scene]))
  const savedMap = new Map((saved || []).map(scene => [scene.id, scene]))
  const previousProgress = new Set(cache.in_progress_ids || [])
  const previousSaved = new Set(cache.watch_later_ids || [])
  const items: Recommendation[] = []
  const seen = new Set<number>()
  for (const cached of cache.items) {
    const state = states.get(cached.id)
    if (!state || state.is_hidden || (availableOnly && !state.is_available) || seen.has(cached.id)) continue
    let next: Recommendation | undefined
    if (progressMap.has(cached.id) && (cached.reason === 'Continue watching' || !previousProgress.has(cached.id))) next = sceneItem(progressMap.get(cached.id)!, 'Continue watching')
    else if (savedMap.has(cached.id) && (cached.reason === 'Saved to Watch Later' || !previousSaved.has(cached.id))) next = sceneItem(savedMap.get(cached.id)!, 'Saved to Watch Later')
    else if (cached.reason === 'Continue watching') { if (state.is_in_progress) next = cached }
    else if (cached.reason === 'Saved to Watch Later') { if (state.watchlist) next = cached }
    else if (!state.is_watched && !state.is_in_progress) {
      // The seven-day exception must stop applying when its release ages out.
      const released = cached.releaseDate ? Date.parse(cached.releaseDate) : NaN
      if (!cached.newFavourite || (Number.isFinite(released) && released <= now && released >= now - 7 * 86400000)) next = cached
    }
    if (next) { items.push(next); seen.add(next.id) }
  }
  const added = [
    ...(progress || []).filter(scene => !previousProgress.has(scene.id)).map(scene => sceneItem(scene, 'Continue watching')),
    ...(saved || []).filter(scene => !previousSaved.has(scene.id)).map(scene => sceneItem(scene, 'Saved to Watch Later')),
  ]
  for (const next of added) {
    if (seen.has(next.id)) continue
    // Make room for new personal choices without discarding existing choices.
    if (items.length >= 30) {
      let replace = items.length - 1
      while (replace >= 0 && (items[replace].reason === 'Continue watching' || items[replace].reason === 'Saved to Watch Later')) replace--
      if (replace < 0) break
      seen.delete(items[replace].id); items.splice(replace, 1)
    }
    items.splice(Math.min(2, items.length), 0, next)
    seen.add(next.id)
  }
  return items
}
