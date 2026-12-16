import { useId, useRef } from 'react'
import Modal from './Modal.jsx'

// Diálogo de confirmación sobre Modal; el foco inicial va a «Cancelar»
export default function ConfirmDialog({ open, title, onConfirm, onCancel, pending = false }) {
  const headingId = useId()
  const cancelRef = useRef(null)
  const button =
    'rounded-md px-3 py-1.5 text-sm font-medium focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-500'
  return (
    // Con el DELETE en curso no se puede cancelar (cerraría el diálogo de otra tarea)
    <Modal open={open} labelledBy={headingId} onClose={onCancel} locked={pending} initialFocusRef={cancelRef}>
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
    </Modal>
  )
}
