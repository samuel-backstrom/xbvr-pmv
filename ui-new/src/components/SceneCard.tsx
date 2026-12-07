import { useEffect, useMemo, useState } from 'react'
import SceneGallerySlideshow, { sceneGalleryUrls } from './SceneGallerySlideshow'
import { Star, Clock, Scroll, Eye, EyeOff, Download, Loader2, Bookmark, Timer, Heart } from 'lucide-react'
import { useAppStore } from '../store'
import { imageUrl, redownloadPMVScene, toggleSceneList, type Scene } from '../api/client'
import { format, parseISO } from 'date-fns'

export default function SceneCard({ scene, galleryOnHover = false }: { scene: Scene; galleryOnHover?: boolean }) {
  const [hovered, setHovered] = useState(false)
  const detailsOpen = useAppStore(state => state.selectedScene !== null)
  const gallery = useMemo(() => sceneGalleryUrls(scene.images, scene.cover_url), [scene.images, scene.cover_url])
  const openDetail = useAppStore((s) => s.openSceneDetail)
  const bumpSceneListRevision = useAppStore((s) => s.bumpSceneListRevision)
  const [redownloading, setRedownloading] = useState(false)
  const [redownloaded, setRedownloaded] = useState(false)
  const [watchLater, setWatchLater] = useState(Boolean(scene.watchlist))
  const [togglingWatchLater, setTogglingWatchLater] = useState(false)
  const [hidden, setHidden] = useState(Boolean(scene.is_hidden))
  const [togglingHidden, setTogglingHidden] = useState(false)

  useEffect(() => {
    setWatchLater(Boolean(scene.watchlist))
  }, [scene.watchlist])

  useEffect(() => {
    setHidden(Boolean(scene.is_hidden))
  }, [scene.is_hidden])

  const scriptCount = scene.file?.filter(f => f.type === 'script').length || 0
  const releaseDate = scene.release_date && scene.release_date !== '0001-01-01T00:00:00Z'
    ? format(parseISO(scene.release_date), 'yyyy-MM-dd')
    : null
  const pmvURL = [scene.scene_url, scene.members_url].find((url) =>
    typeof url === 'string' && url.toLowerCase().includes('pmvhaven.com')
  )

  const handleRedownload = async (event: React.MouseEvent<HTMLButtonElement>) => {
    event.stopPropagation()
    if (redownloading) return

    setRedownloading(true)
    setRedownloaded(false)
    try {
      await redownloadPMVScene(scene.id)
      setRedownloaded(true)
      window.setTimeout(() => setRedownloaded(false), 2500)
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown error'
      window.alert(`PMVHaven redownload failed: ${message}`)
    } finally {
      setRedownloading(false)
    }
  }

  const handleWatchLater = async (event: React.MouseEvent<HTMLButtonElement>) => {
    event.stopPropagation()
    if (togglingWatchLater) return

    const next = !watchLater
    setWatchLater(next)
    setTogglingWatchLater(true)
    try {
      await toggleSceneList(scene.scene_id, 'watchlist')
      bumpSceneListRevision(scene.id)
    } catch {
      setWatchLater(!next)
    } finally {
      setTogglingWatchLater(false)
    }
  }

  const handleHidden = async (event: React.MouseEvent<HTMLButtonElement>) => {
    event.stopPropagation()
    if (togglingHidden) return

    setTogglingHidden(true)
    try {
      const updated = await toggleSceneList(scene.scene_id, 'is_hidden')
      setHidden(updated.is_hidden)
      bumpSceneListRevision(scene.id)
    } catch {
      window.alert('Failed to change scene visibility. Please try again.')
    } finally {
      setTogglingHidden(false)
    }
  }

  return (
    <div
      onClick={() => openDetail(scene)}
      onPointerEnter={event => { if (galleryOnHover && event.pointerType !== 'touch') setHovered(true) }}
      onPointerLeave={() => setHovered(false)}
      style={galleryOnHover ? { willChange: 'transform', backfaceVisibility: 'hidden' } : undefined}
      className="group glass rounded-xl overflow-hidden card-hover cursor-pointer"
    >
      {/* Image */}
      <div className="relative aspect-video overflow-hidden">
        <img
          src={imageUrl(scene.cover_url)}
          alt={scene.title}
          className={`w-full h-full object-cover ${galleryOnHover ? '' : 'transition-transform duration-500 group-hover:scale-105'}`}
          loading="lazy"
          onError={(e) => { (e.target as HTMLImageElement).src = '/ui/images/blank.png' }}
        />

        {galleryOnHover && hovered && !detailsOpen && gallery.length > 0 && <div className="pointer-events-none absolute inset-0">
            <SceneGallerySlideshow urls={gallery} paused={false} title={scene.title} fallback={null} />
          </div>}

        {/* Gradient overlay */}
        <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent
          opacity-60 group-hover:opacity-80 transition-opacity" />

        {/* Badges */}
        <div className="absolute bottom-2 left-2 right-2 flex flex-wrap items-end gap-1.5">
          {hidden && (
            <span className="badge bg-surface-700/80 text-surface-200 backdrop-blur-sm">
              <EyeOff className="w-3 h-3" /> Hidden
            </span>
          )}
          {scene.is_watched && (
            <span className="badge bg-accent/80 text-white backdrop-blur-sm">
              <Eye className="w-3 h-3" /> Watched
            </span>
          )}
          {scene.is_in_progress && (
            <span className="badge bg-cyber-amber/80 text-surface-950 backdrop-blur-sm">
              <Timer className="w-3 h-3" /> In Progress{typeof scene.watch_progress_percent === 'number' ? ` ${scene.watch_progress_percent}%` : ''}
            </span>
          )}
          {scene.is_scripted && (
            <span className="badge bg-cyber-teal/80 text-white backdrop-blur-sm">
              <Scroll className="w-3 h-3" /> Script
              {scriptCount > 1 && <span className="ml-0.5">{scriptCount}</span>}
            </span>
          )}
          {scene.duration > 0 && (
            <span className="badge bg-black/60 text-surface-200 backdrop-blur-sm ml-auto">
              <Clock className="w-3 h-3" /> {scene.duration}m
            </span>
          )}
        </div>

        <div className="absolute top-2 right-2 flex flex-col items-end gap-2">
          <button
            type="button"
            onClick={handleHidden}
            disabled={togglingHidden}
            title={hidden ? 'Unhide scene' : 'Hide scene'}
            aria-label={hidden ? 'Unhide scene' : 'Hide scene'}
            className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-black/65 text-surface-100 backdrop-blur-sm transition-colors hover:bg-surface-600 disabled:cursor-wait disabled:opacity-60"
          >
            {togglingHidden ? <Loader2 className="w-4 h-4 animate-spin" /> : hidden ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={handleWatchLater}
            disabled={togglingWatchLater}
            title={watchLater ? 'Remove from Watch Later' : 'Add to Watch Later'}
            className={`inline-flex h-8 w-8 items-center justify-center rounded-full backdrop-blur-sm transition-colors disabled:cursor-wait
              ${watchLater
                ? 'bg-cyber-amber/90 text-surface-950'
                : 'bg-black/65 text-surface-100 hover:bg-cyber-amber/85 hover:text-surface-950'
              }`}
          >
            <Bookmark className={`w-4 h-4 ${watchLater ? 'fill-current' : ''}`} />
          </button>

          {!scene.is_available && (
            <div className="w-2 h-2 rounded-full bg-surface-500" title="Not available" />
          )}
        </div>

        {pmvURL && (
          <button
            type="button"
            onClick={handleRedownload}
            disabled={redownloading}
            title="Redownload video from PMVHaven"
            className={`absolute top-2 left-2 inline-flex items-center gap-1 rounded-full px-2 py-1 text-[11px] font-medium
              backdrop-blur-sm transition-colors disabled:cursor-wait
              ${redownloaded
                ? 'bg-cyber-teal/85 text-white'
                : 'bg-black/65 text-surface-100 hover:bg-accent/85 hover:text-white'
              }`}
          >
            {redownloading ? <Loader2 className="w-3 h-3 animate-spin" /> : <Download className="w-3 h-3" />}
            {redownloading ? 'Downloading' : redownloaded ? 'Done' : 'PMV'}
          </button>
        )}
      </div>

      {/* Content */}
      <div className="p-3">
        <h3 className="text-sm font-medium text-surface-100 truncate group-hover:text-white transition-colors">
          {scene.title}
        </h3>

        <div className="flex items-center justify-between mt-1.5">
          <span className="text-xs text-accent-hover font-medium">{scene.site}</span>
          {releaseDate && (
            <span className="text-[11px] text-surface-500">{releaseDate}</span>
          )}
        </div>

        {scene.cast && scene.cast.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1">
            {scene.cast.slice(0, 3).map((c) => (
              <span key={c.id} className="text-[11px] text-surface-400 bg-surface-700/50 rounded px-1.5 py-0.5">
                {c.name}
              </span>
            ))}
            {scene.cast.length > 3 && (
              <span className="text-[11px] text-surface-500">+{scene.cast.length - 3}</span>
            )}
          </div>
        )}

        {(scene.star_rating > 0 || scene.favourite) && (
          <div className="flex items-center justify-between mt-2">
            {scene.star_rating > 0 ? (
              <div className="flex items-center gap-1">
                {Array.from({ length: 5 }, (_, i) => (
                  <Star
                    key={i}
                    className={`w-3 h-3 ${i < scene.star_rating
                      ? 'fill-cyber-amber text-cyber-amber'
                      : 'text-surface-600'
                    }`}
                  />
                ))}
              </div>
            ) : <span />}
            {scene.favourite && (
              <span title="Favorite" className="text-surface-500">
                <Heart className="w-4 h-4" />
              </span>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
