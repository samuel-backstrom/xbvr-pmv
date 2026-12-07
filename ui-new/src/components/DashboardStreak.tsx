import { Flame } from 'lucide-react'
import type { StatisticsResponse } from '../api/client'

export default function Streak({ stats, best }: { stats: StatisticsResponse; best: number }) {
  const streak = stats.summary.current_streak
  const stage = streak >= 30 ? 4 : streak >= 14 ? 3 : streak >= 7 ? 2 : streak >= 3 ? 1 : 0
  const stages = ['A little spark', 'Finding your rhythm', 'On fire', 'Blazing trail', 'Crowned flame']

  return <section data-dashboard-streak className="relative min-w-0 rounded-2xl border border-surface-700/70 bg-surface-900/70 px-6 py-4">
    <div className="flex h-full items-center justify-center gap-4">
      <div className="min-w-0 text-center">
        <p className="text-xs font-semibold text-surface-300">Your current streak</p>
        <p className="mt-1 text-lg font-bold text-surface-100">{streak} {streak === 1 ? 'day' : 'days'} <span className="text-xs font-normal text-surface-400">· {streak ? stages[stage] : 'Ready to start'}</span></p>
        <p className="mt-2 text-[11px] text-surface-400">Personal best <strong className="text-surface-200">{best} days</strong></p>
      </div>
      <Flame className={`h-16 w-16 shrink-0 ${streak ? 'text-cyber-amber' : 'text-surface-400'}`} fill={streak ? '#fbbf2430' : 'none'} aria-hidden="true" />
    </div>
  </section>
}
