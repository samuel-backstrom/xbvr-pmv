import { useEffect, useMemo, useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import {
  X, Star, Clock, Calendar, ExternalLink, Edit3, Save, RotateCcw,
  Globe, Plus, Trash2, Image as ImageIcon, Link2, Search, Heart,
  Bookmark, Check, Eye, EyeOff, Timer,
} from 'lucide-react'
import { format, parseISO } from 'date-fns'
import { useAppStore } from '../store'
import {
  attachFunscript,
  deleteScene,
  editScene,
  getFiles,
  getScene,
  imageUrl,
  markSceneWatched,
  matchFile,
  rateScene,
  resetSceneProgress,
  selectSceneScript,
  toggleSceneList,
  unmatchFile,
  type EditSceneRequest,
  type Scene,
  type SceneFile,
} from '../api/client'
import ConfirmDialog from './ConfirmDialog'

type SceneImage = {
  url: string
  type?: string
  orientation?: string
}

type MatchMode = 'files' | 'scripts'

type EditForm = {
  title: string
  studio: string
  site: string
  scene_url: string
  pmvhaven_url: string
  release_date_text: string
  duration: string
  is_multipart: boolean
  cast: string[]
  tags: string[]
  synopsis: string
  filenames: string[]
  gallery: string[]
  cover_url: string
  is_watched: boolean
  user_notes: string
  private_tags: string
}

type ConfirmationTarget =
  | { type: 'delete-scene' }
  | { type: 'remove-file'; file: SceneFile }
  | null

function parseJsonArray(value: string | undefined): any[] {
  if (!value) return []
  try {
    const parsed = JSON.parse(value)
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

function sceneToForm(scene: Scene): EditForm {
  const images = parseJsonArray(scene.images) as SceneImage[]
  const gallery = images.map((image) => image.url).filter(Boolean)
  const releaseDateText = scene.release_date_text || (
    scene.release_date && scene.release_date !== '0001-01-01T00:00:00Z'
      ? format(parseISO(scene.release_date), 'yyyy-MM-dd')
      : ''
  )

  return {
    title: scene.title || '',
    studio: scene.studio || '',
    site: scene.site || '',
    scene_url: scene.scene_url || '',
    pmvhaven_url: typeof scene.scene_url === 'string' && scene.scene_url.toLowerCase().includes('pmvhaven.com/video/')
      ? scene.scene_url
      : '',
    release_date_text: releaseDateText,
    duration: String(scene.duration || 0),
    is_multipart: Boolean(scene.is_multipart),
    cast: (scene.cast || []).map((actor) => actor.name).filter(Boolean),
    tags: (scene.tags || []).map((tag) => tag.name).filter(Boolean),
    synopsis: scene.synopsis || '',
    filenames: parseJsonArray(scene.filenames_arr).filter((item): item is string => typeof item === 'string'),
    gallery,
    cover_url: scene.cover_url || gallery[0] || '',
    is_watched: Boolean(scene.is_watched),
    user_notes: scene.user_notes || '',
    private_tags: scene.private_tags || '',
  }
}

function buildEditPayload(scene: Scene, form: EditForm): EditSceneRequest {
  let gallery = form.gallery.map((url) => url.trim()).filter(Boolean)
  let cover = form.cover_url.trim()
  if (gallery.length > 0) {
    cover = cover || gallery[0]
    gallery = [cover, ...gallery.filter((url) => url !== cover)]
  }

  const originalImages = parseJsonArray(scene.images) as SceneImage[]
  const seen = new Set<string>()
  const images = gallery.reduce<SceneImage[]>((arr, url) => {
    if (seen.has(url)) return arr
    seen.add(url)
    const existing = originalImages.find((image) => image.url === url)
    const existingType = existing?.type
    arr.push({
      url,
      type: existingType === 'cover' || existingType === 'gallery'
        ? existingType
        : url === cover ? 'cover' : 'gallery',
      orientation: existing?.orientation || '',
    })
    return arr
  }, [])

  return {
    title: form.title.trim(),
    synopsis: form.synopsis,
    studio: form.studio.trim(),
    site: form.site.trim(),
    scene_url: form.scene_url.trim(),
    pmvhaven_url: form.pmvhaven_url.trim(),
    release_date_text: form.release_date_text,
    castArray: form.cast.map((item) => item.trim()).filter(Boolean),
    tagsArray: form.tags.map((item) => item.trim()).filter(Boolean),
    filenames_arr: JSON.stringify(form.filenames.map((item) => item.trim()).filter(Boolean)),
    images: JSON.stringify(images),
    cover_url: cover,
    is_multipart: form.is_multipart,
    is_watched: form.is_watched,
    duration: String(Math.max(0, Number.parseInt(form.duration || '0', 10) || 0)),
    user_notes: form.user_notes,
    private_tags: form.private_tags,
  }
}

function sceneGalleryImages(scene: Scene | null | undefined): SceneImage[] {
  if (!scene) return []

  const images = parseJsonArray(scene.images) as SceneImage[]
  const seen = new Set<string>()
  const out: SceneImage[] = []
  const coverURL = scene.cover_url?.trim()

  const pushImage = (image: SceneImage) => {
    const url = image.url?.trim()
    if (!url || seen.has(url)) return
    if (url === coverURL || image.type === 'cover') return
    seen.add(url)
    out.push({ ...image, url })
  }

  images.forEach(pushImage)

  return out
}

function formatFileSize(bytes: number) {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B'
  const gb = bytes / (1024 * 1024 * 1024)
  if (gb >= 1) return `${gb.toFixed(1)} GB`
  const mb = bytes / (1024 * 1024)
  if (mb >= 1) return `${mb.toFixed(1)} MB`
  const kb = bytes / 1024
  if (kb >= 1) return `${kb.toFixed(1)} KB`
  return `${bytes} B`
}

function fileExtension(filename: string) {
  const index = filename.lastIndexOf('.')
  return index >= 0 ? filename.slice(index).toLowerCase() : ''
}

function TagEditor({
  label,
  values,
  onChange,
  tone,
}: {
  label: string
  values: string[]
  onChange: (values: string[]) => void
  tone: 'amber' | 'blue'
}) {
  const [draft, setDraft] = useState('')
  const color = tone === 'amber' ? 'bg-cyber-amber/10 text-cyber-amber' : 'bg-cyber-blue/10 text-cyber-blue'

  const addDraft = () => {
    const next = draft.trim()
    if (!next || values.some((value) => value.toLowerCase() === next.toLowerCase())) return
    onChange([...values, next])
    setDraft('')
  }

  return (
    <div>
      <label className="text-xs text-surface-500 uppercase tracking-wider font-medium">{label}</label>
      <div className="flex flex-wrap gap-1.5 mt-1.5">
        {values.map((value) => (
          <span key={value} className={`badge ${color}`}>
            {value}
            <button onClick={() => onChange(values.filter((item) => item !== value))} className="ml-1 text-current/70 hover:text-current">
              <X className="w-3 h-3" />
            </button>
          </span>
        ))}
      </div>
      <div className="flex gap-2 mt-2">
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              addDraft()
            }
          }}
          className="input-dark"
          placeholder={`Add ${label.toLowerCase().slice(0, -1)}`}
        />
        <button type="button" onClick={addDraft} className="btn-ghost px-2" aria-label={`Add ${label}`}>
          <Plus className="w-4 h-4" />
        </button>
      </div>
    </div>
  )
}

