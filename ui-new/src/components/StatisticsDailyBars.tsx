import type { MouseEvent } from 'react'
import type { StatisticsActivityDay } from '../api/client'
import { formatStatisticsWatchTime } from './StatisticsTrendCard'

export default function StatisticsDailyBars({ days, today, className = 'mt-6 grid h-52 grid-cols-7 items-end gap-2 sm:gap-3', onHover, onLeave }: {
  days: StatisticsActivityDay[]
  today?: string
  className?: string
  onHover?: (event: MouseEvent<HTMLDivElement>, day: StatisticsActivityDay) => void
  onLeave?: () => void
}) {
  const max = Math.max(1, ...days.map(day => day.watch_seconds))
  return <div data-statistics-daily-bars className={className}>{days.map(day => {
    const future = Boolean(today && day.date > today)
    const height = day.watch_seconds ? Math.max(8, day.watch_seconds / max * 100) : 3
    return <div key={day.date} data-date={day.date} data-watch-seconds={day.watch_seconds} className="group flex h-full min-w-0 flex-col justify-end gap-1.5" aria-label={`${day.date}: ${formatStatisticsWatchTime(day.watch_seconds)} across ${day.scenes} scenes${future ? ' (upcoming)' : ''}`} onMouseEnter={event => onHover?.(event, day)} onMouseMove={event => onHover?.(event, day)} onMouseLeave={onLeave} title={onHover ? undefined : `${day.date}: ${formatStatisticsWatchTime(day.watch_seconds)}`}>
      <span className={`h-7 text-center text-[10px] leading-3 tabular-nums ${day.watch_seconds ? 'text-surface-300' : 'text-surface-600'}`}>{future ? '—' : formatStatisticsWatchTime(day.watch_seconds)}</span>
      <div className="relative flex-1 border-b border-surface-700/60"><div className={`absolute inset-x-0 bottom-0 rounded-md ${future ? 'bg-surface-700/50' : 'bg-accent/85 shadow-[0_0_18px_rgba(139,92,246,0.12)] transition-all group-hover:bg-accent'}`} style={{ height: `${height}%` }} /></div>
      <span className="text-center text-[10px] text-surface-500">{new Date(`${day.date}T12:00:00Z`).toLocaleDateString(undefined, { weekday: 'short', timeZone: 'UTC' })}</span>
    </div>
  })}</div>
}
