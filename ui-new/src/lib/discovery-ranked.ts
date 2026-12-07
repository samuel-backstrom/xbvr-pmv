import type { DiscoveryCategory, Scene, StatisticsResponse } from '../api/client'
import type { SimilarRecommendation } from './discovery-similar'
import { additionalFavouriteBoost, favouriteActresses, favouriteNames } from './discovery-favourites'

type Profile = { categories: DiscoveryCategory[]; favouriteSites: Set<string>; oldActresses: Set<string>; oldSites: Set<string>; stats: StatisticsResponse | null; intentScenes?: Scene[] }
type Ranked = { scene: Scene; score: number; tags: string[]; favActress?: string; favSite: boolean; oldName?: string; watchedActor?: string; hasContentSignal: boolean; actorContext?: string; unfamiliar: boolean }
const norm = (s: string) => s.trim().toLocaleLowerCase()
const time = (value?: string) => { const date = value ? Date.parse(value) : NaN; return Number.isFinite(date) ? date : 0 }

export function rankDiscovery(pool: Scene[], profile: Profile, now = Date.now()): SimilarRecommendation[][] {
  const watchedActors = new Set((profile.stats?.performers || []).map(actor => norm(actor.name)))
  const watchedSites = new Set((profile.stats?.sites || []).map(site => norm(site.name)))
  const favSites = new Set([...profile.favouriteSites].map(norm))
  const oldActors = new Set([...profile.oldActresses].map(norm))
  const oldSites = new Set([...profile.oldSites].map(norm))
  const intentActors = new Set((profile.intentScenes || []).flatMap(scene => (scene.cast || []).map(actor => norm(actor.name))))
  const intentCategories = new Set((profile.intentScenes || []).flatMap(scene => {
    const names = new Set((scene.tags || []).map(tag => tag.name))
    return profile.categories.filter(category => category.groups[0]?.some(tag => names.has(tag)) && !(category.exclude_tags || []).some(tag => names.has(tag))).map(category => category.names[0])
  }))
  const unique = [...new Map(pool.map(scene => [scene.id, scene])).values()]
  const ranked: Ranked[] = unique.map(scene => {
    const cast = scene.cast || [], name = norm(scene.site || '')
    const favouriteCast = favouriteActresses(cast)
    const favActress = favouriteNames(favouriteCast) || undefined
    const favSite = !!name && favSites.has(name)
    const watchedActor = cast.find(actor => watchedActors.has(norm(actor.name)))?.name
    const watchedSite = !!name && watchedSites.has(name)
    const sceneTags = new Set((scene.tags || []).map(tag => tag.name))
    const tags = profile.categories.filter(category => category.groups[0]?.some(tag => sceneTags.has(tag)) && !(category.exclude_tags || []).some(tag => sceneTags.has(tag))).map(category => category.names[0])
    const oldActress = cast.find(actor => oldActors.has(norm(actor.name)))?.name
    const oldName = oldActress
    const actorContext = tags[0] || (favSite || watchedSite ? scene.site : undefined)
    const hasContentSignal = !!favActress || !!watchedActor || !!oldActress || tags.length > 0
    const intentMatch = cast.some(actor => intentActors.has(norm(actor.name))) || tags.some(tag => intentCategories.has(tag))
    // A saved or in-progress scene is a modest supporting signal, never a site-only match.
    // Explicit favourites are substantially stronger than watched history.
    const score = (favActress ? 8 + additionalFavouriteBoost(favouriteCast.length) : 0) + (favSite ? 7 : 0) + (watchedActor ? 2 : 0) + (watchedSite ? 2 : 0) + Math.min(tags.length, 3) * 2 + (intentMatch ? 1 : 0) + (hasContentSignal && name && oldSites.has(name) ? 0.5 : 0)
    const unfamiliar = cast.length > 0 && cast.some(actor => !actor.favourite && !watchedActors.has(norm(actor.name))) && !!name && !favSite && !watchedSite
    return { scene, score, tags, favActress, favSite, oldName, watchedActor, hasContentSignal, actorContext, unfamiliar }
  }).sort((a, b) => b.score - a.score)
  const toItem = ({ scene }: Ranked, reason: string): SimilarRecommendation => ({ id: scene.id, title: scene.title, subtitle: scene.site || scene.studio || '', cover: scene.cover_url, duration: scene.duration, synopsis: scene.synopsis, cast: scene.cast?.map(actor => actor.name), releaseDate: scene.release_date_text, images: scene.images, diversitySite: scene.site, reason })
  const strongest = (entry: Ranked) => entry.favActress || entry.watchedActor || entry.oldName || entry.tags[0] || 'your viewing history'
  const years2 = 2 * 365.25 * 86400000, days90 = 90 * 86400000
  const newFavourites = ranked.filter(x => (x.favActress || x.favSite) && time(x.scene.release_date_text) > 0 && time(x.scene.release_date_text) <= now && time(x.scene.release_date_text) >= now - 7 * 86400000).map(x => ({ ...toItem(x, x.favActress ? `New from ${x.favActress}` : `New from ${x.scene.site}`), newFavourite: true }))
  const favourites = ranked.filter(x => (x.favActress && x.actorContext) || (!x.favActress && x.favSite && x.hasContentSignal)).map(x => toItem(x, x.favActress ? `Because you like ${x.favActress} · ${x.actorContext}` : `Because you like ${x.scene.site} · ${x.watchedActor || x.oldName || x.tags[0]}`))
  const rediscover = ranked.filter(x => x.oldName && x.actorContext && x.score >= 2).map(x => toItem(x, `Because you watched ${x.oldName} · ${x.actorContext}`))
  const gems = ranked.filter(x => x.hasContentSignal && (!x.favActress && !x.oldName || !!x.actorContext) && x.score >= 4 && time(x.scene.release_date_text) > 0 && time(x.scene.release_date_text) <= now - years2).map(x => toItem(x, `An older discovery for you · ${strongest(x)}`))
  const fresh = ranked.filter(x => x.unfamiliar && x.tags.length >= 1).map(x => toItem(x, `Explore ${x.scene.site} · because you watched ${x.tags[0]}`))
  const recent = ranked.filter(x => x.hasContentSignal && (!x.favActress && !x.oldName || !!x.actorContext) && x.score >= 2 && time(x.scene.added_date) > 0 && time(x.scene.added_date) <= now && time(x.scene.added_date) >= now - days90).map(x => toItem(x, `Recently added for you · ${strongest(x)}`))
  return [newFavourites, favourites, rediscover, gems, fresh, recent]
}
