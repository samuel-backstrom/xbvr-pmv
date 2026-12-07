import { ShelvesPreview } from '../components/LoadingPreview'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Film, Loader2, Search, Star } from 'lucide-react'
import { getHomeSites, getHomeReleases, getScene, getSites, getStatistics, imageUrl, setFavouriteSite, type HomeStudio, type HomeRelease, type Site, type StatisticsRankedItem } from '../api/client'
import BrowseShelf, { type BrowseItem } from '../components/BrowseShelf'
import siteIcons from '../lib/studio-icons.json'
import { useAppStore } from '../store'

const pageSize = 24
const siteLink = (name: string) => `/scenes?${new URLSearchParams({ site: name })}`
const browseItem = (scene: HomeRelease): BrowseItem => ({ id: scene.id, title: scene.title, subtitle: scene.site || scene.studio, cover: scene.cover_url, releaseDate: scene.release_date })

function SiteArt({ name, sites }: { name: string; sites: Site[] }) {
  const [broken, setBroken] = useState(false)
  const normalized = name.toLowerCase()
  const site = sites.find(item => item.name.toLowerCase() === normalized) || sites.find(item => item.name.toLowerCase().startsWith(`${normalized} (`))
  const src = (siteIcons as Record<string, string>)[name] || (site?.avatar_url ? imageUrl(site.avatar_url) : '')
  useEffect(() => setBroken(false), [src])
  return <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden p-2 sm:h-20 sm:w-20">{src && !broken ? <img src={src} alt="" className="h-full w-full object-contain" onError={() => setBroken(true)} /> : <Film aria-hidden="true" className="h-7 w-7 text-surface-500" />}</div>
}

