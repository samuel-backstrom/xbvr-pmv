import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { monthlyRhythm } from '../src/lib/monthly-rhythm'
import type { StatisticsActivityDay } from '../src/api/client'

const day = (date: string, watch_seconds: number) => ({ date, watch_seconds, scenes: 1, sessions: 1, watched_scenes: [] }) as StatisticsActivityDay

test('rhythm uses UTC weekdays, sums repeated weekdays and finds the longest run', () => {
  const result = monthlyRhythm([day('2026-10-12', 60), day('2026-10-03', 30), day('2026-10-01', 90), day('2026-10-02', 60), day('2026-10-05', 40), day('2026-10-07', 0)])
  assert.equal(result.longestStreak, 3)
  assert.equal(result.peakWeekday?.day, 1)
  assert.equal(result.peakWeekday?.seconds, 100)
  assert.equal(result.busiestWeek?.start, '2026-09-28')
  assert.equal(result.busiestWeek?.seconds, 180)
  assert.equal(result.bestDay?.date, '2026-10-01')
})
test('empty activity has no invented highlights and ties choose the earliest weekday or date', () => {
  assert.equal(monthlyRhythm([]).peakWeekday, null)
  assert.equal(monthlyRhythm([]).longestStreak, 0)
  assert.equal(monthlyRhythm([]).busiestWeek, null)
  const result = monthlyRhythm([day('2026-10-06', 30), day('2026-10-05', 30)])
  assert.equal(result.peakWeekday?.day, 1)
  assert.equal(result.bestDay?.date, '2026-10-05')
})
