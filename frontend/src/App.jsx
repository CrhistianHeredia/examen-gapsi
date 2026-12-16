import { useEffect } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useAuth } from './auth/AuthProvider.jsx'
import LoginScreen from './components/LoginScreen.jsx'
import Header from './components/Header.jsx'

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
    return <LoginScreen expired={auth.expired} onSignIn={auth.signIn} />
  }
  // Marcador: la Tarea 6 lo reemplaza por TasksPage
  return (
    <>
      <Header />
      <main className="p-4">
        <h1>Tus tareas</h1>
      </main>
    </>
  )
}
