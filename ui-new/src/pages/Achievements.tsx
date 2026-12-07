import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { previewAchievements } from '../lib/home-preview'
import { Loader2 } from 'lucide-react'
import { getAchievements, type AchievementsResponse } from '../api/client'
import { AchievementCard, AchievementScore } from '../components/AchievementBadge'
import { achievementBadges } from '../lib/achievements'

export default function Achievements() {
  const [params] = useSearchParams()
  const preview = params.get('preview') === '1'
  const [data, setData] = useState<AchievementsResponse | null>(null)
  const [failed, setFailed] = useState(false)
  const [filter, setFilter] = useState('all')
  useEffect(() => {
    let active = true
    setData(null); setFailed(false)
    if (preview) { setData(previewAchievements); return }
    getAchievements().then(value => { if (active) setData(value) }).catch(() => { if (active) setFailed(true) })
    return () => { active = false }
  }, [preview])
  if (failed) return <p className="py-20 text-center text-surface-300">Achievements are unavailable. Please try again later.</p>
  if (!data) return <div className="flex justify-center py-20 text-surface-300"><Loader2 className="h-6 w-6 animate-spin" /></div>
  const badges = achievementBadges(data)
  return <div className="mx-auto max-w-6xl space-y-6">
    <div><h1 className="text-2xl font-bold text-surface-100">Achievements</h1><p className="mt-1 text-sm text-surface-300">Your milestones, personal bests, and a collection to make your own.</p></div>
    {preview && <p className="text-xs text-accent-hover">Design preview · sample achievements</p>}
    <section className="rounded-2xl border border-accent/25 bg-gradient-to-br from-accent/10 to-surface-900 p-6"><AchievementScore badges={badges} /></section>
    <div className="flex gap-2" aria-label="Filter achievements">{[['all', 'All badges'], ['locked', 'In progress'], ['unlocked', 'Collected']].map(([id, label]) => <button key={id} type="button" onClick={() => setFilter(id)} aria-pressed={filter === id} className={`rounded-full border px-4 py-2 text-sm ${filter === id ? 'border-accent/50 bg-accent/15 text-accent-hover' : 'border-surface-700 text-surface-300 hover:text-surface-100'}`}>{label}</button>)}</div>
    <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{badges.filter(badge => filter === 'all' || (filter === 'unlocked' ? badge.unlocked : !badge.unlocked)).map(badge => <AchievementCard key={badge.key} badge={badge} />)}</div>
    {filter === 'unlocked' && !badges.some(badge => badge.unlocked) && <p className="py-12 text-center text-surface-300">Your collection starts with your first milestone.</p>}
    <p className="text-xs text-surface-300">Based on non-PMV scenes. Points are awarded for each completed tier.</p>
  </div>
}
