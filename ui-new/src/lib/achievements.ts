import type { AchievementsResponse } from '../api/client'

export function formatValue(id: string, value: number) {
  if (id === 'watch_time' || id === 'session' || id === 'day') {
    const totalMinutes = Math.max(0, Math.round(id === 'watch_time' ? value * 60 : value / 60))
    const hours = Math.floor(totalMinutes / 60)
    const minutes = totalMinutes % 60
    return hours ? `${hours}h ${minutes}m` : `${minutes}m`
  }
  return Math.round(value).toLocaleString()
}

export function achievementLabel(id: string, milestone: number) {
  if (id === 'watch_time') return `${milestone} hours watched`
  if (id === 'completed') return `${milestone} scenes completed`
  if (id === 'performers') return `${milestone} unique performers watched`
  return `${milestone} videos watched`
}

export function achievementTitle(id: string, milestone: number) {
  const titles: Record<string, Record<number, string>> = {
    videos: {
      10: 'First Watch', 50: 'Curious Viewer', 100: 'Video Enthusiast',
      250: 'Video Addict', 500: 'Marathon Viewer', 1000: 'Ultimate Viewer', 10000: 'Video Legend',
    },
    performers: {
      10: 'First Encounters', 50: 'Familiar Faces', 100: 'Cast Collector',
      250: 'Talent Scout', 500: 'Star Chaser', 1000: 'Performer Archivist', 10000: 'Hall of Fame',
    },
    watch_time: {
      10: 'Warm Up', 25: 'Time Keeper', 50: 'Hours Deep',
      100: 'Dedicated Viewer', 250: 'Time Traveler', 500: 'Time Master', 1000: 'Endless Hours', 10000: 'Timeless Devotion',
    },
    completed: {
      10: 'First Finish', 50: 'Completionist', 100: 'Finisher',
      250: 'Completion Hunter', 500: 'Perfect Run', 1000: 'Completion Master', 10000: 'Completion Legend',
    },
  }
  return titles[id]?.[milestone] || achievementLabel(id, milestone)
}

export const recordMilestones: Record<string, number[]> = {
  streak: [2, 3, 7, 14, 30, 100, 365],
  session: [3600, 7200, 14400, 28800, 43200, 86400, 172800],
  day: [3600, 7200, 14400, 28800, 43200, 86400],
  daily_sessions: [2, 3, 5, 7, 10],
}

export function recordTitle(id: string, milestone: number) {
  const titles: Record<string, Record<number, string>> = {
    streak: { 2: 'Back to Back', 3: 'Three Day Run', 7: 'Week Warrior', 14: 'Two Week Streak', 30: 'Monthly Momentum', 100: 'Century Streak', 365: 'Year of Momentum' },
    session: { 3600: 'One More Hour', 7200: 'Double Feature', 14400: 'Deep Dive', 28800: 'All Day Session', 43200: 'Endurance Run', 86400: 'Marathon Master', 172800: 'Beyond Endurance' },
    day: { 3600: 'Good Start', 7200: 'Big Day', 14400: 'Half Day Watch', 28800: 'Eight Hour Day', 43200: 'Twelve Hour Day', 86400: 'Legendary Day' },
    daily_sessions: { 2: 'Second Sitting', 3: 'Triple Feature', 5: 'Frequent Viewer', 7: 'Seven Sessions', 10: 'Double Digits' },
  }
  return titles[id]?.[milestone] || 'Personal Best'
}

export function recordLabel(id: string, milestone: number) {
  if (id === 'streak') return `${milestone} consecutive days with playback`
  if (id === 'daily_sessions') return `${milestone} viewing sessions in one day`
  return id === 'session' ? `${formatValue(id, milestone)} in one continuous session` : `${formatValue(id, milestone)} watched in one day`
}


export interface Badge {
  key: string
  family: string
  title: string
  description: string
  current: number
  target: number
  tier: number
  points: number
  unlocked: boolean
  progress: number
}

export function achievementBadges(data: AchievementsResponse): Badge[] {
  const families = [
    ...data.metrics.map(metric => ({ id: metric.id, current: metric.current, milestones: metric.milestones, record: false })),
    ...data.records.map(record => ({ id: record.id, current: record.value, milestones: recordMilestones[record.id] || [], record: true })),
  ]
  return families.flatMap(family => family.milestones.map((target, tier) => ({
    key: `${family.id}-${target}`, family: family.id,
    title: family.record ? recordTitle(family.id, target) : achievementTitle(family.id, target),
    description: family.record ? recordLabel(family.id, target) : achievementLabel(family.id, target),
    current: family.current, target, tier,
    points: [10, 20, 35, 50, 75, 100, 150, 200][Math.min(tier, 7)],
    unlocked: family.current >= target,
    progress: Math.min(100, Math.max(0, family.current / target * 100)),
  })))
}

export function nextBadges(badges: Badge[]) {
  const seen = new Set<string>()
  return badges.filter(badge => {
    if (badge.unlocked || seen.has(badge.family)) return false
    seen.add(badge.family)
    return true
  }).sort((a, b) => b.progress - a.progress || a.target - b.target)
}

export function badgeRarity(tier: number) {
  return tier >= 5 ? 'Legendary' : tier >= 3 ? 'Epic' : tier >= 2 ? 'Rare' : tier >= 1 ? 'Uncommon' : 'Common'
}

export function badgeRemaining(badge: Badge) {
  const remaining = Math.max(0, badge.target - badge.current)
  const units: Record<string, string> = { videos: 'videos', completed: 'completed scenes', performers: 'unique performers', streak: 'days in your best streak', daily_sessions: 'sessions in your best day' }
  if (['watch_time', 'session', 'day'].includes(badge.family)) return `${formatValue(badge.family, remaining)} to go${badge.family === 'session' ? ' in one session' : badge.family === 'day' ? ' in your best day' : ''}`
  return `${Math.ceil(remaining).toLocaleString()} more ${units[badge.family] || ''}`
}
