import { getScenes, type DiscoveryCategory, type Scene } from '../api/client'
import type { BrowseItem } from '../components/BrowseShelf'
import { additionalFavouriteBoost, favouriteActresses } from './discovery-favourites'

export type SimilarRecommendation = BrowseItem & { reason: string; diversitySite?: string; newFavourite?: boolean }

export async function similarRecommendations(seeds: Scene[], categories: DiscoveryCategory[], availableOnly: boolean, lessRecent: { actresses: Set<string>; sites: Set<string> } = { actresses: new Set(), sites: new Set() }, intent: { inProgress: Set<number>; watchLater: Set<number> } = { inProgress: new Set(), watchLater: new Set() }): Promise<SimilarRecommendation[]> {
  const filters = { is_watched: false, is_in_progress: false, ...(availableOnly ? { is_available: true } : {}), sort: 'random', limit: 30 }
  const groups = await Promise.all(seeds.map(async seed => {
    const seedTags = new Set((seed.tags || []).map(tag => tag.name))
    const matchedCategories = categories.filter(category => category.groups[0]?.some(tag => seedTags.has(tag)) && !(category.exclude_tags || []).some(tag => seedTags.has(tag)))
    const cast = (seed.cast || []).map(actor => actor.name).filter(Boolean)
    const queries: Promise<{ scenes: Scene[]; results: number }>[] = []
    if (cast.length) queries.push(getScenes({ ...filters, cast }))
    if (seed.site?.trim()) queries.push(getScenes({ ...filters, sites: [seed.site] }))
    if (matchedCategories.length) queries.push(getScenes({ ...filters, tags: matchedCategories.flatMap(category => category.groups[0]) }))
    const responses = await Promise.allSettled(queries)
    if (responses.some(result => result.status === 'rejected')) throw new Error('Could not load similar scenes')
    const candidates = new Map<number, Scene>()
    for (const response of responses) if (response.status === 'fulfilled') for (const scene of response.value.scenes || []) candidates.set(scene.id, scene)
    return [...candidates.values()].flatMap(scene => {
      if (scene.id === seed.id) return []
      const sceneTags = new Set((scene.tags || []).map(tag => tag.name))
      const sharedTags = matchedCategories.filter(category => category.groups[0]?.some(tag => sceneTags.has(tag)) && !(category.exclude_tags || []).some(tag => sceneTags.has(tag))).map(category => category.names[0])
      const sharedCast = (scene.cast || []).filter(actor => cast.includes(actor.name))
      const sharedSite = !!seed.site?.trim() && scene.site === seed.site
      const signals = sharedTags.length + (sharedCast.length ? 1 : 0) + (sharedSite ? 1 : 0)
      const favourites = favouriteActresses(scene.cast || [])
      const score = sharedTags.length * 3 + (sharedCast.length ? (sharedCast.some(actor => actor.favourite) ? 5 : 4) : 0) + (sharedSite ? 1 : 0) + additionalFavouriteBoost(favourites.length)
      if (signals < 2 || score < 4) return []
      // Recency only breaks close ranking ties; it cannot create a match.
      const variety = (sharedCast.some(actor => lessRecent.actresses.has(actor.name)) ? 0.5 : 0) + (sharedSite && lessRecent.sites.has(scene.site) ? 0.5 : 0)
      const why = [...new Set([...sharedCast.slice(0, 2).map(actor => actor.name), ...favourites.slice(0, 2)])].concat(sharedTags.slice(0, 2), sharedSite ? [seed.site] : [])
      const recommendation: SimilarRecommendation = { id: scene.id, title: scene.title, subtitle: scene.site || scene.studio || '', cover: scene.cover_url, duration: scene.duration, synopsis: scene.synopsis, cast: scene.cast?.map(actor => actor.name), releaseDate: scene.release_date_text, images: scene.images, diversitySite: scene.site, reason: `${seed.favourite ? 'Because you liked' : intent.inProgress.has(seed.id) ? 'Because you started' : intent.watchLater.has(seed.id) ? 'Because you saved' : 'Because you watched'} ${seed.title} · ${why.join(', ')}` }
      return [{ recommendation, score: score + variety }]
    }).sort((a, b) => b.score - a.score).slice(0, 12).map(row => row.recommendation)
  }))
  const seen = new Set<number>(), result: SimilarRecommendation[] = []
  while (result.length < 18 && groups.some(group => group.length)) {
    for (const group of groups) {
      while (group.length && seen.has(group[0].id)) group.shift()
      const next = group.shift()
      if (next && result.length < 18) { seen.add(next.id); result.push(next) }
    }
  }
  return result
}
