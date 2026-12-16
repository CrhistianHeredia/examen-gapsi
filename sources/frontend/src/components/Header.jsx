import { useAuth } from '../auth/AuthProvider.jsx'
import { useMe } from '../auth/useMe.js'
import UserMenu from './UserMenu.jsx'

export default function Header() {
  const auth = useAuth()
  const { me, isPending } = useMe()
  // Si /me falla (me indefinido sin estar pendiente) se usa el usuario de Firebase
  const person = me ?? (isPending ? null : auth.user)

  return (
    <header className="relative z-30 shrink-0 border-b border-slate-200 bg-white">
      <div className="mx-auto flex max-w-3xl items-center justify-between gap-3 px-4 py-3">
        <p className="text-lg font-semibold text-slate-900">Task Manager</p>
        {person ? (
          <UserMenu person={person} onSignOut={auth.signOut} />
        ) : (
          <div className="h-10 w-32 animate-pulse rounded-full bg-slate-100" aria-hidden="true" />
        )}
      </div>
    </header>
  )
}
