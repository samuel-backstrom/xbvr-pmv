import { CardGridPreview } from '../components/LoadingPreview'
import { useEffect, useState, useCallback, useMemo, useRef } from 'react'
import { motion } from 'framer-motion'
import {
  SlidersHorizontal, ChevronDown, ArrowUpDown, X, Star, Eye, Heart,
} from 'lucide-react'
import ActorCard from '../components/ActorCard'
import ActorsOverview from '../components/ActorsOverview'
import { useAppStore } from '../store'
import { getActors, getActorFilters, type Actor } from '../api/client'

type SortOption = { label: string; field: string; dir: string }
const SORTS: SortOption[] = [
  { label: 'Name A-Z', field: 'name', dir: 'asc' },
  { label: 'Scene count', field: 'scene_count', dir: 'desc' },
  { label: 'Rating', field: 'star_rating', dir: 'desc' },
  { label: 'Added date', field: 'added_date', dir: 'desc' },
  { label: 'Birth date', field: 'birth_date', dir: 'desc' },
]

const CARD_SIZES = [
  { label: 'S', cols: 'grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 xl:grid-cols-8' },
  { label: 'M', cols: 'grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6' },
  { label: 'L', cols: 'grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5' },
]

const DEFAULT_GENDER = 'Female'

