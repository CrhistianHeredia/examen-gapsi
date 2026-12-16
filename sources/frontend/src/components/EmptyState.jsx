import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { faPlus } from '@fortawesome/free-solid-svg-icons'

// Lista vacía: sin tareas, o sin resultados para la búsqueda q.
// Sin búsqueda y con onCreate ofrece crear la primera tarea
export default function EmptyState({ q = '', onCreate }) {
  return (
    <div className="flex flex-col items-center gap-4 rounded-lg border border-dashed border-slate-300 px-4 py-10 text-center">
      <p className="text-slate-600">
        {q ? `No hay tareas que coincidan con «${q}».` : 'Aún no tienes tareas. Crea la primera.'}
      </p>
      {!q && onCreate && (
        <button
          type="button"
          onClick={onCreate}
          className="inline-flex items-center gap-2 rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-500 focus-visible:ring-offset-2"
        >
          <FontAwesomeIcon icon={faPlus} aria-hidden="true" />
          Agregar tarea
        </button>
      )}
    </div>
  )
}
