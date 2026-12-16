import { useState } from 'react'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { faTrash } from '@fortawesome/free-solid-svg-icons'
import { formatTaskDate } from '../lib/formatDate.js'

export default function TaskItem({ task, onToggle, onDelete, toggling = false, isNew = false, onAnimationEnd }) {
  // El pulso solo tras una acción del usuario (no al montar tareas ya completadas)
  const [popping, setPopping] = useState(false)
  // La variante de entrada se fija al montar: cambiarla después reiniciaría la animación (parpadeo)
  const [entry] = useState(isNew ? 'motion-safe:animate-task-in' : 'motion-safe:animate-fade-in')
  const { title, description, completed, createdAt } = task
  return (
    <li
      onAnimationEnd={(e) => {
        // Las animaciones de la casilla también burbujean hasta aquí
        if (e.target === e.currentTarget) onAnimationEnd?.(task.id)
      }}
      className={`flex items-start gap-3 rounded-lg border border-slate-200 bg-white p-3 ${entry}`}
    >
      <input
        type="checkbox"
        aria-label={`Completar «${title}»`}
        checked={completed}
        disabled={!onToggle || toggling}
        onChange={() => {
          setPopping(true)
          onToggle?.(task)
        }}
        onAnimationEnd={() => setPopping(false)}
        className={`mt-1 h-5 w-5 shrink-0 cursor-pointer accent-slate-800 ${popping ? 'motion-safe:animate-check-pop' : ''} focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-500 focus-visible:ring-offset-2 disabled:cursor-not-allowed`}
      />
      <div className="min-w-0 flex-1">
        <p className="break-words font-medium">
          <span
            data-completed={completed ? 'true' : 'false'}
            className={`task-strike ${completed ? 'text-slate-500' : 'text-slate-900'}`}
          >
            {title}
          </span>
        </p>
        {description && (
          <p className={`mt-0.5 break-words text-sm ${completed ? 'text-slate-400' : 'text-slate-600'}`}>
            {description}
          </p>
        )}
        <time dateTime={createdAt} className="mt-1 block text-xs text-slate-500">
          {formatTaskDate(createdAt)}
        </time>
      </div>
      <button
        type="button"
        aria-label={`Eliminar «${title}»`}
        disabled={!onDelete}
        onClick={() => onDelete?.(task)}
        className="shrink-0 rounded-md p-2 text-slate-500 hover:bg-red-50 hover:text-red-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-500 disabled:cursor-not-allowed disabled:opacity-50"
      >
        <FontAwesomeIcon icon={faTrash} aria-hidden="true" />
      </button>
    </li>
  )
}
