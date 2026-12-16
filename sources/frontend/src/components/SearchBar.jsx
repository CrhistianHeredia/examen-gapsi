import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { faMagnifyingGlass } from '@fortawesome/free-solid-svg-icons'

// Presentacional: campo controlado; el padre filtra
export default function SearchBar({ value, onChange }) {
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
          placeholder="Buscar tareas…"
          className="w-full rounded-md border border-slate-300 bg-white py-2 pl-9 pr-3 text-slate-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-500"
        />
      </div>
    </div>
  )
}
