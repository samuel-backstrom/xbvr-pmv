import { ShelvesPreview } from './LoadingPreview'
import { useCallback, useEffect, useState } from 'react'
import { ArrowRight, Film, Heart, Loader2, Search, Star, Users } from 'lucide-react'
import { Link, useSearchParams } from 'react-router-dom'
import { getActor, getHome, getScene, imageUrl, setFavouriteStudio, type HomeRelease, type HomeResponse, type HomeStudio } from '../api/client'
import { previewHome } from '../lib/home-preview'
import { useAppStore } from '../store'
import HomePodium from './HomePodium'

const panel = 'rounded-3xl border border-surface-700/70 bg-surface-900/70 p-6 sm:p-8'

function ReleaseCards({ releases, disabled, onOpen }: { releases: HomeRelease[]; disabled: boolean; onOpen: (id: number) => void }) {
  return <div className="mt-5 grid gap-4 sm:grid-cols-2 2xl:grid-cols-4">{releases.map(scene => <button type="button" key={scene.id} onClick={() => onOpen(scene.id)} disabled={disabled} className="group overflow-hidden rounded-2xl border border-surface-700/70 bg-surface-800/40 text-left transition enabled:hover:border-accent/60 disabled:cursor-default">
          <div className="relative aspect-video bg-gradient-to-br from-accent/20 to-surface-800">{scene.cover_url ? <img src={imageUrl(scene.cover_url)} alt="" className="h-full w-full object-cover" onError={event => { event.currentTarget.onerror = null; event.currentTarget.src = '/ui/images/blank.png' }} /> : <div className="flex h-full items-center justify-center"><Film className="h-10 w-10 text-accent-hover/50" /></div>}<span className="absolute bottom-2 left-2 rounded-full bg-surface-950/85 px-2 py-1 text-[10px] text-surface-100">{scene.release_date}</span></div>
          <div className="p-3"><p className="truncate text-[10px] font-medium uppercase tracking-wider text-accent-hover">{scene.studio}</p><h3 className="mt-1 truncate text-sm font-semibold text-surface-100" title={scene.title}>{scene.title}</h3></div>
        </button>)}</div>
}

