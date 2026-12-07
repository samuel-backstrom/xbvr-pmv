const BASE = ''

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
  })
  if (!res.ok) throw new Error(`API error: ${res.status}`)
  const text = await res.text()
  return text ? JSON.parse(text) : undefined as T
}

export interface Scene {
  id: number
  scene_id: string
  title: string
  studio: string
  site: string
  cover_url: string
  scene_url: string
  members_url: string
  release_date: string
  release_date_text: string
  added_date: string
  duration: number
  completed: boolean
  synopsis: string
  images: string
  filenames_arr: string
  is_multipart: boolean
  star_rating: number
  favourite?: boolean
  watchlist?: boolean
  queue_position: number
  wishlist?: boolean
  is_available: boolean
  is_watched: boolean
  history?: { time_start: string; duration: number }[]
  is_in_progress: boolean
  watch_progress_percent: number | null
  is_scripted: boolean
  is_hidden: boolean
  has_preview: boolean
  cast: Actor[]
  tags: Tag[]
  file: SceneFile[]
  cuepoints: Cuepoint[]
  score?: number
  user_notes: string
  private_tags: string
}

export interface Actor {
  id: number
  name: string
  image_url: string
  image_arr: string
  birth_date: string
  nationality: string
  ethnicity: string
  height: number
  weight: number
  cup_size: string
  band_size: number
  waist_size: number
  hip_size: number
  breast_type: string
  eye_color: string
  hair_color: string
  star_rating: number
  favourite: boolean
  scene_rating_average: number
  avail_count: number
  count: number
  scenes: Scene[]
}

export interface ActorSearchResult {
  results: number
  actors: Actor[]
  count_any?: number
  count_available?: number
  count_downloaded?: number
  count_not_downloaded?: number
  count_hidden?: number
  offset?: number
}

export interface Tag {
  id: number
  name: string
  count: number
}

export interface SceneFile {
  id: number
  path: string
  filename: string
  size: number
  oshash: string
  type: string
  scene_id: number
  video_width: number
  video_height: number
  video_bitrate: number
  video_avg_frame_rate_val: number
  duration: number
  has_heatmap: boolean
  is_selected_script: boolean
  created_time: string
}

export interface Playlist {
  id: number
  name: string
  is_smart: boolean
  is_deo_enabled: boolean
  is_pinned: boolean
  playlist_type: string
  search_params: string
}

export interface FileHealth {
  unmatched_videos: number
  unmatched_scripts: number
  duplicate_groups: number
  duplicate_files: number
  scenes_without_video: number
}

export interface Cuepoint {
  id: number
  name: string
  time_start: number
}

export interface FilterOptions {
  cast: string[]
  sites: string[]
  studios: string[]
  tags: string[]
  attributes: string[]
  release_month: string[]
  volumes: { id: number; path: string }[]
}

export interface SceneSearchResult {
  results: number
  scenes: Scene[]
}

export interface WatchHistoryEntry {
  id: number
  scene_id: number
  opened_at: string
  duration: number
  title: string
  site: string
  studio: string
  cover_url: string
}

export interface WatchHistoryResponse {
  entries: WatchHistoryEntry[]
  total: number
}

export function getWatchHistory(limit = 50, offset = 0) {
  return request<WatchHistoryResponse>(`/api/history/?limit=${limit}&offset=${offset}`)
}

export function deleteWatchHistoryEntry(id: number) {
  return request<void>(`/api/history/${id}`, { method: 'DELETE' })
}

export interface StatisticsRankedItem {
  id: number
  name: string
  image_url: string
  scenes: number
}

export interface StatisticsActivityScene {
  id: number
  title: string
  site: string
  cover_url: string
  watch_seconds: number
}

export interface StatisticsActivityDay {
  date: string
  watch_seconds: number
  scenes: number
  sessions: number
  watched_scenes: StatisticsActivityScene[]
}

export interface StatisticsTrendMetric {
  id: string
  label: string
  current: number
  previous: number
  unit: 'seconds' | 'count'
}

export interface TrendingTag {
  search_tags?: string[]
  name: string
  current: number
  previous: number
}

