// Reorder a small window so repeated cast and sites don't dominate the rail.
// The window preserves the broad relevance and recommendation mix upstream.
export function diversify<T extends { cast?: string[]; diversitySite?: string }>(items: T[]): T[] {
  const remaining = [...items]
  const result: T[] = []
  const normalize = (value: string) => value.trim().toLocaleLowerCase()
  while (remaining.length) {
    const recent = result.slice(-4)
    const cast = new Set(recent.flatMap(item => item.cast || []).map(normalize).filter(Boolean))
    const sites = new Set(recent.map(item => normalize(item.diversitySite || '')).filter(Boolean))
    let best = 0, bestPenalty = Infinity
    for (let index = 0; index < Math.min(8, remaining.length); index++) {
      const candidate = remaining[index]
      const repeatedCast = (candidate.cast || []).some(name => cast.has(normalize(name)))
      const repeatedSite = !!candidate.diversitySite && sites.has(normalize(candidate.diversitySite))
      const penalty = (repeatedCast ? 2 : 0) + (repeatedSite ? 1 : 0)
      if (penalty < bestPenalty) { best = index; bestPenalty = penalty }
      if (penalty === 0) break
    }
    result.push(remaining.splice(best, 1)[0])
  }
  return result
}

// Preserve the positions of explicit user choices while showing recent releases
// ahead of undated and older recommendations. Older matches remain available.
export function preferRecent<T extends { reason: string; releaseDate?: string; newFavourite?: boolean }>(items: T[], now = new Date()): T[] {
  const cutoff = new Date(now)
  cutoff.setFullYear(cutoff.getFullYear() - 3)
  const priority = (item: T) => {
    const date = item.releaseDate ? Date.parse(item.releaseDate) : NaN
    if (item.newFavourite) return 0
    if (!Number.isFinite(date) || date > now.getTime()) return 2
    return date >= cutoff.getTime() ? 1 : 3
  }
  const isSaved = (item: T) => item.reason === 'Continue watching' || item.reason === 'Saved to Watch Later'
  const ranked = items.filter(item => !isSaved(item)).map((item, index) => ({ item, index, priority: priority(item) }))
    .sort((a, b) => a.priority - b.priority || a.index - b.index)
  let index = 0
  return items.map(item => isSaved(item) ? item : ranked[index++].item)
}
