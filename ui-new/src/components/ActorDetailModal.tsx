import { useEffect, useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import {
  X, Star, MapPin, Ruler, Weight, Calendar, Film, CheckCircle2, Clock3, Heart, History,
} from 'lucide-react'
import { useAppStore } from '../store'
import { imageUrl, getActor, getScene, getScenes, rateActor, toggleActorList, type Actor, type Scene } from '../api/client'
import { format, parseISO } from 'date-fns'

function InfoRow({ icon: Icon, label, value }: { icon: any; label: string; value: string }) {
  return (
    <div className="flex items-center gap-2.5 py-1.5">
      <Icon className="w-3.5 h-3.5 text-surface-500 flex-shrink-0" />
      <span className="text-xs text-surface-500 w-20 flex-shrink-0">{label}</span>
      <span className="text-sm text-surface-200">{value}</span>
    </div>
  )
}

function sceneTime(scene: Scene) {
  const raw = scene.release_date
  if (!raw || raw === '0001-01-01T00:00:00Z') return 0
  const time = Date.parse(raw)
  return Number.isFinite(time) ? time : 0
}

function lastWatchedTime(scene: Scene) {
  return Math.max(0, ...(scene.history || []).map((entry) => {
    const time = Date.parse(entry.time_start)
    return Number.isFinite(time) ? time : 0
  }))
}

export default function ActorDetailModal() {
  const actor = useAppStore((s) => s.selectedActor)
  const close = useAppStore((s) => s.closeActorDetail)
  const openScene = useAppStore((s) => s.openSceneDetail)
  const bumpActorListRevision = useAppStore((s) => s.bumpActorListRevision)
  const [detail, setDetail] = useState<Actor | null>(null)
  const [hoveredStar, setHoveredStar] = useState(0)
  const [selectedImageIndex, setSelectedImageIndex] = useState<number | null>(null)
  const [inProgressScenes, setInProgressScenes] = useState<Scene[]>([])
  const [togglingFavorite, setTogglingFavorite] = useState(false)

  useEffect(() => {
    let cancelled = false
    setDetail(null)
    setInProgressScenes([])
    if (!actor) {
      setDetail(null)
      setSelectedImageIndex(null)
      setInProgressScenes([])
      return
    }
    setSelectedImageIndex(null)
    getActor(actor.id)
      .then((result) => { if (!cancelled) setDetail(result) })
      .catch(() => { if (!cancelled) setDetail(actor) })
    getScenes({ cast: [actor.name], is_in_progress: true, sort: 'last_opened', order: 'desc', limit: 6 })
      .then((response) => { if (!cancelled) setInProgressScenes(response.scenes || []) })
      .catch(() => { if (!cancelled) setInProgressScenes([]) })
    return () => { cancelled = true }
  }, [actor])

  useEffect(() => {
    if (!actor) return
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close()
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [actor, close])

  const item = detail || actor
  if (!item) return null

  const birthDate = item.birth_date && item.birth_date !== '0001-01-01T00:00:00Z'
    ? format(parseISO(item.birth_date), 'MMM d, yyyy')
    : null

  const imgSrc = item.image_url
    ? imageUrl(item.image_url, '700x')
    : '/ui/images/blank_female_profile.png'

  const images: string[] = item.image_arr ? (() => {
    try { return JSON.parse(item.image_arr).filter((s: string) => s) }
    catch { return [] }
  })() : []
  const selectedImageSrc = selectedImageIndex !== null && images[selectedImageIndex]
    ? imageUrl(images[selectedImageIndex], '700x')
    : imgSrc

  const scenes = [...(item.scenes || [])].sort((a, b) => {
    if (a.is_available !== b.is_available) return a.is_available ? -1 : 1
    return sceneTime(b) - sceneTime(a)
  })

  const watchedScenes = scenes
    .filter((scene) => scene.site !== 'CustomVR' && (scene.is_watched || Boolean(scene.history?.length)))
    .sort((a, b) => lastWatchedTime(b) - lastWatchedTime(a) || sceneTime(b) - sceneTime(a))

  const handleRate = async (rating: number) => {
    try {
      await rateActor(item.id, rating)
      setDetail((d) => d ? { ...d, star_rating: rating } : d)
      bumpActorListRevision()
    } catch {}
  }

  const handleToggleFavorite = async () => {
    if (togglingFavorite) return
    const next = !item.favourite
    setTogglingFavorite(true)
    setDetail((current) => current ? { ...current, favourite: next } : current)
    try {
      await toggleActorList(item.id, 'favourite')
      bumpActorListRevision()
    } catch {
      setDetail((current) => current ? { ...current, favourite: !next } : current)
    } finally {
      setTogglingFavorite(false)
    }
  }

  const handleOpenScene = async (scene: Scene) => {
    close()
    try {
      const fullScene = await getScene(scene.id)
      openScene(fullScene)
    } catch {
      openScene(scene)
    }
  }

  return (
    <AnimatePresence>
      {actor && (
        <>
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-black/70 backdrop-blur-sm z-50"
            onClick={close}
          />
          <motion.div
            initial={{ opacity: 0, y: 40 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 40 }}
            transition={{ type: 'spring', damping: 25, stiffness: 300 }}
            className="fixed inset-4 sm:inset-8 lg:inset-y-8 lg:left-[15%] lg:right-[15%] z-50
              glass-strong rounded-2xl overflow-hidden flex flex-col"
          >
            {/* Header */}
            <div className="flex items-center justify-between px-6 py-3 border-b border-surface-700/50">
              <h2 className="text-lg font-semibold text-surface-100">{item.name}</h2>
              <button onClick={close} className="p-1 rounded-lg hover:bg-surface-700/50 text-surface-400 hover:text-white transition-colors">
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Body */}
            <div className="flex-1 overflow-y-auto">
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 p-6">
                {/* Left - Image */}
                <div className="lg:col-span-1">
                  <img
                    src={selectedImageSrc}
                    alt={item.name}
                    className="w-full rounded-xl object-cover aspect-[3/4]"
                    onError={(e) => { (e.target as HTMLImageElement).src = '/ui/images/blank_female_profile.png' }}
                  />

                  {/* Gallery thumbnails */}
                  {images.length > 1 && (
                    <div className="flex gap-1.5 mt-3 overflow-x-auto pb-2">
                      {images.slice(0, 8).map((url, i) => (
                        <button
                          key={i}
                          type="button"
                          onClick={() => setSelectedImageIndex(i)}
                          className={`relative w-14 h-14 rounded-lg flex-shrink-0 overflow-hidden transition ring-offset-2 ring-offset-surface-950 ${
                            selectedImageIndex === i ? 'ring-2 ring-accent' : 'opacity-70 hover:opacity-100'
                          }`}
                          title={`Show image ${i + 1}`}
                        >
                          <img
                            src={imageUrl(url, 'x100')}
                            className="w-full h-full object-cover"
                            alt=""
                          />
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* Right - Info */}
                <div className="lg:col-span-2 space-y-5">
                  <div>
                    <button
                      type="button"
                      onClick={() => void handleToggleFavorite()}
                      disabled={togglingFavorite}
                      className={`badge transition-colors disabled:opacity-60 ${
                        item.favourite
                          ? 'bg-cyber-pink/20 text-cyber-pink'
                          : 'bg-surface-700/50 text-surface-400 hover:text-surface-200'
                      }`}
                    >
                      <Heart className={`w-3.5 h-3.5 ${item.favourite ? 'fill-current' : ''}`} />
                      Favorite
                    </button>
                  </div>

                  {/* Rating */}
                  <div>
                    <label className="text-xs text-surface-500 uppercase tracking-wider font-medium">Rating</label>
                    <div className="flex items-center gap-1 mt-1">
                      {Array.from({ length: 5 }, (_, i) => {
                        const val = i + 1
                        const filled = val <= (hoveredStar || item.star_rating)
                        return (
                          <button
                            key={i}
                            onClick={() => handleRate(val === item.star_rating ? 0 : val)}
                            onMouseEnter={() => setHoveredStar(val)}
                            onMouseLeave={() => setHoveredStar(0)}
                            className="p-0.5"
                          >
                            <Star className={`w-5 h-5 transition-colors ${filled
                              ? 'fill-cyber-amber text-cyber-amber'
                              : 'text-surface-600 hover:text-surface-400'
                            }`} />
                          </button>
                        )
                      })}
                      {item.scene_rating_average > 0 && (
                        <span className="ml-3 text-xs text-surface-400">
                          Scene avg: {Math.round(item.scene_rating_average * 4) / 4}★
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Details grid */}
                  <div>
                    <label className="text-xs text-surface-500 uppercase tracking-wider font-medium">Details</label>
                    <div className="mt-1.5 divide-y divide-surface-700/30">
                      {birthDate && <InfoRow icon={Calendar} label="Born" value={birthDate} />}
                      {item.nationality && <InfoRow icon={MapPin} label="Nationality" value={item.nationality} />}
                      {item.height > 0 && (
                        <InfoRow icon={Ruler} label="Height" value={`${item.height} cm`} />
                      )}
                      {item.weight > 0 && (
                        <InfoRow icon={Weight} label="Weight" value={`${item.weight} kg`} />
                      )}
                      {item.ethnicity && <InfoRow icon={MapPin} label="Ethnicity" value={item.ethnicity} />}
                      {item.eye_color && <InfoRow icon={MapPin} label="Eyes" value={item.eye_color} />}
                      {item.hair_color && <InfoRow icon={MapPin} label="Hair" value={item.hair_color} />}
                    </div>
                  </div>

                  {/* Scene count */}
                  {inProgressScenes.length > 0 && (
                    <div>
                      <label className="text-xs text-surface-500 uppercase tracking-wider font-medium">Resume with {item.name}</label>
                      <div className="mt-2 space-y-1.5">
                        {inProgressScenes.map((scene) => (
                          <button key={scene.id} type="button" onClick={() => void handleOpenScene(scene)} className="flex w-full items-center gap-2 rounded-lg bg-cyber-amber/5 px-2.5 py-2 text-left transition-colors hover:bg-cyber-amber/10">
                            <Clock3 className="h-3.5 w-3.5 flex-none text-cyber-amber" />
                            <span className="min-w-0 flex-1 truncate text-sm text-surface-200">{scene.title}</span>
                            {typeof scene.watch_progress_percent === 'number' && <span className="text-xs text-cyber-amber">{scene.watch_progress_percent}%</span>}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  <div>
                    <h3 className="flex items-center gap-2 text-xs text-surface-500 uppercase tracking-wider font-medium">
                      <History className="w-3.5 h-3.5" />
                      Watched scenes ({watchedScenes.length})
                    </h3>
                    {!detail ? (
                      <p className="mt-2 text-sm text-surface-500">Loading watched scenes…</p>
                    ) : watchedScenes.length === 0 ? (
                      <p className="mt-2 text-sm text-surface-500">No watched scenes with {item.name} yet.</p>
                    ) : (
                      <div className="mt-3 max-h-80 overflow-y-auto rounded-xl border border-surface-700/40 divide-y divide-surface-700/40">
                        {watchedScenes.map((scene) => (
                          <button
                            key={scene.id}
                            type="button"
                            onClick={() => void handleOpenScene(scene)}
                            className="flex w-full items-center gap-3 px-3 py-2.5 text-left bg-surface-800/30 hover:bg-surface-700/50 transition-colors"
                          >
                            <img
                              src={scene.cover_url ? imageUrl(scene.cover_url, '200x') : '/ui/images/blank.png'}
                              alt=""
                              loading="lazy"
                              className="w-20 aspect-video rounded-md object-cover flex-shrink-0"
                              onError={(e) => { e.currentTarget.onerror = null; e.currentTarget.src = '/ui/images/blank.png' }}
                            />
                            <div className="min-w-0 flex-1">
                              <div className="text-sm text-surface-100 truncate">{scene.title || scene.scene_id}</div>
                              <div className="mt-0.5 flex flex-wrap gap-x-2 text-xs text-surface-500">
                                {scene.site && <span>{scene.site}</span>}
                                {lastWatchedTime(scene) > 0 && (
                                  <span>Last watched {format(new Date(lastWatchedTime(scene)), 'MMM d, yyyy')}</span>
                                )}
                              </div>
                            </div>
                            {scene.is_available && (
                              <CheckCircle2 className="w-4 h-4 text-cyber-green flex-shrink-0" aria-label="Available" />
                            )}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Scene count */}
                  <div>
                    <label className="text-xs text-surface-500 uppercase tracking-wider font-medium">Scenes</label>
                    <div className="flex items-center gap-2 mt-1.5">
                      <Film className="w-4 h-4 text-accent" />
                      <span className="text-sm text-surface-200">
                        {scenes.length} scenes
                        {item.avail_count > 0 && `, ${item.avail_count} available`}
                      </span>
                    </div>
                    {scenes.length > 0 && (
                      <div className="mt-3 max-h-80 overflow-y-auto rounded-xl border border-surface-700/40 divide-y divide-surface-700/40">
                        {scenes.map((scene) => {
                          const releaseDate = scene.release_date && scene.release_date !== '0001-01-01T00:00:00Z'
                            ? format(parseISO(scene.release_date), 'yyyy-MM-dd')
                            : 'No date'
                          return (
                            <button
                              key={scene.id}
                              onClick={() => void handleOpenScene(scene)}
                              className="w-full px-3 py-2.5 text-left bg-surface-800/30 hover:bg-surface-700/50 transition-colors"
                            >
                              <div className="flex items-start justify-between gap-3">
                                <div className="min-w-0">
                                  <div className="text-sm text-surface-100 truncate">{scene.title || scene.scene_id}</div>
                                  <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-surface-500">
                                    <span>{releaseDate}</span>
                                    {scene.site && <span>{scene.site}</span>}
                                  </div>
                                </div>
                                {scene.is_available && (
                                  <CheckCircle2 className="w-4 h-4 text-cyber-green flex-shrink-0 mt-0.5" aria-label="Available" />
                                )}
                              </div>
                            </button>
                          )
                        })}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  )
}