export interface StatisticsTrending {
  tags: TrendingTag[]
  metrics: StatisticsTrendMetric[]
  performers: StatisticsRankedItem[]
  studios: StatisticsRankedItem[]
  sites: StatisticsRankedItem[]
}

export interface StatisticsResponse {
  summary: {
    total_watch_seconds: number
    last_7_watch_seconds: number
    watch_sessions: number
    watched_scenes: number
    watched_last_30_days: number
    today: string
    current_streak: number
  }
  studios: StatisticsRankedItem[]
  sites: StatisticsRankedItem[]
  genres: StatisticsRankedItem[]
  hair_colors: StatisticsRankedItem[]
  cup_sizes: StatisticsRankedItem[]
  age_styles: StatisticsRankedItem[]
  positions: StatisticsRankedItem[]
  performers: StatisticsRankedItem[]
  activity: StatisticsActivityDay[]
  trending: StatisticsTrending
}

export function getStatistics(month?: string, months?: number, period?: 'week') {
  const params = new URLSearchParams()
  if (month) { params.set('month', month); if (months) params.set('months', String(months)) }
  if (period) params.set('period', period)
  const query = params.size ? `?${params}` : ''
  return request<StatisticsResponse>(`/api/statistics/${query}`)
}

export interface AchievementMetric {
  id: string
  title: string
  description: string
  current: number
  milestones: number[]
}

export interface AchievementRecord {
  id: string
  title: string
  description: string
  value: number
}

export interface AchievementsResponse {
  metrics: AchievementMetric[]
  records: AchievementRecord[]
}

export function getAchievements() {
  return request<AchievementsResponse>('/api/achievements/')
}

// Scenes
export function getScenes(params: Record<string, any> = {}) {
  const sortField = String(params.sort || '')
  const sortDir = String(params.order || 'desc')

  const sortMap: Record<string, string> = {
    release_date_text: sortDir === 'asc' ? 'release_asc' : 'release_desc',
    added_date: sortDir === 'asc' ? 'added_asc' : 'added_desc',
    star_rating: sortDir === 'asc' ? 'rating_asc' : 'rating_desc',
    scene_rating: sortDir === 'asc' ? 'rating_asc' : 'rating_desc',
    duration: sortDir === 'asc' ? 'release_asc' : 'release_desc',
    title: sortDir === 'asc' ? 'title_asc' : 'title_desc',
    random: 'random',
    last_opened: sortDir === 'asc' ? 'last_opened_asc' : 'last_opened_desc',
    watchlist_added: sortDir === 'asc' ? 'queue_asc' : 'queue_desc',
    queue: sortDir === 'asc' ? 'queue_asc' : 'queue_desc',
  }

  const body: Record<string, any> = {
    limit: params.limit,
    offset: params.offset,
    sort: sortMap[sortField] || 'release_desc',
  }

  if (Array.isArray(params.sites) && params.sites.length > 0) body.sites = params.sites
  if (Array.isArray(params.studios) && params.studios.length > 0) body.studios = params.studios
  if (Array.isArray(params.tags) && params.tags.length > 0) body.tags = params.tags
  if (Array.isArray(params.cast) && params.cast.length > 0) body.cast = params.cast
  if (Array.isArray(params.tag_groups) && params.tag_groups.length > 0) body.tagGroups = params.tag_groups
  if (params.list) body.lists = [params.list]

  if (params.is_available === true || params.is_available === false) {
    body.isAvailable = params.is_available
  }
  if (params.is_hidden === true) body.dlState = 'hidden'
  if (params.is_accessible === true) {
    body.isAccessible = true
  }

  if (params.is_watched === true || params.is_watched === false) {
    body.isWatched = params.is_watched
  }

  if (params.is_in_progress === true || params.is_in_progress === false) {
    body.isInProgress = params.is_in_progress
  }
  if (typeof params.private_tag === 'string' && params.private_tag.trim()) body.privateTag = params.private_tag.trim()

  if (params.is_scripted === true || params.is_scripted === false) {
    body.attributes = [...(body.attributes || []), params.is_scripted ? 'Is Scripted' : '!Is Scripted']
  }

  if (params.favourite === true || params.favourite === false) {
    body.attributes = [...(body.attributes || []), params.favourite ? 'Is Favourite' : '!Is Favourite']
  }

  if (params.has_favourite_actor === true || params.has_favourite_actor === false) {
    body.attributes = [...(body.attributes || []), params.has_favourite_actor ? 'Has Favourite Actor' : '!Has Favourite Actor']
  }

  if (params.watchlist === true || params.watchlist === false) {
    body.attributes = [...(body.attributes || []), params.watchlist ? 'In Watchlist' : '!In Watchlist']
  }

  if (Number(params.rating) > 0) {
    const minRating = Math.min(5, Math.max(0, Number(params.rating)))
    const ratingAttrs = []
    for (let rating = minRating; rating <= 5; rating += 0.5) {
      ratingAttrs.push(`Rating ${rating}`)
    }
    body.attributes = [...(body.attributes || []), ...ratingAttrs]
  }

  return request<{ scenes: Scene[]; results: number }>('/api/scene/list', {
    method: 'POST',
    body: JSON.stringify(body),
  })
}

