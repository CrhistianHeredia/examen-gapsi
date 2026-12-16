import { createContext, useContext, useMemo } from 'react'
import { useAuth } from '../auth/AuthProvider.jsx'
import { config } from '../config.js'
import { createHttpClient } from '../api/httpClient.js'
import { createTasksRepository } from '../api/tasksRepository.js'

export const ServicesContext = createContext(null)

export function useServices() {
  const value = useContext(ServicesContext)
  if (!value) throw new Error('useServices debe usarse dentro de <ServicesProvider>')
  return value
}

// PATTERN: Context/Provider — inyecta el repositorio; los tests ponen uno falso
export function ServicesProvider({ repository, children }) {
  const auth = useAuth()
  const { getToken, handleUnauthorized } = auth
  const tasksRepository = useMemo(
    () =>
      repository ??
      createTasksRepository(
        createHttpClient({
          baseUrl: config.apiUrl,
          getToken,
          onUnauthorized: handleUnauthorized,
        }),
      ),
    [repository, getToken, handleUnauthorized],
  )
  const value = useMemo(() => ({ tasksRepository }), [tasksRepository])
  return <ServicesContext.Provider value={value}>{children}</ServicesContext.Provider>
}
