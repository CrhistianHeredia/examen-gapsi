import { describe, it, expect } from 'vitest'
import { screen } from '@testing-library/react'
import App from './App.jsx'
import { renderWithProviders } from '../test/renderWithProviders.jsx'

describe('App', () => {
  it('sin sesión solo muestra «Continuar con Google»', () => {
    renderWithProviders(<App />, { auth: { status: 'signedOut', user: null } })
    expect(screen.getByRole('button', { name: /Continuar con Google/ })).toBeInTheDocument()
    expect(screen.queryByText('Tus tareas')).not.toBeInTheDocument()
    expect(screen.queryByText('Tu sesión expiró')).not.toBeInTheDocument()
  })

  it('con expired muestra «Tu sesión expiró»', () => {
    renderWithProviders(<App />, { auth: { status: 'signedOut', user: null, expired: true } })
    expect(screen.getByText('Tu sesión expiró')).toBeInTheDocument()
  })

  it('cargando muestra «Cargando…»', () => {
    renderWithProviders(<App />, { auth: { status: 'loading', user: null } })
    expect(screen.getByText('Cargando…')).toBeInTheDocument()
  })

  it('con sesión muestra «Tus tareas»', () => {
    renderWithProviders(<App />)
    expect(screen.getByText('Tus tareas')).toBeInTheDocument()
  })

  it('al pasar a signedOut vacía la caché', () => {
    const { queryClient, rerender } = renderWithProviders(<App />)
    queryClient.setQueryData(['tasks', ''], { pages: [], pageParams: [] })
    expect(queryClient.getQueryCache().getAll().length).toBe(1)
    rerender(<App />, { status: 'signedOut', user: null })
    expect(queryClient.getQueryCache().getAll().length).toBe(0)
  })
})