export function getScene(id: number) {
  return request<Scene>(`/api/scene/${id}`)
}

export function getSceneFilters() {
  return request<FilterOptions>('/api/scene/filters')
}

export function searchScenes(q: string) {
  return request<SceneSearchResult>(`/api/scene/search?q=${encodeURIComponent(q)}`)
}

export interface PreviewOptions {
  startTime: number
  snippetLength: number
  snippetAmount: number
  resolution: number
  extraSnippet: boolean
}

export function savePreviewOptions(options: PreviewOptions) {
  return request<PreviewOptions>('/api/options/previews', {
    method: 'PUT',
    body: JSON.stringify(options),
  })
}

export function testPreviewOptions(options: PreviewOptions) {
  return request<void>('/api/options/previews/test', {
    method: 'POST',
    body: JSON.stringify(options),
  })
}

export function startPreviewGeneration() {
  return request<void>('/api/task/preview/generate')
}

export function rateScene(id: number, rating: number) {
  return request<void>(`/api/scene/rate/${id}`, {
    method: 'POST',
    body: JSON.stringify({ rating }),
  })
}

export interface EditSceneRequest {
  title: string
  synopsis: string
  studio: string
  site: string
  scene_url: string
  pmvhaven_url: string
  release_date_text: string
  castArray: string[]
  tagsArray: string[]
  filenames_arr: string
  images: string
  cover_url: string
  is_multipart: boolean
  is_watched: boolean
  duration: string
  user_notes: string
  private_tags: string
}

export function editScene(id: number, body: EditSceneRequest) {
  return request<Scene>(`/api/scene/edit/${id}`, {
    method: 'POST',
    body: JSON.stringify(body),
  })
}

export function deleteScene(id: number) {
  return request<Scene>('/api/scene/delete', {
    method: 'POST',
    body: JSON.stringify({ scene_id: id }),
  })
}

export function resetSceneProgress(id: number) {
  return request<Scene>(`/api/scene/${id}/reset-progress`, { method: 'POST' })
}

export function selectSceneScript(sceneId: number, fileId: number) {
  return request<Scene>(`/api/scene/selectscript/${sceneId}`, {
    method: 'POST',
    body: JSON.stringify({ file_id: fileId }),
  })
}

export function reorderWatchQueue(sceneIds: number[]) {
  return request<void>('/api/scene/queue/reorder', {
    method: 'POST',
    body: JSON.stringify({ scene_ids: sceneIds }),
  })
}

export function getFilterPresets() {
  return request<Playlist[]>('/api/playlist/ui-filter')
}

export function createFilterPreset(name: string, searchParams: string, isPinned = true) {
  return request<Playlist>('/api/playlist', {
    method: 'POST',
    body: JSON.stringify({ name, is_smart: true, is_deo_enabled: false, is_pinned: isPinned, playlist_type: 'ui-filter', search_params: searchParams }),
  })
}

