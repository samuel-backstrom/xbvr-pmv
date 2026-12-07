import { CardGridPreview } from '../components/LoadingPreview'
import { useEffect, useState, useCallback, useRef } from 'react'
import { motion } from 'framer-motion'
import { useSearchParams } from 'react-router-dom'
import {
  SlidersHorizontal, ChevronDown, X,
  ArrowUpDown, Eye, EyeOff, Heart, Bookmark, Scroll, Star, Timer,
} from 'lucide-react'
import SceneCard from '../components/SceneCard'
import { useAppStore } from '../store'
import {
  getScenes, getScene, getSceneFilters, type Scene, type FilterOptions,
  createFilterPreset, deleteFilterPreset, getFilterPresets, type Playlist,
} from '../api/client'

type SortOption = { label: string; field: string; dir: string }
const SORTS: SortOption[] = [
  { label: 'Release date', field: 'release_date_text', dir: 'desc' },
  { label: 'Added date', field: 'added_date', dir: 'desc' },
  { label: 'Watch Later — latest added', field: 'watchlist_added', dir: 'desc' },
  { label: 'Rating', field: 'star_rating', dir: 'desc' },
  { label: 'Scene rating', field: 'scene_rating', dir: 'desc' },
  { label: 'Duration', field: 'duration', dir: 'desc' },
  { label: 'Title A-Z', field: 'title', dir: 'asc' },
  { label: 'Random', field: 'random', dir: 'desc' },
]

const CARD_SIZES = [
  { label: 'S', cols: 'grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6' },
  { label: 'M', cols: 'grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5' },
  { label: 'L', cols: 'grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4' },
]

type FilterMode = 'include' | 'exclude' | null

type SceneQueryState = {
  page: number
  sort: SortOption
  cardSize: number
  selectedSites: string[]
  selectedStudios: string[]
  selectedTags: string[]
  availableFilter: FilterMode
  scriptedFilter: FilterMode
  favouriteFilter: FilterMode
  favouriteActorFilter: FilterMode
  watchLaterFilter: FilterMode
  showHidden: boolean
  isWatched: boolean | null
  inProgressFilter: FilterMode
  ratingFilter: number
  privateTag: string
}

const DEFAULT_QUERY_STATE: SceneQueryState = {
  page: 1,
  sort: SORTS[0],
  cardSize: 1,
  selectedSites: [],
  selectedStudios: [],
  selectedTags: [],
  availableFilter: null,
  scriptedFilter: null,
  favouriteFilter: null,
  favouriteActorFilter: null,
  watchLaterFilter: null,
  showHidden: false,
  isWatched: null,
  inProgressFilter: null,
  ratingFilter: 0,
  privateTag: '',
}

function parseMultiParam(params: URLSearchParams, key: string) {
  return params.getAll(key)
    .flatMap((value) => value.split(','))
    .map((value) => value.trim())
    .filter(Boolean)
}

function parseModeParam(value: string | null): FilterMode {
  if (value === '1' || value === 'include') return 'include'
  if (value === '0' || value === 'exclude') return 'exclude'
  return null
}

function modeParamValue(mode: FilterMode) {
  return mode === 'include' ? '1' : mode === 'exclude' ? '0' : null
}

function nextFilterMode(mode: FilterMode): FilterMode {
  if (mode === null) return 'include'
  if (mode === 'include') return 'exclude'
  return null
}

