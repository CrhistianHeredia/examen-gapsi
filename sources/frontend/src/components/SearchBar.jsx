import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { faMagnifyingGlass } from '@fortawesome/free-solid-svg-icons'

// Presentacional: campo controlado; el padre decide cuándo y cómo buscar
export default function SearchBar({ value, onChange, error }) {
  return (
    <div className="min-w-0 flex-1">
      <label htmlFor="task-search" className="sr-only">
        Buscar tareas
      </label>
      <div className="relative">
        <FontAwesomeIcon
          icon={faMagnifyingGlass}
          aria-hidden="true"
          className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-500"
        />
        <input
          id="task-search"
          type="search"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder="Buscar una palabra…"
          aria-invalid={error ? 'true' : undefined}
          aria-describedby={error ? 'task-search-error' : undefined}
          className={`w-full rounded-md border bg-white py-2 pl-9 pr-3 text-slate-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-500 ${
            error ? 'border-red-500' : 'border-slate-300'
          }`}
        />
      </div>
      {error && (
        <p id="task-search-error" role="alert" className="mt-1 text-sm text-red-700">
          {error}
        </p>
      )}
    </div>
  )
}