function StringListEditor({
  label,
  values,
  onChange,
  placeholder,
}: {
  label: string
  values: string[]
  onChange: (values: string[]) => void
  placeholder: string
}) {
  const addValue = () => onChange([...values, ''])

  return (
    <div>
      <div className="flex items-center justify-between gap-3">
        <label className="text-xs text-surface-500 uppercase tracking-wider font-medium">{label}</label>
        <button type="button" onClick={addValue} className="btn-ghost text-xs flex items-center gap-1">
          <Plus className="w-3 h-3" /> Add
        </button>
      </div>
      <div className="space-y-2 mt-2">
        {values.map((value, index) => (
          <div key={index} className="flex gap-2">
            <input
              value={value}
              onChange={(e) => onChange(values.map((item, i) => i === index ? e.target.value : item))}
              className="input-dark font-mono"
              placeholder={placeholder}
            />
            <button
              type="button"
              onClick={() => onChange(values.filter((_, i) => i !== index))}
              className="btn-ghost px-2 text-cyber-red"
              aria-label={`Remove ${label} row`}
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        ))}
        {values.length === 0 && <div className="text-xs text-surface-500">No entries.</div>}
      </div>
    </div>
  )
}

export default function SceneDetailModal() {
  const scene = useAppStore((s) => s.selectedScene)
  const close = useAppStore((s) => s.closeSceneDetail)
  const openScene = useAppStore((s) => s.openSceneDetail)
  const sceneNavigation = useAppStore((s) => s.sceneNavigation)
  const openActor = useAppStore((s) => s.openActorDetail)
  const bumpSceneListRevision = useAppStore((s) => s.bumpSceneListRevision)
  const [detail, setDetail] = useState<Scene | null>(null)
  const [hoveredStar, setHoveredStar] = useState(0)
  const [editing, setEditing] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [form, setForm] = useState<EditForm | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [markingWatched, setMarkingWatched] = useState(false)
  const [resettingProgress, setResettingProgress] = useState(false)
  const [matching, setMatching] = useState<MatchMode | null>(null)
  const [fileQuery, setFileQuery] = useState('')
  const [fileResults, setFileResults] = useState<SceneFile[]>([])
  const [fileLoading, setFileLoading] = useState(false)
  const [fileLoadError, setFileLoadError] = useState(false)
  const [assigningFileId, setAssigningFileId] = useState(0)
  const [selectingScriptId, setSelectingScriptId] = useState(0)
  const [togglingFavorite, setTogglingFavorite] = useState(false)
  const [togglingWatchLater, setTogglingWatchLater] = useState(false)
  const [togglingHidden, setTogglingHidden] = useState(false)
  const [removingFileId, setRemovingFileId] = useState(0)
  const [confirmationTarget, setConfirmationTarget] = useState<ConfirmationTarget>(null)

  useEffect(() => {
    if (!scene) {
      setDetail(null)
      setEditing(false)
      setForm(null)
      setMatching(null)
      setConfirmationTarget(null)
      return
    }
    setError('')
    setEditing(false)
    setMatching(null)
    setConfirmationTarget(null)
    let active = true
    getScene(scene.id).then(value => { if (active) setDetail(value) }).catch(() => { if (active) setDetail(scene) })
    return () => { active = false }
  }, [scene])

  useEffect(() => {
    if (!matching) return

    let active = true
    setFileLoading(true)
    setFileLoadError(false)

    const timeout = window.setTimeout(() => {
      getFiles({
        state: 'unmatched',
        type: matching === 'scripts' ? 'script' : undefined,
        filename: fileQuery.trim(),
        sort: 'created_time_desc',
      })
        .then((files) => {
          if (!active) return
          setFileResults((files || []).filter((file) => file.type === 'script' || (matching === 'files' && file.type === 'video')).slice(0, 80))
        })
        .catch(() => {
          if (!active) return
          setFileResults([])
          setFileLoadError(true)
        })
        .finally(() => {
          if (active) setFileLoading(false)
        })
    }, fileQuery.trim() ? 250 : 0)

    return () => {
      active = false
      window.clearTimeout(timeout)
    }
  }, [matching, fileQuery])

  useEffect(() => {
    if (!scene) return
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (matching) {
          setMatching(null)
        } else if (editing) {
          setEditing(false)
          setForm(detail ? sceneToForm(detail) : null)
        } else {
          close()
        }
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's' && editing) {
        e.preventDefault()
        void handleSave()
      }

      if (editing || matching || e.defaultPrevented || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return

      const target = e.target as HTMLElement | null
      if (target?.closest('input, textarea, select, [contenteditable="true"]')) return

      const currentIndex = sceneNavigation.findIndex((candidate) => candidate.id === scene.id)
      const nextIndex = currentIndex + (e.key === 'ArrowRight' ? 1 : -1)
      const nextScene = sceneNavigation[nextIndex]
      if (nextScene) {
        e.preventDefault()
        openScene(nextScene)
      }
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [scene, close, openScene, sceneNavigation, editing, matching, detail, form])

  const item = detail?.id === scene?.id ? detail : scene
  const videoFiles = item?.file?.filter(f => f.type === 'video') || []
  const scriptFiles = item?.file?.filter(f => f.type === 'script') || []
  const heatmapFiles = scriptFiles.filter((file) => file.has_heatmap)
  const galleryImages = useMemo(() => sceneGalleryImages(item), [item?.images, item?.cover_url])

  const releaseDate = useMemo(() => {
    if (!item?.release_date || item.release_date === '0001-01-01T00:00:00Z') return null
    return format(parseISO(item.release_date), 'MMM d, yyyy')
  }, [item?.release_date])

  if (!item) return null

  const scriptPicker = matching === 'scripts'
  const availableFileResults = fileResults.filter((file) => !item.file?.some((attached) => attached.id === file.id))
  const eroscriptsSearchUrl = item.title?.trim()
    ? `https://discuss.eroscripts.com/search?q=${encodeURIComponent(item.title.trim())}`
    : ''

  const startEditing = () => {
    setMatching(null)
    setForm(sceneToForm(item))
    setError('')
    setEditing(true)
  }

  const startMatching = (mode: MatchMode) => {
    setEditing(false)
    setError('')
    setFileQuery(mode === 'scripts' ? '' : item.title || '')
    setFileResults([])
    setMatching(mode)
  }

  async function handleRate(rating: number) {
    const current = item as Scene
    try {
      await rateScene(current.id, rating)
      setDetail((d) => d ? { ...d, star_rating: rating } : d)
      bumpSceneListRevision(current.id)
    } catch {}
  }

  async function handleToggleFavorite() {
    const current = item as Scene
    if (togglingFavorite) return

    const next = !current.favourite
    setTogglingFavorite(true)
    setDetail((d) => d ? { ...d, favourite: next } : { ...current, favourite: next })
    try {
      await toggleSceneList(current.scene_id, 'favourite')
      bumpSceneListRevision(current.id)
    } catch {
      setDetail((d) => d ? { ...d, favourite: !next } : { ...current, favourite: !next })
    } finally {
      setTogglingFavorite(false)
    }
  }

  async function handleToggleWatchLater() {
    const current = item as Scene
    if (togglingWatchLater) return

    const next = !current.watchlist
    setTogglingWatchLater(true)
    setDetail((d) => d ? { ...d, watchlist: next } : { ...current, watchlist: next })
    try {
      await toggleSceneList(current.scene_id, 'watchlist')
      bumpSceneListRevision(current.id)
    } catch {
      setDetail((d) => d ? { ...d, watchlist: !next } : { ...current, watchlist: !next })
    } finally {
      setTogglingWatchLater(false)
    }
  }

  async function handleToggleHidden() {
    const current = item as Scene
    if (togglingHidden) return

    setTogglingHidden(true)
    setError('')
    try {
      const updated = await toggleSceneList(current.scene_id, 'is_hidden')
      setDetail((d) => d?.id === current.id ? { ...d, is_hidden: updated.is_hidden } : d)
      bumpSceneListRevision(current.id)
    } catch {
      setError('Failed to change scene visibility. Please try again.')
    } finally {
      setTogglingHidden(false)
    }
  }

  async function handleMarkWatched() {
    const current = item as Scene
    setMarkingWatched(true)
    setError('')
    try {
      const { file, is_available, is_watched, is_in_progress, watch_progress_percent, watchlist, queue_position } = await markSceneWatched(current.scene_id)
      setDetail((d) => d?.id === current.id ? { ...d, file, is_available, is_watched, is_in_progress, watch_progress_percent, watchlist, queue_position } : d)
      bumpSceneListRevision(current.id)
    } catch {
      if (useAppStore.getState().selectedScene?.id === current.id) {
        setError('Failed to mark this scene as watched. Please try again.')
      }
    } finally {
      setMarkingWatched(false)
    }
  }

  async function handleSave() {
    const current = item as Scene
    if (!form || saving || deleting) return
    setSaving(true)
    setError('')
    try {
      const saved = await editScene(current.id, buildEditPayload(current, form))
      setDetail(saved)
      setForm(sceneToForm(saved))
      setEditing(false)
      bumpSceneListRevision(saved.id)
    } catch {
      setError('Failed to save scene changes. Check the fields and try again.')
    } finally {
      setSaving(false)
    }
  }

  async function handleResetProgress() {
    const current = item as Scene
    if (saving || deleting || resettingProgress) return
    if (!window.confirm(`Reset playback progress for "${current.title}"? This clears its recorded playback, removes it from In Progress, and marks it unwatched.`)) return

    setResettingProgress(true)
    setError('')
    try {
      const reset = await resetSceneProgress(current.id)
      setDetail(reset)
      setForm(sceneToForm(reset))
      bumpSceneListRevision(reset.id)
    } catch {
      setError('Failed to reset playback progress. Try again or check the server logs.')
    } finally {
      setResettingProgress(false)
    }
  }

  function handleDelete() {
    if (saving || deleting) return
    setConfirmationTarget({ type: 'delete-scene' })
  }

  async function confirmDelete() {
    const current = item as Scene
    if (saving || deleting) return

    setDeleting(true)
    setError('')
    try {
      await deleteScene(current.id)
      bumpSceneListRevision(current.id)
      close()
    } catch {
      setError('Failed to delete scene. Try again or check the server logs.')
    } finally {
      setDeleting(false)
      setConfirmationTarget(null)
    }
  }

  async function handleFileMatch(file: SceneFile) {
    const current = item as Scene
    if (assigningFileId) return
    setAssigningFileId(file.id)
    setError('')
    try {
      let updated: Scene
      if (file.type === 'script') {
        updated = await attachFunscript(current.id, videoFiles[0]?.id ?? 0, file.id)
      } else {
        await matchFile(file.id, current.scene_id)
        updated = await getScene(current.id)
      }
      if (useAppStore.getState().selectedScene?.id === current.id) {
        setDetail(updated)
        if (matching === 'scripts') {
          setFileResults((results) => results.filter((result) => result.id !== file.id))
        } else {
          setMatching(null)
        }
      }
      bumpSceneListRevision(current.id)
    } catch {
      if (useAppStore.getState().selectedScene?.id === current.id) {
        setError(file.type === 'script'
          ? 'Failed to attach the funscript. Check that the file is accessible and try again.'
          : 'Failed to match the file to this scene. Try again from the files page if it persists.')
      }
    } finally {
      setAssigningFileId(0)
    }
  }

  async function handleSelectScript(file: SceneFile) {
    const current = item as Scene
    setSelectingScriptId(file.id)
    setError('')
    try {
      const saved = await selectSceneScript(current.id, file.id)
      setDetail((d) => d?.id === current.id ? { ...d, file: saved.file } : d)
      bumpSceneListRevision(current.id)
    } catch {
      if (useAppStore.getState().selectedScene?.id === current.id) {
        setError('Failed to select the active script. Please try again.')
      }
    } finally {
      setSelectingScriptId(0)
    }
  }

  function handleRemoveSceneFile(file: SceneFile) {
    if (removingFileId || saving || deleting) return
    setConfirmationTarget({ type: 'remove-file', file })
  }

  async function confirmRemoveSceneFile() {
    const current = item as Scene
    const file = confirmationTarget?.type === 'remove-file' ? confirmationTarget.file : null
    if (!file) return
    if (removingFileId || saving || deleting) return

    setRemovingFileId(file.id)
    setError('')
    try {
      await unmatchFile(file.id)
      setDetail(await getScene(current.id))
      bumpSceneListRevision(current.id)
    } catch {
      setError(`Failed to remove ${file.filename} from this scene.`)
    } finally {
      setRemovingFileId(0)
      setConfirmationTarget(null)
    }
  }

  const updateForm = (patch: Partial<EditForm>) => {
    setForm((current) => current ? { ...current, ...patch } : current)
  }

  return (
    <AnimatePresence>
      {scene && (
        <>
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            style={{ willChange: 'opacity', transform: 'translateZ(0)' }}
            className="fixed inset-0 bg-black/70 backdrop-blur-sm z-50"
            onClick={editing ? undefined : close}
          />
          <motion.div
            initial={{ opacity: 0, y: 40 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 40 }}
            transition={{ type: 'spring', damping: 25, stiffness: 300 }}
            // Retain a compositor layer after the spring settles. Dropping to
            // transform:none can repaint the blurred surface during cleanup.
            transformTemplate={(_, transform) => transform === 'none' ? 'translate3d(0, 0, 0)' : `${transform} translateZ(0)`}
            style={{ willChange: 'transform, opacity', backfaceVisibility: 'hidden' }}
            data-scene-dialog
            role="dialog"
            aria-modal="true"
            aria-label={editing ? 'Edit scene details' : item.title}
            className="fixed inset-4 sm:inset-8 lg:inset-y-8 lg:left-[10%] lg:right-[10%] z-50
              glass-strong rounded-2xl overflow-hidden flex flex-col"
          >
            <div className="flex flex-col gap-3 border-b border-surface-700/50 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-6">
              <h2 className="min-w-0 text-lg font-semibold text-surface-100 truncate">
                {editing ? 'Edit scene details' : item.title}
              </h2>
              <div className="flex flex-wrap items-center gap-2 sm:justify-end">
                <button
                  type="button"
                  onClick={() => void handleToggleHidden()}
                  disabled={togglingHidden || markingWatched || saving || deleting}
                  title={item.is_hidden ? 'Show this scene in your library again' : 'Hide this scene while keeping its metadata and files'}
                  className="btn-ghost flex items-center gap-1.5 disabled:opacity-60"
                >
                  {item.is_hidden ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
                  {togglingHidden ? 'Saving...' : item.is_hidden ? 'Unhide scene' : 'Hide scene'}
                </button>
                {editing ? (
                  <>
                    <button onClick={() => { setEditing(false); setForm(sceneToForm(item)); setError('') }} className="btn-ghost flex items-center gap-1.5">
                      <RotateCcw className="w-4 h-4" /> Cancel
                    </button>
                    <button onClick={() => void handleResetProgress()} disabled={saving || deleting || resettingProgress} className="btn-ghost flex items-center gap-1.5 text-cyber-amber hover:text-cyber-amber disabled:opacity-60">
                      <RotateCcw className="w-4 h-4" /> {resettingProgress ? 'Resetting...' : 'Reset Progress'}
                    </button>
                    <button onClick={() => void handleDelete()} disabled={saving || deleting} className="btn-ghost flex items-center gap-1.5 text-cyber-red hover:text-cyber-red disabled:opacity-60">
                      <Trash2 className="w-4 h-4" /> {deleting ? 'Deleting...' : 'Delete'}
                    </button>
                    <button onClick={() => void handleSave()} disabled={saving || deleting || !form?.title.trim()} className="btn-primary flex items-center gap-1.5 disabled:opacity-60">
                      <Save className="w-4 h-4" /> {saving ? 'Saving...' : 'Save'}
                    </button>
                  </>
                ) : (
                  <>
                    <button onClick={() => startMatching('files')} className="btn-ghost flex items-center gap-1.5">
                      <Link2 className="w-4 h-4" /> Match
                    </button>
                    {eroscriptsSearchUrl && (
                      <a
                        href={eroscriptsSearchUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="btn-ghost flex items-center gap-1.5"
                        title="Search EroScripts for this scene title"
                      >
                        <Search className="w-4 h-4" /> EroScripts
                      </a>
                    )}
                    <button onClick={startEditing} disabled={markingWatched} className="btn-ghost flex items-center gap-1.5 disabled:opacity-60">
                      <Edit3 className="w-4 h-4" /> Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleMarkWatched()}
                      disabled={item.is_watched || markingWatched || detail?.id !== item.id || togglingHidden || togglingFavorite || togglingWatchLater}
                      title={item.is_watched ? 'This scene is watched' : 'Mark this scene as watched and unlink its videos'}
                      className={`btn-ghost flex items-center gap-1.5 ${item.is_watched ? 'text-accent-hover' : 'disabled:opacity-60'}`}
                    >
                      {item.is_watched ? <Check className="w-4 h-4" aria-hidden="true" /> : <Eye className="w-4 h-4" aria-hidden="true" />}
                      {markingWatched ? 'Marking...' : 'Watched'}
                    </button>
                  </>
                )}
                <button onClick={close} className="p-1.5 rounded-lg hover:bg-surface-700/50 text-surface-400 hover:text-white transition-colors">
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {error && !matching && <div role="alert" className="px-6 py-2 bg-cyber-red/15 text-cyber-red text-sm border-b border-cyber-red/20">{error}</div>}

            <div className="flex-1 overflow-y-auto">
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-0">
                <div className="relative bg-black">
                  <img
                    src={imageUrl((editing && form ? form.cover_url : item.cover_url), '1600x')}
                    alt={item.title}
                    className="w-full h-full object-contain max-h-[68vh]"
                    onError={(e) => { (e.target as HTMLImageElement).src = '/ui/images/blank.png' }}
                  />
                </div>

                <div className="p-6 space-y-5 overflow-y-auto max-h-[68vh]">
                  {editing && form ? (
                    <>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <label className="sm:col-span-2">
                          <div className="text-xs text-surface-500 uppercase tracking-wider font-medium mb-1.5">Title</div>
                          <input value={form.title} onChange={(e) => updateForm({ title: e.target.value })} className="input-dark" />
                        </label>
                        <label>
                          <div className="text-xs text-surface-500 uppercase tracking-wider font-medium mb-1.5">Studio</div>
                          <input value={form.studio} onChange={(e) => updateForm({ studio: e.target.value })} className="input-dark" />
                        </label>
                        <label>
                          <div className="text-xs text-surface-500 uppercase tracking-wider font-medium mb-1.5">Site</div>
                          <input value={form.site} onChange={(e) => updateForm({ site: e.target.value })} className="input-dark" />
                        </label>
                        <label className="sm:col-span-2">
                          <div className="text-xs text-surface-500 uppercase tracking-wider font-medium mb-1.5">Scene URL</div>
                          <input value={form.scene_url} onChange={(e) => updateForm({ scene_url: e.target.value })} className="input-dark font-mono" />
                        </label>
                        <label className="sm:col-span-2">
                          <div className="text-xs text-surface-500 uppercase tracking-wider font-medium mb-1.5">PMVHaven URL</div>
                          <input value={form.pmvhaven_url} onChange={(e) => updateForm({ pmvhaven_url: e.target.value })} className="input-dark font-mono" placeholder="https://pmvhaven.com/video/..." />
                        </label>
                        <label>
                          <div className="text-xs text-surface-500 uppercase tracking-wider font-medium mb-1.5">Release Date</div>
                          <input type="date" value={form.release_date_text} onChange={(e) => updateForm({ release_date_text: e.target.value })} className="input-dark" />
                        </label>
                        <label>
                          <div className="text-xs text-surface-500 uppercase tracking-wider font-medium mb-1.5">Duration</div>
                          <input type="number" min="0" value={form.duration} onChange={(e) => updateForm({ duration: e.target.value })} className="input-dark" />
                        </label>
                      </div>

                      <label className="flex items-center gap-2 text-sm text-surface-300">
                        <input type="checkbox" checked={form.is_multipart} onChange={(e) => updateForm({ is_multipart: e.target.checked })} />
                        Multipart scene
                      </label>

                      <label className="flex items-center gap-2 text-sm text-surface-300">
                        <input type="checkbox" checked={form.is_watched} onChange={(e) => updateForm({ is_watched: e.target.checked })} />
                        Watched
                      </label>

                      {(videoFiles.length > 0 || scriptFiles.length > 0) && (
                        <div>
                          <label className="text-xs text-surface-500 uppercase tracking-wider font-medium">
                            Attached files
                          </label>
                          <div className="space-y-2 mt-1.5">
                            {[...videoFiles, ...scriptFiles].map((file) => (
                              <div key={file.id} className="flex items-center gap-3 p-2 rounded-lg bg-surface-700/30 text-sm">
                                <div className="flex-1 min-w-0">
                                  <div className="text-surface-200 truncate text-xs font-mono">{file.filename}</div>
                                  <div className="mt-0.5 flex flex-wrap gap-x-2 text-[11px] text-surface-500">
                                    <span>{file.type}</span>
                                    {file.video_width > 0 && <span>{file.video_width}x{file.video_height}</span>}
                                    <span>{formatFileSize(file.size)}</span>
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => void handleRemoveSceneFile(file)}
                                  disabled={removingFileId !== 0 || saving || deleting}
                                  className="btn-ghost px-2 text-xs text-cyber-red hover:text-cyber-red disabled:opacity-60"
                                  title="Remove from this scene; keep the file on disk"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                  {removingFileId === file.id ? 'Removing...' : 'Remove'}
                                </button>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      <TagEditor label="Cast" values={form.cast} onChange={(cast) => updateForm({ cast })} tone="amber" />
                      <TagEditor label="Tags" values={form.tags} onChange={(tags) => updateForm({ tags })} tone="blue" />

                      <label className="block">
                        <div className="text-xs text-surface-500 uppercase tracking-wider font-medium mb-1.5">Private tags</div>
                        <input value={form.private_tags} onChange={(e) => updateForm({ private_tags: e.target.value })} className="input-dark" placeholder="Personal tags, separated by commas" />
                      </label>

                      <label className="block">
                        <div className="text-xs text-surface-500 uppercase tracking-wider font-medium mb-1.5">Private notes</div>
                        <textarea value={form.user_notes} onChange={(e) => updateForm({ user_notes: e.target.value })} className="input-dark min-h-24 resize-y" placeholder="Your notes for this scene" />
                      </label>

                      <label className="block">
                        <div className="text-xs text-surface-500 uppercase tracking-wider font-medium mb-1.5">Description</div>
                        <textarea value={form.synopsis} onChange={(e) => updateForm({ synopsis: e.target.value })} className="input-dark min-h-28 resize-y" />
                      </label>

                      <StringListEditor label="Filename Aliases" values={form.filenames} onChange={(filenames) => updateForm({ filenames })} placeholder="Scene filename alias" />

                      <div>
                        <div className="flex items-center gap-2 text-xs text-surface-500 uppercase tracking-wider font-medium">
                          <ImageIcon className="w-3.5 h-3.5" /> Gallery
                        </div>
                        <StringListEditor label="Images" values={form.gallery} onChange={(gallery) => updateForm({ gallery, cover_url: form.cover_url || gallery[0] || '' })} placeholder="Image URL" />
                        <label className="block mt-3">
                          <div className="text-xs text-surface-500 uppercase tracking-wider font-medium mb-1.5">Cover URL</div>
                          <input value={form.cover_url} onChange={(e) => updateForm({ cover_url: e.target.value })} className="input-dark font-mono" />
                        </label>
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="flex flex-wrap items-center gap-3 text-sm">
                        {item.site && (
                          <a href={item.scene_url} target="_blank" rel="noreferrer"
                            className="badge bg-accent/15 text-accent-hover hover:bg-accent/25 transition-colors">
                            <Globe className="w-3 h-3" /> {item.site} <ExternalLink className="w-3 h-3 ml-0.5" />
                          </a>
                        )}
                        {releaseDate && (
                          <span className="badge bg-surface-700/50 text-surface-300">
                            <Calendar className="w-3 h-3" /> {releaseDate}
                          </span>
                        )}
                        {item.duration > 0 && (
                          <span className="badge bg-surface-700/50 text-surface-300">
                            <Clock className="w-3 h-3" /> {item.duration} min
                          </span>
                        )}
                      </div>

                      <div>
                        <div className="flex items-center justify-between gap-3">
                          <label className="text-xs text-surface-500 uppercase tracking-wider font-medium">Rating</label>
                          <div className="flex flex-wrap items-center justify-end gap-2">
                            {item.is_in_progress && (
                              <span className="badge whitespace-nowrap bg-cyber-amber/20 text-cyber-amber">
                                <Timer className="w-3.5 h-3.5" aria-hidden="true" />
                                In Progress{typeof item.watch_progress_percent === 'number' ? ` ${item.watch_progress_percent}%` : ''}
                              </span>
                            )}
                            <button
                              type="button"
                              onClick={() => void handleToggleWatchLater()}
                              disabled={togglingWatchLater || markingWatched}
                              className={`badge transition-colors disabled:opacity-60 ${
                                item.watchlist
                                  ? 'bg-cyber-amber/20 text-cyber-amber'
                                  : 'bg-surface-700/50 text-surface-400 hover:text-surface-200'
                              }`}
                              title={item.watchlist ? 'Remove from Watch Later' : 'Add to Watch Later'}
                            >
                              <Bookmark className={`w-3.5 h-3.5 ${item.watchlist ? 'fill-current' : ''}`} />
                              Watch Later
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleToggleFavorite()}
                              disabled={togglingFavorite || markingWatched}
                              className={`badge transition-colors disabled:opacity-60 ${
                                item.favourite
                                  ? 'bg-cyber-pink/20 text-cyber-pink'
                                  : 'bg-surface-700/50 text-surface-400 hover:text-surface-200'
                              }`}
                              title={item.favourite ? 'Remove from favourites' : 'Add to favourites'}
                            >
                              <Heart className={`w-3.5 h-3.5 ${item.favourite ? 'fill-current' : ''}`} />
                              Favorite
                            </button>
                          </div>
                        </div>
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
                        </div>
                      </div>

                      <section aria-label="Scripts" className="space-y-2">
                        <div className="flex items-center justify-between gap-3">
                          <h3 className="text-xs font-medium uppercase tracking-wider text-surface-400">Scripts</h3>
                          <button
                            type="button"
                            onClick={() => startMatching('scripts')}
                            disabled={assigningFileId !== 0 || selectingScriptId !== 0 || detail?.id !== item.id}
                            className="btn-ghost flex items-center gap-1.5 text-xs disabled:opacity-60"
                          >
                            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                            Attach script
                          </button>
                        </div>
                        {scriptFiles.length === 0 ? (
                          <p className="text-xs text-surface-500">No scripts attached.</p>
                        ) : (
                          <ul className="space-y-1.5">
                            {scriptFiles.map((file) => (
                              <li key={file.id} className="flex items-center gap-3 rounded-lg bg-surface-700/30 p-2">
                                <span className="min-w-0 flex-1 truncate font-mono text-xs text-surface-200" title={file.filename}>
                                  {file.filename}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => void handleSelectScript(file)}
                                  disabled={file.is_selected_script || selectingScriptId !== 0 || assigningFileId !== 0 || detail?.id !== item.id}
                                  aria-pressed={file.is_selected_script}
                                  aria-label={file.is_selected_script ? `Active script: ${file.filename}` : `Make ${file.filename} active`}
                                  className={`badge shrink-0 whitespace-nowrap ${file.is_selected_script ? 'bg-accent/20 text-accent-hover' : 'bg-surface-700/70 text-surface-200 hover:bg-surface-600/70 disabled:opacity-60'}`}
                                >
                                  {file.is_selected_script ? 'Active' : selectingScriptId === file.id ? 'Saving…' : 'Make active'}
                                </button>
                              </li>
                            ))}
                          </ul>
                        )}
                      </section>

                      {item.cast && item.cast.length > 0 && (
                        <div>
                          <label className="text-xs text-surface-500 uppercase tracking-wider font-medium">Cast</label>
                          <div className="flex flex-wrap gap-1.5 mt-1.5">
                            {item.cast.map((c) => (
                              <button
                                key={c.id}
                                type="button"
                                onClick={() => {
                                  close()
                                  openActor(c)
                                }}
                                className="badge bg-cyber-amber/10 text-cyber-amber hover:bg-cyber-amber/20 transition-colors"
                              >
                                {c.name}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}

                      {item.tags && item.tags.length > 0 && (
                        <div>
                          <label className="text-xs text-surface-500 uppercase tracking-wider font-medium">Tags</label>
                          <div className="flex flex-wrap gap-1.5 mt-1.5">
                            {item.tags.map((t) => (
                              <span key={t.id} className="badge bg-cyber-blue/10 text-cyber-blue">{t.name}</span>
                            ))}
                          </div>
                        </div>
                      )}

                      {item.private_tags && (
                        <div>
                          <label className="text-xs text-surface-500 uppercase tracking-wider font-medium">Private tags</label>
                          <div className="mt-1.5 flex flex-wrap gap-1.5">
                            {item.private_tags.split(',').map((tag) => tag.trim()).filter(Boolean).map((tag) => (
                              <span key={tag} className="badge bg-cyber-pink/10 text-cyber-pink">{tag}</span>
                            ))}
                          </div>
                        </div>
                      )}

                      {item.user_notes && (
                        <div>
                          <label className="text-xs text-surface-500 uppercase tracking-wider font-medium">Private notes</label>
                          <p className="mt-1 whitespace-pre-wrap text-sm leading-relaxed text-surface-300">{item.user_notes}</p>
                        </div>
                      )}

                      {item.synopsis && (
                        <div>
                          <label className="text-xs text-surface-500 uppercase tracking-wider font-medium">Synopsis</label>
                          <p className="text-sm text-surface-300 mt-1 leading-relaxed">{item.synopsis}</p>
                        </div>
                      )}

                      {videoFiles.length > 0 && (
                        <div>
                          <label className="text-xs text-surface-500 uppercase tracking-wider font-medium">
                            Video files ({videoFiles.length})
                          </label>
                          <div className="space-y-2 mt-1.5">
                            {videoFiles.map((f) => (
                              <div key={f.id} className="flex items-center gap-3 p-2 rounded-lg bg-surface-700/30 text-sm">
                                <div className="flex-1 min-w-0">
                                  <div className="text-surface-200 truncate text-xs font-mono">{f.filename}</div>
                                </div>
                                {f.video_width > 0 && <span className="text-xs text-surface-400 flex-shrink-0">{f.video_width}x{f.video_height}</span>}
                                <span className="text-xs text-surface-500 flex-shrink-0">{formatFileSize(f.size)}</span>
                                {f.created_time && (
                                  <span className="text-xs text-surface-500 flex-shrink-0">
                                    {format(parseISO(f.created_time), 'yyyy-MM-dd')}
                                  </span>
                                )}
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </>
                  )}
                </div>
              </div>

              {!editing && heatmapFiles.length > 0 && (
                <div className="border-t border-surface-700/50 px-6 py-4 space-y-3">
                  <div className="flex items-center justify-between gap-3">
                    <label className="text-xs text-surface-500 uppercase tracking-wider font-medium">
                      Script heatmap{heatmapFiles.length === 1 ? '' : 's'}
                    </label>
                    <span className="text-xs text-surface-500">
                      {heatmapFiles.length} script{heatmapFiles.length === 1 ? '' : 's'}
                    </span>
                  </div>
                  <div className="space-y-2">
                    {heatmapFiles.map((file) => (
                      <div key={file.id} className="space-y-1">
                        {heatmapFiles.length > 1 && (
                          <div className="text-[11px] text-surface-500 font-mono truncate">
                            {file.filename}
                          </div>
                        )}
                        <img
                          src={`/api/dms/heatmap/${file.id}`}
                          alt={`Heatmap for ${file.filename}`}
                          className="w-full h-5 rounded border border-surface-600/70 object-fill bg-surface-900"
                        />
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {!editing && galleryImages.length > 0 && (
                <div className="border-t border-surface-700/50 px-6 py-4 space-y-3">
                  <div className="flex items-center justify-between gap-3">
                    <label className="text-xs text-surface-500 uppercase tracking-wider font-medium flex items-center gap-1.5">
                      <ImageIcon className="w-3.5 h-3.5" />
                      Gallery
                    </label>
                    <span className="text-xs text-surface-500">
                      {galleryImages.length} image{galleryImages.length === 1 ? '' : 's'}
                    </span>
                  </div>
                  <div className="grid grid-cols-3 sm:grid-cols-5 lg:grid-cols-8 gap-2">
                    {galleryImages.map((image, index) => (
                      <a
                        key={`${image.url}-${index}`}
                        href={image.url}
                        target="_blank"
                        rel="noreferrer"
                        className="group relative aspect-video overflow-hidden rounded-lg border border-surface-700/70 bg-surface-900"
                        title={`Gallery image ${index + 1}`}
                      >
                        <img
                          src={imageUrl(image.url, '300x')}
                          alt={`${item.title} gallery ${index + 1}`}
                          className="w-full h-full object-cover transition-transform duration-200 group-hover:scale-105"
                          loading="lazy"
                          onError={(e) => { (e.target as HTMLImageElement).src = '/ui/images/blank.png' }}
                        />
                      </a>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </motion.div>

          <AnimatePresence>
            {matching && (
              <>
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  className="fixed inset-0 z-[60] bg-black/60"
                  onClick={() => setMatching(null)}
                />
                <motion.div
                  role="dialog"
                  aria-modal="true"
                  aria-label={scriptPicker ? 'Attach script' : 'Match scene to file'}
                  initial={{ opacity: 0, y: 24, scale: 0.98 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 24, scale: 0.98 }}
                  transition={{ type: 'spring', damping: 25, stiffness: 300 }}
                  className="fixed inset-6 md:inset-x-[14%] md:inset-y-12 z-[61] glass-strong rounded-2xl overflow-hidden flex flex-col"
                >
                  <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-surface-700/50">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 text-sm text-surface-400">
                        <Link2 className="w-4 h-4 text-cyber-blue" />
                        {scriptPicker ? 'Attach script' : 'Match scene to file'}
                      </div>
                      <h3 className="text-base sm:text-lg font-semibold text-surface-100 truncate">
                        {item.title}
                      </h3>
                    </div>
                    <button
                      onClick={() => setMatching(null)}
                      className="p-2 rounded-lg hover:bg-surface-700/50 text-surface-400 hover:text-white transition-colors"
                      aria-label={scriptPicker ? 'Close script picker' : 'Close file matcher'}
                    >
                      <X className="w-5 h-5" />
                    </button>
                  </div>

                  <div className="p-5 border-b border-surface-700/40">
                    <label className="block">
                      <div className="text-xs uppercase tracking-wider text-surface-500 mb-1.5 font-medium">
                        {scriptPicker ? 'Search unmatched scripts' : 'Search unmatched files'}
                      </div>
                      <div className="relative">
                        <Search className="w-4 h-4 text-surface-500 absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          value={fileQuery}
                          onChange={(e) => setFileQuery(e.target.value)}
                          className="input-dark pl-10"
                          placeholder={scriptPicker ? 'Script filename' : 'Video or funscript filename'}
                          autoFocus
                        />
                      </div>
                    </label>
                  </div>

                  <div className="px-5 py-3 border-b border-surface-700/40 flex items-center justify-between gap-3">
                    <div className="text-sm text-surface-300">
                      {fileLoading ? 'Loading files...' : `${availableFileResults.length} unmatched ${scriptPicker ? 'script' : 'file'}${availableFileResults.length === 1 ? '' : 's'}`}
                    </div>
                  </div>

                  {error && <div role="alert" className="bg-cyber-red/15 px-5 py-2 text-sm text-cyber-red">{error}</div>}
                  <div className="flex-1 overflow-y-auto p-4 space-y-2">
                    {fileLoadError ? (
                      <p role="alert" className="p-4 text-sm text-cyber-red">Could not load the file list. Try searching again.</p>
                    ) : !fileLoading && availableFileResults.length === 0 ? (
                      <div className="rounded-xl border border-dashed border-surface-700/50 p-8 text-center text-surface-500">
                        {scriptPicker ? 'No unmatched scripts found. Try another filename or rescan after adding your scripts.' : 'No unmatched videos or funscripts found. Try a shorter filename search.'}
                      </div>
                    ) : (
                      availableFileResults.map((file) => {
                        const created = file.created_time ? format(parseISO(file.created_time), 'yyyy-MM-dd') : ''
                        const isScript = file.type === 'script'
                        const ext = fileExtension(file.filename)
                        return (
                          <div key={file.id} className="rounded-xl border border-surface-700/40 bg-surface-800/50 p-4 flex flex-col md:flex-row gap-3 md:items-center">
                            <div className="flex-1 min-w-0 space-y-1">
                              <div className="font-mono text-sm text-surface-100 break-all">{file.filename}</div>
                              <div className="font-mono text-[11px] text-surface-500 break-all">{file.path}</div>
                              <div className="flex flex-wrap gap-2 text-xs text-surface-400">
                                <span className="badge bg-surface-700/50">{formatFileSize(file.size)}</span>
                                <span className={`badge ${isScript ? 'bg-cyber-pink/10 text-cyber-pink' : 'bg-cyber-blue/10 text-cyber-blue'}`}>
                                  {isScript ? ext === '.txt' ? 'txt script' : 'funscript' : 'video'}
                                </span>
                                {!isScript && (
                                  <span className="badge bg-surface-700/50">
                                    {file.video_width > 0 ? `${file.video_width}x${file.video_height}` : 'No resolution'}
                                  </span>
                                )}
                                {created && <span className="badge bg-surface-700/50">{created}</span>}
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => void handleFileMatch(file)}
                              disabled={assigningFileId !== 0 || detail?.id !== item.id}
                              aria-label={`${isScript ? 'Attach' : 'Assign'} ${file.filename}`}
                              className="btn-primary text-xs whitespace-nowrap disabled:opacity-60"
                            >
                              {assigningFileId === file.id ? 'Assigning...' : isScript ? 'Attach' : 'Assign'}
                            </button>
                          </div>
                        )
                      })
                    )}
                  </div>
                </motion.div>
              </>
            )}
          </AnimatePresence>

          <ConfirmDialog
            open={confirmationTarget !== null}
            title={confirmationTarget?.type === 'delete-scene' ? 'Delete scene?' : 'Remove file from scene?'}
            description={confirmationTarget?.type === 'delete-scene'
              ? 'This deletes the scene record. Existing scraped scenes can be re-added during the next scrape.'
              : 'This only removes the file from this scene. The file stays on disk and remains available to match elsewhere.'}
            details={confirmationTarget?.type === 'delete-scene'
              ? item.title
              : confirmationTarget?.type === 'remove-file' ? confirmationTarget.file.filename : undefined}
            confirmLabel={confirmationTarget?.type === 'delete-scene' ? 'Delete scene' : 'Remove from scene'}
            busy={deleting || removingFileId !== 0}
            busyLabel={deleting ? 'Deleting…' : 'Removing…'}
            onCancel={() => setConfirmationTarget(null)}
            onConfirm={() => {
              if (confirmationTarget?.type === 'delete-scene') return confirmDelete()
              if (confirmationTarget?.type === 'remove-file') return confirmRemoveSceneFile()
            }}
          />
        </>
      )}
    </AnimatePresence>
  )
}