function parseSceneQuery(params: URLSearchParams): SceneQueryState {
  const sortField = params.get('sort')
  const sortDir = params.get('order')
  const sort = SORTS.find((s) => s.field === sortField && s.dir === sortDir) || DEFAULT_QUERY_STATE.sort
  const page = Math.max(1, Number.parseInt(params.get('page') || '1', 10) || 1)
  const cardSize = Math.min(
    CARD_SIZES.length - 1,
    Math.max(0, Number.parseInt(params.get('card') || String(DEFAULT_QUERY_STATE.cardSize), 10) || 0),
  )
  const legacyList = params.get('list')
  const legacyAvail = params.get('avail')
  const watched = params.get('watched')
  const inProgress = params.get('inProgress')
  const rating = Math.min(5, Math.max(0, Number.parseInt(params.get('rating') || '0', 10) || 0))

  return {
    page,
    sort,
    cardSize,
    selectedSites: parseMultiParam(params, 'site'),
    selectedStudios: params.getAll('studio').map(value => value.trim()).filter(Boolean),
    selectedTags: parseMultiParam(params, 'tag'),
    availableFilter: parseModeParam(params.get('available')) || (legacyAvail === 'available' ? 'include' : null),
    scriptedFilter: parseModeParam(params.get('scripted')),
    favouriteFilter: parseModeParam(params.get('favourite')) || (legacyList === 'favourite' ? 'include' : null),
    favouriteActorFilter: parseModeParam(params.get('favouriteActor')),
    watchLaterFilter: parseModeParam(params.get('watchLater')) || (legacyList === 'watchlist' ? 'include' : null),
    showHidden: params.get('hidden') === '1',
    isWatched: watched === '1' ? true : watched === '0' ? false : null,
    inProgressFilter: parseModeParam(inProgress),
    ratingFilter: rating,
    privateTag: params.get('privateTag') || '',
  }
}

function buildSceneQuery(state: SceneQueryState) {
  const params = new URLSearchParams()

  if (state.page > 1) params.set('page', String(state.page))
  if (state.sort.field !== DEFAULT_QUERY_STATE.sort.field || state.sort.dir !== DEFAULT_QUERY_STATE.sort.dir) {
    params.set('sort', state.sort.field)
    params.set('order', state.sort.dir)
  }
  if (state.cardSize !== DEFAULT_QUERY_STATE.cardSize) params.set('card', String(state.cardSize))
  state.selectedSites.forEach((site) => params.append('site', site))
  state.selectedStudios.forEach((studio) => params.append('studio', studio))
  state.selectedTags.forEach((tag) => params.append('tag', tag))
  const available = modeParamValue(state.availableFilter)
  const scripted = modeParamValue(state.scriptedFilter)
  const favourite = modeParamValue(state.favouriteFilter)
  const favouriteActor = modeParamValue(state.favouriteActorFilter)
  const watchLater = modeParamValue(state.watchLaterFilter)
  if (available) params.set('available', available)
  if (scripted) params.set('scripted', scripted)
  if (favourite) params.set('favourite', favourite)
  if (favouriteActor) params.set('favouriteActor', favouriteActor)
  if (watchLater) params.set('watchLater', watchLater)
  if (state.showHidden) params.set('hidden', '1')
  if (state.isWatched !== null) params.set('watched', state.isWatched ? '1' : '0')
  const inProgress = modeParamValue(state.inProgressFilter)
  if (inProgress) params.set('inProgress', inProgress)
  if (state.ratingFilter > 0) params.set('rating', String(state.ratingFilter))
  if (state.privateTag) params.set('privateTag', state.privateTag)

  return params
}

