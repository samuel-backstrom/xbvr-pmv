import { useEffect, type ReactNode } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { AlertTriangle } from 'lucide-react'

export default function ConfirmDialog({
  open,
  title,
  description,
  details,
  error,
  confirmLabel,
  busy = false,
  busyLabel = 'Working…',
  onCancel,
  onConfirm,
}: {
  open: boolean
  title: string
  description: ReactNode
  details?: ReactNode
  error?: string
  confirmLabel: string
  busy?: boolean
  busyLabel?: string
  onCancel: () => void
  onConfirm: () => void | Promise<void>
}) {
  useEffect(() => {
    if (!open) return

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !busy) onCancel()
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [open, busy, onCancel])

  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[70] bg-black/75 backdrop-blur-sm"
            onClick={busy ? undefined : onCancel}
          />
          <motion.div
            initial={{ opacity: 0, y: 20, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 20, scale: 0.98 }}
            transition={{ type: 'spring', damping: 25, stiffness: 300 }}
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="confirm-dialog-title"
            className="fixed inset-x-4 top-16 z-[71] mx-auto w-auto max-w-lg glass-strong rounded-2xl p-5 shadow-2xl shadow-black/40"
          >
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 flex-none items-center justify-center rounded-full bg-cyber-red/15">
                <AlertTriangle className="h-5 w-5 text-cyber-red" />
              </div>
              <div className="min-w-0 flex-1 space-y-2">
                <h2 id="confirm-dialog-title" className="text-base font-semibold text-surface-100">
                  {title}
                </h2>
                <div className="text-sm text-surface-400">{description}</div>
                {details && (
                  <div className="rounded-lg bg-surface-900/50 px-3 py-2 font-mono text-xs text-surface-300 break-all">
                    {details}
                  </div>
                )}
                {error && (
                  <div role="alert" className="rounded-lg border border-cyber-red/30 bg-cyber-red/10 px-3 py-2 text-sm text-cyber-red">
                    {error}
                  </div>
                )}
              </div>
            </div>

            <div className="mt-5 flex flex-wrap items-center justify-end gap-2">
              <button type="button" onClick={onCancel} disabled={busy} className="btn-ghost text-sm disabled:opacity-60">
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void onConfirm()}
                disabled={busy}
                className="rounded-lg bg-cyber-red px-4 py-2 text-sm font-medium text-white transition-opacity hover:opacity-90 disabled:opacity-60"
              >
                {busy ? busyLabel : confirmLabel}
              </button>
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  )
}
