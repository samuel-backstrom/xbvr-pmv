import { DashboardPreview } from '../components/LoadingPreview'
import { useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { AnimatePresence, motion, useIsPresent, useReducedMotion } from 'framer-motion'
import { ArrowDown, ArrowRight, ArrowUp, Users, Crown, Loader2, Minus, Sparkles, TrendingUp, X } from 'lucide-react'
import { getActor, imageUrl, getAchievements, getSites, getStatistics, type AchievementsResponse, type Site, type StatisticsRankedItem, type StatisticsResponse, type StatisticsTrending, type TrendingTag } from '../api/client'
import HomePodium from '../components/HomePodium'
import HomeDiscoveries from '../components/HomeDiscoveries'
import { useAppStore } from '../store'
import { AchievementCard, AchievementScore, BadgeArt } from '../components/AchievementBadge'
import { achievementBadges, nextBadges } from '../lib/achievements'
import { previewAchievements, previewStatistics, previewSites } from '../lib/home-preview'

function SectionTitle({ eyebrow, title, to, action }: { eyebrow: string; title: string; to?: string; action?: string }) {
  return <div className="mb-5 flex flex-wrap items-end justify-between gap-3"><div><p className="text-[10px] font-semibold uppercase tracking-[.2em] text-surface-300">{eyebrow}</p><h2 className="mt-1 text-2xl font-black uppercase tracking-tight text-surface-100 sm:text-3xl">{title}</h2></div>{to && <Link to={to} className="flex items-center gap-1 text-xs text-accent-hover hover:text-surface-50">{action || 'View all'}<ArrowRight className="h-3.5 w-3.5" /></Link>}</div>
}


function SiteLogo({ name, sites }: { name: string; sites: Site[] }) {
  const [broken, setBroken] = useState(false)
  const site = sites.find(site => site.name.toLowerCase() === name.toLowerCase())
  return <div className="flex h-16 w-16 items-center justify-center overflow-hidden rounded-2xl border border-white/10 bg-surface-800 shadow-lg sm:h-20 sm:w-20">{site?.avatar_url && !broken ? <img src={site.avatar_url} alt="" className="h-full w-full object-contain p-1" onError={() => setBroken(true)} /> : <span className="text-xl font-bold tracking-tight text-surface-100">{name.replace(/\(.*\)/g, '').trim().split(/\s+/).map(word => word[0]).join('').slice(0, 3)}</span>}</div>
}

function Podium({ items, sites }: { items: StatisticsRankedItem[]; sites: Site[] }) {
  return <section>
    <SectionTitle eyebrow="The favourites" title="Your site podium" to="/statistics" action="See rankings" />
    <p className="-mt-2 text-xs text-surface-300">All time · ranked by unique scenes watched</p>
    {!items.length ? <p className="py-20 text-center text-sm text-surface-300">Your favourites will take the stage here.</p> : <HomePodium items={items} avatar={item => <SiteLogo name={item.name} sites={sites} />} place={(item, children, className) => <Link key={item.name} to={`/scenes?${new URLSearchParams({ site: item.name })}`} className={className}>{children}</Link>} />}
  </section>
}

function TagTrends({ tags, preview, hidden, setHidden }: { tags: TrendingTag[]; preview: boolean; hidden: string[]; setHidden: (value: string[]) => void }) {
  const storageKey = 'xbvr-home-hidden-tags'
  const updateHidden = (value: string[]) => { setHidden(value); if (!preview) { try { localStorage.setItem(storageKey, JSON.stringify(value)) } catch { /* The preference still applies for this visit. */ } } }
  const visible = tags.filter(tag => !hidden.includes(tag.name))
  return <section className={`py-4`}>
    <p className="text-xs leading-relaxed text-surface-300">Last 30 days vs. the previous 30 · content tags only</p>
    <div className="mt-6 flex flex-wrap items-baseline gap-x-5 gap-y-3">{visible.map((tag, index) => {
      const change = tag.current - tag.previous
      const Icon = change > 0 ? ArrowUp : change < 0 ? ArrowDown : Minus
      return <div key={tag.name} className="group flex items-center gap-1"><Link to={`/scenes?${new URLSearchParams((tag.search_tags || [tag.name]).map(name => ['tag', name]))}`} className="min-w-0 flex-1"><span className={`block font-bold capitalize hover:text-accent-hover ${index % 3 === 0 ? 'text-xl text-cyber-pink' : index % 3 === 1 ? 'text-lg text-cyber-teal' : 'text-base text-cyber-amber'}`}>{tag.name}</span><span className="text-[11px] text-surface-300">{tag.current} unique scenes</span></Link><span className={`flex items-center gap-1 text-xs ${change > 0 ? 'text-cyber-teal' : 'text-surface-300'}`}><Icon className="h-3 w-3" />{tag.previous === 0 ? 'New' : change === 0 ? 'Steady' : `${change > 0 ? '+' : ''}${change}`}</span><button type="button" onClick={() => updateHidden([...hidden, tag.name])} className="rounded p-1 text-surface-300 hover:bg-surface-700 hover:text-surface-100" aria-label={`Hide ${tag.name} from Dashboard`} title="Hide from Dashboard"><X className="h-3 w-3" /></button></div>
    })}</div>
    {!visible.length && <p className="py-10 text-sm leading-relaxed text-surface-300">{hidden.length ? 'These tags are hidden from Dashboard.' : 'Trends appear when a content tag has at least 3 distinct watched scenes in the last 30 days.'}</p>}
    {hidden.length > 0 && <button type="button" onClick={() => updateHidden([])} className="mt-4 text-xs text-accent-hover">Restore hidden tags</button>}
  </section>
}

function watchTime(seconds: number) {
  const minutes = Math.max(0, Math.round(seconds / 60))
  return minutes >= 60 ? `${Math.floor(minutes / 60)}h ${minutes % 60}m` : `${minutes}m`
}

function ActivityTrends({ trending, sites, slide }: { trending: StatisticsTrending; sites: Site[]; slide: string }) {
  const openActorDetail = useAppStore(state => state.openActorDetail)
  const [actorError, setActorError] = useState(false)
  const [opening, setOpening] = useState<number | null>(null)
  const openPerformer = async (performer: StatisticsRankedItem) => {
    if (!performer.id || opening !== null) return
    setActorError(false); setOpening(performer.id)
    try { openActorDetail(await getActor(performer.id)) } catch { setActorError(true) } finally { setOpening(null) }
  }
  return <section className="min-w-0">
    {slide === 'performers' && <div data-dashboard-rotation>
      <section data-dashboard-performers className={`min-w-0`}>
        <SectionTitle eyebrow="Familiar faces" title="Performers in rotation" to="/actors" action="Browse performers" />
        <p className="-mt-2 text-xs text-surface-300">Most unique scenes watched in the last 30 days</p>
        <ol className="mt-6 grid max-w-lg grid-cols-2 gap-3 sm:grid-cols-[minmax(0,calc(50%_+_14px))_repeat(2,minmax(0,1fr))]">{trending.performers.map((performer, index) => <li key={performer.id || performer.name} className={`min-w-0 ${index === 0 ? 'col-span-2 sm:col-span-1 sm:row-span-2' : ''}`}>
          <button type="button" onClick={() => void openPerformer(performer)} disabled={!performer.id || opening !== null} className="group flex h-full w-full flex-col overflow-hidden rounded-2xl bg-surface-900/70 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:cursor-default">
            <div className="relative w-full shrink-0 overflow-hidden bg-gradient-to-br from-accent/15 to-surface-800">
              {performer.image_url ? <img src={imageUrl(performer.image_url)} alt="" className="block h-auto w-full" onError={event => { event.currentTarget.onerror = null; event.currentTarget.src = '/ui/images/blank_female_profile.png' }} /> : <div className="flex aspect-[2/3] items-center justify-center"><Users className="h-12 w-12 text-accent-hover/50" strokeWidth={1} /></div>}
              <span className={`absolute left-2 top-2 flex h-6 w-6 items-center justify-center rounded-full bg-surface-950/85 text-[10px] font-semibold ${index === 0 ? 'text-cyber-amber' : 'text-surface-100'}`}>{index === 0 ? <Crown className="h-3.5 w-3.5" /> : index + 1}</span>
            </div>
            <div className="mt-auto flex min-h-16 w-full shrink-0 flex-col justify-center px-3 py-2"><p className="break-words text-xs font-semibold text-surface-100" title={performer.name}>{performer.name}</p><p className="mt-1 text-[11px] text-cyber-teal">{opening === performer.id ? 'Opening…' : `${performer.scenes} scenes`}</p></div>
          </button>
        </li>)}</ol>
        {!trending.performers.length && <p className="py-10 text-sm text-surface-300">Your recently watched performers will appear here.</p>}
        {actorError && <p role="status" className="mt-4 text-xs text-cyber-amber">Couldn't open this performer. Please try again.</p>}
      </section></div>}
      {slide === 'studios' && <section className="min-w-0">
        <SectionTitle eyebrow="Behind the scenes" title="Studios in rotation" />
        <p className="-mt-2 text-xs text-surface-300">Unique scenes watched · last 30 days</p>
        <ol className="mt-6 space-y-4">{trending.studios.map((studio, index) => <li key={studio.name} className="flex items-center gap-3"><span className="text-xs font-semibold text-cyber-pink">{index + 1}</span><Link to={`/scenes?${new URLSearchParams({ site: studio.name })}`} aria-label={`View ${studio.name} scenes`}><SiteLogo name={studio.name} sites={sites} /></Link><div className="min-w-0 flex-1"><p className="truncate text-sm text-surface-100" title={studio.name}>{studio.name}</p><div className="mt-2 h-1 overflow-hidden rounded-full bg-surface-700"><div className="h-full rounded-full bg-gradient-to-r from-accent to-cyber-pink" style={{ width: `${studio.scenes / Math.max(1, ...trending.studios.map(item => item.scenes)) * 100}%` }} /></div></div><span className="text-xs tabular-nums text-surface-200">{studio.scenes}</span></li>)}</ol>
        {!trending.studios.length && <p className="py-10 text-sm text-surface-300">Your recently watched studios will appear here.</p>}
      </section>}
  </section>
}

function StoryCard({ children, slide, direction, reduced }: { children: React.ReactNode; slide: string; direction: number; reduced: boolean | null }) {
  const present = useIsPresent()
  const cardRef = useRef<HTMLDivElement>(null)
  useEffect(() => { if (cardRef.current) cardRef.current.inert = !present }, [present])
  return <motion.div ref={cardRef} data-story-card data-story-motion data-viewing-story-slide={present ? slide : undefined} aria-hidden={!present} className="col-start-1 row-start-1 min-w-0 rounded-2xl bg-gradient-to-br from-cyber-pink/10 via-surface-900 to-surface-900 p-5 sm:p-8" custom={direction} variants={{ enter: (d: number) => ({ x: reduced ? 0 : `${d * 100}%` }), center: { x: 0 }, leave: (d: number) => ({ x: reduced ? 0 : `${d * -100}%` }) }} initial={reduced ? false : 'enter'} animate="center" exit="leave" transition={{ duration: reduced ? 0 : 0.5, ease: 'easeInOut' }}>{children}</motion.div>
}

function WeeklyStory({ stats, sites, preview }: { stats: StatisticsResponse; sites: Site[]; preview: boolean }) {
  const metrics = stats.trending.metrics
  const ids = ['watch_time', 'session_length', 'longest_session', 'videos', 'active_days']
  const ordered = ids.map(id => metrics.find(metric => metric.id === id)).filter((metric): metric is (typeof metrics)[number] => Boolean(metric))
  const [selectedId, setSelectedId] = useState('watch_time')
  const [direction, setDirection] = useState(1)
  const reduced = useReducedMotion()
  const actorOpen = useAppStore(state => state.selectedActor !== null || state.selectedScene !== null)
  const [hiddenTags, setHiddenTags] = useState<string[]>(() => {
    if (preview) return []
    try { const stored: unknown = JSON.parse(localStorage.getItem('xbvr-home-hidden-tags') || '[]'); return Array.isArray(stored) ? stored.filter((value): value is string => typeof value === 'string') : [] } catch { return [] }
  })
  const slides = ['week', 'performers', 'studios', 'tags']
  const weekly = ids.includes(selectedId)
  const activeSlide = weekly ? 'week' : selectedId
  const goTo = (id: string, travel?: number) => {
    const target = ids.includes(id) ? 'week' : id
    setDirection(travel ?? (slides.indexOf(target) >= slides.indexOf(activeSlide) ? 1 : -1))
    if (id === 'week') selectMetric('watch_time')
    else if (ids.includes(id)) selectMetric(id)
    else setSelectedId(id)
    setTimerVersion(version => version + 1)
  }
  const step = (direction: number) => { const index = slides.indexOf(activeSlide); goTo(slides[(index + direction + slides.length) % slides.length], direction) }
  const [storyVersions, setStoryVersions] = useState<Record<string, number>>(() => Object.fromEntries(ids.map(id => [id, Math.floor(Math.random() * 3)])))
  const selectMetric = (id: string) => {
    setSelectedId(id)
    setStoryVersions(previous => ({ ...previous, [id]: (previous[id] || 0) + 1 }))
  }
  const [paused, setPaused] = useState(false)
  const [hovered, setHovered] = useState(false)
  const [focused, setFocused] = useState(false)
  const [hidden, setHidden] = useState(document.hidden)
  const [timerVersion, setTimerVersion] = useState(0)
  const selected = ordered.find(metric => metric.id === selectedId) || ordered[0]
  useEffect(() => {
    const update = () => setHidden(document.hidden)
    document.addEventListener('visibilitychange', update)
    return () => document.removeEventListener('visibilitychange', update)
  }, [])
  useEffect(() => {
    if (paused || hovered || focused || hidden || actorOpen || slides.length < 2) return
    const timer = window.setTimeout(() => {
      step(1)
    }, 8000)
    return () => window.clearTimeout(timer)
  }, [selectedId, paused, hovered, focused, hidden, actorOpen, timerVersion, slides.join('|')])
  const today = stats.summary.today || new Date().toISOString().slice(0, 10)
  const days = Array.from({ length: 7 }, (_, index) => {
    const date = new Date(`${today}T12:00:00Z`)
    date.setUTCDate(date.getUTCDate() - 6 + index)
    const key = date.toISOString().slice(0, 10)
    return { key, label: date.toLocaleDateString(undefined, { weekday: 'short', timeZone: 'UTC' }), seconds: stats.activity.find(day => day.date === key)?.watch_seconds || 0 }
  })
  const max = Math.max(1, ...days.map(day => day.seconds))
  const format = (value: number, unit: string) => unit === 'seconds' ? watchTime(value) : Math.round(value).toLocaleString()
  const comparison = (current: number, previous: number) => previous === 0 ? (current > 0 ? 'New this week' : 'No change') : `${current > previous ? '+' : ''}${Math.round((current - previous) / previous * 100)}%`
  const value = selected ? format(selected.current, selected.unit) : '0'
  type StoryCopy = [string, string, string]
  const sceneWord = ordered.find(metric => metric.id === 'videos')?.current === 1 ? 'scene' : 'scenes'
  const stories: Record<string, StoryCopy[]> = {
    watch_time: [
      ['Your private screening ran for ', ' this week.', 'The plot was clearly compelling.'],
      ['You spent ', ' behind the play button this week.', 'For the cinematography, obviously.'],
      ['This week had ', ' of strictly personal viewing.', 'Some hobbies need no witnesses.'],
    ],
    session_length: [
      ['Your average escape lasted ', ' per session.', 'A quick peek, apparently.'],
      ['You averaged ', ' each time you pressed play.', 'Just browsing. Very thoroughly.'],
      ['Your usual appointment ran for ', ' this week.', 'Do not disturb means do not disturb.'],
    ],
    longest_session: [
      ['Your longest session clocked in at ', ' this week.', '“Just one scene” aged beautifully.'],
      ['One session kept your attention for ', '.', 'A gripping plot. We get it.'],
      ['You went uninterrupted for ', ' in your longest session.', 'That was no casual glance.'],
    ],
    videos: [
      ['Your weekly lineup featured ', ` ${sceneWord}.`, 'Quite the casting call.'],
      ['You had eyes on ', ` ${sceneWord} this week.`, 'Research has never looked so dedicated.'],
      ['You sampled ', ` ${sceneWord} from the menu this week.`, 'A discerning palate. A private menu.'],
    ],
    active_days: [
      ['You showed up on ', ' of the last seven days.', 'A calendar with a private life.'],
      ['Your viewing diary covered ', ordered.find(metric => metric.id === 'active_days')?.current === 1 ? ' day this week.' : ' days this week.', 'Some entries stay between us.'],
      ['There was something on your screen on ', ' of the last seven days.', 'Your version of a personal agenda.'],
    ],
  }
  const alternativesFor = (metric: (typeof metrics)[number]) => stories[metric.id] || stories.watch_time
  const storyFor = (metric: (typeof metrics)[number]) => {
    const alternatives = alternativesFor(metric)
    return alternatives[(storyVersions[metric.id] || 0) % alternatives.length]
  }
  const story = selected ? storyFor(selected) : stories.watch_time[0]
  return <section data-weekly-story className="min-w-0" onMouseEnter={() => setHovered(true)} onMouseLeave={() => setHovered(false)} onFocus={() => setFocused(true)} onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setFocused(false) }}>
    <div data-story-viewport className="grid overflow-hidden rounded-2xl"><AnimatePresence initial={false} custom={direction} mode="sync"><StoryCard key={activeSlide} slide={activeSlide} direction={direction} reduced={reduced}>
    <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="text-xl font-black uppercase tracking-tight text-surface-100">Your viewing story</h2></div>
    <div className="mt-4 text-xs font-bold uppercase tracking-wider text-cyber-teal">{weekly ? 'This week · last 7 days' : 'Last 30 days'}</div>
    <div className="grid">
    <div aria-hidden={!weekly} className={`col-start-1 row-start-1 min-w-0 ${weekly ? '' : 'invisible pointer-events-none'}`}>
    <div className="mt-4 grid">
      {ordered.flatMap(metric => alternativesFor(metric).map((copy, index) => <div key={`${metric.id}-${index}`} aria-hidden="true" className="invisible col-start-1 row-start-1"><p className="mb-2 text-xs font-semibold uppercase tracking-wider">{metric.label}</p><div className="max-w-3xl text-4xl font-black leading-[.98] tracking-tighter sm:text-5xl xl:text-6xl">{metric.current > 0 ? <>{copy[0]}<span className="underline decoration-2 underline-offset-4">{format(metric.current, metric.unit)}</span>{copy[1]}</> : 'A quiet week so far.'}</div><p className="mt-4 text-sm">{metric.current > 0 ? copy[2] : 'Your story will take shape here.'}</p></div>))}
      <div className="col-start-1 row-start-1"><p className="mb-2 text-xs font-semibold uppercase tracking-wider text-surface-300">{selected?.label || 'Weekly activity'}</p><h2 className="max-w-3xl text-4xl font-black leading-[.98] tracking-tighter text-surface-50 sm:text-5xl xl:text-6xl">{selected && selected.current > 0 ? <>{story[0]}<span className="text-cyber-pink underline decoration-2 underline-offset-4">{value}</span>{story[1]}</> : 'A quiet week so far.'}</h2><p className="mt-4 text-sm text-surface-200">{selected && selected.current > 0 ? story[2] : 'Your story will take shape here.'}</p></div>
    </div>
    {selected && <p className="mt-3 text-xs font-semibold text-cyber-teal">{comparison(selected.current, selected.previous)} vs last week · Previously {format(selected.previous, selected.unit)}</p>}
    <div className="mt-6 grid grid-cols-2 gap-3 border-y border-surface-700 py-5 sm:grid-cols-3 xl:grid-cols-5">{ordered.map(metric => <button type="button" key={metric.id} data-weekly-story-metric={metric.id} aria-pressed={metric.id === selected?.id} onClick={() => goTo(metric.id)} className={`min-w-0 rounded-lg p-2 text-left transition-colors motion-reduce:transition-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyber-pink ${metric.id === selected?.id ? 'bg-cyber-pink/15 ring-1 ring-cyber-pink/60' : 'hover:bg-surface-700/50'}`}><span className="block text-xs text-surface-300">{metric.label}</span><span className="mt-1 block text-lg font-bold text-surface-50">{format(metric.current, metric.unit)}</span><span className="mt-1 block text-[11px] text-cyber-teal">{comparison(metric.current, metric.previous)} · Previously {format(metric.previous, metric.unit)}</span></button>)}</div>
    <div className="mt-6 flex justify-between gap-3 text-[10px] uppercase tracking-wider text-surface-300"><span>Your week at a glance</span><span>UTC</span></div>
    <div data-dashboard-week-chart aria-label="Daily watch time, last seven days in UTC" className="mt-4 flex h-32 items-end justify-around gap-2 border-b border-surface-700">{days.map(day => <div key={day.key} aria-label={`${day.key}: ${watchTime(day.seconds)}`} data-date={day.key} data-watch-seconds={day.seconds} className="flex h-full flex-1 flex-col items-center justify-end gap-2" title={`${day.label}: ${watchTime(day.seconds)}`}><span className="text-[10px] text-surface-300">{day.seconds > 0 ? watchTime(day.seconds) : ''}</span><div className="w-full max-w-9 bg-cyber-pink" style={{ height: `${day.seconds / max * 75}%`, minHeight: day.seconds ? 3 : 0 }} /><span className="text-[10px] text-surface-300">{day.label}</span></div>)}</div>
    </div>
    {['performers', 'studios'].map(slide => <div key={slide} aria-hidden={selectedId !== slide} className={`col-start-1 row-start-1 min-w-0 ${selectedId === slide ? '' : 'invisible pointer-events-none'}`}><ActivityTrends trending={stats.trending} sites={sites} slide={slide} /></div>)}
    <div aria-hidden={selectedId !== 'tags'} className={`col-start-1 row-start-1 min-w-0 ${selectedId === 'tags' ? '' : 'invisible pointer-events-none'}`}><TagTrends tags={stats.trending.tags || []} preview={preview} hidden={hiddenTags} setHidden={setHiddenTags} /></div>
    </div>
    </StoryCard></AnimatePresence></div>
    <div className="mt-4 flex flex-wrap items-center justify-between gap-3"><button type="button" onClick={() => step(-1)} aria-label="Previous story" className="text-sm text-accent-hover">← Previous</button><span className="text-xs text-surface-300">{slides.indexOf(activeSlide) + 1} / {slides.length}</span><button type="button" onClick={() => setPaused(value => !value)} aria-label={paused ? 'Resume automatic weekly story rotation' : 'Pause automatic weekly story rotation'} className="text-xs text-surface-200 hover:text-cyber-pink">{paused ? '▶ Resume' : 'Ⅱ Pause'}</button><button type="button" onClick={() => step(1)} aria-label="Next story" className="text-sm text-accent-hover">Next →</button></div>
  </section>
}

