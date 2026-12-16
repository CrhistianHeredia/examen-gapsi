import { useId } from 'react'
import Modal from './Modal.jsx'
import TaskForm from './TaskForm.jsx'

// Alta de tarea en diálogo (D19): Modal + TaskForm. El formulario se monta al abrir,
// así que cerrar descarta lo escrito. Con `pending` no se puede cerrar (locked)
export default function TaskFormDialog({ open, onSubmit, onClose, pending = false, fieldErrors, error }) {
  const headingId = useId()
  return (
    <Modal open={open} labelledBy={headingId} onClose={onClose} locked={pending}>
      <h2 id={headingId} className="mb-3 text-base font-semibold text-slate-900">
        Nueva tarea
      </h2>
      <TaskForm onSubmit={onSubmit} onCancel={onClose} pending={pending} fieldErrors={fieldErrors} error={error} />
    </Modal>
  )
}
