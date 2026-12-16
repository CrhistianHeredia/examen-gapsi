import { describe, it, expect, vi } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import TasksPage from './TasksPage.jsx'
import { renderWithProviders } from '../../test/renderWithProviders.jsx'
import { ApiError } from '../api/ApiError.js'

const task = (id, title, description = '') => ({
  id,
  title,
  description,
  completed: false,
  createdAt: '2026-12-16T10:00:00',
})
const box = () => screen.getByLabelText('Buscar tareas')

describe('TasksPage búsqueda en el navegador', () => {
  it('escribir «nu» filtra al momento sin llamar a listTasks con q', async () => {
    const listTasks = vi.fn().mockResolvedValue({ items: [task('1', 'Nueva tarea'), task('2', 'Otra')], nextCursor: null })
    renderWithProviders(<TasksPage />, { repository: { listTasks } })
    await screen.findByText('Otra')
    await userEvent.type(box(), 'nu')
    expect(screen.getByText('Nueva tarea')).toBeInTheDocument()
    expect(screen.queryByText('Otra')).not.toBeInTheDocument()
    expect(listTasks).toHaveBeenCalledTimes(1)
    expect(listTasks).toHaveBeenCalledWith({ q: '', cursor: undefined })
  })

  it('acepta varias palabras sin mensaje de validación', async () => {
    const listTasks = vi.fn().mockResolvedValue({ items: [task('1', 'Comprar pan', 'dulce')], nextCursor: null })
    renderWithProviders(<TasksPage />, { repository: { listTasks } })
    await screen.findByText('Comprar pan')
    await userEvent.type(box(), 'pan-dulce x')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(box()).not.toHaveAttribute('aria-invalid')
  })

  it('con filtro y nextCursor, carga las páginas restantes y muestra coincidencias de la página 2', async () => {
    const listTasks = vi
      .fn()
      .mockResolvedValueOnce({ items: [task('1', 'Alfa')], nextCursor: 'c1' })
      .mockResolvedValueOnce({ items: [task('2', 'Beta')], nextCursor: 'c2' })
      .mockResolvedValueOnce({ items: [task('3', 'Alfonso')], nextCursor: null })
    renderWithProviders(<TasksPage />, { repository: { listTasks } })
    await screen.findByText('Alfa')
    await userEvent.type(box(), 'alf')
    expect(await screen.findByText('Alfonso')).toBeInTheDocument()
    expect(listTasks).toHaveBeenCalledTimes(3)
    expect(listTasks).toHaveBeenNthCalledWith(2, { q: '', cursor: 'c1' })
    expect(listTasks).toHaveBeenNthCalledWith(3, { q: '', cursor: 'c2' })
    expect(screen.queryByText('Beta')).not.toBeInTheDocument()
    expect(screen.queryByText('Buscando en todas tus tareas…')).not.toBeInTheDocument()
  })

  it('mientras carga páginas muestra «Buscando…» y no el estado vacío', async () => {
    let resolve2
    const listTasks = vi
      .fn()
      .mockResolvedValueOnce({ items: [task('1', 'Alfa')], nextCursor: 'c1' })
      .mockReturnValueOnce(new Promise((r) => (resolve2 = r)))
    renderWithProviders(<TasksPage />, { repository: { listTasks } })
    await screen.findByText('Alfa')
    await userEvent.type(box(), 'zzz')
    expect(await screen.findByText('Buscando en todas tus tareas…')).toBeInTheDocument()
    expect(screen.queryByText(/No hay tareas que coincidan/)).not.toBeInTheDocument()
    resolve2({ items: [], nextCursor: null })
    expect(await screen.findByText('No hay tareas que coincidan con «zzz».')).toBeInTheDocument()
    expect(screen.queryByText('Buscando en todas tus tareas…')).not.toBeInTheDocument()
  })

  it('sin coincidencias tras cargar todo: «No hay tareas que coincidan con «zzz».»', async () => {
    const listTasks = vi.fn().mockResolvedValue({ items: [task('1', 'Alfa')], nextCursor: null })
    renderWithProviders(<TasksPage />, { repository: { listTasks } })
    await screen.findByText('Alfa')
    await userEvent.type(box(), 'zzz')
    expect(await screen.findByText('No hay tareas que coincidan con «zzz».')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Agregar tarea' }).closest('main')).toBeTruthy()
    expect(screen.getAllByRole('button', { name: 'Agregar tarea' })).toHaveLength(1)
  })

  it('vaciar el buscador vuelve a la lista completa sin pedir páginas de nuevo', async () => {
    const listTasks = vi
      .fn()
      .mockResolvedValueOnce({ items: [task('1', 'Alfa')], nextCursor: 'c1' })
      .mockResolvedValueOnce({ items: [task('2', 'Beta')], nextCursor: null })
    renderWithProviders(<TasksPage />, { repository: { listTasks } })
    await screen.findByText('Alfa')
    await userEvent.type(box(), 'alf')
    await waitFor(() => expect(listTasks).toHaveBeenCalledTimes(2))
    await userEvent.clear(box())
    expect(await screen.findByText('Beta')).toBeInTheDocument()
    expect(screen.getByText('Alfa')).toBeInTheDocument()
    await userEvent.type(box(), 'bet')
    expect(screen.queryByText('Alfa')).not.toBeInTheDocument()
    expect(listTasks).toHaveBeenCalledTimes(2)
  })

  it('un fallo al cargar el resto se detiene y «Reintentar» llama a fetchNextPage', async () => {
    const listTasks = vi
      .fn()
      .mockResolvedValueOnce({ items: [task('1', 'Alfa')], nextCursor: 'c1' })
      .mockRejectedValueOnce(new ApiError({ status: 500 }))
      .mockResolvedValueOnce({ items: [task('2', 'Alfonso')], nextCursor: null })
    renderWithProviders(<TasksPage />, { repository: { listTasks } })
    await screen.findByText('Alfa')
    await userEvent.type(box(), 'alf')
    const retry = await screen.findByRole('button', { name: 'Reintentar' })
    // no insiste por su cuenta
    await new Promise((r) => setTimeout(r, 50))
    expect(listTasks).toHaveBeenCalledTimes(2)
    expect(screen.getByText('Alfa')).toBeInTheDocument()
    await userEvent.click(retry)
    expect(await screen.findByText('Alfonso')).toBeInTheDocument()
    expect(listTasks).toHaveBeenCalledTimes(3)
  })

  it('con filtro no usa el centinela del scroll infinito', async () => {
    const listTasks = vi.fn().mockResolvedValue({ items: [task('1', 'Alfa')], nextCursor: null })
    renderWithProviders(<TasksPage />, { repository: { listTasks } })
    await screen.findByText('Alfa')
    await userEvent.type(box(), 'alf')
    expect(document.querySelector('main [aria-hidden="true"].h-1')).toBeNull()
  })

  it('crear una tarea que coincide con el filtro activo la muestra filtrada', async () => {
    const listTasks = vi.fn().mockResolvedValue({ items: [task('1', 'Alfa'), task('2', 'Beta')], nextCursor: null })
    const createTask = vi.fn().mockResolvedValue(task('3', 'Alfajor'))
    renderWithProviders(<TasksPage />, { repository: { listTasks, createTask } })
    await screen.findByText('Alfa')
    await userEvent.type(box(), 'alf')
    await userEvent.click(screen.getByRole('button', { name: 'Agregar tarea' }))
    await userEvent.type(await screen.findByLabelText('Título'), 'Alfajor')
    await userEvent.click(screen.getByRole('button', { name: 'Agregar' }))
    expect(await screen.findByText('Alfajor')).toBeInTheDocument()
    expect(screen.queryByText('Beta')).not.toBeInTheDocument()
    expect(listTasks).toHaveBeenCalledTimes(1)
  })

  it('crear con una página automática en vuelo no pierde la tarea nueva', async () => {
    let resolve2
    const listTasks = vi
      .fn()
      .mockResolvedValueOnce({ items: [task('1', 'Alfa')], nextCursor: 'c1' })
      .mockReturnValueOnce(new Promise((r) => (resolve2 = r)))
      .mockResolvedValue({ items: [task('2', 'Alfonso')], nextCursor: null })
    const createTask = vi.fn().mockResolvedValue(task('3', 'Alfajor'))
    renderWithProviders(<TasksPage />, { repository: { listTasks, createTask } })
    await screen.findByText('Alfa')
    await userEvent.type(box(), 'alf')
    await waitFor(() => expect(listTasks).toHaveBeenCalledTimes(2))
    await userEvent.click(screen.getByRole('button', { name: 'Agregar tarea' }))
    await userEvent.type(await screen.findByLabelText('Título'), 'Alfajor')
    await userEvent.click(screen.getByRole('button', { name: 'Agregar' }))
    expect(await screen.findByText('Alfajor')).toBeInTheDocument()
    resolve2({ items: [task('2', 'Alfonso')], nextCursor: null })
    expect(await screen.findByText('Alfonso')).toBeInTheDocument()
    expect(screen.getByText('Alfajor')).toBeInTheDocument()
  })

  it('borrar con una página automática en vuelo no la deja reaparecer', async () => {
    let resolve2
    const listTasks = vi
      .fn()
      .mockResolvedValueOnce({ items: [task('1', 'Alfa'), task('9', 'Alfeñique')], nextCursor: 'c1' })
      .mockReturnValueOnce(new Promise((r) => (resolve2 = r)))
      .mockResolvedValue({ items: [task('2', 'Alfonso')], nextCursor: null })
    const deleteTask = vi.fn().mockResolvedValue(undefined)
    renderWithProviders(<TasksPage />, { repository: { listTasks, deleteTask } })
    await screen.findByText('Alfa')
    await userEvent.type(box(), 'alf')
    await waitFor(() => expect(listTasks).toHaveBeenCalledTimes(2))
    await userEvent.click(screen.getAllByRole('button', { name: /eliminar/i })[0])
    await userEvent.click(await screen.findByRole('button', { name: 'Eliminar' }))
    await waitFor(() => expect(deleteTask).toHaveBeenCalledWith('1'))
    resolve2({ items: [task('2', 'Alfonso')], nextCursor: null })
    expect(await screen.findByText('Alfonso')).toBeInTheDocument()
    expect(screen.queryByText('Alfa')).not.toBeInTheDocument()
  })

  it('«Reintentar» no está disponible mientras se reintenta la página', async () => {
    let resolve3
    const listTasks = vi
      .fn()
      .mockResolvedValueOnce({ items: [task('1', 'Alfa')], nextCursor: 'c1' })
      .mockRejectedValueOnce(new ApiError({ status: 500 }))
      .mockReturnValueOnce(new Promise((r) => (resolve3 = r)))
    renderWithProviders(<TasksPage />, { repository: { listTasks } })
    await screen.findByText('Alfa')
    await userEvent.type(box(), 'alf')
    await userEvent.click(await screen.findByRole('button', { name: 'Reintentar' }))
    await waitFor(() => expect(listTasks).toHaveBeenCalledTimes(3))
    expect(screen.queryByRole('button', { name: 'Reintentar' })).not.toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('Buscando en todas tus tareas…')
    resolve3({ items: [], nextCursor: null })
  })
})
