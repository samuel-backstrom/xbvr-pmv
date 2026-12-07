import { format } from 'date-fns'
import { imageUrl, type StatisticsActivityDay } from '../api/client'
import { formatStatisticsWatchTime as formatWatchTime } from './StatisticsTrendCard'

export type ActivityHover = { day: StatisticsActivityDay; left: number; top: number }
export function positionDayTooltip(event: React.MouseEvent<HTMLDivElement>, day: StatisticsActivityDay): ActivityHover {
  const height = 104 + Math.min(day.watched_scenes.length, 6) * 54 + (day.watched_scenes.length > 6 ? 24 : 0)
  let left = event.clientX + 14, top = event.clientY + 14
  if (left + 320 > window.innerWidth - 12) left = event.clientX - 334
  if (top + height > window.innerHeight - 12) top = Math.max(12, event.clientY - height - 14)
  return { day, left: Math.max(12, left), top }
}
export default function StatisticsDayTooltip({ hoveredDay }: { hoveredDay: ActivityHover }) {
  return (
        <div
          className="pointer-events-none fixed z-[80] w-80 overflow-hidden rounded-xl border border-accent/30 bg-surface-950/95 shadow-2xl shadow-black/50 backdrop-blur-xl"
          style={{ left: hoveredDay.left, top: hoveredDay.top }}
        >
          <div className="border-b border-surface-700/60 bg-gradient-to-r from-accent/20 via-cyber-pink/10 to-transparent px-4 py-3">
            <div className="flex items-center justify-between gap-3">
              <div>
                <div className="text-sm font-semibold text-surface-100">{format(new Date(`${hoveredDay.day.date}T12:00:00`), 'EEEE, MMMM d')}</div>
                <div className="mt-0.5 text-xs text-surface-400">{hoveredDay.day.scenes} {hoveredDay.day.scenes === 1 ? 'scene' : 'scenes'} watched</div>
              </div>
              <div className="rounded-full border border-accent/30 bg-accent/15 px-2.5 py-1 text-xs font-semibold tabular-nums text-accent-hover">
                {formatWatchTime(hoveredDay.day.watch_seconds)}
              </div>
            </div>
          </div>
          <div className="space-y-1.5 p-2">
            {hoveredDay.day.watched_scenes.length === 0 ? (
              <div className="px-2 py-4 text-center text-xs text-surface-500">No playback recorded</div>
            ) : hoveredDay.day.watched_scenes.slice(0, 6).map((scene) => (
              <div key={scene.id} className="flex items-center gap-2.5 rounded-lg bg-surface-800/55 p-1.5">
                <img
                  src={imageUrl(scene.cover_url)}
                  alt=""
                  className="h-10 w-16 flex-none rounded-md object-cover"
                  onError={(event) => { (event.target as HTMLImageElement).src = '/ui/images/blank.png' }}
                />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-xs font-medium text-surface-100">{scene.title}</div>
                  <div className="mt-0.5 flex items-center justify-between gap-2 text-[10px] text-surface-500">
                    <span className="truncate">{scene.site || 'Unknown site'}</span>
                    <span className="flex-none tabular-nums text-cyber-teal">{formatWatchTime(scene.watch_seconds)}</span>
                  </div>
                </div>
              </div>
            ))}
            {hoveredDay.day.watched_scenes.length > 6 && (
              <div className="px-2 py-1 text-center text-[10px] text-surface-500">+{hoveredDay.day.watched_scenes.length - 6} more scenes</div>
            )}
          </div>
        </div>
  )
}