export default function Sites() {
  const [sites, setSites] = useState<HomeStudio[]>([])
  const [siteCatalog, setSiteCatalog] = useState<Site[]>([])
  const [ranked, setRanked] = useState<StatisticsRankedItem[]>([])
  const [releases, setReleases] = useState<HomeRelease[]>([])
  const [hasMore, setHasMore] = useState(false)
  const [loading, setLoading] = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)
  const [busy, setBusy] = useState<string | null>(null)
  const [opening, setOpening] = useState(false)
  const [search, setSearch] = useState('')
  const [errors, setErrors] = useState<string[]>([])
  const [message, setMessage] = useState('')
  const version = useRef(0)
  const openSceneDetail = useAppStore(state => state.openSceneDetail)
  useEffect(() => {
    let active = true
    Promise.allSettled([getHomeSites(), getHomeReleases('site', pageSize), getStatistics(), getSites()]).then(([home, releasePage, stats, siteData]) => {
      if (!active) return
      if (home.status === 'fulfilled') setSites(home.value || [])
      if (releasePage.status === 'fulfilled') { setReleases(releasePage.value.releases || []); setHasMore(releasePage.value.has_more) }
      if (stats.status === 'fulfilled') setRanked(stats.value.sites || [])
      if (siteData.status === 'fulfilled') setSiteCatalog(siteData.value || [])
      setErrors([home, releasePage, stats, siteData].flatMap((result, index) => result.status === 'rejected' ? [['sites', 'releases', 'viewing insights', 'site artwork'][index]] : []))
      setLoading(false)
    })
    return () => { active = false; version.current++ }
  }, [])
  const favourites = sites.filter(site => site.favourite)
  const filtered = useMemo(() => sites.filter(site => site.name.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase())), [sites, search])
  const toggle = async (site: HomeStudio) => {
    if (busy) return
    setBusy(site.name); setMessage('')
    try {
      const updated = await setFavouriteSite({ name: site.name, favourite: !site.favourite })
      setSites(current => current.map(item => item.name === updated.name ? updated : item))
      const requestVersion = ++version.current
      try {
        const page = await getHomeReleases('site', pageSize)
        if (version.current === requestVersion) { setReleases(page.releases || []); setHasMore(page.has_more) }
      } catch { if (version.current === requestVersion) { setReleases([]); setHasMore(false); setMessage('Favourite saved, but releases could not be refreshed.') } }
    } catch { setMessage('Could not update this favourite. Please try again.') }
    finally { setBusy(null) }
  }
  const loadMore = async () => {
    if (loadingMore || busy) return
    setLoadingMore(true); setMessage('')
    const requestVersion = version.current
    try {
      const page = await getHomeReleases('site', pageSize, releases.length)
      if (version.current === requestVersion) {
        setReleases(current => { const ids = new Set(current.map(scene => scene.id)); return [...current, ...page.releases.filter(scene => !ids.has(scene.id))] })
        setHasMore(page.has_more)
      }
    } catch { if (version.current === requestVersion) setMessage('Could not load more releases. Please try again.') }
    finally { setLoadingMore(false) }
  }
  const open = async (scene: BrowseItem) => {
    if (opening) return
    setOpening(true); setMessage('')
    try { openSceneDetail(await getScene(scene.id)) } catch { setMessage('Could not open this scene. Please try again.') } finally { setOpening(false) }
  }
  if (loading) return <ShelvesPreview label="Loading sites" />
  return <div className="-m-6 min-h-screen min-w-0 overflow-hidden bg-surface-950 pb-16">
    <header className="relative overflow-hidden bg-gradient-to-br from-violet-950 via-surface-900 to-surface-950 px-6 py-12 sm:px-10 sm:py-16">
      <div className="absolute right-0 top-0 h-72 w-72 rounded-full bg-accent/10 blur-3xl" />
      <div className="relative max-w-3xl"><p className="text-xs font-semibold uppercase tracking-[.22em] text-accent-hover">Your collection</p><h1 className="mt-3 text-4xl font-bold tracking-tight text-white sm:text-6xl">Sites</h1><p className="mt-4 max-w-xl text-sm leading-relaxed text-surface-200 sm:text-base">Follow the sites you love, discover their latest releases, and revisit the ones you watch most.</p><p className="mt-6 text-sm text-surface-300">{favourites.length} favourite {favourites.length === 1 ? 'site' : 'sites'} <span className="mx-2 text-surface-600">·</span> {sites.length} in your collection</p></div>
    </header>
    {(errors.length > 0 || message) && <p role="status" className="px-6 pt-5 text-sm text-cyber-amber sm:px-10">{message || `Could not load ${errors.join(', ')}. Please refresh to try again.`}</p>}
    <div className="space-y-10 pt-9">
      <section className="px-6 sm:px-10"><div className="flex items-baseline justify-between gap-4"><div><h2 className="text-xl font-semibold text-white">Your favourites</h2><p className="mt-1 text-sm text-surface-400">Sites you follow</p></div><a href="#site-directory" className="text-sm text-accent-hover hover:underline">Manage favourites</a></div>
        {favourites.length ? <div className="mt-5 flex gap-5 overflow-x-auto pb-3">{favourites.map(site => <Link key={site.name} to={siteLink(site.name)} className="group w-28 shrink-0 text-center"><div className="mx-auto w-fit transition group-hover:scale-105"><SiteArt name={site.name} sites={siteCatalog} /></div><span className="mt-2 block break-words text-sm font-medium text-surface-200 group-hover:text-white">{site.name}</span></Link>)}</div> : <p className="mt-5 text-sm text-surface-400">Choose favourites in the directory below to follow their releases.</p>}
      </section>
      <BrowseShelf title="New from your favourite sites" subtitle="Latest released scenes · newest first" items={releases.map(browseItem)} to="/scenes" disabled={opening} onOpen={scene => void open(scene)} emptyMessage={favourites.length ? 'No released scenes from your favourite sites yet.' : 'Favourite a site to see its latest releases here.'} onLoadMore={hasMore ? () => void loadMore() : undefined} loadingMore={loadingMore} loadMoreDisabled={busy !== null} />
      <section className="px-6 sm:px-10"><h2 className="text-xl font-semibold text-white">Most watched</h2><p className="mt-1 text-sm text-surface-400">Unique scenes watched · all time</p>{ranked.length ? <ol className="mt-5 grid gap-x-8 gap-y-4 sm:grid-cols-2 xl:grid-cols-4">{ranked.map((site, index) => <li key={site.name}><Link to={siteLink(site.name)} className="group flex items-center gap-3"><span className="w-5 text-sm text-surface-500">{index + 1}</span><SiteArt name={site.name} sites={siteCatalog} /><span className="min-w-0"><span className="block break-words font-medium text-surface-100 group-hover:text-accent-hover">{site.name}</span><span className="mt-1 block text-xs text-surface-400">{site.scenes} unique {site.scenes === 1 ? 'scene' : 'scenes'} watched</span></span></Link></li>)}</ol> : <p className="mt-5 text-sm text-surface-400">Your most-watched sites will appear here.</p>}</section>
      <section id="site-directory" className="scroll-mt-6 px-6 sm:px-10"><div className="flex flex-wrap items-end justify-between gap-4"><div><h2 className="text-xl font-semibold text-white">All sites</h2><p className="mt-1 text-sm text-surface-400">Browse your collection and choose favourites</p></div><label className="flex w-full items-center gap-2 rounded-lg border border-surface-700 bg-surface-900 px-3 py-2 sm:w-72"><Search className="h-4 w-4 text-surface-400" /><input value={search} onChange={event => setSearch(event.target.value)} aria-label="Search sites" placeholder="Search sites…" className="w-full bg-transparent text-sm text-surface-100 outline-none" /></label></div>
        {filtered.length ? <div className="mt-5 grid gap-x-6 sm:grid-cols-2 xl:grid-cols-3">{filtered.map(site => <div key={site.name} className="flex items-center gap-3 border-b border-surface-800 py-3"><Link to={siteLink(site.name)} className="group flex min-w-0 flex-1 items-center gap-3"><SiteArt name={site.name} sites={siteCatalog} /><span className="min-w-0 break-words text-sm font-medium text-surface-200 group-hover:text-white">{site.name}</span></Link><button type="button" disabled={busy !== null} aria-label={`${site.favourite ? 'Remove' : 'Add'} ${site.name} ${site.favourite ? 'from' : 'to'} favourites`} aria-pressed={site.favourite} onClick={() => void toggle(site)} className="rounded-full p-2 text-surface-400 hover:bg-surface-800 hover:text-cyber-amber disabled:opacity-50">{busy === site.name ? <Loader2 className="h-5 w-5 animate-spin" /> : <Star className={`h-5 w-5 ${site.favourite ? 'fill-cyber-amber text-cyber-amber' : ''}`} />}</button></div>)}</div> : <p className="mt-6 text-sm text-surface-400">{search ? 'No sites match your search.' : 'No sites in your collection yet.'}</p>}
      </section>
    </div>
  </div>
}
