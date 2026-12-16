import { describe, it, expect, vi } from 'vitest'
import { screen, waitFor, within, act } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import TasksPage from './TasksPage.jsx'
import { renderWithProviders } from '../../test/renderWithProviders.jsx'
import { ApiError } from '../api/ApiError.js'

const task = (id, extra = {}) => ({
  id,
  title: `Tarea ${id}`,
  description: '',
  completed: false,
  createdAt: '2026-12-16T10:00:00',
  ...extra,
})
const list = (...items) => vi.fn().mockResolvedValue({ items, nextCursor: null })
const check = (id) => screen.findByRole('checkbox', { name: `Completar «Tarea ${id}»` })

describe('TasksPage completar', () => {
  it('toggle se refleja al instante y envía PATCH {completed:true}', async () => {
    const updateTask = vi.fn(() => new Promise(() => {}))
    renderWithProviders(<TasksPage />, { repository: { listTasks: list(task('a')), updateTask } })
    await userEvent.click(await check('a'))
    expect(updateTask).toHaveBeenCalledWith('a', { completed: true })
    expect(screen.getByText('Tarea a')).toHaveAttribute('data-completed', 'true')
    expect(screen.getByRole('checkbox', { name: 'Completar «Tarea a»' })).toBeChecked()
  })

  it('si PATCH falla vuelve al estado anterior y muestra aviso', async () => {
    const updateTask = vi.fn().mockRejectedValue(new ApiError({ status: 500 }))
    renderWithProviders(<TasksPage />, { repository: { listTasks: list(task('a')), updateTask } })
    await userEvent.click(await check('a'))
    expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo conectar con el servidor')
    expect(screen.getByRole('checkbox', { name: 'Completar «Tarea a»' })).not.toBeChecked()
    expect(screen.getByText('Tarea a')).toHaveAttribute('data-completed', 'false')
    await userEvent.click(screen.getByRole('button', { name: 'Cerrar' }))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('checkbox desactivado mientras el PATCH está pendiente', async () => {
    let resolve
    const updateTask = vi.fn(() => new Promise((r) => (resolve = r)))
    renderWithProviders(<TasksPage />, { repository: { listTasks: list(task('a'), task('b')), updateTask } })
    await userEvent.click(await check('a'))
    expect(screen.getByRole('checkbox', { name: 'Completar «Tarea a»' })).toBeDisabled()
    expect(screen.getByRole('checkbox', { name: 'Completar «Tarea b»' })).toBeEnabled()
    resolve(task('a', { completed: true }))
    await waitFor(() => expect(screen.getByRole('checkbox', { name: 'Completar «Tarea a»' })).toBeEnabled())
    expect(screen.getByRole('checkbox', { name: 'Completar «Tarea a»' })).toBeChecked()
  })

  it('toggle actualiza la tarea también en la búsqueda cacheada', async () => {
    const updateTask = vi.fn().mockResolvedValue(task('a', { completed: true }))
    const { queryClient } = renderWithProviders(<TasksPage />, {
      repository: { listTasks: list(task('a')), updateTask },
    })
    queryClient.setQueryData(['tasks', 'demo'], {
      pages: [{ items: [task('a')], nextCursor: null }],
      pageParams: [undefined],
    })
    await userEvent.click(await check('a'))
    await waitFor(() => expect(updateTask).toHaveBeenCalled())
    await waitFor(() =>
      expect(queryClient.getQueryData(['tasks', 'demo']).pages[0].items[0].completed).toBe(true),
    )
  })

  it('dos toggles concurrentes que fallan revierten cada uno solo su tarea', async () => {
    const rejects = {}
    const updateTask = vi.fn((id) => new Promise((_, rej) => (rejects[id] = rej)))
    renderWithProviders(<TasksPage />, { repository: { listTasks: list(task('a'), task('b')), updateTask } })
    await userEvent.click(await check('a'))
    await userEvent.click(await check('b'))
    await act(async () => rejects.a(new ApiError({ status: 500 })))
    expect(screen.getByRole('checkbox', { name: 'Completar «Tarea a»' })).not.toBeChecked()
    expect(screen.getByRole('checkbox', { name: 'Completar «Tarea b»' })).toBeChecked()
    await act(async () => rejects.b(new ApiError({ status: 500 })))
    expect(screen.getByRole('checkbox', { name: 'Completar «Tarea a»' })).not.toBeChecked()
    expect(screen.getByRole('checkbox', { name: 'Completar «Tarea b»' })).not.toBeChecked()
  })

  it('PATCH 404 quita la tarea y avisa', async () => {
    const updateTask = vi.fn().mockRejectedValue(new ApiError({ status: 404 }))
    renderWithProviders(<TasksPage />, { repository: { listTasks: list(task('a'), task('b')), updateTask } })
    await userEvent.click(await check('a'))
    expect(await screen.findByText('La tarea ya no existe')).toBeInTheDocument()
    expect(screen.queryByText('Tarea a')).not.toBeInTheDocument()
    expect(screen.getByText('Tarea b')).toBeInTheDocument()
  })

  it('429 con Retry-After 30 muestra el aviso de FE-30', async () => {
    const updateTask = vi.fn().mockRejectedValue(new ApiError({ status: 429, retryAfter: 30 }))
    renderWithProviders(<TasksPage />, { repository: { listTasks: list(task('a')), updateTask } })
    await userEvent.click(await check('a'))
    expect(await screen.findByText('Demasiadas peticiones, prueba en 30 s')).toBeInTheDocument()
  })
})

describe('TasksPage eliminar', () => {
  const del = (id) => screen.findByRole('button', { name: `Eliminar «Tarea ${id}»` })

  it('Eliminar → Cancelar no llama a deleteTask y devuelve el foco', async () => {
    const deleteTask = vi.fn()
    renderWithProviders(<TasksPage />, { repository: { listTasks: list(task('a')), deleteTask } })
    const trigger = await del('a')
    await userEvent.click(trigger)
    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByText('¿Eliminar "Tarea a"?')).toBeInTheDocument()
    await userEvent.click(within(dialog).getByRole('button', { name: 'Cancelar' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(deleteTask).not.toHaveBeenCalled()
    expect(trigger).toHaveFocus()
  })

  it('Escape cierra la confirmación y devuelve el foco', async () => {
    renderWithProviders(<TasksPage />, { repository: { listTasks: list(task('a')), deleteTask: vi.fn() } })
    const trigger = await del('a')
    await userEvent.click(trigger)
    await userEvent.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(trigger).toHaveFocus()
  })

  it('con el DELETE pendiente, Cancelar y Escape no cierran el diálogo', async () => {
    let resolveDelete
    const deleteTask = vi.fn().mockReturnValue(new Promise((r) => (resolveDelete = r)))
    renderWithProviders(<TasksPage />, { repository: { listTasks: list(task('a')), deleteTask } })
    await userEvent.click(await del('a'))
    const dialog = screen.getByRole('dialog')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Eliminar' }))
    await waitFor(() => expect(within(dialog).getByRole('button', { name: 'Cancelar' })).toBeDisabled())
    await userEvent.keyboard('{Escape}')
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    await act(async () => resolveDelete())
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })

  it('Eliminar → Confirmar → 204 quita la tarea', async () => {
    const deleteTask = vi.fn().mockResolvedValue(undefined)
    renderWithProviders(<TasksPage />, { repository: { listTasks: list(task('a'), task('b')), deleteTask } })
    await userEvent.click(await del('a'))
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Eliminar' }))
    expect(deleteTask).toHaveBeenCalledWith('a')
    await waitFor(() => expect(screen.queryByText('Tarea a')).not.toBeInTheDocument())
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByText('Tarea b')).toBeInTheDocument()
  })

  it('tras eliminar con éxito el foco pasa al encabezado «Tus tareas»', async () => {
    const deleteTask = vi.fn().mockResolvedValue(undefined)
    renderWithProviders(<TasksPage />, { repository: { listTasks: list(task('a'), task('b')), deleteTask } })
    await userEvent.click(await del('a'))
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Eliminar' }))
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Tus tareas' })).toHaveFocus())
  })

  it('DELETE 404 quita la tarea y avisa «La tarea ya no existe»', async () => {
    const deleteTask = vi.fn().mockRejectedValue(new ApiError({ status: 404 }))
    renderWithProviders(<TasksPage />, { repository: { listTasks: list(task('a'), task('b')), deleteTask } })
    await userEvent.click(await del('a'))
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Eliminar' }))
    expect(await screen.findByText('La tarea ya no existe')).toBeInTheDocument()
    expect(screen.queryByText('Tarea a')).not.toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('DELETE 404 deja el foco en el encabezado «Tus tareas», no en body', async () => {
    const deleteTask = vi.fn().mockRejectedValue(new ApiError({ status: 404 }))
    renderWithProviders(<TasksPage />, { repository: { listTasks: list(task('a'), task('b')), deleteTask } })
    await userEvent.click(await del('a'))
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Eliminar' }))
    expect(await screen.findByText('La tarea ya no existe')).toBeInTheDocument()
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Tus tareas' })).toHaveFocus())
  })

  it('otro error de DELETE cierra el diálogo, conserva la tarea y avisa', async () => {
    const deleteTask = vi.fn().mockRejectedValue(new ApiError({ status: 429, retryAfter: 30 }))
    renderWithProviders(<TasksPage />, { repository: { listTasks: list(task('a')), deleteTask } })
    await userEvent.click(await del('a'))
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Eliminar' }))
    expect(await screen.findByText('Demasiadas peticiones, prueba en 30 s')).toBeInTheDocument()
    expect(screen.getByText('Tarea a')).toBeInTheDocument()
  })
})