export function deleteFilterPreset(id: number) {
  return request<void>(`/api/playlist/${id}`, { method: 'DELETE' })
}

export function getFileHealth() {
  return request<FileHealth>('/api/library/file-health')
}

export function toggleSceneList(sceneId: string, list: string) {
  return request<Scene>('/api/scene/toggle', {
    method: 'POST',
    body: JSON.stringify({ scene_id: sceneId, list }),
  })
}

export function markSceneWatched(sceneId: string) {
  return request<Scene>('/api/scene/toggle', {
    method: 'POST',
    body: JSON.stringify({ scene_id: sceneId, list: 'watched', watched: true }),
  })
}

// Actors
export function getActors(params: Record<string, any> = {}) {
  const sortField = String(params.sort || '')
  const sortDir = String(params.order || 'desc')

  const sortMap: Record<string, string> = {
    name: sortDir === 'asc' ? 'name_asc' : 'name_desc',
    scene_count: sortDir === 'asc' ? 'name_asc' : 'scene_count_desc',
    star_rating: sortDir === 'asc' ? 'rating_asc' : 'rating_desc',
    added_date: sortDir === 'asc' ? 'added_asc' : 'added_desc',
    birth_date: sortDir === 'asc' ? 'birthday_asc' : 'birthday_desc',
    random: 'random',
  }

  const body: Record<string, any> = {
    limit: params.limit,
    offset: params.offset,
    sort: sortMap[sortField] || 'name_asc',
  }

  if (Array.isArray(params.lists) && params.lists.length > 0) body.lists = params.lists
  if (Array.isArray(params.cast) && params.cast.length > 0) body.cast = params.cast
  if (Array.isArray(params.sites) && params.sites.length > 0) body.sites = params.sites
  if (Array.isArray(params.tags) && params.tags.length > 0) body.tags = params.tags
  if (Array.isArray(params.attributes) && params.attributes.length > 0) body.attributes = params.attributes
  if (params.jumpTo) body.jumpTo = params.jumpTo
  if (params.search) body.search = params.search
  if (params.dlState) body.dlState = params.dlState

  const minRating = Number(params.min_rating ?? params.rating ?? 0)
  if (minRating > 0) body.min_rating = minRating

  const minAvail = Number(params.min_avail)
  if (!Number.isNaN(minAvail) && minAvail > 0) body.min_avail = minAvail

  const maxAvail = Number(params.max_avail)
  if (!Number.isNaN(maxAvail) && maxAvail > 0) body.max_avail = maxAvail

  const maxRating = Number(params.max_rating)
  if (!Number.isNaN(maxRating) && maxRating > 0) body.max_rating = maxRating

  const minSceneRating = Number(params.min_scene_rating)
  if (!Number.isNaN(minSceneRating) && minSceneRating > 0) body.min_scene_rating = minSceneRating

  const maxSceneRating = Number(params.max_scene_rating)
  if (!Number.isNaN(maxSceneRating) && maxSceneRating > 0) body.max_scene_rating = maxSceneRating

  return request<ActorSearchResult>('/api/actor/list', {
    method: 'POST',
    body: JSON.stringify(body),
  })
}

export function getActor(id: number) {
  return request<Actor>(`/api/actor/${id}`)
}

export function getActorFilters() {
  return request<FilterOptions>('/api/actor/filters')
}

export function rateActor(id: number, rating: number) {
  return request<void>(`/api/actor/rate/${id}`, {
    method: 'POST',
    body: JSON.stringify({ rating }),
  })
}

export function toggleActorList(actorId: number, list: string) {
  return request<void>('/api/actor/toggle', {
    method: 'POST',
    body: JSON.stringify({ actor_id: actorId, list }),
  })
}

