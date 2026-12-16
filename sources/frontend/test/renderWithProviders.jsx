import { render } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { vi } from 'vitest'
import { AuthContext } from '../src/auth/AuthProvider.jsx'
import { ServicesContext } from '../src/services/ServicesProvider.jsx'

// Monta los providers con valores falsos; devuelve el render y el queryClient
export function renderWithProviders(ui, { repository, auth, queryClient } = {}) {
  const client =
    queryClient ??
    new QueryClient({
      defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    })
  const authValue = {
    status: 'signedIn',
    user: { uid: 'u1', name: 'Ana Pérez', email: 'ana.perez@gmail.com' },
    expired: false,
    signInError: null,
    signIn: vi.fn(),
    signOut: vi.fn(),
    getToken: vi.fn().mockResolvedValue('t'),
    handleUnauthorized: vi.fn(),
    ...auth,
  }
  const wrap = (node, value = authValue) => (
    <QueryClientProvider client={client}>
      <AuthContext.Provider value={value}>
        <ServicesContext.Provider value={{ tasksRepository: repository }}>
          {node}
        </ServicesContext.Provider>
      </AuthContext.Provider>
    </QueryClientProvider>
  )
  const result = render(wrap(ui))
  return {
    ...result,
    queryClient: client,
    // nextAuth: cambios de sesión sobre el valor base (p. ej. pasar a signedOut)
    rerender: (node, nextAuth) => result.rerender(wrap(node, { ...authValue, ...nextAuth })),
  }
}
