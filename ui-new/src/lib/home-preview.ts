import type { HomeLibraryData, LibraryScene } from '../components/HomeLibrary'
import type { AchievementsResponse, HomeResponse, Site, StatisticsResponse } from '../api/client'

// Explicit opt-in sample data for the design review. Never saved to the library.
export const previewAchievements: AchievementsResponse = {
  metrics: [
    { id: 'videos', title: 'Video Explorer', description: '', current: 96, milestones: [10, 50, 100, 250, 500, 1000, 10000] },
    { id: 'performers', title: 'Performer Explorer', description: '', current: 48, milestones: [10, 50, 100, 250, 500, 1000, 10000] },
    { id: 'watch_time', title: 'Time Invested', description: '', current: 22, milestones: [10, 25, 50, 100, 250, 500, 1000, 10000] },
    { id: 'completed', title: 'Finisher', description: '', current: 31, milestones: [10, 50, 100, 250, 500, 1000, 10000] },
  ],
  records: [
    { id: 'streak', title: 'Longest Daily Streak', description: '', value: 14 },
    { id: 'session', title: 'Longest Session', description: '', value: 4200 },
    { id: 'day', title: 'Best Day', description: '', value: 5800 },
    { id: 'daily_sessions', title: 'Most Sessions', description: '', value: 3 },
  ],
}
const today = new Date().toISOString().slice(0, 10)
export const previewStatistics: StatisticsResponse = {
  summary: { today, current_streak: 12, total_watch_seconds: 79200, last_7_watch_seconds: 7200, watch_sessions: 43, watched_scenes: 96, watched_last_30_days: 18 },
  sites: ['Northstar', 'Velvet Studio', 'After Hours'].map((name, index) => ({ id: 0, name, image_url: '', scenes: [42, 31, 23][index] })),
  studios: [], genres: [], hair_colors: [], cup_sizes: [], age_styles: [], positions: [], performers: [],
  activity: Array.from({ length: 7 }, (_, index) => {
    const date = new Date(`${today}T12:00:00Z`); date.setUTCDate(date.getUTCDate() - 6 + index)
    return { date: date.toISOString().slice(0, 10), watch_seconds: 600, sessions: 1, scenes: 1, watched_scenes: [] }
  }),
  trending: {
    metrics: [
      { id: 'watch_time', label: 'Weekly watch time', current: 7200, previous: 5400, unit: 'seconds' },
      { id: 'session_length', label: 'Average session', current: 1440, previous: 1800, unit: 'seconds' },
      { id: 'longest_session', label: 'Longest session', current: 3600, previous: 2700, unit: 'seconds' },
      { id: 'videos', label: 'Videos watched', current: 12, previous: 9, unit: 'count' },
      { id: 'active_days', label: 'Active days', current: 7, previous: 5, unit: 'count' },
    ],
    performers: ['Alex', 'Jamie', 'Morgan', 'Riley', 'Taylor'].map((name, index) => ({ id: 0, name, image_url: '', scenes: [8, 6, 5, 4, 3][index] })),
    sites: [],
    studios: ['Northstar', 'Velvet Studio', 'After Hours'].map((name, index) => ({ id: 0, name, image_url: '', scenes: [12, 8, 5][index] })),
    tags: [
    { name: 'roleplay', current: 12, previous: 6 }, { name: 'pov', current: 9, previous: 5 }, { name: 'couples', current: 7, previous: 4 }, { name: 'outdoors', current: 4, previous: 0 },
  ] },
}
const symbols = [
  '<path d="M40 13L47 33L67 40L47 47L40 67L33 47L13 40L33 33Z" fill="#fbbf24"/><circle cx="40" cy="40" r="6" fill="#0a0d1a"/>',
  '<path d="M18 24L40 61L62 24M28 24L40 44L52 24" fill="none" stroke="#c4b5fd" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>',
  '<path d="M54 17A27 27 0 1 0 63 60A29 29 0 0 1 54 17Z" fill="#5eead4"/><path d="M60 25L63 32L70 35L63 38L60 45L57 38L50 35L57 32Z" fill="#fbbf24"/>',
]
export const previewSites: Site[] = previewStatistics.sites.map((site, index) => ({
  id: `preview-${index}`, name: site.name,
  avatar_url: `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 80"><rect width="80" height="80" rx="16" fill="#13172b"/>${symbols[index]}</svg>`)}`,
  is_builtin: false, is_enabled: false, last_update: '', subscribed: false, has_scraper: false, limit_scraping: false, master_site_id: '', matching_params: '', scrape_stash: false, scene_count: 0,
}))

export const previewHome: HomeResponse = {
  favourite_actress_count: 3,
  actress_releases: ['A surprise visit', 'Out of the ordinary', 'Back for more', 'The scenic route'].map((title, index) => {
    const date = new Date(`${today}T12:00:00Z`); date.setUTCDate(date.getUTCDate() - index)
    return { id: 100 + index, title, studio: ['Northstar', 'After Hours'][index % 2], site: '', cover_url: '', release_date: date.toISOString().slice(0,10) }
  }),
  studios: ['Northstar', 'Velvet Studio', 'After Hours'].map(name => ({ name, favourite: true })),
  actresses: ['Alex', 'Jamie', 'Morgan'].map((name, index) => ({ id: 0, name, image_url: '', scenes: [42, 31, 23][index] })),
  releases: ['An evening to remember', 'The weekend escape', 'After the party', 'A change of scenery', 'The perfect afternoon', 'A familiar face'].map((title, index) => {
    const date = new Date(`${today}T12:00:00Z`); date.setUTCDate(date.getUTCDate() - index)
    return { id: index + 1, title, studio: ['Northstar', 'Velvet Studio', 'After Hours'][index % 3], site: '', cover_url: '', release_date: date.toISOString().slice(0,10) }
  }),
}

const libraryScene = (id: number, title: string, progress: number | null = null): LibraryScene => ({
  id, title, site: ['Northstar', 'Velvet Studio', 'After Hours'][id % 3], cover_url: '', duration: 30 + id % 20, watch_progress_percent: progress,
})
export const previewLibrary: HomeLibraryData = {
  resume: [libraryScene(201, 'An unfinished story', 46), libraryScene(202, 'The long weekend', 72), libraryScene(203, 'One more chapter', 18), libraryScene(204, 'A second look', 61)],
  completed: [libraryScene(205, 'A memorable evening'), libraryScene(206, 'The final chapter'), libraryScene(207, 'A perfect ending'), libraryScene(208, 'Until next time')],
  queue: ['The next adventure', 'A change of plans', 'Something new', 'A quiet afternoon', 'The return', 'Looking ahead'].map((title, index) => libraryScene(209 + index, title)),
  queueTotal: 12,
}
