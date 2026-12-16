import { describe, it, expect, vi } from 'vitest'
import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import Header from './Header.jsx'
import { renderWithProviders } from '../../test/renderWithProviders.jsx'

const me = { uid: 'u1', name: 'Ana Pérez', email: 'ana.perez@gmail.com' }
const repo = (getMe) => ({ getMe })

describe('Header', () => {
  it('muestra nombre y correo de GET /me', async () => {
    renderWithProviders(<Header />, { repository: repo(vi.fn().mockResolvedValue(me)) })
    expect(await screen.findByText('Ana Pérez')).toBeInTheDocument()
    expect(screen.getByText('ana.perez@gmail.com')).toBeInTheDocument()
    expect(screen.getByText('Task Manager')).toBeInTheDocument()
  })

  it('muestra la foto solo si viene picture', async () => {
    const { unmount } = renderWithProviders(<Header />, {
      repository: repo(vi.fn().mockResolvedValue({ ...me, picture: 'https://x.test/a.png' })),
    })
    expect(await screen.findByRole('img', { name: 'Ana Pérez' })).toBeInTheDocument()
    unmount()
    renderWithProviders(<Header />, { repository: repo(vi.fn().mockResolvedValue(me)) })
    await screen.findByText('Ana Pérez')
    expect(screen.queryByRole('img')).not.toBeInTheDocument()
  })

  it('«Cerrar sesión» llama auth.signOut', async () => {
    const signOut = vi.fn()
    renderWithProviders(<Header />, {
      repository: repo(vi.fn().mockResolvedValue(me)),
      auth: { signOut },
    })
    await screen.findByText('Ana Pérez')
    await userEvent.click(screen.getByRole('button', { name: 'Cerrar sesión' }))
    expect(signOut).toHaveBeenCalledTimes(1)
  })

  it('si /me falla usa nombre y correo de auth.user', async () => {
    renderWithProviders(<Header />, {
      repository: repo(vi.fn().mockRejectedValue(new Error('boom'))),
      auth: { user: { uid: 'u2', name: 'Luis Gómez', email: 'luis@gmail.com' } },
    })
    expect(await screen.findByText('Luis Gómez')).toBeInTheDocument()
    expect(screen.getByText('luis@gmail.com')).toBeInTheDocument()
  })
})