export default function HomeDiscoveries({ preview, dashboardOnly = false }: { preview: boolean; dashboardOnly?: boolean }) {
  const [params] = useSearchParams()
  const [data, setData] = useState<HomeResponse | null>(preview ? previewHome : null)
  const [error, setError] = useState('')
  const [managing, setManaging] = useState(params.get('studios') === '1')
  const [search, setSearch] = useState('')
  const [saving, setSaving] = useState<string | null>(null)
  const [opening, setOpening] = useState(false)
  const actorListRevision = useAppStore(state => state.actorListRevision)
  const openSceneDetail = useAppStore(state => state.openSceneDetail)
  const openActorDetail = useAppStore(state => state.openActorDetail)
  const refresh = useCallback(async () => {
    if (preview) return
    try { setData(await getHome()); setError('') } catch { setError('Could not load studio favourites and actress rankings.') }
  }, [preview])
  useEffect(() => {
    let active = true
    if (!preview) getHome().then(value => { if (active) setData(value) }).catch(() => { if (active) setError('Could not load studio favourites and actress rankings.') })
    return () => { active = false }
  }, [preview, actorListRevision])
  useEffect(() => {
    if (data && params.get('studios') === '1') document.getElementById('studio-favourites')?.scrollIntoView({ block: 'start' })
  }, [data, params])
  const favourite = async (studio: HomeStudio) => {
    if (saving) return
    const next = { ...studio, favourite: !studio.favourite }
    if (preview) {
      setData(current => {
        if (!current) return current
        const studios = current.studios.map(item => item.name === next.name ? next : item)
        return { ...current, studios, releases: previewHome.releases.filter(release => studios.some(item => item.name === release.studio && item.favourite)) }
      })
      return
    }
    setSaving(studio.name); setError('')
    try { await setFavouriteStudio(next); await refresh() } catch { setError('Could not save this studio favourite. Please try again.') } finally { setSaving(null) }
  }
  const open = async (kind: 'scene' | 'actor', id: number) => {
    if (preview || opening || !id) return
    setOpening(true); setError('')
    try {
      if (kind === 'scene') openSceneDetail(await getScene(id))
      else openActorDetail(await getActor(id))
    } catch { setError(`Could not open this ${kind === 'scene' ? 'scene' : 'actress'}. Please try again.`) } finally { setOpening(false) }
  }
  if (!data) return <section className={panel}>{error ? <p role="status" className="text-sm text-surface-300">{error} <button type="button" onClick={() => void refresh()} className="text-accent-hover">Try again</button></p> : <ShelvesPreview label="Loading studio favourites" compact />}</section>
  const favourites = data.studios.filter(studio => studio.favourite)
  const studios = data.studios.filter(studio => studio.name.toLowerCase().includes(search.toLowerCase())).sort((a,b) => Number(b.favourite)-Number(a.favourite) || a.name.localeCompare(b.name))
  return <div className="space-y-4">
    {error && <p role="status" className="text-sm text-cyber-amber">{error}</p>}
    <div className={dashboardOnly ? 'space-y-5' : 'grid items-start gap-5 xl:grid-cols-3'}>
      {(!dashboardOnly || managing) && <section id="studio-favourites" className={`${panel} xl:col-span-2`}>
        <div className="flex flex-wrap items-center justify-between gap-3"><div><p className="text-[10px] font-semibold uppercase tracking-[.2em] text-surface-300">Fresh from your favourites</p><h2 className="mt-1 text-xl font-semibold tracking-tight text-surface-100">{dashboardOnly ? 'Favourite studios' : 'New releases'}</h2></div><button type="button" onClick={() => setManaging(!managing)} aria-expanded={managing} className="flex items-center gap-2 rounded-full border border-accent/30 bg-accent/10 px-4 py-2 text-xs text-accent-hover"><Star className="h-3.5 w-3.5" />{managing ? 'Done' : 'Manage studios'}</button></div>
        <p className="mt-2 text-xs text-surface-300">{dashboardOnly ? 'Choose the studios whose releases appear on Home.' : 'Latest released scenes from your favourite studios · newest first'}</p>
        {managing && <div className="mt-5 rounded-2xl border border-surface-700 bg-surface-800/50 p-4">
          <label className="flex items-center gap-2 rounded-xl border border-surface-700 bg-surface-900 px-3 py-2"><Search className="h-4 w-4 text-surface-300" /><input autoFocus value={search} onChange={event => setSearch(event.target.value)} placeholder="Search studios…" aria-label="Search favourite studios" className="w-full bg-transparent text-sm text-surface-100 outline-none" /></label>
          <p className="mt-3 text-xs text-surface-300">Star a studio to follow its releases on Home.</p>
          <div className="mt-3 grid max-h-64 gap-1 overflow-y-auto sm:grid-cols-2">{studios.map(studio => <button type="button" key={studio.name} onClick={() => void favourite(studio)} disabled={saving !== null} aria-pressed={studio.favourite} aria-label={`${studio.favourite ? 'Unfavourite' : 'Favourite'} ${studio.name}`} className="flex min-w-0 items-center gap-3 rounded-xl p-3 text-left text-sm text-surface-200 hover:bg-surface-700/60 disabled:opacity-60">{saving === studio.name ? <Loader2 className="h-4 w-4 shrink-0 animate-spin" /> : <Star className={`h-4 w-4 shrink-0 ${studio.favourite ? 'fill-cyber-amber text-cyber-amber' : 'text-surface-300'}`} />}<span className="truncate">{studio.name}</span></button>)}</div>
          {!studios.length && <p className="py-4 text-xs text-surface-300">No studios match your search.</p>}
        </div>}
        {favourites.length > 0 && <div className="mt-4 flex flex-wrap gap-2">{favourites.map(studio => <span key={studio.name} className="inline-flex items-center gap-1.5 rounded-full bg-cyber-amber/10 px-3 py-1 text-[11px] text-cyber-amber"><Star className="h-3 w-3" fill="currentColor" />{studio.name}</span>)}</div>}
        {!dashboardOnly && (data.releases.length > 0 ? <ReleaseCards releases={data.releases} disabled={preview || opening} onOpen={id => void open('scene', id)} /> : <div className="py-12 text-center"><Star className="mx-auto mb-3 h-8 w-8 text-cyber-amber/60" /><p className="text-sm text-surface-200">{favourites.length ? 'No released scenes from these studios yet.' : 'Follow the studios you love.'}</p><p className="mt-2 text-xs text-surface-300">{favourites.length ? 'New releases will appear here as your library updates.' : 'Choose a few favourites and their latest releases will appear here.'}</p><button type="button" onClick={() => setManaging(true)} className="mt-4 text-sm text-accent-hover">Choose favourite studios<ArrowRight className="ml-1 inline h-3.5 w-3.5" /></button></div>)}
      </section>}
      <section className={dashboardOnly ? "" : panel}>
        <div className={`flex flex-wrap items-end justify-between gap-3 ${dashboardOnly ? 'mb-5' : ''}`}><div><p className="text-[10px] font-semibold uppercase tracking-[.2em] text-surface-300">Your leading ladies</p><h2 className={dashboardOnly ? "mt-1 text-2xl font-black uppercase tracking-tight text-surface-100 sm:text-3xl" : "mt-1 text-xl font-semibold tracking-tight text-surface-100"}>Your actress podium</h2></div><Link to="/actors" className="text-xs text-accent-hover">Browse actresses</Link></div>
        <p className={`${dashboardOnly ? '-mt-2' : 'mt-2'} text-xs text-surface-300`}>All time · ranked by unique scenes watched</p>
        {data.actresses.length ? <HomePodium items={data.actresses} avatar={actress => <div className="flex h-28 w-20 items-center justify-center overflow-hidden rounded-2xl border border-white/10 bg-accent/10 sm:h-32 sm:w-24">{actress.image_url ? <img src={imageUrl(actress.image_url)} alt="" className="h-full w-full object-cover object-top" onError={event => { event.currentTarget.onerror = null; event.currentTarget.src = '/ui/images/blank_female_profile.png' }} /> : <Users className="h-10 w-10 text-accent-hover/50" />}</div>} place={(actress, children, className) => <button key={actress.id || actress.name} type="button" disabled={preview || opening} onClick={() => void open('actor', actress.id)} className={`${className} disabled:cursor-default`}>{children}</button>} /> : <p className="py-16 text-center text-sm text-surface-300">Your most watched actresses will take the stage here.</p>}
      </section>
    </div>
    {!dashboardOnly && <section className={panel}>
      <div className="flex flex-wrap items-center justify-between gap-3"><div><p className="text-[10px] font-semibold uppercase tracking-[.2em] text-surface-300">The faces you follow</p><h2 className="mt-1 text-xl font-semibold tracking-tight text-surface-100">New releases from favourite actresses</h2></div><Link to="/actors" className="flex items-center gap-2 rounded-full border border-accent/30 bg-accent/10 px-4 py-2 text-xs text-accent-hover"><Heart className="h-3.5 w-3.5" />Manage favourite actresses</Link></div>
      <p className="mt-2 text-xs text-surface-300">Latest scenes featuring your favourite actresses · newest first</p>
      {data.actress_releases.length ? <ReleaseCards releases={data.actress_releases} disabled={preview || opening} onOpen={id => void open('scene', id)} /> : <div className="py-12 text-center"><Heart className="mx-auto mb-3 h-8 w-8 text-cyber-pink/60" /><p className="text-sm text-surface-200">{data.favourite_actress_count ? 'No released scenes from your favourite actresses yet.' : 'Follow your favourite actresses.'}</p><p className="mt-2 text-xs text-surface-300">{data.favourite_actress_count ? 'Their latest releases will appear here as your library updates.' : 'Use the heart on an actress to bring her latest scenes to Home.'}</p><Link to="/actors" className="mt-4 inline-flex items-center gap-1 text-sm text-accent-hover">Browse actresses<ArrowRight className="h-3.5 w-3.5" /></Link></div>}
    </section>}
  </div>
}
