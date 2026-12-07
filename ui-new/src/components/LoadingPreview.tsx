import type { ReactNode } from 'react'

const block = 'rounded-md bg-surface-700/60 motion-safe:animate-pulse'
function Status({ label, children }: { label: string; children: ReactNode }) {
  return <div role="status" aria-label={label}><span className="sr-only">{label}</span><div aria-hidden="true">{children}</div></div>
}
export function CardGridPreview({ label, columns, portrait = false }: { label: string; columns: string; portrait?: boolean }) {
  return <Status label={label}><div className={`grid ${columns} gap-4`}>{Array.from({ length: 12 }, (_, i) => <div key={i} className="glass overflow-hidden rounded-xl"><div className={`${block} rounded-none ${portrait ? 'aspect-[3/4]' : 'aspect-video'}`} />{!portrait && <div className="space-y-2 p-3"><div className={`${block} h-4 w-4/5`} /><div className={`${block} h-3 w-1/2`} /></div>}</div>)}</div></Status>
}
export function RowsPreview({ label }: { label: string }) {
  return <Status label={label}><div className="glass divide-y divide-surface-700/40 overflow-hidden rounded-xl">{Array.from({ length: 6 }, (_, i) => <div key={i} className="flex items-center gap-4 p-4"><div className={`${block} h-14 w-24 shrink-0`} /><div className="flex-1 space-y-2"><div className={`${block} h-4 w-2/5`} /><div className={`${block} h-3 w-1/4`} /></div></div>)}</div></Status>
}
export function ShelvesPreview({ label, compact = false }: { label: string; compact?: boolean }) {
  return <Status label={label}><div className="space-y-8">{Array.from({ length: compact ? 1 : 2 }, (_, i) => <div key={i} className="space-y-4"><div className={`${block} h-5 w-48`} /><div className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-5">{Array.from({ length: 5 }, (_, j) => <div key={j} className="space-y-2"><div className={`${block} aspect-video`} /><div className={`${block} h-3 w-4/5`} /><div className={`${block} h-3 w-1/2`} /></div>)}</div></div>)}</div></Status>
}
export function DashboardPreview({ label }: { label: string }) {
  return <Status label={label}><div className="mx-auto max-w-7xl space-y-8 py-6"><div className={`${block} h-8 w-48`} /><div className="grid grid-cols-2 gap-4 lg:grid-cols-4">{Array.from({ length: 4 }, (_, i) => <div key={i} className={`${block} h-28 rounded-2xl`} />)}</div><div className={`${block} h-56 rounded-2xl`} /><div className="grid gap-4 md:grid-cols-2"><div className={`${block} h-48 rounded-2xl`} /><div className={`${block} h-48 rounded-2xl`} /></div></div></Status>
}