export default function Actors() {
  const actorListRevision = useAppStore((s) => s.actorListRevision)
  const [actors, setActors] = useState<Actor[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(false)
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [limit] = useState(48)
  const [sort, setSort] = useState(SORTS[0])
  const [cardSize, setCardSize] = useState(1)
  const [sortOpen, setSortOpen] = useState(false)
  const sortRef = useRef<HTMLDivElement>(null)

  const [search, setSearch] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const requestVersion = useRef(0)
  useEffect(() => { const timer = window.setTimeout(() => setDebouncedSearch(search), 250); return () => window.clearTimeout(timer) }, [search])
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [ratingFilter, setRatingFilter] = useState(0)
  const [genderFilter, setGenderFilter] = useState(DEFAULT_GENDER)
  const [availableOnly, setAvailableOnly] = useState(false)
  const [favouriteOnly, setFavouriteOnly] = useState(false)
  const [genderOptions, setGenderOptions] = useState<string[]>([DEFAULT_GENDER])

  const hasActiveFilters = ratingFilter > 0 || genderFilter !== DEFAULT_GENDER || availableOnly || favouriteOnly
  const genderChoices = useMemo(() => {
    const seen = new Set<string>()
    return [DEFAULT_GENDER, ...genderOptions]
      .map((gender) => gender.trim())
      .filter((gender) => {
        if (!gender || seen.has(gender)) return false
        seen.add(gender)
        return true
      })
  }, [genderOptions])

  const fetchActors = useCallback(async () => {
    const version = ++requestVersion.current
    setLoading(true)
    setLoadError(false)
    try {
      const params: Record<string, any> = {
        sort: sort.field,
        order: sort.dir,
        offset: (page - 1) * limit,
        limit,
      }
      if (debouncedSearch.trim()) params.search = debouncedSearch.trim()
      if (ratingFilter > 0) params.rating = ratingFilter
      const attributes: string[] = []
      if (genderFilter) attributes.push(`Gender ${genderFilter}`)
      if (favouriteOnly) params.lists = ['favourite']
      if (attributes.length > 0) params.attributes = attributes
      if (availableOnly) params.min_avail = 1

      const data = await getActors(params)
      if (version !== requestVersion.current) return
      setActors(data.actors || [])
      setTotal(data.results || 0)
    } catch {
      if (version !== requestVersion.current) return
      setActors([])
      setLoadError(true)
    }
    setLoading(false)
  }, [sort, page, limit, ratingFilter, genderFilter, availableOnly, favouriteOnly, debouncedSearch, actorListRevision])

  useEffect(() => {
    fetchActors()
  }, [fetchActors])

  useEffect(() => {
    getActorFilters()
      .then((filters) => {
        const genders = (filters.attributes || [])
          .filter((attribute) => attribute.startsWith('Gender '))
          .map((attribute) => attribute.slice('Gender '.length))
          .filter(Boolean)
        if (genders.length > 0) setGenderOptions(genders)
      })
      .catch(() => {})
  }, [])

  useEffect(() => {
    setPage(1)
  }, [sort, ratingFilter, genderFilter, availableOnly, favouriteOnly, debouncedSearch])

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

  return (
    <div className="space-y-4">
      <ActorsOverview onManage={() => { setGenderFilter(''); setFavouriteOnly(true); document.getElementById('actor-directory')?.scrollIntoView({ behavior: 'smooth' }) }} />
      <div id="actor-directory" className="scroll-mt-6" />
      {/* Toolbar */}
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-3">
          <h2 className="text-xl font-bold text-surface-100">All actors</h2>
          <span className="text-sm text-surface-500">{total.toLocaleString()} total</span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input type="search" value={search} onChange={event => setSearch(event.target.value)} aria-label="Search actors" placeholder="Search actors…" className="input-dark w-full sm:w-56" />
          <button
            onClick={() => setFiltersOpen(!filtersOpen)}
            className={`btn-ghost text-sm flex items-center gap-1.5 ${hasActiveFilters ? 'text-accent' : ''}`}
          >
            <SlidersHorizontal className="w-4 h-4" />
            Filters
            {hasActiveFilters && <span className="w-1.5 h-1.5 rounded-full bg-accent" />}
          </button>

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
          className="glass rounded-xl p-4 space-y-3"
        >
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-surface-200">Filters</span>
            {hasActiveFilters && (
              <button
                onClick={() => {
                  setRatingFilter(0)
                  setGenderFilter(DEFAULT_GENDER)
                  setAvailableOnly(false)
                  setFavouriteOnly(false)
                }}
                className="text-xs text-accent hover:text-accent-hover flex items-center gap-1"
              >
                <X className="w-3 h-3" /> Clear
              </button>
            )}
          </div>
          <div>
            <label className="text-xs text-surface-500 uppercase tracking-wider font-medium">Quick filters</label>
            <div className="mt-1 flex flex-wrap items-center gap-2">
              <button
                onClick={() => setAvailableOnly(!availableOnly)}
                className={`badge cursor-pointer transition-colors ${
                  availableOnly
                    ? 'bg-accent/20 text-accent'
                    : 'bg-surface-700/50 text-surface-400 hover:text-surface-200'
                }`}
              >
                <Eye className="w-3 h-3" /> Available
              </button>
              <button
                onClick={() => setFavouriteOnly(!favouriteOnly)}
                className={`badge cursor-pointer transition-colors ${
                  favouriteOnly
                    ? 'bg-cyber-pink/20 text-cyber-pink'
                    : 'bg-surface-700/50 text-surface-400 hover:text-surface-200'
                }`}
              >
                <Heart className="w-3 h-3" /> Favorites
              </button>
            </div>
          </div>
          <div>
            <label className="text-xs text-surface-500 uppercase tracking-wider font-medium">Gender</label>
            <div className="mt-1 flex flex-wrap items-center gap-2">
              {genderChoices.map((gender) => (
                <button
                  key={gender}
                  onClick={() => setGenderFilter(gender)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                    genderFilter === gender
                      ? 'bg-accent text-white'
                      : 'bg-surface-800/70 text-surface-300 hover:bg-surface-700/70 hover:text-surface-100'
                  }`}
                >
                  {gender}
                </button>
              ))}
              <button
                onClick={() => setGenderFilter('')}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                  genderFilter === ''
                    ? 'bg-accent text-white'
                    : 'bg-surface-800/70 text-surface-300 hover:bg-surface-700/70 hover:text-surface-100'
                }`}
              >
                All
              </button>
            </div>
          </div>
          <div>
            <label className="text-xs text-surface-500 uppercase tracking-wider font-medium">Min rating</label>
            <div className="flex items-center gap-1 mt-1">
              {Array.from({ length: 5 }, (_, i) => {
                const val = i + 1
                return (
                  <button key={i} onClick={() => setRatingFilter(ratingFilter === val ? 0 : val)} className="p-0.5">
                    <Star className={`w-4 h-4 transition-colors ${val <= ratingFilter
                      ? 'fill-cyber-amber text-cyber-amber' : 'text-surface-600 hover:text-surface-400'}`} />
                  </button>
                )
              })}
              {ratingFilter > 0 && <span className="text-xs text-surface-400 ml-1">& up</span>}
            </div>
          </div>
        </motion.div>
      )}

      {/* Actor grid */}
      {loading && actors.length === 0 ? (
        <CardGridPreview label="Loading actors" columns={CARD_SIZES[cardSize].cols} portrait />
      ) : loadError ? (
        <p role="alert" className="py-16 text-center text-cyber-amber">Could not load actors. Please try again.</p>
      ) : actors.length === 0 ? (
        <div className="text-center py-32">
          <p className="text-surface-400 text-lg">No actors found</p>
          <p className="text-surface-600 text-sm mt-1">Try adjusting your filters</p>
        </div>
      ) : (
        <>
          <div className={`grid ${CARD_SIZES[cardSize].cols} gap-4`}>
            {actors.map((actor, i) => (
              <motion.div
                key={actor.id}
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: Math.min(i * 0.02, 0.5) }}
              >
                <ActorCard actor={actor} />
              </motion.div>
            ))}
          </div>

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
                  if (totalPages <= 7) pageNum = i + 1
                  else if (page <= 4) pageNum = i + 1
                  else if (page >= totalPages - 3) pageNum = totalPages - 6 + i
                  else pageNum = page - 3 + i
                  return (
                    <button
                      key={pageNum}
                      onClick={() => setPage(pageNum)}
                      className={`w-9 h-9 rounded-lg text-sm font-medium transition-colors
                        ${page === pageNum ? 'bg-accent text-white' : 'text-surface-400 hover:bg-surface-700/50 hover:text-surface-200'}`}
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
