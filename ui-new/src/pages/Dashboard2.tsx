import { DashboardPreview } from '../components/LoadingPreview'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Activity, BarChart3, ChevronDown, ChevronRight, Clock3, Crown, Film, Heart, History, Library, Loader2, Play, Star, Users } from 'lucide-react'
import { getAchievements, getActor, getActors, getScene, getScenes, getSites, getStatistics, getWatchHistory, imageUrl, type Site, type Actor, type Scene, type StatisticsResponse, type WatchHistoryEntry } from '../api/client'
import { achievementBadges, type Badge } from '../lib/achievements'
import { BadgeArt } from '../components/AchievementBadge'
import { useAppStore } from '../store'
import StatisticsTrendCard, { formatStatisticsWatchTime as time } from '../components/StatisticsTrendCard'
import StatisticsDailyBars from '../components/StatisticsDailyBars'
import DashboardStreak from '../components/DashboardStreak'
import StatisticsDayTooltip, { positionDayTooltip, type ActivityHover } from '../components/StatisticsDayTooltip'
import studioIcons from '../lib/studio-icons.json'

type ScenePage = { scenes: Scene[]; results: number }
type PageData = { backgrounds: string[]; favouriteBackground: string; stats: StatisticsResponse; streakStats: StatisticsResponse; bestStreak: number; history: WatchHistoryEntry[]; progress: Record<Progress, ScenePage>; library: Record<'available' | 'scripted', ScenePage>; favourites: ScenePage; actors: Actor[]; badges: Badge[] }
type Progress = 'in_progress' | 'watchlist' | 'watched'
const card = 'rounded-2xl border border-surface-700/70 bg-surface-900/70'
const emptyPage = { scenes: [], results: 0 }
function chooseBackgrounds(urls: string[], count: number, key: string): string[] {
  const choices = [...new Set(urls.filter(Boolean))]
  let previous: string[] = []
  try { previous = JSON.parse(sessionStorage.getItem(key) || '[]') } catch { /* Storage is optional. */ }
  const picked: string[] = []
  for (let index = 0; index < count; index++) {
    let candidates = choices.filter(url => url !== previous[index] && !picked.includes(url))
    if (!candidates.length) candidates = choices.filter(url => !picked.includes(url))
    picked.push(candidates.length ? candidates[Math.floor(Math.random() * candidates.length)] : '')
  }
  try { sessionStorage.setItem(key, JSON.stringify(picked)) } catch { /* Storage is optional. */ }
  return picked
}
const backgroundStyle = (url?: string) => url ? { backgroundImage: `linear-gradient(rgba(15, 15, 25, .87), rgba(15, 15, 25, .87)), url("${imageUrl(url)}")` } : undefined
const dateLabel = (value: string) => { const date = new Date(value); return Number.isNaN(date.getTime()) ? '' : date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }) }

