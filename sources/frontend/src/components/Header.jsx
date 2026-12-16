import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { faRightFromBracket } from '@fortawesome/free-solid-svg-icons'
import { useAuth } from '../auth/AuthProvider.jsx'
import { useMe } from '../auth/useMe.js'

export default function Header() {
  const auth = useAuth()
  const { me, isPending } = useMe()
  // Si /me falla (me indefinido sin estar pendiente) se usa el usuario de Firebase
  const person = me ?? (isPending ? null : auth.user)

  return (
    <header className="border-b border-slate-200 bg-white">
      <div className="mx-auto flex max-w-3xl flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-lg font-semibold text-slate-900">Task Manager</p>
        <div className="flex items-center gap-3">
          {person?.picture && (
            <img src={person.picture} alt={person.name} referrerPolicy="no-referrer" className="h-9 w-9 rounded-full" />
          )}
          <div className="min-w-0 flex-1 text-sm leading-tight sm:text-right">
            {person ? (
              <>
                <p className="truncate font-medium text-slate-900">{person.name}</p>
                <p className="truncate text-slate-600">{person.email}</p>
              </>
            ) : (
              <div className="h-8 w-32 animate-pulse rounded bg-slate-100" aria-hidden="true" />
            )}
          </div>
          <button
            type="button"
            onClick={auth.signOut}
            className="inline-flex shrink-0 items-center gap-2 rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-500"
          >
            <FontAwesomeIcon icon={faRightFromBracket} aria-hidden="true" />
            Cerrar sesión
          </button>
        </div>
      </div>
    </header>
  )
}
