import { describe, it, expect, vi } from 'vitest'
import { screen } from '@testing-library/react'
import App from './App.jsx'
import { renderWithProviders } from '../test/renderWithProviders.jsx'

const repository = {
  listTasks: vi.fn().mockResolvedValue({ items: [], nextCursor: null }),
  getMe: vi.fn().mockResolvedValue({ uid: 'u1', name: 'Ana Pérez', email: 'ana.perez@gmail.com' }),
}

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
    renderWithProviders(<App />, { repository })
    expect(screen.getByText('Tus tareas')).toBeInTheDocument()
  })

  it('con sesión, el layout es una columna de alto completo: header fijo y main flexible', () => {
    const { container } = renderWithProviders(<App />, { repository })
    const root = container.firstElementChild
    expect(root).toHaveClass('flex', 'h-dvh', 'flex-col')
    expect(screen.getByRole('banner')).toHaveClass('shrink-0')
    expect(screen.getByRole('main')).toHaveClass('min-h-0', 'flex-1')
    expect(root).toContainElement(screen.getByRole('main'))
  })

  it('al pasar a signedOut vacía la caché', () => {
    const { queryClient, rerender } = renderWithProviders(<App />, { repository })
    queryClient.setQueryData(['tasks', ''], { pages: [], pageParams: [] })
    expect(queryClient.getQueryData(['tasks', ''])).toBeDefined()
    rerender(<App />, { status: 'signedOut', user: null })
    expect(queryClient.getQueryCache().getAll().length).toBe(0)
  })
})