// Files
export function getFiles(params: Record<string, any> = {}) {
  const body: Record<string, any> = {}
  if (params.type) body.type = params.type
  if (params.state) body.state = params.state
  if (params.sort) body.sort = params.sort
  if (Array.isArray(params.resolutions) && params.resolutions.length > 0) body.resolutions = params.resolutions
  if (Array.isArray(params.framerates) && params.framerates.length > 0) body.framerates = params.framerates
  if (Array.isArray(params.bitrates) && params.bitrates.length > 0) body.bitrates = params.bitrates
  if (params.filename) body.filename = params.filename
  if (Array.isArray(params.createdDate) && params.createdDate.length > 0) body.createdDate = params.createdDate

  return request<SceneFile[]>('/api/files/list', {
    method: 'POST',
    body: JSON.stringify(body),
  })
}

export function matchFile(fileId: number, sceneId: string) {
  return request<void>('/api/files/match', {
    method: 'POST',
    body: JSON.stringify({ file_id: fileId, scene_id: sceneId }),
  })
}

export function attachFunscript(sceneId: number, videoFileId: number, scriptFileId: number) {
  return request<Scene>('/api/files/attach-script', {
    method: 'POST',
    body: JSON.stringify({
      scene_id: sceneId,
      video_file_id: videoFileId,
      script_file_id: scriptFileId,
    }),
  })
}

export function generateSceneThumbnail(sceneId: number, videoFileId: number) {
  return request<Scene>('/api/files/generate-thumbnail', {
    method: 'POST',
    body: JSON.stringify({
      scene_id: sceneId,
      video_file_id: videoFileId,
    }),
  })
}

export function unmatchFile(fileId: number) {
  return request<void>('/api/files/unmatch', {
    method: 'POST',
    body: JSON.stringify({ file_id: fileId }),
  })
}

export function deleteFile(fileId: number) {
  return request<void>(`/api/files/file/${fileId}`, {
    method: 'DELETE',
  })
}

export function createCustomScene(req: {
  title: string
  id?: string
  filename?: string
  pmvhaven_url?: string
}) {
  return request<Scene>('/api/scene/create', {
    method: 'POST',
    body: JSON.stringify(req),
  })
}

// Storage / Volumes
export interface Volume {
  id: number
  type: string
  path: string
  last_scan: string
  is_available: boolean
  is_enabled: boolean
  file_count: number
  unmatched_count: number
  total_size: number
}

export interface StorageResponse {
  volumes: Volume[]
  match_ohash: boolean
  video_ext: string[]
  forbidden_video_ext: string[]
  default_video_ext: string[]
}

export function getStorage() {
  return request<StorageResponse>('/api/options/storage')
}

export function addStorage(data: { path?: string; token?: string; type: string }) {
  return request<void>('/api/options/storage', {
    method: 'POST',
    body: JSON.stringify(data),
  })
}

export function removeStorage(id: number) {
  return request<void>(`/api/options/storage/${id}`, { method: 'DELETE' })
}

export function saveStorageOptions(options: { match_ohash: boolean; video_ext: string[] }) {
  return request<void>('/api/options/storage', {
    method: 'PUT',
    body: JSON.stringify(options),
  })
}

export function rescanAll() {
  return fetch('/api/task/rescan')
}

export function rescanVolume(id: number) {
  return fetch(`/api/task/rescan/${id}`)
}

// Sites / Scrapers
export interface Site {
  id: string
  name: string
  avatar_url: string
  is_builtin: boolean
  is_enabled: boolean
  last_update: string
  subscribed: boolean
  has_scraper: boolean
  limit_scraping: boolean
  master_site_id: string
  matching_params: string
  scrape_stash: boolean
  scene_count: number
}

export function getSites() {
  return request<Site[]>('/api/options/sites')
}

export function toggleSite(id: string) {
  return request<Site[]>(`/api/options/sites/${encodeURIComponent(id)}`, { method: 'PUT' })
}

export function toggleSiteSubscribed(id: string) {
  return request<Site[]>(`/api/options/sites/subscribed/${encodeURIComponent(id)}`, { method: 'PUT' })
}

export function toggleSiteLimitScraping(id: string) {
  return request<Site[]>(`/api/options/sites/limit_scraping/${encodeURIComponent(id)}`, { method: 'PUT' })
}

export function toggleSiteScrapeStash(id: string) {
  return request<Site[]>(`/api/options/sites/scrape_stash/${encodeURIComponent(id)}`, { method: 'PUT' })
}

