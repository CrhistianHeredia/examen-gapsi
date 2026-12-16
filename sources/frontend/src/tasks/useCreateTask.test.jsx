import { describe, it, expect, vi } from 'vitest'
import { screen, within, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import TasksPage from '../containers/TasksPage.jsx'
import { renderWithProviders } from '../../test/renderWithProviders.jsx'
import { ApiError } from '../api/ApiError.js'

const old = { id: 'a', title: 'Vieja', description: '', completed: false, createdAt: '2026-12-16T10:00:00' }
const created = { id: 'n', title: 'Nueva', description: 'd', completed: false, createdAt: '2026-12-16T11:00:00' }
const listTasks = () => vi.fn().mockResolvedValue({ items: [old], nextCursor: null })

const fill = async (title = 'Nueva') => {
  await userEvent.click(await screen.findByRole('button', { name: 'Agregar tarea' }))
  await userEvent.type(await screen.findByLabelText('Título'), title)
  await userEvent.click(screen.getByRole('button', { name: 'Agregar' }))
}

describe('crear tarea', () => {
  it('201 → la tarea sale primera y el diálogo se cierra', async () => {
    const createTask = vi.fn().mockResolvedValue(created)
    renderWithProviders(<TasksPage />, { repository: { listTasks: listTasks(), createTask } })
    await screen.findByText('Vieja')
    await fill()
    expect(createTask).toHaveBeenCalledWith({ title: 'Nueva', description: '' })
    await screen.findByText('Nueva')
    const items = screen.getAllByRole('listitem')
    expect(within(items[0]).getByText('Nueva')).toBeInTheDocument()
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })

  it('400 con errors[title] muestra el mensaje bajo el título', async () => {
    const err = new ApiError({ status: 400, title: 'Bad', errors: [{ field: 'title', message: 'Título inválido' }] })
    const createTask = vi.fn().mockRejectedValue(err)
    renderWithProviders(<TasksPage />, { repository: { listTasks: listTasks(), createTask } })
    await screen.findByText('Vieja')
    await fill()
    expect(await screen.findByText('Título inválido')).toBeInTheDocument()
    expect(screen.getByLabelText('Título')).toHaveValue('Nueva')
  })

  it('otro error muestra aviso en el diálogo y se descarta al cerrarlo', async () => {
    const createTask = vi.fn().mockRejectedValue(new ApiError({ status: 500, title: 'Boom' }))
    renderWithProviders(<TasksPage />, { repository: { listTasks: listTasks(), createTask } })
    await screen.findByText('Vieja')
    await fill()
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Agregar tarea' }))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('doble clic en Agregar → createTask llamado 1 vez', async () => {
    let resolve
    const createTask = vi.fn().mockReturnValue(new Promise((r) => (resolve = r)))
    renderWithProviders(<TasksPage />, { repository: { listTasks: listTasks(), createTask } })
    await screen.findByText('Vieja')
    await userEvent.click(screen.getByRole('button', { name: 'Agregar tarea' }))
    await userEvent.type(screen.getByLabelText('Título'), 'Nueva')
    await userEvent.dblClick(screen.getByRole('button', { name: 'Agregar' }))
    expect(createTask).toHaveBeenCalledTimes(1)
    resolve(created)
  })

  it('crear solo antepone la tarea a la lista completa, sin tocar otras claves', async () => {
    const createTask = vi.fn().mockResolvedValue(created)
    const list = listTasks()
    const { queryClient } = renderWithProviders(<TasksPage />, { repository: { listTasks: list, createTask } })
    await screen.findByText('Vieja')
    await fill()
    await screen.findByText('Nueva')
    expect(queryClient.getQueryData(['tasks', '']).pages[0].items[0]).toEqual(created)
    expect(list).toHaveBeenCalledTimes(1)
  })

  it('crear durante la carga inicial no cancela la primera petición', async () => {
    let resolveList
    const list = vi.fn().mockReturnValue(new Promise((r) => (resolveList = r)))
    const createTask = vi.fn().mockResolvedValue(created)
    renderWithProviders(<TasksPage />, { repository: { listTasks: list, createTask } })
    await fill()
    await waitFor(() => expect(createTask).toHaveBeenCalled())
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    resolveList({ items: [created, old], nextCursor: null })
    expect(await screen.findByText('Nueva')).toBeInTheDocument()
    expect(screen.queryByText('Cargando…')).not.toBeInTheDocument()
    expect(list).toHaveBeenCalledTimes(1)
  })
})
