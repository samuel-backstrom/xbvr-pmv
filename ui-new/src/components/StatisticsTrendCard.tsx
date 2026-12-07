import { useState } from 'react'
import { BarChart3, CalendarDays, Clock3, Film, Minus, Timer, TrendingDown, TrendingUp } from 'lucide-react'
import { imageUrl, type StatisticsTrendMetric } from '../api/client'

export function formatStatisticsWatchTime(seconds: number) {
  const rounded = Math.max(0, Math.round(seconds))
  const hours = Math.floor(rounded / 3600)
  const minutes = Math.floor((rounded % 3600) / 60)
  return hours > 0 ? `${hours}h ${minutes}m` : `${minutes}m`
}

const quips: Record<string, string[]> = {
  watch_time: ['The plot was clearly compelling.', 'For the cinematography, obviously.', 'Some hobbies need no witnesses.'],
  session_length: ['A quick peek, apparently.', 'Just browsing. Very thoroughly.', 'Do not disturb means do not disturb.'],
  longest_session: ['“Just one scene” aged beautifully.', 'A gripping plot. We get it.', 'That was no casual glance.'],
  videos: ['Quite the casting call.', 'Research has never looked so dedicated.', 'A discerning palate. A private menu.'],
}

export default function StatisticsTrendCard({ metric, showQuip = false, background }: { metric: StatisticsTrendMetric; showQuip?: boolean; background?: string }) {
  const [variant] = useState(() => Math.floor(Math.random() * 3))
  const options = quips[metric.id] || ['Some entries stay between us.']
  const quip = metric.current > 0 ? options[variant % options.length] : 'Plot twist: a quiet week.'
  const icons = { watch_time: Clock3, session_length: Timer, longest_session: Timer, videos: Film, active_days: CalendarDays }
  const Icon = icons[metric.id as keyof typeof icons] || BarChart3
  const change = metric.current - metric.previous
  const ChangeIcon = change > 0 ? TrendingUp : change < 0 ? TrendingDown : Minus
  const tone = change > 0 ? 'text-cyber-teal' : change < 0 ? 'text-cyber-pink' : 'text-surface-500'
  const label = metric.previous === 0 ? (metric.current > 0 ? 'New this week' : 'No change') : `${change > 0 ? '+' : ''}${Math.round(change / metric.previous * 100)}%`
  return <article data-statistic-metric={metric.id} className="min-w-0 rounded-lg border border-surface-700/50 bg-surface-900/30 bg-cover bg-center p-4" style={background ? { backgroundImage: `linear-gradient(rgba(15, 15, 25, .87), rgba(15, 15, 25, .87)), url("${imageUrl(background)}")` } : undefined}>
    <div className="flex items-center justify-between gap-2"><Icon className="h-4 w-4 text-accent-hover" /><span className={`flex items-center gap-1 text-xs tabular-nums ${tone}`}><ChangeIcon className="h-3.5 w-3.5" />{label}</span></div>
    <div className="mt-3 text-xl font-semibold tabular-nums text-surface-100">{metric.unit === 'seconds' ? formatStatisticsWatchTime(metric.current) : Math.round(metric.current).toLocaleString()}</div>
    <div className="mt-1 text-xs text-surface-300">{metric.label}</div>
    {showQuip && <p data-statistic-quip title={quip} className="mt-3 line-clamp-2 h-8 min-h-8 max-h-8 overflow-hidden break-words text-[11px] leading-4 text-surface-300">{quip}</p>}
  </article>
}
