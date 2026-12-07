import { ShelvesPreview } from './LoadingPreview'
import { useEffect, useRef, useState } from 'react'
import { Loader2, Users } from 'lucide-react'
import { getActor, getActors, getHomeReleases, getScene, getStatistics, imageUrl, type Actor, type HomeRelease, type StatisticsRankedItem } from '../api/client'
import BrowseShelf, { type BrowseItem } from './BrowseShelf'
import { useAppStore } from '../store'

const pageSize = 24
function Portrait({ name, src }: { name: string; src: string }) {
  return <img src={src ? imageUrl(src) : '/ui/images/blank_female_profile.png'} alt="" className="h-20 w-20 shrink-0 rounded-full object-cover object-top sm:h-24 sm:w-24" onError={event => { event.currentTarget.onerror = null; event.currentTarget.src = '/ui/images/blank_female_profile.png' }} />
}

export default function ActorsOverview({ onManage }: { onManage: () => void }) {
  const [favourites, setFavourites] = useState<Actor[]>([])
  const [favouriteCount, setFavouriteCount] = useState(0)
  const [ranked, setRanked] = useState<StatisticsRankedItem[]>([])
  const [releases, setReleases] = useState<HomeRelease[]>([])
  const [hasMore, setHasMore] = useState(false)
  const [loading, setLoading] = useState(true)
  const [rankingLoading, setRankingLoading] = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)
  const [opening, setOpening] = useState(false)
  const [errors, setErrors] = useState<string[]>([])
  const [rankingError, setRankingError] = useState(false)
  const [message, setMessage] = useState('')
  const version = useRef(0)
  const actorRevision = useAppStore(state => state.actorListRevision)
  const sceneRevision = useAppStore(state => state.sceneListRevision)
  const openActorDetail = useAppStore(state => state.openActorDetail)
  const openSceneDetail = useAppStore(state => state.openSceneDetail)
  useEffect(() => {
    let active = true
    version.current++
    Promise.allSettled([getActors({ lists: ['favourite'], sort: 'name', order: 'asc', limit: 100 }), getHomeReleases('actress', pageSize)]).then(([actors, page]) => {
      if (!active) return
      if (actors.status === 'fulfilled') { setFavourites(actors.value.actors || []); setFavouriteCount(actors.value.results) }
      if (page.status === 'fulfilled') { setReleases(page.value.releases || []); setHasMore(page.value.has_more) }
      setErrors([actors, page].flatMap((result, index) => result.status === 'rejected' ? [['favourites', 'releases'][index]] : []))
      setLoading(false)
    })
    return () => { active = false; version.current++ }
  }, [actorRevision])
  useEffect(() => {
    let active = true
    getStatistics()
      .then(stats => {
        if (!active) return
        setRanked(stats.performers || [])
        setRankingError(false)
      })
      .catch(() => { if (active) setRankingError(true) })
      .finally(() => { if (active) setRankingLoading(false) })
    return () => { active = false }
  }, [actorRevision, sceneRevision])
  const loadErrors = rankingError ? [...errors, 'viewing insights'] : errors
  const loadMore = async () => {
    if (loadingMore) return
    const current = version.current
    setLoadingMore(true); setMessage('')
    try {
      const result = await getHomeReleases('actress', pageSize, releases.length)
      if (current === version.current) { setReleases(previous => { const ids = new Set(previous.map(item => item.id)); return [...previous, ...result.releases.filter(item => !ids.has(item.id))] }); setHasMore(result.has_more) }
    } catch { if (current === version.current) setMessage('Could not load more releases. Please try again.') }
    finally { setLoadingMore(false) }
  }
  const openScene = async (scene: BrowseItem) => {
    if (opening) return
    setOpening(true); setMessage('')
    try { openSceneDetail(await getScene(scene.id)) } catch { setMessage('Could not open this scene. Please try again.') } finally { setOpening(false) }
  }
  const openRanked = async (id: number) => {
    if (opening) return
    setOpening(true); setMessage('')
    try { openActorDetail(await getActor(id)) } catch { setMessage('Could not open this actor. Please try again.') } finally { setOpening(false) }
  }
  return <div className="-mx-6 -mt-6 mb-10 min-w-0 overflow-hidden bg-surface-950">
    <header className="relative overflow-hidden bg-gradient-to-br from-violet-950 via-surface-900 to-surface-950 px-6 py-12 sm:px-10 sm:py-16"><div className="absolute right-0 top-0 h-72 w-72 rounded-full bg-accent/10 blur-3xl" /><div className="relative max-w-3xl"><p className="text-xs font-semibold uppercase tracking-[.22em] text-accent-hover">Your collection</p><h1 className="mt-3 text-4xl font-bold tracking-tight text-white sm:text-6xl">Actors</h1><p className="mt-4 max-w-xl text-sm leading-relaxed text-surface-200 sm:text-base">Follow your favourite performers, discover their latest releases, and revisit the people you watch most.</p><p className="mt-6 text-sm text-surface-300">{favouriteCount} favourite {favouriteCount === 1 ? 'performer' : 'performers'}</p></div></header>
    {loading || rankingLoading ? <ShelvesPreview label="Loading actor overview" /> : <div className="space-y-10 py-9">
      {(loadErrors.length > 0 || message) && <p role="status" className="px-6 text-sm text-cyber-amber sm:px-10">{message || `Could not load ${loadErrors.join(', ')}. Please refresh to try again.`}</p>}
      <section className="px-6 sm:px-10"><div className="flex flex-wrap items-baseline justify-between gap-4"><div><h2 className="text-xl font-semibold text-white">Your favourites</h2><p className="mt-1 text-sm text-surface-400">Performers you follow</p></div><button type="button" onClick={onManage} className="text-sm text-accent-hover hover:underline">Manage favourites</button></div>{favourites.length ? <div className="mt-5 flex gap-5 overflow-x-auto pb-3">{favourites.map(actor => <button key={actor.id} type="button" onClick={() => openActorDetail(actor)} className="group w-28 shrink-0 text-center"><div className="mx-auto w-fit transition group-hover:scale-105"><Portrait name={actor.name} src={actor.image_url} /></div><span className="mt-2 block break-words text-sm font-medium text-surface-200 group-hover:text-white">{actor.name}</span></button>)}{favouriteCount > favourites.length && <button onClick={onManage} className="w-28 shrink-0 text-sm text-accent-hover">See all {favouriteCount}</button>}</div> : <p className="mt-5 text-sm text-surface-400">Choose favourites in the actor directory below to follow their releases.</p>}</section>
      <BrowseShelf title="New from your favourite actors" subtitle="Latest released scenes · newest first" items={releases.map(scene => ({ id: scene.id, title: scene.title, subtitle: scene.site || scene.studio, cover: scene.cover_url, releaseDate: scene.release_date }))} to="/scenes" action="Browse scenes" disabled={opening} onOpen={scene => void openScene(scene)} emptyMessage={favouriteCount ? 'No released scenes from your favourites yet.' : 'Favourite an actor to see their latest releases here.'} onLoadMore={hasMore ? () => void loadMore() : undefined} loadingMore={loadingMore} />
      <section className="px-6 sm:px-10"><h2 className="text-xl font-semibold text-white">Most watched</h2><p className="mt-1 text-sm text-surface-400">Unique scenes watched · all time</p>{ranked.length ? <ol className="mt-5 grid gap-x-8 gap-y-4 sm:grid-cols-2 xl:grid-cols-4">{ranked.map((actor, index) => <li key={actor.id}><button type="button" disabled={opening} onClick={() => void openRanked(actor.id)} className="group flex items-center gap-3 text-left"><span className="w-5 text-sm text-surface-500">{index + 1}</span><Portrait name={actor.name} src={actor.image_url} /><span className="min-w-0"><span className="block break-words font-medium text-surface-100 group-hover:text-accent-hover">{actor.name}</span><span className="mt-1 block text-xs text-surface-400">{actor.scenes} unique {actor.scenes === 1 ? 'scene' : 'scenes'} watched</span></span></button></li>)}</ol> : <p className="mt-5 flex items-center gap-2 text-sm text-surface-400"><Users className="h-4 w-4" />Your most-watched performers will appear here.</p>}</section>
    </div>}
  </div>
}
