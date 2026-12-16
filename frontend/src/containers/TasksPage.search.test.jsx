import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { screen, act } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import TasksPage from './TasksPage.jsx'
import { renderWithProviders } from '../../test/renderWithProviders.jsx'

const task = (id, title) => ({ id, title, description: '', completed: false, createdAt: '2026-12-16T10:00:00' })
const all = { items: [task('1', 'Todas uno')], nextCursor: null }
const demo = { items: [task('2', 'Resultado demo')], nextCursor: null }
const MSG = 'Busca una sola palabra (letras y números)'

let user
beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true })
  user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
})
afterEach(() => vi.useRealTimers())

const advance = (ms) => act(() => vi.advanceTimersByTimeAsync(ms))
const box = () => screen.getByLabelText('Buscar tareas')
const repo = (byQ) => ({ listTasks: vi.fn(({ q }) => Promise.resolve(byQ[q] ?? { items: [], nextCursor: null })) })

describe('TasksPage búsqueda', () => {
  it('«demo» pide ?q=demo una sola vez tras 300 ms', async () => {
    const repository = repo({ '': all, demo })
    renderWithProviders(<TasksPage />, { repository })
    await screen.findByText('Todas uno')
    await user.type(box(), 'demo')
    await advance(100)
    expect(repository.listTasks).not.toHaveBeenCalledWith({ q: 'demo', cursor: undefined })
    await advance(300)
    expect(await screen.findByText('Resultado demo')).toBeInTheDocument()
    expect(repository.listTasks.mock.calls.filter(([a]) => a.q === 'demo')).toHaveLength(1)
  })

  it.each(['pan dulce', 'pan-dulce'])('«%s» avisa y no pide nada', async (text) => {
    const repository = repo({ '': all })
    renderWithProviders(<TasksPage />, { repository })
    await screen.findByText('Todas uno')
    await user.type(box(), text)
    expect(screen.queryByText(MSG)).not.toBeInTheDocument() // sin parpadeo mientras escribe
    await advance(400)
    expect(screen.getByText(MSG)).toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent(MSG)
    expect(box()).toHaveAttribute('aria-invalid', 'true')
    expect(repository.listTasks).toHaveBeenCalledTimes(1)
    expect(screen.getByText('Todas uno')).toBeInTheDocument()
  })

  it('«Demó» se envía en minúsculas conservando el acento', async () => {
    const repository = repo({ '': all })
    renderWithProviders(<TasksPage />, { repository })
    await screen.findByText('Todas uno')
    await user.type(box(), 'Demó')
    await advance(400)
    expect(repository.listTasks).toHaveBeenCalledWith({ q: 'demó', cursor: undefined })
  })

  it('demo → vacío → demo: la segunda vez no hay petición', async () => {
    const repository = repo({ '': all, demo })
    renderWithProviders(<TasksPage />, { repository })
    await screen.findByText('Todas uno')
    await user.type(box(), 'demo')
    await advance(400)
    await screen.findByText('Resultado demo')
    await user.clear(box())
    await advance(400)
    expect(await screen.findByText('Todas uno')).toBeInTheDocument()
    await user.type(box(), 'demo')
    await advance(400)
    expect(await screen.findByText('Resultado demo')).toBeInTheDocument()
    expect(repository.listTasks).toHaveBeenCalledTimes(2)
  })

  it('sin resultados muestra la palabra buscada', async () => {
    const repository = repo({ '': all })
    renderWithProviders(<TasksPage />, { repository })
    await screen.findByText('Todas uno')
    await user.type(box(), 'zzz')
    await advance(400)
    expect(await screen.findByText('No hay tareas con «zzz».')).toBeInTheDocument()
  })

  it('cambiar de filtro durante la carga muestra solo el filtro actual', async () => {
    let resolveA
    const listTasks = vi.fn(({ q }) => {
      if (q === 'a') return new Promise((r) => (resolveA = r))
      if (q === 'b') return Promise.resolve({ items: [task('b1', 'Solo B')], nextCursor: null })
      return Promise.resolve(all)
    })
    renderWithProviders(<TasksPage />, { repository: { listTasks } })
    await screen.findByText('Todas uno')
    await user.type(box(), 'a')
    await advance(400)
    await user.clear(box())
    await user.type(box(), 'b')
    await advance(400)
    expect(await screen.findByText('Solo B')).toBeInTheDocument()
    await act(async () => resolveA({ items: [task('a1', 'Solo A')], nextCursor: null }))
    expect(screen.getByText('Solo B')).toBeInTheDocument()
    expect(screen.queryByText('Solo A')).not.toBeInTheDocument()
  })
})
