import type { StatisticsActivityDay } from '../api/client'

// Activity dates are UTC calendar days; sorting and day arithmetic never use the browser timezone.
export function monthlyRhythm(activity: StatisticsActivityDay[]) {
  const days = activity.filter(day => day.watch_seconds > 0).slice().sort((a, b) => a.date.localeCompare(b.date))
  const weekdays = Array.from({ length: 7 }, (_, i) => ({ day: i, seconds: 0 }))
  let streak = 0, longestStreak = 0, previous = 0
  for (const day of days) {
    const date = Date.parse(`${day.date}T00:00:00Z`)
    weekdays[new Date(date).getUTCDay()].seconds += day.watch_seconds
    streak = previous && date - previous === 86400000 ? streak + 1 : 1
    longestStreak = Math.max(longestStreak, streak)
    previous = date
  }
  const weekTotals = new Map<string, number>()
  for (const day of days) {
    const date = new Date(`${day.date}T00:00:00Z`)
    date.setUTCDate(date.getUTCDate() - (date.getUTCDay() + 6) % 7)
    const key = date.toISOString().slice(0, 10)
    weekTotals.set(key, (weekTotals.get(key) || 0) + day.watch_seconds)
  }
  const busiestWeek = [...weekTotals].reduce<{ start: string; seconds: number } | null>((best, [start, seconds]) => !best || seconds > best.seconds ? { start, seconds } : best, null)
  const bestDay = days.reduce<StatisticsActivityDay | null>((best, day) => !best || day.watch_seconds > best.watch_seconds ? day : best, null)
  const peakWeekday = weekdays.reduce<(typeof weekdays)[number] | null>((best, day) => day.seconds > 0 && (!best || day.seconds > best.seconds) ? day : best, null)
  return { bestDay, peakWeekday, longestStreak, weekdays, busiestWeek }
}
