import { useEffect, useId, useRef } from 'react'

// Diálogo modal de confirmación; el foco inicial va a «Cancelar» y Escape cancela
export default function ConfirmDialog({ open, title, onConfirm, onCancel, pending = false }) {
  const headingId = useId()
  const cancelRef = useRef(null)
  const onCancelRef = useRef(onCancel)
  onCancelRef.current = onCancel
  const pendingRef = useRef(pending)
  pendingRef.current = pending

  useEffect(() => {
    if (!open) return undefined
    cancelRef.current?.focus()
    const onKeyDown = (e) => {
      // Con el DELETE en curso no se puede cancelar (cerraría el diálogo de otra tarea)
      if (e.key === 'Escape' && !pendingRef.current) onCancelRef.current()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [open])

  if (!open) return null
  const button =
    'rounded-md px-3 py-1.5 text-sm font-medium focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-500'
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={headingId}
        className="w-full max-w-sm rounded-lg bg-white p-4 shadow-lg"
      >
        <h2 id={headingId} className="break-words text-base font-semibold text-slate-900">
          {`¿Eliminar "${title}"?`}
        </h2>
        <div className="mt-4 flex justify-end gap-2">
          <button
            ref={cancelRef}
            type="button"
            onClick={onCancel}
            disabled={pending}
            className={`${button} border border-slate-300 text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50`}
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={pending}
            className={`${button} bg-red-700 text-white hover:bg-red-800 disabled:cursor-not-allowed disabled:opacity-50`}
          >
            Eliminar
          </button>
        </div>
      </div>
    </div>
  )
}
