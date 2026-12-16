import { useEffect, useRef, useState } from 'react'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { faPlus } from '@fortawesome/free-solid-svg-icons'

const TITLE_MAX = 120
const DESCRIPTION_MAX = 1000

// Presentacional: formulario controlado; el padre decide qué hacer con onSubmit
export default function TaskForm({ onSubmit, pending = false, fieldErrors = {}, onCancel, error }) {
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [emptyTitle, setEmptyTitle] = useState(false)
  const submitting = useRef(false)
  const titleRef = useRef(null)
  const descriptionRef = useRef(null)

  const titleError = emptyTitle ? 'El título es obligatorio' : fieldErrors.title
  const descriptionError = fieldErrors.description
  const serverTitleError = fieldErrors.title

  // El submit se desactiva durante el envío y el foco cae en body: al aparecer un error del servidor
  // (general o de campo) vuelve al primer campo con error (el título si hay error general)
  useEffect(() => {
    if (error || serverTitleError) titleRef.current?.focus()
    else if (descriptionError) descriptionRef.current?.focus()
  }, [error, serverTitleError, descriptionError])

  async function handleSubmit(e) {
    e.preventDefault()
    // Guarda síncrona: isPending llega tarde y un doble clic enviaría dos veces
    if (submitting.current) return
    if (!title.trim()) {
      setEmptyTitle(true)
      return
    }
    submitting.current = true
    try {
      await onSubmit({ title: title.trim(), description })
      setTitle('')
      setDescription('')
    } catch {
      // se conservan los valores; el padre muestra el error
    } finally {
      submitting.current = false
    }
  }

  const field =
    'w-full rounded-md border bg-white px-3 py-2 text-slate-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-500'
  const border = (err) => (err ? 'border-red-500' : 'border-slate-300')

  return (
    <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-3">
      <div>
        <label htmlFor="task-title" className="mb-1 block text-sm font-medium text-slate-800">
          Título
        </label>
        <input
          ref={titleRef}
          id="task-title"
          type="text"
          required
          maxLength={TITLE_MAX}
          value={title}
          onChange={(e) => {
            setTitle(e.target.value)
            setEmptyTitle(false)
          }}
          aria-invalid={titleError ? 'true' : undefined}
          aria-describedby="task-title-help"
          className={`${field} ${border(titleError)}`}
        />
        <div id="task-title-help" className="mt-1 flex justify-between gap-2 text-sm">
          <span aria-live="polite" className="text-red-700">{titleError}</span>
          <span className="text-slate-600">{`${title.length}/${TITLE_MAX}`}</span>
        </div>
      </div>
      <div>
        <label htmlFor="task-description" className="mb-1 block text-sm font-medium text-slate-800">
          Descripción
        </label>
        <textarea
          ref={descriptionRef}
          id="task-description"
          rows={3}
          maxLength={DESCRIPTION_MAX}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          aria-invalid={descriptionError ? 'true' : undefined}
          aria-describedby="task-description-help"
          className={`${field} ${border(descriptionError)}`}
        />
        <div id="task-description-help" className="mt-1 flex justify-between gap-2 text-sm">
          <span aria-live="polite" className="text-red-700">{descriptionError}</span>
          <span className="text-slate-600">{`${description.length}/${DESCRIPTION_MAX}`}</span>
        </div>
      </div>
      {error && (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}
      <div className="flex justify-end gap-2">
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            disabled={pending}
            className="rounded-md border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-500 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Cancelar
          </button>
        )}
        <button
          type="submit"
          disabled={pending}
          className="inline-flex items-center gap-2 rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-500 focus-visible:ring-offset-2 disabled:opacity-60"
        >
          <FontAwesomeIcon icon={faPlus} aria-hidden="true" />
          Agregar
        </button>
      </div>
    </form>
  )
}