export function runScrape(site = '_enabled') {
  return fetch(`/api/task/scrape?site=${encodeURIComponent(site)}`)
}

export function singleScrape(site: string, sceneurl: string) {
  return request<void>('/api/task/singlescrape', {
    method: 'POST',
    body: JSON.stringify({ site, sceneurl, additionalinfo: [] }),
  })
}

export function forceSiteUpdate(scraperId: string) {
  return request<void>('/api/options/scraper/force-site-update', {
    method: 'POST',
    body: JSON.stringify({ scraper_id: scraperId }),
  })
}

export function deleteSiteScenes(scraperId: string) {
  return request<void>('/api/options/scraper/delete-scenes', {
    method: 'POST',
    body: JSON.stringify({ scraper_id: scraperId }),
  })
}

export function scrapeActorsBySite(siteId: string) {
  return fetch(`/api/extref/generic/scrape_by_site/${encodeURIComponent(siteId)}`)
}

// Options
export function getVersion() {
  return request<{ current_version: string; latest_version: string }>('/api/options/version-check')
}

// Image proxy
export function imageUrl(url: string, size = '700x') {
  if (!url) return '/ui/images/blank.png'
  if (!url.startsWith('http')) return url
  return `/img/${size}/${url.replace(/:\/\//g, ':/')}`
}

// PMV
export interface PMVMatchBatchRequest {
  dry_run: boolean
  limit?: number
  concurrency?: number
  volume_id?: number
  path_prefix?: string
  refresh_existing?: boolean
  update_title?: boolean
  update_studio?: boolean
  update_scene_url?: boolean
  update_thumbnail?: boolean
  update_description?: boolean
}

export interface PMVImportRequest {
  url?: string
  list_url?: string
  path_prefix?: string
  limit?: number
  concurrency?: number
  scene_id?: number
}

export interface PMVImportResult {
  url: string
  scene_url?: string
  media_url?: string
  downloaded_path?: string
  file_id?: number
  scene_id?: string
  funscript_downloaded?: boolean
  skipped?: boolean
  message?: string
}

export interface PMVImportBatchItem {
  rank: number
  url: string
  result?: PMVImportResult
  error?: string
}

export interface PMVImportBatchResult {
  list_url: string
  requested: number
  queued: number
  imported: number
  skipped_existing: number
  funscripts_downloaded?: number
  funscripts_imported?: number
  errors: number
  results: PMVImportBatchItem[]
}

export function startPMVMatchTask(opts: {
  dryRun: boolean
  refreshExisting: boolean
  limit: number
  concurrency: number
  pathPrefix: string
  volumeId: number
  updateTitle: boolean
  updateStudio: boolean
  updateSceneURL: boolean
  updateThumbnail: boolean
  updateDescription: boolean
}) {
  const params = new URLSearchParams()
  params.set('dry_run', String(opts.dryRun))
  params.set('limit', String(opts.limit || 20))
  params.set('concurrency', String(opts.concurrency || 10))
  params.set('refresh_existing', String(opts.refreshExisting))
  if (opts.refreshExisting) {
    params.set('update_title', String(opts.updateTitle))
    params.set('update_studio', String(opts.updateStudio))
    params.set('update_scene_url', String(opts.updateSceneURL))
    params.set('update_thumbnail', String(opts.updateThumbnail))
    params.set('update_description', String(opts.updateDescription))
  } else {
    if (opts.pathPrefix) params.set('path_prefix', opts.pathPrefix)
    if (opts.volumeId > 0) params.set('volume_id', String(opts.volumeId))
  }
  return fetch(`/api/task/pmv-match-unmatched?${params.toString()}`)
}

export function importPMVVideo(req: PMVImportRequest) {
  return request<PMVImportResult>('/api/task/pmv-import', {
    method: 'POST',
    body: JSON.stringify(req),
  })
}

export function redownloadPMVScene(sceneId: number) {
  return request<PMVImportResult>('/api/task/pmv-redownload', {
    method: 'POST',
    body: JSON.stringify({ scene_id: sceneId }),
  })
}

