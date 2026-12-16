import { describe, it, expect, vi } from 'vitest'
import { screen, waitFor, act } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import TasksPage from './TasksPage.jsx'
import { renderWithProviders } from '../../test/renderWithProviders.jsx'
import { ApiError } from '../api/ApiError.js'

const mk = (from, n) =>
  Array.from({ length: n }, (_, i) => ({
    id: `id${from + i}`,
    title: `Tarea ${from + i}`,
    description: '',
    completed: false,
    createdAt: '2026-12-16T10:00:00',
  }))
const page1 = { items: mk(1, 20), nextCursor: 'c1' }
const page2 = { items: mk(21, 5), nextCursor: null }

const lastObserver = () => IntersectionObserver.instances.at(-1)
const see = () => act(() => lastObserver().trigger(true))

describe('TasksPage lista', () => {
  it('muestra 20 y al ver el centinela pide la página 2 con su cursor', async () => {
    const listTasks = vi.fn().mockResolvedValueOnce(page1).mockResolvedValueOnce(page2)
    renderWithProviders(<TasksPage />, { repository: { listTasks } })
    expect(await screen.findByText('Tarea 20')).toBeInTheDocument()
    expect(screen.queryByText('Tarea 21')).not.toBeInTheDocument()
    expect(listTasks).toHaveBeenCalledTimes(1)
    await see()
    expect(await screen.findByText('Tarea 25')).toBeInTheDocument()
    expect(listTasks).toHaveBeenNthCalledWith(2, { q: '', cursor: 'c1' })
  })

  it('el listado y el centinela están dentro de task-scroll con overflow-y-auto', async () => {
    const listTasks = vi.fn().mockResolvedValueOnce(page1)
    renderWithProviders(<TasksPage />, { repository: { listTasks } })
    const first = await screen.findByText('Tarea 1')
    const scroll = screen.getByTestId('task-scroll')
    expect(scroll).toHaveClass('overflow-y-auto', 'min-h-32', 'flex-1')
    expect(scroll).toHaveAttribute('tabindex', '0')
    expect(screen.getByRole('region', { name: 'Lista de tareas' })).toBe(scroll)
    expect(scroll).toContainElement(first)
    expect(scroll.querySelector('[aria-hidden="true"].h-1')).not.toBeNull()
  })

  it('el h1, el buscador y «Agregar tarea» están fuera del contenedor desplazable', async () => {
    const listTasks = vi.fn().mockResolvedValueOnce(page1)
    renderWithProviders(<TasksPage />, { repository: { listTasks } })
    await screen.findByText('Tarea 1')
    const scroll = screen.getByTestId('task-scroll')
    for (const el of [
      screen.getByRole('heading', { name: 'Tus tareas' }),
      screen.getByRole('searchbox'),
      screen.getByRole('button', { name: 'Agregar tarea' }),
    ]) {
      expect(scroll).not.toContainElement(el)
    }
  })

  it('tras la última página no vuelve a pedir', async () => {
    const listTasks = vi.fn().mockResolvedValueOnce(page1).mockResolvedValueOnce(page2)
    renderWithProviders(<TasksPage />, { repository: { listTasks } })
    await screen.findByText('Tarea 20')
    await see()
    await screen.findByText('Tarea 25')
    await waitFor(() => expect(screen.queryByText('Cargando más…')).not.toBeInTheDocument())
    await see()
    expect(listTasks).toHaveBeenCalledTimes(2)
  })

  it('centinela visible dos veces durante la carga → una sola petición', async () => {
    let resolve2
    const listTasks = vi
      .fn()
      .mockResolvedValueOnce(page1)
      .mockReturnValueOnce(new Promise((r) => (resolve2 = r)))
    renderWithProviders(<TasksPage />, { repository: { listTasks } })
    await screen.findByText('Tarea 20')
    const observer = lastObserver()
    await act(async () => {
      observer.trigger(true)
      observer.trigger(true)
    })
    expect(await screen.findByText('Cargando más…')).toBeInTheDocument()
    await see()
    await see()
    expect(listTasks).toHaveBeenCalledTimes(2)
    await act(async () => resolve2(page2))
    expect(await screen.findByText('Tarea 25')).toBeInTheDocument()
  })

  it('sin tareas muestra el estado vacío', async () => {
    const listTasks = vi.fn().mockResolvedValue({ items: [], nextCursor: null })
    renderWithProviders(<TasksPage />, { repository: { listTasks } })
    expect(await screen.findByText('Aún no tienes tareas. Crea la primera.')).toBeInTheDocument()
  })

  it('muestra «Cargando…» mientras llega la primera página', async () => {
    const listTasks = vi.fn().mockReturnValue(new Promise(() => {}))
    renderWithProviders(<TasksPage />, { repository: { listTasks } })
    expect(screen.getByText('Cargando…')).toBeInTheDocument()
  })

  it('si falla la primera página muestra el error con «Reintentar»', async () => {
    const listTasks = vi
      .fn()
      .mockRejectedValueOnce(new ApiError({ status: 500 }))
      .mockResolvedValueOnce({ items: mk(1, 2), nextCursor: null })
    renderWithProviders(<TasksPage />, { repository: { listTasks } })
    expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo conectar con el servidor')
    await userEvent.click(screen.getByRole('button', { name: 'Reintentar' }))
    expect(await screen.findByText('Tarea 2')).toBeInTheDocument()
  })

  it('si falla la página 2 conserva la 1 y ofrece «Reintentar»', async () => {
    const listTasks = vi
      .fn()
      .mockResolvedValueOnce(page1)
      .mockRejectedValueOnce(new ApiError({ status: 500 }))
      .mockResolvedValueOnce(page2)
    renderWithProviders(<TasksPage />, { repository: { listTasks } })
    await screen.findByText('Tarea 20')
    await see()
    const retry = await screen.findByRole('button', { name: 'Reintentar' })
    expect(screen.getByText('Tarea 20')).toBeInTheDocument()
    await userEvent.click(retry)
    expect(await screen.findByText('Tarea 25')).toBeInTheDocument()
    expect(listTasks).toHaveBeenNthCalledWith(3, { q: '', cursor: 'c1' })
  })

  it('si falla un refetch con datos muestra aviso con reintento y el scroll sigue activo', async () => {
    const listTasks = vi
      .fn()
      .mockResolvedValueOnce(page1)
      .mockRejectedValueOnce(new ApiError({ status: 500 }))
      .mockResolvedValueOnce(page1)
    const { queryClient } = renderWithProviders(<TasksPage />, { repository: { listTasks } })
    await screen.findByText('Tarea 20')
    await act(() => queryClient.invalidateQueries())
    expect(await screen.findByText('No se pudo conectar con el servidor')).toBeInTheDocument()
    expect(screen.getByText('Tarea 20')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Reintentar' }))
    await waitFor(() => expect(screen.queryByText('No se pudo conectar con el servidor')).not.toBeInTheDocument())
    expect(listTasks).toHaveBeenCalledTimes(3)
  })
})
