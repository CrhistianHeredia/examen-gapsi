import { describe, it, expect, vi } from 'vitest'
import { screen, within, waitFor, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import TasksPage from './TasksPage.jsx'
import { renderWithProviders } from '../../test/renderWithProviders.jsx'
import { ApiError } from '../api/ApiError.js'

const old = { id: 'a', title: 'Vieja', description: '', completed: false, createdAt: '2026-12-16T10:00:00' }
const created = { id: 'n', title: 'Nueva', description: 'd', completed: false, createdAt: '2026-12-16T11:00:00' }
const listTasks = () => vi.fn().mockResolvedValue({ items: [old], nextCursor: null })
const open = () => userEvent.click(screen.getByRole('button', { name: 'Agregar tarea' }))
const submit = async (title = 'Nueva') => {
  await userEvent.type(screen.getByLabelText('Título'), title)
  await userEvent.click(screen.getByRole('button', { name: 'Agregar' }))
}

// jsdom: React escucha la variante con prefijo de animationend
const animationEnd = (el) => fireEvent(el, new Event('webkitAnimationEnd', { bubbles: true }))

describe('alta de tareas en diálogo', () => {
  it('la pantalla no muestra el formulario; el botón «Agregar tarea» está en la fila del buscador', async () => {
    renderWithProviders(<TasksPage />, { repository: { listTasks: listTasks() } })
    await screen.findByText('Vieja')
    expect(screen.queryByLabelText('Título')).not.toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    const button = screen.getByRole('button', { name: 'Agregar tarea' })
    expect(button.parentElement).toBe(screen.getByLabelText('Buscar tareas').closest('div.flex'))
  })

  it('pulsar «Agregar tarea» abre «Nueva tarea» con el foco en Título', async () => {
    renderWithProviders(<TasksPage />, { repository: { listTasks: listTasks() } })
    await screen.findByText('Vieja')
    await open()
    expect(screen.getByRole('dialog', { name: 'Nueva tarea' })).toBeInTheDocument()
    expect(screen.getByLabelText('Título')).toHaveFocus()
  })

  it('201 → el diálogo se cierra, la tarea sale primera y el foco vuelve a «Agregar tarea»', async () => {
    const createTask = vi.fn().mockResolvedValue(created)
    renderWithProviders(<TasksPage />, { repository: { listTasks: listTasks(), createTask } })
    await screen.findByText('Vieja')
    await open()
    await submit()
    expect(createTask).toHaveBeenCalledWith({ title: 'Nueva', description: '' })
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    await screen.findByText('Nueva')
    expect(within(screen.getAllByRole('listitem')[0]).getByText('Nueva')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Agregar tarea' })).toHaveFocus()
  })

  it('429 → «Demasiadas peticiones, prueba en 30 s» dentro del diálogo, que conserva lo escrito', async () => {
    const createTask = vi.fn().mockRejectedValue(new ApiError({ status: 429, title: 'Too many', retryAfter: 30 }))
    renderWithProviders(<TasksPage />, { repository: { listTasks: listTasks(), createTask } })
    await screen.findByText('Vieja')
    await open()
    await submit()
    const dialog = screen.getByRole('dialog')
    expect(await within(dialog).findByText('Demasiadas peticiones, prueba en 30 s')).toBeInTheDocument()
    expect(within(dialog).getByLabelText('Título')).toHaveValue('Nueva')
  })

  it('Escape y «Cancelar» cierran sin crear; al reabrir los campos están vacíos', async () => {
    const createTask = vi.fn()
    renderWithProviders(<TasksPage />, { repository: { listTasks: listTasks(), createTask } })
    await screen.findByText('Vieja')
    await open()
    await userEvent.type(screen.getByLabelText('Título'), 'algo')
    await userEvent.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    await open()
    expect(screen.getByLabelText('Título')).toHaveValue('')
    await userEvent.type(screen.getByLabelText('Título'), 'otro')
    await userEvent.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    await open()
    expect(screen.getByLabelText('Título')).toHaveValue('')
    expect(createTask).not.toHaveBeenCalled()
  })

  it('con la creación en curso Escape no cierra y «Cancelar» está desactivado', async () => {
    let resolve
    const createTask = vi.fn().mockReturnValue(new Promise((r) => (resolve = r)))
    renderWithProviders(<TasksPage />, { repository: { listTasks: listTasks(), createTask } })
    await screen.findByText('Vieja')
    await open()
    await submit()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Cancelar' })).toBeDisabled())
    await userEvent.keyboard('{Escape}')
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    resolve(created)
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })

  it('400 con errors[title] muestra el mensaje bajo el título dentro del diálogo', async () => {
    const err = new ApiError({ status: 400, title: 'Bad', errors: [{ field: 'title', message: 'Título inválido' }] })
    const createTask = vi.fn().mockRejectedValue(err)
    renderWithProviders(<TasksPage />, { repository: { listTasks: listTasks(), createTask } })
    await screen.findByText('Vieja')
    await open()
    await submit()
    const dialog = screen.getByRole('dialog')
    expect(await within(dialog).findByText('Título inválido')).toBeInTheDocument()
    expect(within(dialog).getByLabelText('Título')).toHaveValue('Nueva')
  })

  it('400 con errors[title] devuelve el foco al Título', async () => {
    const err = new ApiError({ status: 400, title: 'Bad', errors: [{ field: 'title', message: 'Título inválido' }] })
    renderWithProviders(<TasksPage />, { repository: { listTasks: listTasks(), createTask: vi.fn().mockRejectedValue(err) } })
    await screen.findByText('Vieja')
    await open()
    await submit()
    const dialog = screen.getByRole('dialog')
    await within(dialog).findByText('Título inválido')
    await waitFor(() => expect(within(dialog).getByLabelText('Título')).toHaveFocus())
  })

  it('400 solo con errors[description] devuelve el foco a Descripción', async () => {
    const err = new ApiError({ status: 400, title: 'Bad', errors: [{ field: 'description', message: 'Descripción inválida' }] })
    renderWithProviders(<TasksPage />, { repository: { listTasks: listTasks(), createTask: vi.fn().mockRejectedValue(err) } })
    await screen.findByText('Vieja')
    await open()
    await submit()
    const dialog = screen.getByRole('dialog')
    await within(dialog).findByText('Descripción inválida')
    await waitFor(() => expect(within(dialog).getByLabelText('Descripción')).toHaveFocus())
  })

  it('estado vacío sin búsqueda muestra «Agregar tarea» y abre el diálogo; con búsqueda no', async () => {
    const list = vi.fn(({ q }) => Promise.resolve({ items: q ? [] : [], nextCursor: null }))
    renderWithProviders(<TasksPage />, { repository: { listTasks: list } })
    await screen.findByText('Aún no tienes tareas. Crea la primera.')
    expect(screen.getAllByRole('button', { name: 'Agregar tarea' })).toHaveLength(2)
    await userEvent.click(screen.getAllByRole('button', { name: 'Agregar tarea' })[1])
    expect(screen.getByRole('dialog', { name: 'Nueva tarea' })).toBeInTheDocument()
    await userEvent.keyboard('{Escape}')
    await userEvent.type(screen.getByLabelText('Buscar tareas'), 'pan')
    await screen.findByText('No hay tareas que coincidan con «pan».')
    expect(screen.getAllByRole('button', { name: 'Agregar tarea' })).toHaveLength(1)
  })

  it('crear desde el estado vacío con 201 deja el foco en el botón «Agregar tarea» de la barra', async () => {
    const list = vi.fn().mockResolvedValueOnce({ items: [], nextCursor: null }).mockResolvedValue({ items: [created], nextCursor: null })
    const createTask = vi.fn().mockResolvedValue(created)
    renderWithProviders(<TasksPage />, { repository: { listTasks: list, createTask } })
    await screen.findByText('Aún no tienes tareas. Crea la primera.')
    await userEvent.click(screen.getAllByRole('button', { name: 'Agregar tarea' })[1])
    await submit()
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    await screen.findByText('Nueva')
    expect(screen.getByRole('button', { name: 'Agregar tarea' })).toHaveFocus()
  })

  it('tras un 429 el foco vuelve al campo Título', async () => {
    const createTask = vi.fn().mockRejectedValue(new ApiError({ status: 429, title: 'x', retryAfter: 30 }))
    renderWithProviders(<TasksPage />, { repository: { listTasks: listTasks(), createTask } })
    await screen.findByText('Vieja')
    await open()
    await submit()
    await screen.findByText('Demasiadas peticiones, prueba en 30 s')
    await waitFor(() => expect(screen.getByLabelText('Título')).toHaveFocus())
  })

  it('500 → «No se pudo conectar con el servidor» en el diálogo, que sigue abierto con lo escrito', async () => {
    const createTask = vi.fn().mockRejectedValue(new ApiError({ status: 500, title: 'Boom' }))
    renderWithProviders(<TasksPage />, { repository: { listTasks: listTasks(), createTask } })
    await screen.findByText('Vieja')
    await open()
    await submit()
    const dialog = screen.getByRole('dialog')
    expect(await within(dialog).findByText('No se pudo conectar con el servidor')).toBeInTheDocument()
    expect(within(dialog).getByLabelText('Título')).toHaveValue('Nueva')
  })

  it('400 sin mensajes para title/description muestra el mensaje general en el diálogo', async () => {
    const err = new ApiError({ status: 400, title: 'Solicitud inválida', errors: [{ field: 'otro', message: 'x' }] })
    const createTask = vi.fn().mockRejectedValue(err)
    renderWithProviders(<TasksPage />, { repository: { listTasks: listTasks(), createTask } })
    await screen.findByText('Vieja')
    await open()
    await submit()
    expect(await within(screen.getByRole('dialog')).findByRole('alert')).toHaveTextContent('Solicitud inválida')
  })

  it('las tarjetas cargadas tienen fade-in; tras crear, la nueva tiene task-in', async () => {
    const createTask = vi.fn().mockResolvedValue(created)
    renderWithProviders(<TasksPage />, { repository: { listTasks: listTasks(), createTask } })
    await screen.findByText('Vieja')
    expect(screen.getAllByRole('listitem')[0]).toHaveClass('motion-safe:animate-fade-in')
    await open()
    await submit()
    await screen.findByText('Nueva')
    const [nueva, vieja] = screen.getAllByRole('listitem')
    expect(nueva).toHaveClass('motion-safe:animate-task-in')
    expect(vieja).toHaveClass('motion-safe:animate-fade-in')
    // limpiar el id no cambia la clase: sería reiniciar la animación (parpadeo)
    animationEnd(nueva)
    expect(screen.getAllByRole('listitem')[0]).toBe(nueva)
    expect(nueva).toHaveClass('motion-safe:animate-task-in')
    expect(nueva).not.toHaveClass('motion-safe:animate-fade-in')
  })

  it('creada con un filtro que no coincide, al limpiar el filtro la tarjeta usa fade-in (no task-in)', async () => {
    const createTask = vi.fn().mockResolvedValue(created)
    renderWithProviders(<TasksPage />, { repository: { listTasks: listTasks(), createTask } })
    await screen.findByText('Vieja')
    await userEvent.type(screen.getByLabelText('Buscar tareas'), 'zzz')
    await open()
    await submit()
    await waitFor(() => expect(createTask).toHaveBeenCalled())
    await new Promise((r) => setTimeout(r, 600))
    await userEvent.clear(screen.getByLabelText('Buscar tareas'))
    const nueva = (await screen.findByText('Nueva')).closest('li')
    expect(nueva).toHaveClass('motion-safe:animate-fade-in')
    expect(nueva).not.toHaveClass('motion-safe:animate-task-in')
  })
})