function Section({ title, icon, children, action }: { title: string; icon: ReactNode; children: ReactNode; action?: ReactNode }) {
  const [expanded, setExpanded] = useState(true)
  return <section className="min-w-0"><div className="mb-3 flex flex-wrap items-center gap-3"><button type="button" onClick={() => setExpanded(!expanded)} aria-expanded={expanded} className="flex items-center gap-2 text-sm font-semibold text-surface-100 hover:text-accent-hover"><span className="text-accent-hover">{icon}</span>{title}{expanded ? <ChevronDown className="h-4 w-4 text-surface-400" /> : <ChevronRight className="h-4 w-4 text-surface-400" />}</button>{action}</div>{expanded && children}</section>
}
function Toggle<T extends string>({ value, options, onChange, label }: { value: T; options: { value: T; label: string }[]; onChange: (value: T) => void; label: string }) {
  return <div aria-label={label} className="flex max-w-full flex-wrap gap-1 rounded-full border border-surface-700 bg-surface-900 p-1">{options.map(option => <button type="button" key={option.value} aria-pressed={value === option.value} onClick={() => onChange(option.value)} className={`rounded-full px-3 py-1 text-[11px] font-medium ${value === option.value ? 'bg-accent/25 text-accent-hover' : 'text-surface-300 hover:text-surface-100'}`}>{option.label}</button>)}</div>
}
async function allHistory() {
  const entries: WatchHistoryEntry[] = []
  for (;;) { const page = await getWatchHistory(200, entries.length); entries.push(...(page.entries || [])); if (!page.entries?.length || entries.length >= page.total) return entries }
}
async function allFavouriteActors() {
  const actors: Actor[] = []
  for (;;) { const page = await getActors({ lists: ['favourite'], limit: 100, offset: actors.length }); actors.push(...(page.actors || [])); if (!page.actors?.length || actors.length >= page.results) return actors }
}
const sceneQueries: Record<string, Record<string, unknown>> = {
  favourites: { favourite: true, sort: 'added_date' }, in_progress: { is_in_progress: true, sort: 'last_opened' }, watchlist: { watchlist: true, sort: 'watchlist_added' }, watched: { is_watched: true, sort: 'last_opened' }, scripted: { is_scripted: true, sort: 'added_date' }, available: { is_available: true, sort: 'added_date' },
}
function SceneRail({ items, open, empty, loadMore, hasMore }: { items: { id: number; title: string; cover: string; caption: string }[]; open: (id: number) => void; empty: string; loadMore?: (count?: number) => void; hasMore?: boolean }) {
  if (!items.length) return <div className={`${card} px-5 py-8 text-sm text-surface-300`}>{empty}</div>
  return <div onScroll={event => { const el = event.currentTarget; if (hasMore && el.scrollLeft + el.clientWidth >= el.scrollWidth - 300) loadMore?.() }} className="flex gap-3 overflow-x-auto pb-2">{items.map((item, index) => <button key={`${item.id}-${index}`} type="button" onClick={() => open(item.id)} className="group flex w-44 shrink-0 flex-col self-start text-left sm:w-52"><div className="aspect-video w-full overflow-hidden rounded-xl bg-surface-800">{item.cover ? <img src={imageUrl(item.cover)} alt="" loading="lazy" onError={event => { event.currentTarget.onerror = null; event.currentTarget.src = '/ui/images/blank.png' }} className="h-full w-full object-cover transition group-hover:scale-105" /> : <div className="flex h-full items-center justify-center"><Film className="h-8 w-8 text-surface-500" /></div>}</div><p className="mt-2 line-clamp-2 text-xs font-semibold leading-4 text-surface-100">{item.title}</p><p className="mt-1 w-full truncate text-[11px] text-surface-400">{item.caption}</p></button>)}{hasMore && <button type="button" onClick={() => loadMore?.()} className="shrink-0 self-center rounded-lg border border-surface-700 px-3 py-2 text-xs text-surface-300">Load more</button>}</div>
}
function RecentSessions({ history, open }: { history: WatchHistoryEntry[]; open: (id: number) => void }) {
  const [collapsed, setCollapsed] = useState<string[]>([])
  const groups = new Map<string, WatchHistoryEntry[]>()
  for (const entry of history) {
    const day = dateLabel(entry.opened_at) || 'Unknown date'
    const entries = groups.get(day) || []
    entries.push(entry)
    groups.set(day, entries)
  }
  const days = [...groups.entries()].slice(0, 3)
  return <div className={`${card} p-4`}>{days.length ? <div className="divide-y divide-surface-700/70">{days.map(([day, entries]) => {
    const isOpen = !collapsed.includes(day)
    return <div key={day}><button type="button" aria-expanded={isOpen} onClick={() => setCollapsed(current => isOpen ? [...current, day] : current.filter(value => value !== day))} className="flex w-full items-center gap-2 py-3 text-left text-xs font-semibold text-surface-200 hover:text-accent-hover"><span className="flex-1">{day}</span><span className="font-normal text-surface-400">{entries.length} {entries.length === 1 ? 'scene' : 'scenes'}</span>{isOpen ? <ChevronDown className="h-4 w-4 text-surface-400" /> : <ChevronRight className="h-4 w-4 text-surface-400" />}</button>{isOpen && <div className="space-y-3 pb-3 pl-1">{entries.map(entry => <button type="button" key={entry.id} onClick={() => open(entry.scene_id)} className="flex w-full items-center gap-3 text-left text-xs text-surface-200 hover:text-accent-hover"><Play className="h-4 w-4 shrink-0 text-cyber-teal" /><span className="min-w-0 flex-1 truncate">{entry.title}</span></button>)}</div>}</div>
  })}</div> : <p className="text-sm text-surface-300">No sessions yet.</p>}</div>
}
export default function Dashboard2() {
  const loadingPages = useRef(new Set<string>())
  const [sites, setSites] = useState<Site[]>([])
  const [hoveredDay, setHoveredDay] = useState<ActivityHover | null>(null)
  const [data, setData] = useState<PageData | null>(null)
  const [failed, setFailed] = useState(false)
  const [opening, setOpening] = useState(false)
  const [openError, setOpenError] = useState(false)
  const [progress, setProgress] = useState<Progress>('in_progress')
  const [library, setLibrary] = useState<'available' | 'scripted'>('available')
  const [activity, setActivity] = useState<'sessions' | 'badges'>('sessions')
  const sceneRevision = useAppStore(state => state.sceneListRevision)
  const actorRevision = useAppStore(state => state.actorListRevision)
  const openSceneDetail = useAppStore(state => state.openSceneDetail)
  const openActorDetail = useAppStore(state => state.openActorDetail)
  useEffect(() => { getSites().then(setSites).catch(() => {}) }, [])
  useEffect(() => {
    let active = true
    Promise.all([
      getStatistics(undefined, undefined, 'week'), getStatistics(), allHistory(), getAchievements(), allFavouriteActors(),
      getScenes({ is_in_progress: true, sort: 'last_opened', limit: 100 }), getScenes({ watchlist: true, sort: 'watchlist_added', limit: 100 }), getScenes({ is_watched: true, sort: 'last_opened', limit: 100 }),
      getScenes({ is_available: true, sort: 'added_date', limit: 100 }), getScenes({ is_scripted: true, sort: 'added_date', limit: 100 }), getScenes({ favourite: true, sort: 'added_date', limit: 100 }),
    ]).then(([stats, streakStats, history, achievements, actors, inProgress, watchlist, watched, available, scripted, favourites]) => {
      if (!active) return
      const today = stats.summary.today || new Date().toISOString().slice(0, 10)
      const monday = new Date(`${today}T12:00:00Z`)
      monday.setUTCDate(monday.getUTCDate() - (monday.getUTCDay() + 6) % 7)
      const weekStart = monday.toISOString().slice(0, 10)
      const watchedCovers = stats.activity.filter(day => day.date >= weekStart && day.date <= today).flatMap(day => (day.watched_scenes || []).map(scene => scene.cover_url))
      const backgrounds = chooseBackgrounds(watchedCovers, 1 + stats.trending.metrics.filter(metric => metric.id !== 'active_days').length, 'dashboard2-week-backgrounds')
      const favouriteBackground = chooseBackgrounds((favourites.scenes || []).map(scene => scene.cover_url), 1, 'dashboard2-favourite-background')[0]
      if (active) setData({ backgrounds, favouriteBackground, stats, streakStats, bestStreak: achievements.records.find(record => record.id === 'streak')?.value || 0, history, badges: achievementBadges(achievements), actors, progress: { in_progress: inProgress || emptyPage, watchlist: watchlist || emptyPage, watched: watched || emptyPage }, library: { available: available || emptyPage, scripted: scripted || emptyPage }, favourites: favourites || emptyPage })
    }).catch(() => { if (active) setFailed(true) })
    return () => { active = false }
  }, [sceneRevision, actorRevision])
  const loadMore = async (key: 'favourites' | Progress | 'scripted' | 'available', count = 100) => {
    if (!data || loadingPages.current.has(key)) return
    const page = key === 'favourites' ? data.favourites : key === 'scripted' || key === 'available' ? data.library[key] : data.progress[key]
    if (page.scenes.length >= page.results) return
    loadingPages.current.add(key)
    try {
      const next = await getScenes({ ...sceneQueries[key], limit: count, offset: page.scenes.length })
      setData(current => {
        if (!current) return current
        const old = key === 'favourites' ? current.favourites : key === 'scripted' || key === 'available' ? current.library[key] : current.progress[key]
        if (old !== page) return current
        const updated = { results: next.results, scenes: [...old.scenes, ...(next.scenes || [])] }
        if (key === 'favourites') return { ...current, favourites: updated }
        if (key === 'scripted' || key === 'available') return { ...current, library: { ...current.library, [key]: updated } }
        return { ...current, progress: { ...current.progress, [key]: updated } }
      })
    } catch { /* The load more button remains available for retry. */ } finally { loadingPages.current.delete(key) }
  }
  const openScene = async (id: number) => { if (opening) return; setOpening(true); setOpenError(false); try { openSceneDetail(await getScene(id)) } catch { setOpenError(true) } finally { setOpening(false) } }
  const openActor = async (id: number) => { if (opening) return; setOpening(true); setOpenError(false); try { openActorDetail(await getActor(id)) } catch { setOpenError(true) } finally { setOpening(false) } }
  if (!data) return <div className="text-surface-300">{failed ? <p>Dashboard is unavailable. <button type="button" onClick={() => window.location.reload()} className="text-accent-hover">Try again</button></p> : <DashboardPreview label="Loading dashboard" />}</div>
  const { stats, history, badges } = data
  const metric = (id: string) => stats.trending.metrics.find(item => item.id === id)?.current || 0
  const today = stats.summary.today || new Date().toISOString().slice(0, 10)
  const monday = new Date(`${today}T12:00:00Z`)
  monday.setUTCDate(monday.getUTCDate() - (monday.getUTCDay() + 6) % 7)
  const days = Array.from({ length: 7 }, (_, index) => {
    const date = new Date(monday)
    date.setUTCDate(date.getUTCDate() + index)
    const key = date.toISOString().slice(0, 10)
    return stats.activity.find(day => day.date === key) || { date: key, watch_seconds: 0, scenes: 0, sessions: 0, watched_scenes: [] }
  })
  const weekDate = (day: string) => new Date(`${day}T12:00:00Z`).toLocaleDateString(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' })
  const unlocked = badges.filter(b => b.unlocked)
  const points = unlocked.reduce((sum, badge) => sum + badge.points, 0)
  const studioIcon = (name: string) => {
    const local = (studioIcons as Record<string, string>)[name]
    if (local) return local
    const normalized = name.toLowerCase()
    const site = sites.find(item => item.name.toLowerCase() === normalized) || sites.find(item => item.name.toLowerCase().startsWith(`${normalized} (`))
    return site?.avatar_url ? imageUrl(site.avatar_url) : ''
  }
  const sceneItems = (items: Scene[]) => items.map(scene => ({ id: scene.id, title: scene.title, cover: scene.cover_url, caption: scene.site || scene.studio }))
  return <div className="w-full min-w-0 space-y-7 pb-12">
    <Link to="/monthly-review" className="group flex items-center justify-between gap-4 rounded-2xl bg-gradient-to-r from-fuchsia-800 via-purple-800 to-indigo-800 px-5 py-4 text-white transition hover:brightness-110"><span><span className="block text-xs font-bold uppercase tracking-widest text-fuchsia-200">Your viewing story</span><span className="mt-1 block text-xl font-black">Explore your monthly review</span></span><span aria-hidden="true" className="text-2xl transition group-hover:translate-x-1">→</span></Link>
    {openError && <p role="status" className="text-xs text-cyber-amber">Could not open that item. Please try again.</p>}
    <div><h1 className="mb-4 text-2xl font-bold text-surface-100">Dashboard</h1><div className="grid gap-3 xl:grid-cols-[minmax(0,1fr)_auto]"><div className={`${card} relative overflow-hidden`}><div aria-hidden="true" className="pointer-events-none absolute inset-0">{data.favouriteBackground && <img src={imageUrl(data.favouriteBackground)} alt="" className="h-full w-full object-cover opacity-20" />}<div className="absolute inset-0 bg-gradient-to-r from-surface-900/95 via-surface-900/80 to-surface-900/60" /></div><div className="relative grid gap-5 p-5 md:grid-cols-3 md:divide-x md:divide-surface-700">
      <div className="flex gap-4"><div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-accent/20 text-accent-hover"><Users className="h-6 w-6" /></div><div><h2 className="text-base font-bold text-surface-100">My library</h2><p className="mt-1 text-xs text-surface-300">Your viewing at a glance</p></div></div>
      <div className="md:pl-5"><p className="text-xs font-semibold text-surface-300">This week</p><div className="mt-3 grid grid-cols-2 gap-3"><div><b className="text-lg text-surface-100">{time(metric('watch_time'))}</b><p className="text-[11px] text-surface-400">Watch time</p></div><div><b className="text-lg text-surface-100">{metric('videos')}</b><p className="text-[11px] text-surface-400">Scenes watched</p></div></div><Link to="/statistics" className="mt-4 inline-flex items-center gap-1 text-xs text-accent-hover">View statistics <ChevronRight className="h-3 w-3" /></Link></div>
      <div className="md:pl-5"><p className="text-xs font-semibold text-surface-300">All time</p><div className="mt-3 grid grid-cols-3 gap-3"><div><b className="text-lg text-surface-100">{stats.summary.watched_scenes}</b><p className="text-[11px] text-surface-400">Scenes</p></div><div><b className="text-lg text-surface-100">{stats.summary.watch_sessions}</b><p className="text-[11px] text-surface-400">Sessions</p></div><div><b className="text-lg text-surface-100">{points}</b><p className="text-[11px] text-surface-400">Badge points</p></div></div><Link to="/achievements" className="mt-4 inline-flex items-center gap-1 text-xs text-accent-hover">Your achievements <ChevronRight className="h-3 w-3" /></Link></div>
    </div></div><DashboardStreak stats={data.streakStats} best={data.bestStreak} /></div></div>
    <Section title="Favourites" icon={<Heart className="h-4 w-4" />} action={<Link to="/scenes?favourite=include" className="text-xs text-accent-hover">Explore favourites</Link>}><SceneRail items={sceneItems(data.favourites.scenes || [])} open={openScene} empty="Your favourite scenes will appear here." hasMore={data.favourites.scenes.length < data.favourites.results} loadMore={() => void loadMore('favourites')} /></Section>
    <Section title="Screen time" icon={<Clock3 className="h-4 w-4" />}><p className="mb-3 text-[11px] text-surface-400">This week · {weekDate(days[0].date)} – {weekDate(days[6].date)} · Monday–Sunday, UTC · Compared with the previous week</p><div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-6"><div className="rounded-lg border border-surface-700/50 bg-surface-900/30 bg-cover bg-center p-4 sm:col-span-2" style={backgroundStyle(data.backgrounds[0])}><p className="text-xs text-surface-300">Daily breakdown</p><StatisticsDailyBars days={days} today={today} onHover={(event, day) => setHoveredDay(positionDayTooltip(event, day))} onLeave={() => setHoveredDay(null)} className="mt-3 grid h-28 grid-cols-7 items-end gap-2 sm:gap-3" /></div>{stats.trending.metrics.filter(metric => metric.id !== 'active_days').map((metric, index) => <StatisticsTrendCard key={metric.id} metric={metric} background={data.backgrounds[index + 1]} showQuip />)}</div>{hoveredDay && <StatisticsDayTooltip hoveredDay={hoveredDay} />}</Section>
    <Section title="History" icon={<History className="h-4 w-4" />} action={<Link to="/history" className="text-xs text-accent-hover">View all</Link>}><SceneRail items={history.map(entry => ({ id: entry.scene_id, title: entry.title, cover: entry.cover_url, caption: dateLabel(entry.opened_at) }))} open={openScene} empty="Your viewing history will appear here." /></Section>
    <Section title="Recently watched performers" icon={<Users className="h-4 w-4" />} action={<span className="text-xs text-surface-400">This week · unique scenes</span>}>
      {(stats.trending.performers || []).length ? <div className="flex gap-3 overflow-x-auto pb-2">{(stats.trending.performers || []).map((performer, index) => <button key={performer.id} type="button" onClick={() => void openActor(performer.id)} className="group relative w-36 shrink-0 overflow-hidden rounded-lg border border-surface-700/60 bg-surface-800/40 text-left transition hover:border-accent/60 sm:w-44"><img src={imageUrl(performer.image_url)} alt="" className="h-44 w-full object-cover object-top sm:h-52" onError={event => { event.currentTarget.onerror = null; event.currentTarget.src = '/ui/images/blank.png' }} />{index === 0 && <span aria-label="Most watched performer this week" className="absolute left-2 top-2 flex h-6 w-6 items-center justify-center rounded-full bg-surface-950/85 text-cyber-amber"><Crown className="h-3.5 w-3.5" /></span>}<div className="border-t border-surface-700/50 p-2.5"><div className="truncate text-sm font-semibold text-surface-100">{performer.name}</div><div className="mt-1 text-xs text-cyber-teal">{performer.scenes} {performer.scenes === 1 ? 'scene' : 'scenes'}</div></div></button>)}</div> : <p className="text-sm text-surface-300">No performers watched this week.</p>}
    </Section>
    <Section title="Recently watched sites" icon={<Film className="h-4 w-4" />} action={<span className="text-xs text-surface-400">This week · unique scenes</span>}>
      {(stats.trending.sites || []).length ? <ol className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{(stats.trending.sites || []).map((studio, index) => <li key={studio.name} className="flex min-w-0 items-center gap-3 rounded-lg bg-surface-800/50 p-2"><span className="w-4 text-center text-xs tabular-nums text-surface-500">{index + 1}</span>{studioIcon(studio.name) ? <img src={studioIcon(studio.name)} onError={event => { event.currentTarget.onerror = null; event.currentTarget.src = "/ui/images/blank.png" }} alt="" className="h-11 w-11 flex-none rounded-lg bg-surface-900 object-contain" /> : <span className="flex h-11 w-11 flex-none items-center justify-center rounded-lg bg-surface-900 text-surface-400"><Film className="h-5 w-5" /></span>}<div className="min-w-0"><div className="truncate text-sm font-medium text-surface-200">{studio.name}</div><div className="text-xs text-cyber-teal">{studio.scenes} {studio.scenes === 1 ? 'scene' : 'scenes'}</div></div></li>)}</ol> : <p className="text-sm text-surface-300">No sites watched this week.</p>}
    </Section>
    <Section title="Activity" icon={<Activity className="h-4 w-4" />} action={<Toggle label="Activity type" value={activity} onChange={setActivity} options={[{ value: 'sessions', label: 'Recent sessions' }, { value: 'badges', label: 'Achievements' }]} />}>{activity === 'sessions' ? <RecentSessions history={history} open={openScene} /> : <div className={`${card} flex flex-wrap gap-4 p-4`}>{unlocked.length ? unlocked.map(badge => <Link key={badge.key} to="/achievements" className="flex w-20 flex-col items-center text-center"><BadgeArt family={badge.family} tier={badge.tier} className="h-16 w-14" /><span className="mt-1 text-[10px] text-surface-200">{badge.title}</span></Link>) : <p className="text-sm text-surface-300">Your unlocked badges will appear here.</p>}</div>}</Section>
    <Section title="Progress" icon={<BarChart3 className="h-4 w-4" />} action={<Toggle label="Progress filter" value={progress} onChange={setProgress} options={[{ value: 'in_progress', label: 'In progress' }, { value: 'watchlist', label: 'Watch later' }, { value: 'watched', label: 'Watched' }]} />}><SceneRail items={sceneItems(data.progress[progress].scenes || [])} open={openScene} empty="There are no scenes in this view yet." hasMore={data.progress[progress].scenes.length < data.progress[progress].results} loadMore={() => void loadMore(progress)} /></Section>
    <Section title="Library" icon={<Library className="h-4 w-4" />} action={<Toggle label="Library filter" value={library} onChange={setLibrary} options={[{ value: 'available', label: 'Available' }, { value: 'scripted', label: 'Scripted' }]} />}><div className={`${card} p-4`}><div className="mb-4 flex flex-wrap items-center justify-between gap-3"><p className="text-sm text-surface-200"><strong className="text-surface-50">{data.library[library].results.toLocaleString()}</strong> {library === 'available' ? 'available' : 'scripted'} scenes</p><Link to={library === 'available' ? '/scenes?available=include' : '/scenes?scripted=include'} className="text-xs text-accent-hover">Browse library →</Link></div><SceneRail items={sceneItems(data.library[library].scenes || [])} open={openScene} empty="There are no scenes in this view yet." hasMore={data.library[library].scenes.length < data.library[library].results} loadMore={count => void loadMore(library, count)} /></div></Section>
    <Section title="Favourite performers" icon={<Star className="h-4 w-4" />} action={<Link to="/actors" className="text-xs text-accent-hover">Browse performers</Link>}><div className={`${card} flex flex-wrap gap-4 p-4`}>{data.actors.length ? data.actors.map(actor => <button type="button" key={actor.id} onClick={() => void openActor(actor.id)} className="w-16 self-start text-center"><span className="mx-auto flex h-14 w-14 overflow-hidden rounded-full border border-accent/40 bg-surface-800">{actor.image_url ? <img src={imageUrl(actor.image_url)} alt="" className="h-full w-full object-cover object-top" /> : <Users className="m-auto h-6 w-6 text-surface-400" />}</span><span className="mt-2 block break-words text-[10px] text-surface-200">{actor.name}</span></button>) : <p className="text-sm text-surface-300">Favourite performers on the Actors page to see them here.</p>}</div></Section>
  </div>
}
