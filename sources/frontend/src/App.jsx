import { useEffect } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useAuth } from './auth/AuthProvider.jsx'
import LoginScreen from './components/LoginScreen.jsx'
import Header from './components/Header.jsx'
import TasksPage from './containers/TasksPage.jsx'

export default function App() {
  const auth = useAuth()
  const queryClient = useQueryClient()

  // D13: al cerrar sesión no deben quedar tareas del usuario anterior en caché
  useEffect(() => {
    if (auth.status === 'signedOut') queryClient.clear()
  }, [auth.status, queryClient])

  if (auth.status === 'loading') {
    return (
      <main className="flex min-h-screen items-center justify-center text-slate-600">
        <p>Cargando…</p>
      </main>
    )
  }
  if (auth.status === 'signedOut') {
    return <LoginScreen expired={auth.expired} error={auth.signInError} onSignIn={auth.signIn} />
  }
  return (
    <div className="flex h-screen h-dvh flex-col">
      <Header />
      <TasksPage />
    </div>
  )
}