export default function Dashboard() {
  const [params] = useSearchParams()
  const preview = params.get('preview') === '1'
  const [data, setData] = useState<{ stats: StatisticsResponse; achievements: AchievementsResponse; sites: Site[] } | null>(null)
  const [error, setError] = useState(false)
  useEffect(() => {
    let active = true, requesting = false
    setData(null); setError(false)
    if (preview) { setData({ stats: previewStatistics, achievements: previewAchievements, sites: previewSites }); return }
    const refresh = () => {
      if (requesting || document.hidden) return
      requesting = true
      Promise.all([getStatistics(), getAchievements(), getSites().catch(() => [])]).then(([stats, achievements, sites]) => { if (active) { setData({ stats, achievements, sites }); setError(false) } }).catch(() => { if (active) setError(true) }).finally(() => { requesting = false })
    }
    refresh()
    const timer = window.setInterval(refresh, 60000)
    window.addEventListener('focus', refresh)
    document.addEventListener('visibilitychange', refresh)
    return () => { active = false; window.clearInterval(timer); window.removeEventListener('focus', refresh); document.removeEventListener('visibilitychange', refresh) }
  }, [preview])
  if (!data) return <div className="text-surface-300">{error ? <p>Dashboard is unavailable. <button type="button" className="text-accent-hover" onClick={() => window.location.reload()}>Try again</button></p> : <DashboardPreview label="Loading Dashboard" />}</div>
  const achievementsPath = preview ? '/achievements?preview=1' : '/achievements'
  const badges = achievementBadges(data.achievements)
  const upcoming = nextBadges(badges).slice(0, 3)
  const shelf = badges.filter(badge => badge.unlocked).sort((a, b) => b.tier - a.tier).filter((badge, index, list) => list.findIndex(item => item.family === badge.family) === index).slice(0, 6)
  return <div className="w-full min-w-0 space-y-10 pb-12 [overflow-wrap:anywhere] [&>*]:min-w-0">
    <Link to="/monthly-review" className="group flex items-center justify-between gap-4 rounded-2xl bg-gradient-to-r from-fuchsia-800 via-purple-800 to-indigo-800 px-5 py-4 text-white transition hover:brightness-110"><span><span className="block text-xs font-bold uppercase tracking-widest text-fuchsia-200">Your viewing story</span><span className="mt-1 block text-xl font-black">Explore your monthly review</span></span><span aria-hidden="true" className="text-2xl transition group-hover:translate-x-1">→</span></Link>
    <header className="border-b border-surface-700 pb-7"><p className="text-[10px] font-bold uppercase tracking-[.2em] text-cyber-pink">Your personal edition &nbsp; ✦ &nbsp; The viewing story</p><h1 className="mt-4 text-5xl font-black uppercase leading-[.9] tracking-tighter text-surface-50 sm:text-7xl xl:text-8xl">Your week <span className="text-cyber-pink">//</span><br /><span className="text-cyber-teal">In the spotlight</span></h1><p className="mt-4 text-sm text-surface-300">Your activity, achievements, and favourites at a glance.</p></header>
    {preview && <div className="flex items-center gap-2 border border-accent/30 bg-accent/10 px-4 py-3 text-xs text-accent-hover"><Sparkles className="h-4 w-4" />Design preview · sample activity and achievements<Link to="/dashboard" className="ml-auto underline">Use my data</Link></div>}
    {error && <p role="status" className="text-xs text-cyber-amber">Couldn't refresh just now. Showing the last loaded activity.</p>}
    <div><section className="min-w-0"><AchievementScore badges={badges} /><Link to={achievementsPath} className="mt-4 flex items-center gap-2 text-sm text-accent-hover">Explore your collection<ArrowRight className="h-4 w-4" /></Link></section></div>
    <div className="grid items-start gap-8 xl:grid-cols-[2fr_1fr]"><WeeklyStory stats={data.stats} sites={data.sites} preview={preview} /><section className="min-w-0"><SectionTitle eyebrow="Within reach" title="Near-complete milestones" to={achievementsPath} action="All achievements" /><div className="space-y-3">{upcoming.map(badge => <AchievementCard key={badge.key} badge={badge} compact />)}</div>{!upcoming.length && <p className="py-6 text-cyber-amber">The collection is complete. Every badge is yours.</p>}</section></div>
    <div className="border-y border-surface-700 py-7"><section className="py-4"><SectionTitle eyebrow="Earned along the way" title="The trophy shelf" to={achievementsPath} action="The full collection" />{shelf.length ? <div className="flex flex-wrap gap-3">{shelf.map(badge => <Link key={badge.key} to={achievementsPath} className="group flex w-24 flex-col items-center text-center"><BadgeArt family={badge.family} tier={badge.tier} className="h-24 w-20 transition-transform group-hover:-translate-y-1 motion-reduce:transition-none" /><span className="mt-1 text-xs font-medium text-surface-100">{badge.title}</span><span className="mt-1 text-[10px] text-cyber-amber">{badge.points} pts</span></Link>)}</div> : <p className="py-6 text-sm text-surface-300">Your first badge will find a home here.</p>}</section></div>
    <section><SectionTitle eyebrow="Chapter 03 // The all-time greats" title="All-time favourites" /><div className="grid grid-cols-1 items-start gap-8 xl:grid-cols-2"><div className="min-w-0"><HomeDiscoveries key={`podium-${preview}`} preview={preview} dashboardOnly /></div><Podium items={data.stats.sites} sites={data.sites} /></div></section>
  </div>
}
