import { Check, CheckCircle2, Clapperboard, Clock3, Crown, Flame, Gem, Moon, Sparkles, Star, Trophy, Users } from 'lucide-react'
import { badgeRarity, badgeRemaining, formatValue, type Badge } from '../lib/achievements'

const palettes = [
  { light: '#7dd3fc', dark: '#0369a1', ribbon: '#164e63' },
  { light: '#5eead4', dark: '#0f766e', ribbon: '#134e4a' },
  { light: '#c4b5fd', dark: '#7c3aed', ribbon: '#4c1d95' },
  { light: '#f9a8d4', dark: '#be185d', ribbon: '#831843' },
  { light: '#fde68a', dark: '#d97706', ribbon: '#78350f' },
]

// Vector artwork stays crisp at every size and follows the existing icon style.
export function BadgeArt({ family, tier = 0, unlocked = true, className = '' }: { family: string; tier?: number; unlocked?: boolean; className?: string }) {
  const Icon = ({ videos: Clapperboard, performers: Users, watch_time: Clock3, completed: CheckCircle2, streak: Flame, session: Moon, day: Sparkles, daily_sessions: Trophy })[family] || Gem
  const palette = palettes[Math.min(4, tier)]
  return <div className={`relative shrink-0 ${unlocked ? '' : 'saturate-[.35] opacity-70'} ${className}`}>
    <svg viewBox="0 0 120 132" className="h-full w-full" fill="none" aria-hidden="true">
      <path d="M30 83L20 125L43 114L57 128L64 87" fill={palette.ribbon} />
      <path d="M90 83L100 125L77 114L63 128L56 87" fill={palette.dark} />
      <path d="M60 5L75 14L93 16L99 34L111 48L105 67L105 86L86 94L72 108L54 103L36 107L24 91L8 81L12 62L8 43L24 31L32 14L51 14Z" fill={palette.dark} stroke={palette.light} strokeWidth="2" />
      <circle cx="60" cy="57" r="35" fill="#0a0d1a" fillOpacity=".65" stroke={palette.light} strokeOpacity=".6" strokeWidth="2" />
      <path d="M34 33A36 36 0 0 1 84 32" stroke="white" strokeOpacity=".4" strokeWidth="3" strokeLinecap="round" />
      {Array.from({ length: Math.min(5, tier + 1) }, (_, i) => <circle key={i} cx={60 + (i - Math.min(4, tier) / 2) * 8} cy="98" r="2" fill={palette.light} />)}
    </svg>
    <Icon aria-hidden="true" className="absolute left-[32%] top-[27%] h-[31%] w-[36%]" style={{ color: palette.light }} strokeWidth={1.8} />
    {tier >= 4 && <Crown aria-hidden="true" className="absolute -top-1 left-[36%] h-[20%] w-[28%] text-cyber-amber" fill="currentColor" />}
  </div>
}

export function AchievementCard({ badge, compact = false }: { badge: Badge; compact?: boolean }) {
  return <article className={`relative overflow-hidden rounded-2xl border p-5 ${badge.unlocked ? 'border-cyber-amber/25 bg-gradient-to-br from-cyber-amber/5 to-surface-900' : 'border-surface-700/70 bg-surface-900/60'}`}>
    <div className="flex items-center gap-4">
      <BadgeArt family={badge.family} tier={badge.tier} unlocked={badge.unlocked} className={compact ? 'h-24 w-20' : 'h-28 w-24'} />
      <div className="min-w-0">
        <p className="text-[10px] font-semibold uppercase tracking-widest text-accent-hover">{badgeRarity(badge.tier)} · {badge.points} pts</p>
        <h2 className="mt-1 text-base font-semibold text-surface-100">{badge.title}</h2>
        <p className="mt-1 text-xs leading-relaxed text-surface-300">{badge.description}</p>
      </div>
    </div>
    <div className="mt-4 h-1.5 overflow-hidden rounded-full bg-surface-700" role="progressbar" aria-label={badge.title} aria-valuenow={Math.floor(badge.progress)} aria-valuemin={0} aria-valuemax={100}>
      <div className={`h-full rounded-full ${badge.unlocked ? 'bg-cyber-amber' : 'bg-accent'}`} style={{ width: `${badge.progress}%` }} />
    </div>
    <div className="mt-3 flex items-center justify-between gap-2 text-xs text-surface-300">
      <span>{badge.unlocked ? <span className="flex items-center gap-1 text-cyber-teal"><Check className="h-3.5 w-3.5" />Unlocked</span> : compact ? badgeRemaining(badge) : `${formatValue(badge.family, badge.current)} / ${formatValue(badge.family, badge.target)}${badge.family === 'streak' ? ' days' : badge.family === 'daily_sessions' ? ' sessions' : ''}`}</span>
      {badge.unlocked ? <Star className="h-3.5 w-3.5 text-cyber-amber" fill="currentColor" /> : <span className="tabular-nums">{Math.floor(badge.progress)}%</span>}
    </div>
  </article>
}

export function AchievementScore({ badges }: { badges: Badge[] }) {
  const earned = badges.filter(badge => badge.unlocked)
  const score = earned.reduce((sum, badge) => sum + badge.points, 0)
  const total = badges.reduce((sum, badge) => sum + badge.points, 0)
  return <div>
    <div className="flex items-center gap-2 text-xs font-medium uppercase tracking-widest text-cyber-amber"><Trophy className="h-4 w-4" />Achievement score</div>
    <div className="mt-4 flex flex-wrap items-baseline gap-x-2"><span className="text-4xl font-bold tracking-tight text-surface-50">{score.toLocaleString()}</span><span className="text-sm text-surface-300">/ {total.toLocaleString()} pts</span></div>
    <div className="mt-4 h-2 overflow-hidden rounded-full bg-surface-700"><div className="h-full rounded-full bg-gradient-to-r from-accent to-cyber-pink" style={{ width: `${total ? score / total * 100 : 0}%` }} /></div>
    <p className="mt-3 text-sm text-surface-300">{earned.length} of {badges.length} badges collected</p>
  </div>
}
