import { useEffect, useState, useCallback } from 'react'
import { motion } from 'framer-motion'
import {
  FolderOpen, RefreshCw, Globe,
  Database, Trash2, Check,
  Cloud, FolderPlus, X, AlertTriangle, HardDrive,
  Play, Users, Search, Loader2, Film, Monitor, Image as ImageIcon,
} from 'lucide-react'
import {
  getStorage, addStorage, removeStorage, saveStorageOptions,
  rescanAll, rescanVolume,
  getSites, toggleSite, toggleSiteSubscribed, toggleSiteLimitScraping, toggleSiteScrapeStash,
  runScrape, singleScrape, forceSiteUpdate, deleteSiteScenes, scrapeActorsBySite,
  generateSceneThumbnail, getScene, savePreviewOptions, searchScenes, startPreviewGeneration,
  testPreviewOptions,
  type PreviewOptions,
  type Scene,
  type SceneFile,
  type Site,
  type Volume,
} from '../api/client'
import { formatDistanceToNow, parseISO } from 'date-fns'
import { useAppStore } from '../store'

function formatBytes(bytes: number): string {
  if (bytes === 0) return '0 B'
  const k = 1024
  const sizes = ['B', 'KB', 'MB', 'GB', 'TB']
  const i = Math.floor(Math.log(bytes) / Math.log(k))
  return `${(bytes / Math.pow(k, i)).toFixed(1)} ${sizes[i]}`
}

