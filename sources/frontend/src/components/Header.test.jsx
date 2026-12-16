import { describe, it, expect, vi } from 'vitest'
import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import Header from './Header.jsx'
import { renderWithProviders } from '../../test/renderWithProviders.jsx'

const me = { uid: 'u1', name: 'Ana Pérez', email: 'ana.perez@gmail.com' }
const repo = (getMe) => ({ getMe })
const openMenu = async () => userEvent.click(await screen.findByRole('button', { name: /Ana Pérez|Luis Gómez/ }))

describe('Header', () => {
  it('muestra nombre y correo de GET /me', async () => {
    renderWithProviders(<Header />, { repository: repo(vi.fn().mockResolvedValue(me)) })
    await openMenu()
    const menu = screen.getByRole('menu')
    expect(within(menu).getByText('Ana Pérez')).toBeInTheDocument()
    expect(within(menu).getByText('ana.perez@gmail.com')).toBeInTheDocument()
    expect(screen.getByText('Task Manager')).toBeInTheDocument()
  })

  it('muestra la foto solo si viene picture', async () => {
    const { unmount } = renderWithProviders(<Header />, {
      repository: repo(vi.fn().mockResolvedValue({ ...me, picture: 'https://x.test/a.png' })),
    })
    expect((await screen.findByRole('button', { name: /Ana Pérez/ })).querySelector('img')).toBeInTheDocument()
    unmount()
    renderWithProviders(<Header />, { repository: repo(vi.fn().mockResolvedValue(me)) })
    expect((await screen.findByRole('button', { name: /Ana Pérez/ })).querySelector('img')).toBeNull()
  })

  it('«Cerrar sesión» llama auth.signOut', async () => {
    const signOut = vi.fn()
    renderWithProviders(<Header />, {
      repository: repo(vi.fn().mockResolvedValue(me)),
      auth: { signOut },
    })
    await openMenu()
    await userEvent.click(screen.getByRole('menuitem', { name: 'Cerrar sesión' }))
    expect(signOut).toHaveBeenCalledTimes(1)
  })

  it('si /me falla usa nombre y correo de auth.user', async () => {
    renderWithProviders(<Header />, {
      repository: repo(vi.fn().mockRejectedValue(new Error('boom'))),
      auth: { user: { uid: 'u2', name: 'Luis Gómez', email: 'luis@gmail.com' } },
    })
    await openMenu()
    const menu = screen.getByRole('menu')
    expect(within(menu).getByText('Luis Gómez')).toBeInTheDocument()
    expect(within(menu).getByText('luis@gmail.com')).toBeInTheDocument()
  })

  it('mientras /me carga muestra el esqueleto y no el menú', () => {
    const { container } = renderWithProviders(<Header />, {
      repository: repo(vi.fn(() => new Promise(() => {}))),
    })
    expect(container.querySelector('.animate-pulse')).toBeInTheDocument()
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })
})
