import type { ReactNode } from 'react'
import { Crown } from 'lucide-react'
import type { StatisticsRankedItem } from '../api/client'

export default function HomePodium({ items, avatar, place }: {
  items: StatisticsRankedItem[]
  avatar: (item: StatisticsRankedItem) => ReactNode
  place: (item: StatisticsRankedItem, children: ReactNode, className: string) => ReactNode
}) {
  const top = items.slice(0, 3)
  const ordered = top.length === 3 ? [1, 0, 2] : top.length === 2 ? [1, 0] : [0]
  return <div className="mt-7 flex min-h-64 items-end justify-center gap-2 sm:gap-5">{ordered.map(index => {
    const item = top[index]
    if (!item) return null
    const color = index === 0 ? 'text-cyber-amber' : index === 1 ? 'text-surface-200' : 'text-orange-300'
    const content = <>
      {index === 0 && <Crown className="mb-3 h-6 w-6 text-cyber-amber" fill="currentColor" />}
      <div className="transition-transform group-hover:-translate-y-1 motion-reduce:transition-none">{avatar(item)}</div>
      <p className="mt-3 w-full truncate px-1 text-sm font-semibold text-surface-100" title={item.name}>{item.name}</p><p className="mt-1 text-xs text-surface-300">{item.scenes} scenes</p>
      <div className={`mt-4 flex w-full justify-center rounded-t-2xl border border-b-0 bg-gradient-to-b ${index === 0 ? 'h-24 border-cyber-amber/30 from-cyber-amber/15 to-cyber-amber/0' : index === 1 ? 'h-16 border-surface-300/25 from-surface-300/10 to-transparent' : 'h-12 border-orange-300/25 from-orange-300/10 to-transparent'}`}><span className={`mt-3 text-2xl font-bold ${color}`}>{index + 1}</span></div>
    </>
    return place(item, content, `group flex min-w-0 flex-1 flex-col items-center text-center ${index === 0 ? 'max-w-44' : 'max-w-36'}`)
  })}</div>
}