function StorageTab() {
  const storageRevision = useAppStore((s) => s.storageRevision)
  const lockRescan = useAppStore((s) => s.lockRescan)
  const lastRescanMessage = useAppStore((s) => s.lastRescanMessage)
  const [volumes, setVolumes] = useState<Volume[]>([])
  const [loading, setLoading] = useState(true)
  const [newPath, setNewPath] = useState('')
  const [addingFolder, setAddingFolder] = useState(false)
  const [cloudService, setCloudService] = useState('putio')
  const [cloudToken, setCloudToken] = useState('')
  const [addingCloud, setAddingCloud] = useState(false)
  const [matchOhash, setMatchOhash] = useState(false)
  const [videoExt, setVideoExt] = useState<string[]>([])
  const [defaultVideoExt, setDefaultVideoExt] = useState<string[]>([])
  const [forbiddenVideoExt, setForbiddenVideoExt] = useState<string[]>([])
  const [newExt, setNewExt] = useState('')
  const [extError, setExtError] = useState('')
  const [confirmRemove, setConfirmRemove] = useState<number | null>(null)
  const [rescanning, setRescanning] = useState<number | null>(null)
  const [rescanningAll, setRescanningAll] = useState(false)
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null)

  const loadStorage = useCallback(async () => {
    try {
      const data = await getStorage()
      setVolumes(data.volumes || [])
      setMatchOhash(data.match_ohash)
      setVideoExt(data.video_ext || [])
      setDefaultVideoExt(data.default_video_ext || [])
      setForbiddenVideoExt(data.forbidden_video_ext || [])
    } catch {}
    setLoading(false)
  }, [])

  useEffect(() => {
    loadStorage()
  }, [loadStorage, storageRevision])

  const showMessage = (type: 'success' | 'error', text: string) => {
    setMessage({ type, text })
    setTimeout(() => setMessage(null), 4000)
  }

  const handleAddFolder = async () => {
    if (!newPath.trim()) return
    setAddingFolder(true)
    try {
      await addStorage({ path: newPath.trim(), type: 'local' })
      setNewPath('')
      showMessage('success', 'Folder added successfully')
      await loadStorage()
    } catch (e: any) {
      showMessage('error', 'Failed to add folder. Make sure the path exists and is accessible.')
    }
    setAddingFolder(false)
  }

  const handleAddCloud = async () => {
    if (!cloudToken.trim()) return
    setAddingCloud(true)
    try {
      await addStorage({ token: cloudToken.trim(), type: cloudService })
      setCloudToken('')
      showMessage('success', 'Cloud storage added successfully')
      await loadStorage()
    } catch {
      showMessage('error', 'Failed to add cloud storage. Check your token.')
    }
    setAddingCloud(false)
  }

  const handleRemove = async (id: number) => {
    try {
      await removeStorage(id)
      setConfirmRemove(null)
      showMessage('success', 'Folder removed')
      await loadStorage()
    } catch {
      showMessage('error', 'Failed to remove folder')
    }
  }

  const handleRescan = async (id: number) => {
    setRescanning(id)
    try {
      await rescanVolume(id)
      showMessage('success', 'Rescan started')
    } catch {
      showMessage('error', 'Failed to start rescan')
    }
    setTimeout(() => setRescanning(null), 2000)
  }

  const handleRescanAll = async () => {
    setRescanningAll(true)
    try {
      await saveStorageOptions({ match_ohash: matchOhash, video_ext: videoExt })
      await rescanAll()
      showMessage('success', 'Rescan started for all folders')
    } catch {
      showMessage('error', 'Failed to start rescan')
    }
    setTimeout(() => setRescanningAll(false), 2000)
  }

  const handleSaveOptions = async () => {
    try {
      await saveStorageOptions({ match_ohash: matchOhash, video_ext: videoExt })
      showMessage('success', 'Options saved')
    } catch {
      showMessage('error', 'Failed to save options')
    }
  }

  const handleAddExt = () => {
    setExtError('')
    let ext = newExt.trim().toLowerCase()
    if (!ext || ext === '.') { setNewExt(''); return }
    if (/\s/.test(ext)) { setExtError('Extensions cannot contain whitespace'); return }
    if (!ext.startsWith('.')) ext = '.' + ext
    if (!/^\.[a-z0-9]+$/.test(ext)) { setExtError('Only letters and numbers after the dot'); return }
    if (forbiddenVideoExt.includes(ext)) { setExtError(`${ext} is a reserved extension`); return }
    if (videoExt.includes(ext)) { setExtError(`${ext} already added`); return }
    const next = [...videoExt, ext]
    setVideoExt(next)
    setNewExt('')
    saveStorageOptions({ match_ohash: matchOhash, video_ext: next })
  }

  const handleRemoveExt = (ext: string) => {
    const next = videoExt.filter(e => e !== ext)
    setVideoExt(next)
    saveStorageOptions({ match_ohash: matchOhash, video_ext: next })
  }

  const handleResetExt = () => {
    setVideoExt([...defaultVideoExt])
    saveStorageOptions({ match_ohash: matchOhash, video_ext: [...defaultVideoExt] })
  }

  const totalFiles = volumes.reduce((a, v) => a + v.file_count, 0)
  const totalUnmatched = volumes.reduce((a, v) => a + v.unmatched_count, 0)
  const totalSize = volumes.reduce((a, v) => a + v.total_size, 0)

  if (loading) {
    return (
      <div className="flex items-center justify-center py-16">
        <div className="w-6 h-6 border-2 border-accent border-t-transparent rounded-full animate-spin" />
      </div>
    )
  }

  return (
    <div className="space-y-6">
      {/* Message toast */}
      {message && (
        <motion.div
          initial={{ opacity: 0, y: -10 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0 }}
          className={`flex items-center gap-2 px-4 py-3 rounded-xl text-sm ${
            message.type === 'success'
              ? 'bg-cyber-teal/15 text-cyber-teal border border-cyber-teal/20'
              : 'bg-cyber-red/15 text-cyber-red border border-cyber-red/20'
          }`}
        >
          {message.type === 'success' ? <Check className="w-4 h-4" /> : <AlertTriangle className="w-4 h-4" />}
          {message.text}
        </motion.div>
      )}

      {lastRescanMessage && (
        <div className={`flex items-center gap-2 px-4 py-3 rounded-xl text-sm border ${
          lockRescan
            ? 'bg-cyber-amber/10 text-cyber-amber border-cyber-amber/20'
            : 'bg-surface-800/50 text-surface-300 border-surface-700/30'
        }`}>
          <RefreshCw className={`w-4 h-4 ${lockRescan ? 'animate-spin' : ''}`} />
          <span>{lastRescanMessage.message}</span>
        </div>
      )}

      {/* Header with rescan all */}
      <div className="flex items-center justify-between">
        <h3 className="text-lg font-semibold text-surface-100">Storage</h3>
        <button
          onClick={handleRescanAll}
          disabled={rescanningAll || lockRescan}
          className="btn-primary text-sm flex items-center gap-2"
        >
          <RefreshCw className={`w-4 h-4 ${(rescanningAll || lockRescan) ? 'animate-spin' : ''}`} />
          {lockRescan ? 'Rescan running...' : rescanningAll ? 'Rescanning...' : 'Rescan all folders'}
        </button>
      </div>

      {/* Volumes table */}
      {volumes.length > 0 ? (
        <div className="rounded-xl overflow-hidden border border-surface-700/30">
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="bg-surface-800/50">
                  <th className="text-left px-4 py-3 text-xs text-surface-500 uppercase tracking-wider font-medium">Path</th>
                  <th className="text-center px-3 py-3 text-xs text-surface-500 uppercase tracking-wider font-medium w-16">Type</th>
                  <th className="text-center px-3 py-3 text-xs text-surface-500 uppercase tracking-wider font-medium w-16">Avail</th>
                  <th className="text-right px-3 py-3 text-xs text-surface-500 uppercase tracking-wider font-medium w-20">Files</th>
                  <th className="text-right px-3 py-3 text-xs text-surface-500 uppercase tracking-wider font-medium w-28">Unmatched</th>
                  <th className="text-right px-3 py-3 text-xs text-surface-500 uppercase tracking-wider font-medium w-24">Size</th>
                  <th className="text-right px-3 py-3 text-xs text-surface-500 uppercase tracking-wider font-medium w-28">Last scan</th>
                  <th className="px-3 py-3 w-24"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-surface-700/30">
                {volumes.map((vol) => (
                  <tr key={vol.id} className="hover:bg-surface-700/20 transition-colors">
                    <td className="px-4 py-3">
                      <span className="text-sm text-surface-200 font-mono">{vol.path}</span>
                    </td>
                    <td className="px-3 py-3 text-center">
                      {vol.type === 'local'
                        ? <FolderOpen className="w-4 h-4 text-cyber-amber mx-auto" />
                        : <Cloud className="w-4 h-4 text-cyber-blue mx-auto" />
                      }
                    </td>
                    <td className="px-3 py-3 text-center">
                      {vol.is_available && <Check className="w-4 h-4 text-cyber-teal mx-auto" />}
                    </td>
                    <td className="px-3 py-3 text-right text-sm text-surface-300">{vol.file_count}</td>
                    <td className="px-3 py-3 text-right text-sm text-surface-300">{vol.unmatched_count}</td>
                    <td className="px-3 py-3 text-right text-sm text-surface-300">{formatBytes(vol.total_size)}</td>
                    <td className="px-3 py-3 text-right text-xs text-surface-500">
                      {vol.last_scan && vol.last_scan !== '0001-01-01T00:00:00Z'
                        ? `${formatDistanceToNow(parseISO(vol.last_scan))} ago`
                        : 'never'
                      }
                    </td>
                    <td className="px-3 py-3">
                      <div className="flex items-center justify-end gap-1">
                        <button
                          onClick={() => handleRescan(vol.id)}
                          disabled={rescanning === vol.id || lockRescan}
                          className="p-1.5 rounded-lg hover:bg-surface-700/50 text-surface-400 hover:text-surface-200 transition-colors"
                          title="Rescan folder"
                        >
                          <RefreshCw className={`w-3.5 h-3.5 ${(rescanning === vol.id || lockRescan) ? 'animate-spin' : ''}`} />
                        </button>
                        {confirmRemove === vol.id ? (
                          <div className="flex items-center gap-1">
                            <button
                              onClick={() => handleRemove(vol.id)}
                              className="p-1.5 rounded-lg bg-cyber-red/15 text-cyber-red hover:bg-cyber-red/25 transition-colors"
                              title="Confirm remove"
                            >
                              <Check className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => setConfirmRemove(null)}
                              className="p-1.5 rounded-lg hover:bg-surface-700/50 text-surface-400 hover:text-surface-200 transition-colors"
                              title="Cancel"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ) : (
                          <button
                            onClick={() => setConfirmRemove(vol.id)}
                            className="p-1.5 rounded-lg hover:bg-cyber-red/10 text-surface-400 hover:text-cyber-red transition-colors"
                            title="Remove folder"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="bg-surface-800/30 border-t border-surface-700/30">
                  <td className="px-4 py-2.5 text-xs text-surface-500 font-medium">
                    {volumes.length} folder{volumes.length !== 1 ? 's' : ''}
                  </td>
                  <td></td>
                  <td></td>
                  <td className="px-3 py-2.5 text-right text-xs text-surface-400 font-medium">{totalFiles}</td>
                  <td className="px-3 py-2.5 text-right text-xs text-surface-400 font-medium">{totalUnmatched}</td>
                  <td className="px-3 py-2.5 text-right text-xs text-surface-400 font-medium">{formatBytes(totalSize)}</td>
                  <td></td>
                  <td></td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      ) : (
        <div className="p-8 rounded-xl border border-dashed border-surface-600 text-center">
          <FolderOpen className="w-10 h-10 text-surface-500 mx-auto mb-3" />
          <p className="text-surface-300 font-medium">No folders added yet</p>
          <p className="text-sm text-surface-500 mt-1">Add folders with VR videos below</p>
        </div>
      )}

      {/* Add folder / cloud storage */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Add local folder */}
        <div className="space-y-3">
          <h4 className="text-sm font-semibold text-surface-200 flex items-center gap-2">
            <FolderPlus className="w-4 h-4 text-cyber-amber" />
            Add local folder
          </h4>
          <div>
            <label className="text-xs text-surface-500 mb-1 block">Path to folder with content</label>
            <div className="flex gap-2">
              <input
                type="text"
                value={newPath}
                onChange={(e) => setNewPath(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') handleAddFolder() }}
                placeholder="/path/to/videos"
                className="input-dark flex-1 text-sm font-mono"
              />
              <button
                onClick={handleAddFolder}
                disabled={!newPath.trim() || addingFolder}
                className="btn-primary text-sm whitespace-nowrap disabled:opacity-40 disabled:cursor-not-allowed"
              >
                {addingFolder ? 'Adding...' : 'Add folder'}
              </button>
            </div>
          </div>
        </div>

        {/* Add cloud storage */}
        <div className="space-y-3">
          <h4 className="text-sm font-semibold text-surface-200 flex items-center gap-2">
            <Cloud className="w-4 h-4 text-cyber-blue" />
            Add cloud storage
          </h4>
          <div>
            <label className="text-xs text-surface-500 mb-1 block">Service and API token</label>
            <div className="flex gap-2">
              <select
                value={cloudService}
                onChange={(e) => setCloudService(e.target.value)}
                className="input-dark text-sm w-28"
              >
                <option value="putio">Put.io</option>
              </select>
              <input
                type="text"
                value={cloudToken}
                onChange={(e) => setCloudToken(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') handleAddCloud() }}
                placeholder="API token"
                className="input-dark flex-1 text-sm font-mono"
              />
              <button
                onClick={handleAddCloud}
                disabled={!cloudToken.trim() || addingCloud}
                className="btn-primary text-sm whitespace-nowrap disabled:opacity-40 disabled:cursor-not-allowed"
              >
                {addingCloud ? 'Adding...' : 'Add service'}
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Options section */}
      <div className="border-t border-surface-700/30 pt-6 space-y-5">
        <h4 className="text-sm font-semibold text-surface-200">Options</h4>

        {/* Match OHash toggle */}
        <div className="flex items-center justify-between">
          <div>
            <div className="text-sm text-surface-200">Match StashDB Hashes</div>
            <div className="text-xs text-surface-500 mt-0.5">Use OsHash to match files with StashDB</div>
          </div>
          <button
            onClick={() => {
              const next = !matchOhash
              setMatchOhash(next)
              saveStorageOptions({ match_ohash: next, video_ext: videoExt })
            }}
            className={`relative w-11 h-6 rounded-full transition-colors ${
              matchOhash ? 'bg-accent' : 'bg-surface-600'
            }`}
          >
            <div className={`absolute top-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform ${
              matchOhash ? 'translate-x-[22px]' : 'translate-x-0.5'
            }`} />
          </button>
        </div>

        {/* Video extensions */}
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <div className="text-sm text-surface-200">Video file extensions</div>
              <div className="text-xs text-surface-500 mt-0.5">File types to scan for in your library folders</div>
            </div>
            <button
              onClick={handleResetExt}
              className="btn-ghost text-xs text-cyber-amber hover:bg-cyber-amber/10"
            >
              Reset to defaults
            </button>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {videoExt.map((ext) => (
              <span
                key={ext}
                className="badge bg-surface-700/50 text-surface-300 pr-1"
              >
                {ext}
                <button
                  onClick={() => handleRemoveExt(ext)}
                  className="ml-1 p-0.5 rounded hover:bg-surface-600 text-surface-500 hover:text-surface-200 transition-colors"
                >
                  <X className="w-3 h-3" />
                </button>
              </span>
            ))}
          </div>

          <div className="flex gap-2 items-start">
            <div className="flex-1">
              <input
                type="text"
                value={newExt}
                onChange={(e) => { setNewExt(e.target.value); setExtError('') }}
                onKeyDown={(e) => { if (e.key === 'Enter') handleAddExt() }}
                placeholder="e.g. .mp4"
                className="input-dark text-sm w-full font-mono"
              />
              {extError && (
                <p className="text-xs text-cyber-red mt-1">{extError}</p>
              )}
            </div>
            <button
              onClick={handleAddExt}
              disabled={!newExt.trim()}
              className="btn-ghost text-sm disabled:opacity-40 disabled:cursor-not-allowed"
            >
              Add
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

function ToggleButton({
  checked,
  disabled,
  onClick,
  title,
}: {
  checked: boolean
  disabled?: boolean
  onClick: () => void
  title: string
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={title}
      role="switch"
      aria-checked={checked}
      aria-label={title}
      className={`relative inline-flex h-6 w-11 flex-none items-center rounded-full border transition-all duration-200
        focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 focus-visible:ring-offset-2 focus-visible:ring-offset-surface-800
        disabled:cursor-wait disabled:opacity-50 ${
        checked
          ? 'border-accent bg-accent shadow-md shadow-accent/30'
          : 'border-surface-500 bg-surface-700 hover:border-surface-400'
      }`}
    >
      <span className={`absolute left-0.5 flex h-5 w-5 items-center justify-center rounded-full bg-white shadow-sm transition-transform duration-200 ${
        checked ? 'translate-x-5 text-accent' : 'translate-x-0 text-surface-500'
      }`}>
        {checked && <Check className="h-3.5 w-3.5 stroke-[3]" />}
      </span>
    </button>
  )
}

function MediaGenerationTab() {
  const previewTestFn = useAppStore((s) => s.previewTestFn)
  const clearPreviewTestFn = useAppStore((s) => s.clearPreviewTestFn)
  const bumpSceneListRevision = useAppStore((s) => s.bumpSceneListRevision)
  const [loading, setLoading] = useState(true)
  const [savingPreview, setSavingPreview] = useState(false)
  const [testingPreview, setTestingPreview] = useState(false)
  const [generatingPreviews, setGeneratingPreviews] = useState(false)
  const [previewOptions, setPreviewOptions] = useState<PreviewOptions>({
    startTime: 5,
    snippetLength: 0.2,
    snippetAmount: 2,
    resolution: 300,
    extraSnippet: false,
  })
  const [sceneQuery, setSceneQuery] = useState('')
  const [sceneResults, setSceneResults] = useState<Scene[]>([])
  const [selectedScene, setSelectedScene] = useState<Scene | null>(null)
  const [selectedFileId, setSelectedFileId] = useState(0)
  const [sceneSearchLoading, setSceneSearchLoading] = useState(false)
  const [thumbnailLoading, setThumbnailLoading] = useState(false)
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null)

  const showMessage = (type: 'success' | 'error', text: string) => {
    setMessage({ type, text })
    setTimeout(() => setMessage(null), 4000)
  }

  useEffect(() => {
    setLoading(true)
    fetch('/api/options/state')
      .then((res) => res.json())
      .then((data) => {
        const preview = data.config?.library?.preview
        if (preview) {
          setPreviewOptions({
            startTime: Number(preview.startTime ?? 5),
            snippetLength: Number(preview.snippetLength ?? 0.2),
            snippetAmount: Number(preview.snippetAmount ?? 2),
            resolution: Number(preview.resolution ?? 300),
            extraSnippet: Boolean(preview.extraSnippet),
          })
        }
      })
      .catch(() => showMessage('error', 'Failed to load preview settings'))
      .finally(() => setLoading(false))
  }, [])

  const updatePreview = (patch: Partial<PreviewOptions>) => {
    setPreviewOptions((current) => ({ ...current, ...patch }))
  }

  const handleSavePreview = async () => {
    setSavingPreview(true)
    try {
      await savePreviewOptions(previewOptions)
      showMessage('success', 'Preview settings saved')
    } catch {
      showMessage('error', 'Failed to save preview settings')
    } finally {
      setSavingPreview(false)
    }
  }

  const handleTestPreview = async () => {
    clearPreviewTestFn()
    setTestingPreview(true)
    try {
      await testPreviewOptions(previewOptions)
      showMessage('success', 'Test preview started')
    } catch {
      showMessage('error', 'Failed to start test preview')
      setTestingPreview(false)
    }
  }

  useEffect(() => {
    if (previewTestFn) setTestingPreview(false)
  }, [previewTestFn])

  const handleStartPreviews = async () => {
    setGeneratingPreviews(true)
    try {
      await startPreviewGeneration()
      showMessage('success', 'Preview generation started')
    } catch {
      showMessage('error', 'Failed to start preview generation')
    } finally {
      setTimeout(() => setGeneratingPreviews(false), 1500)
    }
  }

  const handleSceneSearch = async () => {
    const query = sceneQuery.trim()
    if (!query) return
    setSceneSearchLoading(true)
    try {
      const result = await searchScenes(query)
      setSceneResults(result.scenes || [])
      if ((result.scenes || []).length === 0) showMessage('error', 'No scenes matched that search')
    } catch {
      showMessage('error', 'Scene search failed')
      setSceneResults([])
    } finally {
      setSceneSearchLoading(false)
    }
  }

  const handleSelectScene = async (scene: Scene) => {
    setSceneSearchLoading(true)
    setSelectedFileId(0)
    try {
      const detail = await getScene(scene.id)
      setSelectedScene(detail)
      setSelectedFileId((detail.file || []).find((file) => file.type === 'video')?.id || 0)
    } catch {
      showMessage('error', 'Failed to load scene files')
    } finally {
      setSceneSearchLoading(false)
    }
  }

  const handleGenerateThumbnail = async () => {
    if (!selectedScene || !selectedFileId) return
    setThumbnailLoading(true)
    try {
      const updated = await generateSceneThumbnail(selectedScene.id, selectedFileId)
      setSelectedScene(updated)
      bumpSceneListRevision()
      showMessage('success', 'Thumbnail generated')
    } catch {
      showMessage('error', 'Failed to generate thumbnail')
    } finally {
      setThumbnailLoading(false)
    }
  }

  const videoFiles: SceneFile[] = (selectedScene?.file || []).filter((file) => file.type === 'video')

  if (loading) {
    return (
      <div className="flex items-center justify-center py-16">
        <div className="w-6 h-6 border-2 border-accent border-t-transparent rounded-full animate-spin" />
      </div>
    )
  }

  return (
    <div className="space-y-6">
      {message && (
        <motion.div
          initial={{ opacity: 0, y: -10 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0 }}
          className={`flex items-center gap-2 px-4 py-3 rounded-xl text-sm ${
            message.type === 'success'
              ? 'bg-cyber-teal/15 text-cyber-teal border border-cyber-teal/20'
              : 'bg-cyber-red/15 text-cyber-red border border-cyber-red/20'
          }`}
        >
          {message.type === 'success' ? <Check className="w-4 h-4" /> : <AlertTriangle className="w-4 h-4" />}
          {message.text}
        </motion.div>
      )}

      <div>
        <h3 className="text-lg font-semibold text-surface-100">Media generation</h3>
        <p className="text-sm text-surface-400 mt-1">
          Configure local video previews and generate scene thumbnails from matched video files.
        </p>
      </div>

      <section className="space-y-4">
        <div className="flex items-center gap-2">
          <Film className="w-4 h-4 text-cyber-blue" />
          <h4 className="text-sm font-semibold text-surface-200">Preview videos</h4>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <RangeField label="Start time" value={previewOptions.startTime} min={5} max={60} step={5} suffix="sec" onChange={(startTime) => updatePreview({ startTime })} />
          <RangeField label="Snippet length" value={previewOptions.snippetLength} min={0.2} max={5} step={0.2} suffix="sec" onChange={(snippetLength) => updatePreview({ snippetLength })} />
          <RangeField label="Number of snippets" value={previewOptions.snippetAmount} min={2} max={40} step={1} onChange={(snippetAmount) => updatePreview({ snippetAmount })} />
          <RangeField label="Preview resolution" value={previewOptions.resolution} min={300} max={800} step={20} suffix="px" onChange={(resolution) => updatePreview({ resolution })} />
        </div>

        <label className="flex items-center gap-2 text-sm text-surface-300">
          <input
            type="checkbox"
            checked={previewOptions.extraSnippet}
            onChange={(e) => updatePreview({ extraSnippet: e.target.checked })}
          />
          Grab extra snippet from the end of video
        </label>

        <div className="flex flex-wrap gap-2">
          <button onClick={handleSavePreview} disabled={savingPreview} className="btn-primary text-sm disabled:opacity-60">
            {savingPreview ? 'Saving...' : 'Save settings'}
          </button>
          <button onClick={handleTestPreview} disabled={testingPreview} className="btn-ghost text-sm flex items-center gap-2 disabled:opacity-60">
            {testingPreview && <Loader2 className="w-4 h-4 animate-spin" />}
            {testingPreview ? 'Rendering test...' : 'Test settings'}
          </button>
          <button onClick={handleStartPreviews} disabled={generatingPreviews} className="btn-ghost text-sm flex items-center gap-2 disabled:opacity-60">
            {generatingPreviews ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4" />}
            Start generating previews
          </button>
        </div>

        {previewTestFn && (
          <video
            src={`/api/dms/preview/${previewTestFn}`}
            className="w-full rounded-xl border border-surface-700/40 bg-black"
            autoPlay
            loop
            muted
            controls
          />
        )}
      </section>

      <section className="border-t border-surface-700/30 pt-6 space-y-4">
        <div className="flex items-center gap-2">
          <ImageIcon className="w-4 h-4 text-cyber-amber" />
          <h4 className="text-sm font-semibold text-surface-200">Scene thumbnails</h4>
        </div>

        <div className="flex gap-2">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-surface-500" />
            <input
              value={sceneQuery}
              onChange={(e) => setSceneQuery(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') void handleSceneSearch() }}
              className="input-dark pl-9 text-sm"
              placeholder="Search scene title, site, URL, or filename"
            />
          </div>
          <button onClick={() => void handleSceneSearch()} disabled={!sceneQuery.trim() || sceneSearchLoading} className="btn-ghost text-sm disabled:opacity-60">
            {sceneSearchLoading ? 'Searching...' : 'Search'}
          </button>
        </div>

        {sceneResults.length > 0 && (
          <div className="rounded-xl overflow-hidden border border-surface-700/30">
            <div className="max-h-64 overflow-y-auto divide-y divide-surface-700/30">
              {sceneResults.map((scene) => (
                <button
                  key={scene.id}
                  type="button"
                  onClick={() => void handleSelectScene(scene)}
                  className={`w-full p-3 text-left flex items-center gap-3 hover:bg-surface-700/30 transition-colors ${
                    selectedScene?.id === scene.id ? 'bg-accent/10' : ''
                  }`}
                >
                  <img
                    src={scene.cover_url || '/ui/images/blank.png'}
                    alt=""
                    className="w-16 h-10 rounded object-cover bg-surface-900"
                    onError={(e) => { (e.target as HTMLImageElement).src = '/ui/images/blank.png' }}
                  />
                  <div className="min-w-0">
                    <div className="text-sm text-surface-100 truncate">{scene.title}</div>
                    <div className="text-xs text-surface-500 truncate">{scene.site || scene.studio || scene.scene_id}</div>
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}

        {selectedScene && (
          <div className="p-4 rounded-xl bg-surface-800/50 border border-surface-700/30 space-y-3">
            <div className="flex items-start gap-3">
              <img
                src={selectedScene.cover_url || '/ui/images/blank.png'}
                alt=""
                className="w-28 h-16 rounded-lg object-cover bg-surface-900"
                onError={(e) => { (e.target as HTMLImageElement).src = '/ui/images/blank.png' }}
              />
              <div className="min-w-0">
                <div className="text-sm font-medium text-surface-100 truncate">{selectedScene.title}</div>
                <div className="text-xs text-surface-500 font-mono truncate">{selectedScene.scene_id}</div>
              </div>
            </div>

            {videoFiles.length > 0 ? (
              <div className="flex flex-col sm:flex-row gap-2">
                <select
                  value={selectedFileId}
                  onChange={(e) => setSelectedFileId(Number(e.target.value))}
                  className="input-dark text-sm flex-1 font-mono"
                >
                  {videoFiles.map((file) => (
                    <option key={file.id} value={file.id}>{file.filename}</option>
                  ))}
                </select>
                <button
                  onClick={() => void handleGenerateThumbnail()}
                  disabled={!selectedFileId || thumbnailLoading}
                  className="btn-primary text-sm disabled:opacity-60"
                >
                  {thumbnailLoading ? 'Generating...' : 'Generate thumbnail'}
                </button>
              </div>
            ) : (
              <div className="text-sm text-cyber-amber">This scene has no matched video files.</div>
            )}
          </div>
        )}
      </section>
    </div>
  )
}

function RangeField({
  label,
  value,
  min,
  max,
  step,
  suffix = '',
  onChange,
}: {
  label: string
  value: number
  min: number
  max: number
  step: number
  suffix?: string
  onChange: (value: number) => void
}) {
  return (
    <label className="block">
      <div className="flex justify-between gap-3 mb-1">
        <span className="text-xs text-surface-500 uppercase tracking-wider font-medium">{label}</span>
        <span className="text-xs text-surface-300 font-mono">{value}{suffix}</span>
      </div>
      <input
        type="range"
        value={value}
        min={min}
        max={max}
        step={step}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full accent-cyber-blue"
      />
    </label>
  )
}

function SitesTab() {
  const lockScrape = useAppStore((s) => s.lockScrape)
  const lastScrapeMessage = useAppStore((s) => s.lastScrapeMessage)
  const runningScrapers = useAppStore((s) => s.runningScrapers)
  const [sites, setSites] = useState<Site[]>([])
  const [loading, setLoading] = useState(true)
  const [showAll, setShowAll] = useState(false)
  const [search, setSearch] = useState('')
  const [busySite, setBusySite] = useState('')
  const [expandedSingle, setExpandedSingle] = useState('')
  const [singleUrl, setSingleUrl] = useState('')
  const [confirmDelete, setConfirmDelete] = useState('')
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null)

  const loadSites = useCallback(async () => {
    setLoading(true)
    try {
      setSites(await getSites())
    } catch {
      setSites([])
    }
    setLoading(false)
  }, [])

  useEffect(() => {
    loadSites()
  }, [loadSites])

  const showMessage = (type: 'success' | 'error', text: string) => {
    setMessage({ type, text })
    setTimeout(() => setMessage(null), 4000)
  }

  const updateSites = async (id: string, action: (siteId: string) => Promise<Site[]>, success: string) => {
    setBusySite(id)
    try {
      setSites(await action(id))
      showMessage('success', success)
    } catch {
      showMessage('error', 'Site update failed')
    } finally {
      setBusySite('')
    }
  }

  const startScrape = async (siteId = '_enabled', label = 'selected scrapers') => {
    setBusySite(siteId)
    try {
      await runScrape(siteId)
      showMessage('success', `Started ${label}`)
    } catch {
      showMessage('error', 'Failed to start scraper')
    } finally {
      setTimeout(() => setBusySite(''), 1200)
    }
  }

  const startSingleScrape = async (site: Site) => {
    const url = singleUrl.trim()
    if (!url) return
    setBusySite(site.id)
    try {
      await singleScrape(site.id, url)
      showMessage('success', `Scraped single scene for ${site.name}`)
      setExpandedSingle('')
      setSingleUrl('')
      await loadSites()
    } catch {
      showMessage('error', 'Single scene scrape failed')
    } finally {
      setBusySite('')
    }
  }

  const handleForceUpdate = async (site: Site) => {
    setBusySite(site.id)
    try {
      await forceSiteUpdate(site.id)
      showMessage('success', `${site.name} will be fully updated on next scrape`)
      await loadSites()
    } catch {
      showMessage('error', 'Failed to mark site for update')
    } finally {
      setBusySite('')
    }
  }

  const handleDeleteScenes = async (site: Site) => {
    setBusySite(site.id)
    try {
      await deleteSiteScenes(site.id)
      showMessage('success', `Deleted scraped scenes for ${site.name}`)
      setConfirmDelete('')
      await loadSites()
    } catch {
      showMessage('error', 'Failed to delete scraped scenes')
    } finally {
      setBusySite('')
    }
  }

  const handleScrapeActors = async (site: Site) => {
    setBusySite(site.id)
    try {
      await scrapeActorsBySite(site.id)
      showMessage('success', `Started actor scrape for ${site.name}`)
    } catch {
      showMessage('error', 'Failed to start actor scrape')
    } finally {
      setTimeout(() => setBusySite(''), 1200)
    }
  }

  const filteredSites = sites.filter((site) => {
    if (!showAll && !site.is_enabled) return false
    const q = search.trim().toLowerCase()
    if (!q) return true
    return site.name.toLowerCase().includes(q) || site.id.toLowerCase().includes(q)
  })

  return (
    <div className="space-y-6">
      {message && (
        <motion.div
          initial={{ opacity: 0, y: -10 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0 }}
          className={`flex items-center gap-2 px-4 py-3 rounded-xl text-sm ${
            message.type === 'success'
              ? 'bg-cyber-teal/15 text-cyber-teal border border-cyber-teal/20'
              : 'bg-cyber-red/15 text-cyber-red border border-cyber-red/20'
          }`}
        >
          {message.type === 'success' ? <Check className="w-4 h-4" /> : <AlertTriangle className="w-4 h-4" />}
          {message.text}
        </motion.div>
      )}

      <div className="flex flex-col gap-4 xl:flex-row xl:items-start xl:justify-between">
        <div>
          <h3 className="text-lg font-semibold text-surface-100">Sites</h3>
          <p className="text-sm text-surface-400 mt-1">
            Enable site scrapers, run metadata scrapes, and manage scraped scene data.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => void startScrape('_enabled', 'selected scrapers')}
            disabled={lockScrape}
            className="btn-primary text-sm flex items-center gap-2 disabled:opacity-60"
          >
            <RefreshCw className={`w-4 h-4 ${lockScrape ? 'animate-spin' : ''}`} />
            Run selected
          </button>
          <button
            onClick={() => void startScrape('_all', 'all scrapers')}
            disabled={lockScrape}
            className="btn-ghost text-sm flex items-center gap-2 disabled:opacity-60"
          >
            <Globe className="w-4 h-4" />
            Run all
          </button>
        </div>
      </div>

      {lastScrapeMessage && (
        <div className={`flex items-center gap-2 px-4 py-3 rounded-xl text-sm border ${
          lockScrape
            ? 'bg-cyber-teal/10 text-cyber-teal border-cyber-teal/20'
            : 'bg-surface-800/50 text-surface-300 border-surface-700/30'
        }`}>
          <RefreshCw className={`w-4 h-4 ${lockScrape ? 'animate-spin' : ''}`} />
          <span>{lastScrapeMessage.message}</span>
          {runningScrapers.length > 0 && (
            <span className="ml-auto text-xs text-surface-500">
              {runningScrapers.length} running
            </span>
          )}
        </div>
      )}

      <div className="flex flex-col sm:flex-row sm:items-center gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-surface-500" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search sites..."
            className="input-dark w-full pl-9 text-sm"
          />
        </div>
        <button
          onClick={() => setShowAll(!showAll)}
          className="btn-ghost text-sm whitespace-nowrap"
        >
          {showAll ? 'Show enabled only' : 'Show all scrapers'}
        </button>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-16">
          <div className="w-6 h-6 border-2 border-accent border-t-transparent rounded-full animate-spin" />
        </div>
      ) : (
        <div className="rounded-xl overflow-hidden border border-surface-700/30">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[980px]">
              <thead>
                <tr className="bg-surface-800/50">
                  <th className="text-left px-4 py-3 text-xs text-surface-500 uppercase tracking-wider font-medium">Site</th>
                  <th className="text-center px-3 py-3 text-xs text-surface-500 uppercase tracking-wider font-medium">Enabled</th>
                  <th className="text-right px-3 py-3 text-xs text-surface-500 uppercase tracking-wider font-medium">Scenes</th>
                  <th className="text-center px-3 py-3 text-xs text-surface-500 uppercase tracking-wider font-medium">Limit</th>
                  <th className="text-center px-3 py-3 text-xs text-surface-500 uppercase tracking-wider font-medium">Subscribed</th>
                  <th className="text-center px-3 py-3 text-xs text-surface-500 uppercase tracking-wider font-medium">Stash</th>
                  <th className="text-right px-3 py-3 text-xs text-surface-500 uppercase tracking-wider font-medium">Last scrape</th>
                  <th className="px-4 py-3 text-xs text-surface-500 uppercase tracking-wider font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-surface-700/30">
                {filteredSites.map((site) => {
                  const busy = busySite === site.id
                  const hasLastUpdate = site.last_update && site.last_update !== '0001-01-01T00:00:00Z'
                  return (
                    <tr key={site.id} className="align-top hover:bg-surface-700/20 transition-colors">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3">
                          <img
                            src={site.avatar_url || '/ui/images/blank.png'}
                            alt=""
                            className="w-8 h-8 rounded-lg object-cover bg-surface-800"
                            onError={(e) => { (e.target as HTMLImageElement).src = '/ui/images/blank.png' }}
                          />
                          <div>
                            <div className="text-sm font-medium text-surface-100">{site.name}</div>
                            <div className="flex items-center gap-2 text-[11px] text-surface-500">
                              <span className="font-mono">{site.id}</span>
                              {!site.has_scraper && <span className="text-cyber-red">missing scraper</span>}
                            </div>
                          </div>
                        </div>
                        {expandedSingle === site.id && (
                          <div className="mt-3 flex gap-2">
                            <input
                              value={singleUrl}
                              onChange={(e) => setSingleUrl(e.target.value)}
                              onKeyDown={(e) => { if (e.key === 'Enter') void startSingleScrape(site) }}
                              placeholder={`Scene URL for ${site.name}`}
                              className="input-dark flex-1 text-xs font-mono"
                            />
                            <button
                              onClick={() => void startSingleScrape(site)}
                              disabled={!singleUrl.trim() || busy}
                              className="btn-primary text-xs disabled:opacity-60"
                            >
                              Scrape
                            </button>
                            <button
                              onClick={() => { setExpandedSingle(''); setSingleUrl('') }}
                              className="btn-ghost text-xs"
                            >
                              Cancel
                            </button>
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-3 text-center">
                        <ToggleButton
                          checked={site.is_enabled}
                          disabled={busy}
                          title="Toggle scraper"
                          onClick={() => void updateSites(site.id, toggleSite, `${site.name} updated`)}
                        />
                      </td>
                      <td className="px-3 py-3 text-right text-sm text-surface-300">{site.scene_count.toLocaleString()}</td>
                      <td className="px-3 py-3 text-center">
                        <ToggleButton
                          checked={site.limit_scraping}
                          disabled={busy}
                          title="Toggle limit scraping"
                          onClick={() => void updateSites(site.id, toggleSiteLimitScraping, `${site.name} scraping limit updated`)}
                        />
                      </td>
                      <td className="px-3 py-3 text-center">
                        {!site.master_site_id && (
                          <ToggleButton
                            checked={site.subscribed}
                            disabled={busy}
                            title="Toggle subscribed"
                            onClick={() => void updateSites(site.id, toggleSiteSubscribed, `${site.name} subscription updated`)}
                          />
                        )}
                      </td>
                      <td className="px-3 py-3 text-center">
                        {!site.master_site_id && (
                          <ToggleButton
                            checked={site.scrape_stash}
                            disabled={busy}
                            title="Toggle Stash scraping"
                            onClick={() => void updateSites(site.id, toggleSiteScrapeStash, `${site.name} Stash scraping updated`)}
                          />
                        )}
                      </td>
                      <td className="px-3 py-3 text-right text-xs text-surface-500">
                        {hasLastUpdate ? `${formatDistanceToNow(parseISO(site.last_update))} ago` : 'never'}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap justify-end gap-1.5">
                          <button
                            onClick={() => void startScrape(site.id, site.name)}
                            disabled={!site.has_scraper || lockScrape || busy}
                            className="btn-ghost text-xs flex items-center gap-1.5 disabled:opacity-50"
                          >
                            {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
                            Run
                          </button>
                          <button
                            onClick={() => {
                              setExpandedSingle(expandedSingle === site.id ? '' : site.id)
                              setSingleUrl('')
                            }}
                            disabled={!site.has_scraper || busy}
                            className="btn-ghost text-xs disabled:opacity-50"
                          >
                            Single
                          </button>
                          <button
                            onClick={() => void handleForceUpdate(site)}
                            disabled={!site.has_scraper || busy}
                            className="btn-ghost text-xs disabled:opacity-50"
                          >
                            Force update
                          </button>
                          {!site.master_site_id && (
                            <button
                              onClick={() => void handleScrapeActors(site)}
                              disabled={busy}
                              className="btn-ghost text-xs flex items-center gap-1.5 disabled:opacity-50"
                            >
                              <Users className="w-3.5 h-3.5" />
                              Actors
                            </button>
                          )}
                          {confirmDelete === site.id ? (
                            <>
                              <button
                                onClick={() => void handleDeleteScenes(site)}
                                disabled={busy}
                                className="btn-ghost text-xs text-cyber-red hover:bg-cyber-red/10 disabled:opacity-50"
                              >
                                Confirm
                              </button>
                              <button onClick={() => setConfirmDelete('')} className="btn-ghost text-xs">
                                Cancel
                              </button>
                            </>
                          ) : (
                            <button
                              onClick={() => setConfirmDelete(site.id)}
                              disabled={busy || site.scene_count === 0}
                              className="btn-ghost text-xs text-cyber-red hover:bg-cyber-red/10 disabled:opacity-50"
                            >
                              Delete scenes
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          {filteredSites.length === 0 && (
            <div className="p-8 text-center text-sm text-surface-500">
              No sites match the current filters.
            </div>
          )}
        </div>
      )}
    </div>
  )
}

function CacheTab() {
  const [loading, setLoading] = useState(true)
  const [cacheSize, setCacheSize] = useState({ images: 0, previews: 0, searchIndex: 0 })
  const [indexSceneCount, setIndexSceneCount] = useState(0)
  const [indexInProgress, setIndexInProgress] = useState(false)
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null)

  const showMessage = (type: 'success' | 'error', text: string) => {
    setMessage({ type, text })
    setTimeout(() => setMessage(null), 4000)
  }

  const loadState = useCallback(async () => {
    setLoading(true)
    try {
      const [stateRes, searchRes] = await Promise.all([
        fetch('/api/options/state'),
        fetch('/api/options/state/search'),
      ])
      const state = await stateRes.json()
      const search = await searchRes.json()
      setCacheSize(state.currentState?.cacheSize || { images: 0, previews: 0, searchIndex: 0 })
      setIndexSceneCount(search.documentCount || 0)
      setIndexInProgress(Boolean(search.inProgress))
    } catch {}
    setLoading(false)
  }, [])

  useEffect(() => {
    loadState()
  }, [loadState])

  const resetCache = async (kind: 'images' | 'previews' | 'searchIndex', label: string) => {
    try {
      await fetch(`/api/options/cache/reset/${kind}`, { method: 'DELETE' })
      showMessage('success', `${label} cache cleared`)
      await loadState()
    } catch {
      showMessage('error', `Failed to clear ${label.toLowerCase()} cache`)
    }
  }

  const rebuildIndex = async () => {
    try {
      await fetch('/api/task/index')
      setIndexInProgress(true)
      showMessage('success', 'Search index rebuild started')
    } catch {
      showMessage('error', 'Failed to start search index rebuild')
    }
  }

  const refreshScenes = async () => {
    try {
      await fetch('/api/task/scene-refresh')
      showMessage('success', 'Scene refresh started')
    } catch {
      showMessage('error', 'Failed to start scene refresh')
    }
  }

  return (
    <div className="space-y-6">
      {message && (
        <motion.div
          initial={{ opacity: 0, y: -10 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0 }}
          className={`flex items-center gap-2 px-4 py-3 rounded-xl text-sm ${
            message.type === 'success'
              ? 'bg-cyber-teal/15 text-cyber-teal border border-cyber-teal/20'
              : 'bg-cyber-red/15 text-cyber-red border border-cyber-red/20'
          }`}
        >
          {message.type === 'success' ? <Check className="w-4 h-4" /> : <AlertTriangle className="w-4 h-4" />}
          {message.text}
        </motion.div>
      )}

      <div>
        <h3 className="text-lg font-semibold text-surface-100">Cache management</h3>
        <p className="text-sm text-surface-400 mt-1">
          Reset cached assets and rebuild the search index when cache state gets stale.
        </p>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-16">
          <div className="w-6 h-6 border-2 border-accent border-t-transparent rounded-full animate-spin" />
        </div>
      ) : (
        <div className="space-y-3">
          <div className="flex items-center justify-between p-4 rounded-xl bg-surface-800/50 border border-surface-700/30">
            <div>
              <div className="text-sm font-medium text-surface-200">Image cache</div>
              <div className="text-xs text-surface-500">Cached remote scene and actor artwork</div>
            </div>
            <div className="flex items-center gap-4">
              <span className="text-xs text-surface-400 font-mono">{formatBytes(cacheSize.images)}</span>
              <button
                onClick={() => resetCache('images', 'Image')}
                className="btn-ghost text-xs text-cyber-red hover:bg-cyber-red/10"
              >
                Reset
              </button>
            </div>
          </div>

          <div className="flex items-center justify-between p-4 rounded-xl bg-surface-800/50 border border-surface-700/30">
            <div>
              <div className="text-sm font-medium text-surface-200">Preview cache</div>
              <div className="text-xs text-surface-500">Generated local previews and thumbnails</div>
            </div>
            <div className="flex items-center gap-4">
              <span className="text-xs text-surface-400 font-mono">{formatBytes(cacheSize.previews)}</span>
              <button
                onClick={() => resetCache('previews', 'Preview')}
                className="btn-ghost text-xs text-cyber-red hover:bg-cyber-red/10"
              >
                Reset
              </button>
            </div>
          </div>

          <div className="flex items-center justify-between p-4 rounded-xl bg-surface-800/50 border border-surface-700/30">
            <div>
              <div className="text-sm font-medium text-surface-200">Search index</div>
              <div className="text-xs text-surface-500">
                {indexInProgress ? 'Indexing in progress' : `${indexSceneCount.toLocaleString()} scenes indexed`}
              </div>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-xs text-surface-400 font-mono">{formatBytes(cacheSize.searchIndex)}</span>
              <button
                onClick={() => resetCache('searchIndex', 'Search index')}
                className="btn-ghost text-xs text-cyber-red hover:bg-cyber-red/10"
              >
                Reset
              </button>
              <button
                onClick={rebuildIndex}
                className="btn-ghost text-xs"
              >
                Rebuild
              </button>
            </div>
          </div>

          <div className="flex items-center justify-between p-4 rounded-xl bg-surface-800/50 border border-surface-700/30">
            <div>
              <div className="text-sm font-medium text-surface-200">Scene status</div>
              <div className="text-xs text-surface-500">Refresh availability and scripted status from assigned files</div>
            </div>
            <button
              onClick={refreshScenes}
              className="btn-ghost text-xs"
            >
              Refresh scenes
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

type DeoVRRemoteStatus = {
  enabled: boolean
  configured: boolean
  connected: boolean
  host: string
}

function DeoVRTrackingTab() {
  const [host, setHost] = useState('')
  const [enabled, setEnabled] = useState(false)
  const [connected, setConnected] = useState(false)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState('')

  useEffect(() => {
    let active = true
    const refresh = async (initial = false) => {
      try {
        const response = await fetch('/api/deovr/remote/status')
        if (!response.ok) return
        const status: DeoVRRemoteStatus = await response.json()
        if (!active) return
        setConnected(status.connected)
        if (initial) {
          setEnabled(status.configured)
          setHost(status.host || '')
        }
      } catch { /* The status label will show disconnected. */ }
    }
    void refresh(true)
    const timer = window.setInterval(() => { void refresh() }, 3000)
    return () => { active = false; window.clearInterval(timer) }
  }, [])

  const save = async () => {
    setSaving(true)
    setMessage('')
    try {
      const response = await fetch('/api/deovr/remote/connection', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ host: host.trim(), enabled }),
      })
      if (!response.ok) throw new Error('Enter the Quest IP address and try again.')
      setMessage('Saved. XBVR will connect when DeoVR is open on the Quest.')
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not save DeoVR tracking.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="space-y-5">
      <div>
        <h3 className="text-lg font-semibold text-surface-100">DeoVR watch tracking</h3>
        <p className="text-sm text-surface-400 mt-1">Keep watching SexLikeReal in DeoVR. XBVR can record playback for scenes it recognizes.</p>
      </div>
      <div className="rounded-xl bg-surface-800/50 border border-surface-700/30 p-4 space-y-4">
        <p className="text-sm text-surface-300">In DeoVR on your Quest, turn on <strong>Enable remote control</strong> in Settings. Then enter the Quest IP address from its Wi-Fi settings.</p>
        <label className="block text-sm text-surface-300">
          Quest IP address
          <input value={host} onChange={(event) => setHost(event.target.value)} placeholder="192.168.0.25" className="mt-2 w-full rounded-lg bg-surface-900 border border-surface-700 px-3 py-2 text-surface-100" />
        </label>
        <label className="flex items-center gap-2 text-sm text-surface-300">
          <input type="checkbox" checked={enabled} onChange={(event) => setEnabled(event.target.checked)} />
          Track DeoVR playback in XBVR
        </label>
        <div className="flex items-center gap-3">
          <button onClick={save} disabled={saving} className="btn-primary text-sm">{saving ? 'Saving...' : 'Save'}</button>
          <span className={`text-sm ${connected ? 'text-cyber-teal' : 'text-surface-400'}`}>{connected ? 'Connected to DeoVR' : 'Waiting for DeoVR'}</span>
        </div>
        {message && <p className="text-sm text-surface-300">{message}</p>}
      </div>
    </div>
  )
}

function AppearanceTab() {
  const railMode = useAppStore(state => state.railMode)
  const setRailMode = useAppStore(state => state.setRailMode)
  return <div>
    <h2 className="text-lg font-semibold text-surface-100">Appearance</h2>
    <fieldset className="mt-6">
      <legend className="text-sm font-medium text-surface-100">Scene rails</legend>
      <p className="mt-1 text-sm text-surface-400">Choose how scene rails behave on Home, Discover, Actors and Sites. This setting is saved in this browser.</p>
      <div className="mt-4 space-y-3">
        {([
          { value: 'desktop', title: 'Desktop', description: 'Open scene details when you select a card.' },
          { value: 'tv', title: 'TV', description: 'Show an expandable preview or feature the selected scene.' },
        ] as const).map(option => <label key={option.value} className="flex cursor-pointer items-start gap-3 rounded-lg border border-surface-700 p-4 hover:bg-surface-800/50">
          <input type="radio" name="rail-mode" value={option.value} checked={railMode === option.value} onChange={() => setRailMode(option.value)} className="mt-1 accent-accent" />
          <span><span className="block text-sm font-medium text-surface-100">{option.title}</span><span className="mt-1 block text-xs text-surface-400">{option.description}</span></span>
        </label>)}
      </div>
    </fieldset>
  </div>
}

export default function Settings() {
  const [version, setVersion] = useState('')
  const [activeTab, setActiveTab] = useState('storage')

  useEffect(() => {
    fetch('/api/options/state')
      .then(r => r.json())
      .then(d => setVersion(d.currentState?.server?.version || ''))
      .catch(() => {})
  }, [])

  const tabs = [
    { id: 'appearance', label: 'Appearance', icon: Monitor },
    { id: 'storage', label: 'Storage', icon: HardDrive },
    { id: 'sites', label: 'Sites', icon: Globe },
    { id: 'deovr', label: 'DeoVR', icon: Play },
    { id: 'media', label: 'Media', icon: Film },
    { id: 'cache', label: 'Cache', icon: Database },
  ]

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <h1 className="text-xl font-bold text-surface-100">Settings</h1>
        {version && (
          <span className="badge bg-surface-700/50 text-surface-400 text-xs">v{version}</span>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
        {/* Sidebar tabs */}
        <div className="lg:col-span-1">
          <nav className="glass rounded-xl p-2 space-y-0.5">
            {tabs.map((tab) => {
              const Icon = tab.icon
              return (
                <button
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id)}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors
                    ${activeTab === tab.id
                      ? 'bg-accent/15 text-accent'
                      : 'text-surface-400 hover:text-surface-200 hover:bg-surface-700/30'
                    }`}
                >
                  <Icon className="w-4 h-4" />
                  {tab.label}
                </button>
              )
            })}
          </nav>
        </div>

        {/* Content */}
        <div className="lg:col-span-3">
          <motion.div
            key={activeTab}
            initial={{ opacity: 0, x: 10 }}
            animate={{ opacity: 1, x: 0 }}
            className="glass rounded-xl p-6"
          >
            {activeTab === 'appearance' && <AppearanceTab />}

            {activeTab === 'storage' && <StorageTab />}

            {activeTab === 'sites' && <SitesTab />}

            {activeTab === 'deovr' && <DeoVRTrackingTab />}

            {activeTab === 'media' && <MediaGenerationTab />}

            {activeTab === 'cache' && <CacheTab />}

          </motion.div>
        </div>
      </div>
    </div>
  )
}