export function importPMVList(req: PMVImportRequest) {
  return request<PMVImportBatchResult>('/api/task/pmv-import-list', {
    method: 'POST',
    body: JSON.stringify(req),
  })
}

export interface HomeStudio { name: string; favourite: boolean }
export interface HomeRelease { id: number; title: string; studio: string; site: string; cover_url: string; release_date: string }
export interface HomeResponse { actress_releases: HomeRelease[]; favourite_actress_count: number; studios: HomeStudio[]; releases: HomeRelease[]; actresses: StatisticsRankedItem[] }
export function getHomeSites() { return request<HomeStudio[]>('/api/home/sites') }
export function setFavouriteSite(site: HomeStudio) { return request<HomeStudio>('/api/home/site', { method: 'PUT', body: JSON.stringify(site) }) }
export function getHome() { return request<HomeResponse>('/api/home/') }
export function getHomeReleases(source: 'actress' | 'studio' | 'site', limit = 24, offset = 0) { return request<{ releases: HomeRelease[]; has_more: boolean }>(`/api/home/releases?source=${source}&limit=${limit}&offset=${offset}`) }
export interface DiscoveryCategory { names: string[]; groups: string[][]; scenes: number; exclude_tags?: string[] }
export function getDiscoveryCategories() { return request<DiscoveryCategory[]>('/api/home/tag-recommendations') }
export interface DiscoveryCacheState { id: number; is_hidden: boolean; is_watched: boolean; is_available: boolean; is_in_progress: boolean; watchlist: boolean }
export interface DiscoveryCache<T> { created_at: string; items: T[]; in_progress_ids: number[]; watch_later_ids: number[]; states: DiscoveryCacheState[] }
export function getDiscoveryCache<T>(availableOnly: boolean) {
  return request<DiscoveryCache<T> | undefined>(`/api/home/recommendations-cache?available_only=${availableOnly}`)
}
export function saveDiscoveryCache<T>(availableOnly: boolean, items: T[], inProgressIds: number[], watchLaterIds: number[]) {
  return request<void>(`/api/home/recommendations-cache?available_only=${availableOnly}`, { method: 'PUT', body: JSON.stringify({ items, in_progress_ids: inProgressIds, watch_later_ids: watchLaterIds }) })
}
export function getOldSites() { return request<StatisticsRankedItem[]>('/api/home/old-sites') }
export function getOldStudios() { return request<StatisticsRankedItem[]>('/api/home/old-studios') }
export function getOldFavourites() { return request<StatisticsRankedItem[]>('/api/home/old-favourites') }
export function setFavouriteStudio(studio: HomeStudio) {
  return request<HomeStudio>('/api/home/studio', { method: 'PUT', body: JSON.stringify(studio) })
}

export interface MonthlyReview {
  highlights: { sessions: number; longest_session_seconds: number; performers: number; studios: number; rated_scenes: number; average_rating: number; five_star_scenes: number; high_rated_scenes: number; discovery_appearances: number; top_rating_ties: number; multi_scene_performers: number; discovery_count: number; rising_performer_count: number; peak_hour: number }
  month: string
  current: { watch_seconds: number; scenes: number; active_days: number }
  previous: { watch_seconds: number; scenes: number; active_days: number }
  performers: StatisticsRankedItem[]
  studios: StatisticsRankedItem[]
  tags: { name: string; current: number; previous: number; search_tags: string[] }[]
  discoveries: StatisticsRankedItem[]
  rising_performers: { id: number; name: string; image_url: string; current: number; previous: number }[]
  scenes: { id: number; title: string; site: string; cover_url: string }[]
  pair: { first_id: number; first_name: string; first_image: string; second_id: number; second_name: string; second_image: string; scenes: number } | null
  monthly_history: { month: string; watch_seconds: number; scenes: number }[]
  top_rated: { id: number; title: string; site: string; cover_url: string; star_rating: number }[]
  activity: StatisticsActivityDay[]
}
export function getMonthlyReview(month: string) {
  return request<MonthlyReview>(`/api/statistics/monthly-review?month=${encodeURIComponent(month)}`)
}