export default function Scenes() {
  const [searchParams, setSearchParams] = useSearchParams()
  const initialQuery = useRef(parseSceneQuery(searchParams))
  const sceneListRevision = useAppStore((s) => s.sceneListRevision)
  const lastChangedSceneId = useAppStore((s) => s.lastChangedSceneId)
  const setSceneNavigation = useAppStore((s) => s.setSceneNavigation)
  const [scenes, setScenes] = useState<Scene[]>([])
  const [loading, setLoading] = useState(true)
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(initialQuery.current.page)
  const [limit] = useState(40)
  const [sort, setSort] = useState(initialQuery.current.sort)
  const [cardSize, setCardSize] = useState(initialQuery.current.cardSize)
  const [filtersOpen, setFiltersOpen] = useState(true)
  const [sortOpen, setSortOpen] = useState(false)
  const sortRef = useRef<HTMLDivElement>(null)
  const didResetPageMount = useRef(false)

  // Filters
  const [filterOptions, setFilterOptions] = useState<FilterOptions | null>(null)
  const [selectedSites, setSelectedSites] = useState<string[]>(initialQuery.current.selectedSites)
  const [selectedStudios, setSelectedStudios] = useState<string[]>(initialQuery.current.selectedStudios)
  const [selectedTags, setSelectedTags] = useState<string[]>(initialQuery.current.selectedTags)
  const [availableFilter, setAvailableFilter] = useState<FilterMode>(initialQuery.current.availableFilter)
  const [scriptedFilter, setScriptedFilter] = useState<FilterMode>(initialQuery.current.scriptedFilter)
  const [favouriteFilter, setFavouriteFilter] = useState<FilterMode>(initialQuery.current.favouriteFilter)
  const [favouriteActorFilter, setFavouriteActorFilter] = useState<FilterMode>(initialQuery.current.favouriteActorFilter)
  const [watchLaterFilter, setWatchLaterFilter] = useState<FilterMode>(initialQuery.current.watchLaterFilter)
  const [showHidden, setShowHidden] = useState(initialQuery.current.showHidden)
  const [isWatched, setIsWatched] = useState<boolean | null>(initialQuery.current.isWatched)
  const [inProgressFilter, setInProgressFilter] = useState<FilterMode>(initialQuery.current.inProgressFilter)
  const [ratingFilter, setRatingFilter] = useState(initialQuery.current.ratingFilter)
  const [privateTag, setPrivateTag] = useState(initialQuery.current.privateTag)
  const [filterPresets, setFilterPresets] = useState<Playlist[]>([])

  const hasActiveFilters = selectedSites.length > 0 || selectedStudios.length > 0 || selectedTags.length > 0 ||
    availableFilter || scriptedFilter || favouriteFilter || favouriteActorFilter || watchLaterFilter || showHidden ||
    isWatched !== null || inProgressFilter || ratingFilter > 0 || privateTag.trim().length > 0

  useEffect(() => {
    if (hasActiveFilters) setFiltersOpen(true)
  }, [hasActiveFilters])

  // Load filters
  useEffect(() => {
    getSceneFilters().then(setFilterOptions).catch(() => {})
    getFilterPresets().then(setFilterPresets).catch(() => {})
  }, [])

  // Load scenes
  const fetchScenes = useCallback(async (showLoading = true) => {
    if (showLoading) setLoading(true)
    try {
      const params: Record<string, any> = {
        sort: sort.field,
        order: sort.dir,
        offset: (page - 1) * limit,
        limit,
      }
      if (selectedSites.length > 0) params.sites = selectedSites
      if (selectedStudios.length > 0) params.studios = selectedStudios
      if (selectedTags.length > 0) params.tags = selectedTags
      if (availableFilter === 'include') {
        params.is_available = true
        params.is_accessible = true
      }
      if (availableFilter === 'exclude') params.is_available = false
      if (scriptedFilter) params.is_scripted = scriptedFilter === 'include'
      if (favouriteFilter) params.favourite = favouriteFilter === 'include'
      if (favouriteActorFilter) params.has_favourite_actor = favouriteActorFilter === 'include'
      if (watchLaterFilter) params.watchlist = watchLaterFilter === 'include'
      if (showHidden) params.is_hidden = true
      if (isWatched === true) params.is_watched = true
      if (isWatched === false) params.is_watched = false
      if (inProgressFilter) params.is_in_progress = inProgressFilter === 'include'
      if (ratingFilter > 0) params.rating = ratingFilter
      if (privateTag.trim()) params.private_tag = privateTag

      const data = await getScenes(params)
      setScenes(data.scenes || [])
      setTotal(data.results || 0)
      const lastPage = Math.max(1, Math.ceil((data.results || 0) / limit))
      if (page > lastPage) setPage(lastPage)
    } catch {
      if (showLoading) setScenes([])
    }
    if (showLoading) setLoading(false)
  }, [sort, page, limit, selectedSites, selectedStudios, selectedTags, availableFilter, scriptedFilter, favouriteFilter, favouriteActorFilter, watchLaterFilter, showHidden, isWatched, inProgressFilter, ratingFilter, privateTag])

  useEffect(() => {
    fetchScenes()
  }, [fetchScenes])

  useEffect(() => {
    setSceneNavigation(scenes)
  }, [scenes, setSceneNavigation])

  useEffect(() => () => setSceneNavigation([]), [setSceneNavigation])

  useEffect(() => {
    if (sceneListRevision === 0) return

    let cancelled = false
    const visibleScene = lastChangedSceneId
      ? scenes.find((scene) => scene.id === lastChangedSceneId)
      : null

    async function refreshChangedScene() {
      if (!lastChangedSceneId || !visibleScene) {
        await fetchScenes(false)
        return
      }

      try {
        const fresh = await getScene(lastChangedSceneId)
        if (cancelled) return
        setScenes((current) => current.map((scene) => (
          scene.id === fresh.id ? fresh : scene
        )))
        await fetchScenes(false)
      } catch {
        if (!cancelled) await fetchScenes(false)
      }
    }

    void refreshChangedScene()
    return () => {
      cancelled = true
    }
  }, [sceneListRevision])

  // Reset page on filter change
  useEffect(() => {
    if (!didResetPageMount.current) {
      didResetPageMount.current = true
      return
    }
    setPage(1)
  }, [sort, selectedSites, selectedStudios, selectedTags, availableFilter, scriptedFilter, favouriteFilter, favouriteActorFilter, watchLaterFilter, showHidden, isWatched, inProgressFilter, ratingFilter, privateTag])

  // Keep the URL refreshable/shareable without adding an entry for every filter click.
  useEffect(() => {
    const next = buildSceneQuery({
      page,
      sort,
      cardSize,
      selectedSites,
      selectedStudios,
      selectedTags,
      availableFilter,
      scriptedFilter,
      favouriteFilter,
      favouriteActorFilter,
      watchLaterFilter,
      showHidden,
      isWatched,
      inProgressFilter,
      ratingFilter,
      privateTag,
    })
    if (next.toString() !== searchParams.toString()) {
      setSearchParams(next, { replace: true })
    }
  }, [page, sort, cardSize, selectedSites, selectedStudios, selectedTags, availableFilter, scriptedFilter, favouriteFilter, favouriteActorFilter, watchLaterFilter, showHidden, isWatched, inProgressFilter, ratingFilter, privateTag])

  // Close sort dropdown on outside click
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (sortRef.current && !sortRef.current.contains(e.target as Node)) {
        setSortOpen(false)
      }
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [])

  const totalPages = Math.ceil(total / limit)

  const clearFilters = () => {
    setSelectedSites([])
    setSelectedStudios([])
    setSelectedTags([])
    setAvailableFilter(null)
    setScriptedFilter(null)
    setFavouriteFilter(null)
    setFavouriteActorFilter(null)
    setWatchLaterFilter(null)
    setShowHidden(false)
    setIsWatched(null)
    setInProgressFilter(null)
    setRatingFilter(0)
    setPrivateTag('')
  }

  const filterBadgeClass = (mode: FilterMode, includeClass: string) => {
    if (mode === 'include') return includeClass
    if (mode === 'exclude') return 'bg-cyber-pink/20 text-cyber-pink'
    return 'bg-surface-700/50 text-surface-400 hover:text-surface-200'
  }

  const quickFilterTitle = (label: string, mode: FilterMode) => {
    if (mode === 'include') return `Exclude ${label}`
    if (mode === 'exclude') return `Clear ${label} filter`
    return `Include ${label}`
  }

  const watchedBadgeClass = filterBadgeClass(isWatched === null ? null : isWatched ? 'include' : 'exclude', 'bg-cyber-blue/20 text-cyber-blue')
  const saveFilterPreset = async () => {
    const name = window.prompt('Name this filter preset')?.trim()
    if (!name) return
    const params = buildSceneQuery({ page: 1, sort, cardSize, selectedSites, selectedStudios, selectedTags, availableFilter, scriptedFilter, favouriteFilter, favouriteActorFilter, watchLaterFilter, showHidden, isWatched, inProgressFilter, ratingFilter, privateTag })
    try {
      const preset = await createFilterPreset(name, params.toString(), true)
      setFilterPresets((current) => [...current, preset])
      window.dispatchEvent(new Event('filter-presets-changed'))
    } catch {}
  }

  const removeFilterPreset = async (preset: Playlist) => {
    try {
      await deleteFilterPreset(preset.id)
      setFilterPresets((current) => current.filter((item) => item.id !== preset.id))
      window.dispatchEvent(new Event('filter-presets-changed'))
    } catch {}
  }

  const applyFilterPreset = (preset: Playlist) => {
    const state = parseSceneQuery(new URLSearchParams(preset.search_params))
    setPage(state.page)
    setSort(state.sort)
    setCardSize(state.cardSize)
    setSelectedSites(state.selectedSites)
    setSelectedStudios(state.selectedStudios)
    setSelectedTags(state.selectedTags)
    setAvailableFilter(state.availableFilter)
    setScriptedFilter(state.scriptedFilter)
    setFavouriteFilter(state.favouriteFilter)
    setFavouriteActorFilter(state.favouriteActorFilter)
    setWatchLaterFilter(state.watchLaterFilter)
    setShowHidden(state.showHidden)
    setIsWatched(state.isWatched)
    setInProgressFilter(state.inProgressFilter)
    setRatingFilter(state.ratingFilter)
    setPrivateTag(state.privateTag)
    setSearchParams(new URLSearchParams(preset.search_params))
  }

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-3">
          <h1 className="text-xl font-bold text-surface-100">{showHidden ? 'Hidden scenes' : 'Scenes'}</h1>
          <span className="text-sm text-surface-500">{total.toLocaleString()} total</span>
        </div>

        <div className="flex items-center gap-2">
          {/* Filter toggle */}
          <button
            onClick={() => setFiltersOpen(!filtersOpen)}
            className={`btn-ghost text-sm flex items-center gap-1.5 ${hasActiveFilters ? 'text-accent' : ''}`}
          >
            <SlidersHorizontal className="w-4 h-4" />
            Filters
            {hasActiveFilters && (
              <span className="w-1.5 h-1.5 rounded-full bg-accent" />
            )}
          </button>

          {/* Sort dropdown */}
          <div className="relative" ref={sortRef}>
            <button
              onClick={() => setSortOpen(!sortOpen)}
              className="btn-ghost text-sm flex items-center gap-1.5"
            >
              <ArrowUpDown className="w-4 h-4" />
              {sort.label}
              <ChevronDown className={`w-3 h-3 transition-transform ${sortOpen ? 'rotate-180' : ''}`} />
            </button>
            {sortOpen && (
              <div className="absolute right-0 mt-1 w-48 glass-strong rounded-xl py-1 z-20 shadow-xl">
                {SORTS.map((s) => (
                  <button
                    key={s.field}
                    onClick={() => { setSort(s); setSortOpen(false) }}
                    className={`w-full text-left px-4 py-2 text-sm transition-colors
                      ${sort.field === s.field ? 'text-accent bg-accent/10' : 'text-surface-300 hover:bg-surface-700/50 hover:text-surface-100'}`}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Card size */}
          <div className="flex items-center border border-surface-700 rounded-lg overflow-hidden">
            {CARD_SIZES.map((s, i) => (
              <button
                key={s.label}
                onClick={() => setCardSize(i)}
                className={`px-2.5 py-1.5 text-xs font-medium transition-colors
                  ${cardSize === i ? 'bg-accent text-white' : 'text-surface-400 hover:text-surface-200 hover:bg-surface-700/50'}`}
              >
                {s.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Filter panel */}
      {filtersOpen && (
        <motion.div
          initial={{ opacity: 0, height: 0 }}
          animate={{ opacity: 1, height: 'auto' }}
          exit={{ opacity: 0, height: 0 }}
          className="glass rounded-xl p-4 space-y-4"
        >
          <div className="flex items-center justify-between gap-3">
            <span className="text-sm font-medium text-surface-200">Filters</span>
            <div className="flex items-center gap-3">
              <button onClick={() => void saveFilterPreset()} className="text-xs text-accent hover:text-accent-hover">Save preset</button>
              {hasActiveFilters && <button onClick={clearFilters} className="text-xs text-accent hover:text-accent-hover flex items-center gap-1"><X className="w-3 h-3" /> Clear all</button>}
            </div>
          </div>

          {filterPresets.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {filterPresets.map((preset) => (
                <span key={preset.id} className="badge bg-surface-700/60 text-surface-300">
                  <button type="button" onClick={() => applyFilterPreset(preset)} className="hover:text-white">{preset.name}</button>
                  <button type="button" onClick={() => void removeFilterPreset(preset)} aria-label={`Remove ${preset.name} preset`} className="ml-1 text-surface-500 hover:text-cyber-red"><X className="h-3 w-3" /></button>
                </span>
              ))}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-4">
            {/* Quick filters */}
            <div className="space-y-2">
              <label className="text-xs text-surface-500 uppercase tracking-wider font-medium">Quick filters</label>
              <div className="flex flex-wrap gap-1.5">
                <button
                  onClick={() => setAvailableFilter(nextFilterMode(availableFilter))}
                  title={quickFilterTitle('Available', availableFilter)}
                  className={`badge cursor-pointer transition-colors ${filterBadgeClass(availableFilter, 'bg-accent/20 text-accent')}`}
                >
                  <Eye className="w-3 h-3" /> Available
                </button>
                <button
                  onClick={() => setScriptedFilter(nextFilterMode(scriptedFilter))}
                  title={quickFilterTitle('Scripted', scriptedFilter)}
                  className={`badge cursor-pointer transition-colors ${filterBadgeClass(scriptedFilter, 'bg-cyber-teal/20 text-cyber-teal')}`}
                >
                  <Scroll className="w-3 h-3" /> Scripted
                </button>
                <button
                  onClick={() => setIsWatched(isWatched === null ? true : isWatched ? false : null)}
                  title={quickFilterTitle('Watched', isWatched === null ? null : isWatched ? 'include' : 'exclude')}
                  className={`badge cursor-pointer transition-colors ${watchedBadgeClass}`}
                >
                  <Eye className="w-3 h-3" /> Watched
                </button>
                <button
                  onClick={() => setInProgressFilter(nextFilterMode(inProgressFilter))}
                  title={quickFilterTitle('In Progress', inProgressFilter)}
                  className={`badge cursor-pointer transition-colors ${filterBadgeClass(inProgressFilter, 'bg-cyber-amber/20 text-cyber-amber')}`}
                >
                  <Timer className="w-3 h-3" /> In Progress
                </button>
                <button
                  onClick={() => setFavouriteFilter(nextFilterMode(favouriteFilter))}
                  title={quickFilterTitle('Favourite', favouriteFilter)}
                  className={`badge cursor-pointer transition-colors ${filterBadgeClass(favouriteFilter, 'bg-cyber-pink/20 text-cyber-pink')}`}
                >
                  <Heart className="w-3 h-3" /> Favourite
                </button>
                <button
                  onClick={() => {
                    const next = nextFilterMode(watchLaterFilter)
                    setWatchLaterFilter(next)
                    if (next === 'include') setSort(SORTS.find((option) => option.field === 'watchlist_added') || SORTS[0])
                  }}
                  title={quickFilterTitle('Watch Later', watchLaterFilter)}
                  className={`badge cursor-pointer transition-colors ${filterBadgeClass(watchLaterFilter, 'bg-cyber-amber/20 text-cyber-amber')}`}
                >
                  <Bookmark className="w-3 h-3" /> Watch Later
                </button>
                <button
                  onClick={() => setFavouriteActorFilter(nextFilterMode(favouriteActorFilter))}
                  title={quickFilterTitle('Favorite Actresses', favouriteActorFilter)}
                  className={`badge cursor-pointer transition-colors ${filterBadgeClass(favouriteActorFilter, 'bg-cyber-pink/20 text-cyber-pink')}`}
                >
                  <Heart className="w-3 h-3" /> Favorite Actresses
                </button>
                <button
                  type="button"
                  onClick={() => setShowHidden(!showHidden)}
                  aria-pressed={showHidden}
                  title={showHidden ? 'Return to visible scenes' : 'Show hidden scenes so you can unhide them'}
                  className={`badge cursor-pointer transition-colors ${showHidden ? 'bg-surface-500/30 text-surface-100' : 'bg-surface-700/50 text-surface-400 hover:text-surface-200'}`}
                >
                  <EyeOff className="w-3 h-3" /> Hidden scenes
                </button>
              </div>
            </div>

            {/* Rating filter */}
            <div className="space-y-2">
              <label className="text-xs text-surface-500 uppercase tracking-wider font-medium">Min rating</label>
              <div className="flex items-center gap-1">
                {Array.from({ length: 5 }, (_, i) => {
                  const val = i + 1
                  return (
                    <button
                      key={i}
                      onClick={() => setRatingFilter(ratingFilter === val ? 0 : val)}
                      className="p-0.5"
                    >
                      <Star className={`w-4 h-4 transition-colors ${val <= ratingFilter
                        ? 'fill-cyber-amber text-cyber-amber'
                        : 'text-surface-600 hover:text-surface-400'
                      }`} />
                    </button>
                  )
                })}
                {ratingFilter > 0 && (
                  <span className="text-xs text-surface-400 ml-1">& up</span>
                )}
              </div>
            </div>

            {/* Sites */}
            {filterOptions?.sites && filterOptions.sites.length > 0 && (
              <div className="space-y-2">
                <label className="text-xs text-surface-500 uppercase tracking-wider font-medium">
                  Sites {selectedSites.length > 0 && `(${selectedSites.length})`}
                </label>
                <select
                  className="input-dark text-sm w-full"
                  value=""
                  onChange={(e) => {
                    if (e.target.value && !selectedSites.includes(e.target.value)) {
                      setSelectedSites([...selectedSites, e.target.value])
                    }
                  }}
                >
                  <option value="">Select site...</option>
                  {filterOptions.sites.map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>
                {selectedSites.length > 0 && (
                  <div className="flex flex-wrap gap-1">
                    {selectedSites.map((s) => (
                      <span key={s} className="badge bg-accent/15 text-accent text-xs">
                        {s}
                        <button onClick={() => setSelectedSites(selectedSites.filter(x => x !== s))}>
                          <X className="w-3 h-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Studios */}
            {(filterOptions?.studios?.length || selectedStudios.length > 0) ? (
              <div className="space-y-2">
                <label htmlFor="studio-filter" className="text-xs text-surface-500 uppercase tracking-wider font-medium">Studios {selectedStudios.length > 0 && `(${selectedStudios.length})`}</label>
                <select id="studio-filter" className="input-dark text-sm w-full" value="" onChange={event => { if (event.target.value && !selectedStudios.includes(event.target.value)) setSelectedStudios([...selectedStudios, event.target.value]) }}>
                  <option value="">Select studio...</option>
                  {(filterOptions?.studios || []).map(studio => <option key={studio} value={studio}>{studio}</option>)}
                </select>
                <div className="flex flex-wrap gap-1">{selectedStudios.map(studio => <span key={studio} className="badge bg-accent/15 text-accent text-xs">{studio}<button type="button" aria-label={`Remove ${studio} filter`} onClick={() => setSelectedStudios(selectedStudios.filter(name => name !== studio))}><X className="w-3 h-3" /></button></span>)}</div>
              </div>
            ) : null}

            {/* Tags */}
            {filterOptions?.tags && filterOptions.tags.length > 0 && (
              <div className="space-y-2">
                <label className="text-xs text-surface-500 uppercase tracking-wider font-medium">
                  Tags {selectedTags.length > 0 && `(${selectedTags.length})`}
                </label>
                <select
                  className="input-dark text-sm w-full"
                  value=""
                  onChange={(e) => {
                    if (e.target.value && !selectedTags.includes(e.target.value)) {
                      setSelectedTags([...selectedTags, e.target.value])
                    }
                  }}
                >
                  <option value="">Select tag...</option>
                  {filterOptions.tags.map((t) => (
                    <option key={t} value={t}>{t}</option>
                  ))}
                </select>
                {selectedTags.length > 0 && (
                  <div className="flex flex-wrap gap-1">
                    {selectedTags.map((t) => (
                      <span key={t} className="badge bg-cyber-blue/15 text-cyber-blue text-xs">
                        {t}
                        <button onClick={() => setSelectedTags(selectedTags.filter(x => x !== t))}>
                          <X className="w-3 h-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )}

            <div className="space-y-2">
              <label className="text-xs text-surface-500 uppercase tracking-wider font-medium">Private tag</label>
              <input
                value={privateTag}
                onChange={(e) => setPrivateTag(e.target.value)}
                className="input-dark w-full text-sm"
                placeholder="Search your personal tags..."
              />
            </div>
          </div>
        </motion.div>
      )}

      {/* Scene grid */}
      {loading && scenes.length === 0 ? (
        <CardGridPreview label="Loading scenes" columns={CARD_SIZES[cardSize].cols} />
      ) : scenes.length === 0 ? (
        <div className="text-center py-32">
          <p className="text-surface-400 text-lg">{showHidden ? 'No hidden scenes found' : 'No scenes found'}</p>
          <p className="text-surface-600 text-sm mt-1">Try adjusting your filters</p>
        </div>
      ) : (
        <>
          <div className={`grid ${CARD_SIZES[cardSize].cols} gap-4`}>
            {scenes.map((scene, i) => (
              <motion.div
                key={scene.id}
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: Math.min(i * 0.03, 0.5) }}
              >
                <SceneCard scene={scene} galleryOnHover />
              </motion.div>
            ))}
          </div>

          {/* Pagination */}
          {totalPages > 1 && (
            <div className="flex items-center justify-center gap-2 pt-4 pb-8">
              <button
                onClick={() => setPage(Math.max(1, page - 1))}
                disabled={page === 1}
                className="btn-ghost text-sm disabled:opacity-30 disabled:cursor-not-allowed"
              >
                Previous
              </button>

              <div className="flex items-center gap-1">
                {Array.from({ length: Math.min(totalPages, 7) }, (_, i) => {
                  let pageNum: number
                  if (totalPages <= 7) {
                    pageNum = i + 1
                  } else if (page <= 4) {
                    pageNum = i + 1
                  } else if (page >= totalPages - 3) {
                    pageNum = totalPages - 6 + i
                  } else {
                    pageNum = page - 3 + i
                  }
                  return (
                    <button
                      key={pageNum}
                      onClick={() => setPage(pageNum)}
                      className={`w-9 h-9 rounded-lg text-sm font-medium transition-colors
                        ${page === pageNum
                          ? 'bg-accent text-white'
                          : 'text-surface-400 hover:bg-surface-700/50 hover:text-surface-200'
                        }`}
                    >
                      {pageNum}
                    </button>
                  )
                })}
              </div>

              <button
                onClick={() => setPage(Math.min(totalPages, page + 1))}
                disabled={page === totalPages}
                className="btn-ghost text-sm disabled:opacity-30 disabled:cursor-not-allowed"
              >
                Next
              </button>
            </div>
          )}
        </>
      )}
    </div>
  )
}
