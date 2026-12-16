import { describe, it, expect, vi } from 'vitest'
import { createTasksRepository } from './tasksRepository.js'
import { ApiError } from './ApiError.js'

function fakeHttp(data = null) {
  return {
    request: vi.fn().mockResolvedValue({ status: 200, data, headers: new Headers() }),
  }
}

describe('createTasksRepository', () => {
  it('getMe pide GET /me y devuelve data', async () => {
    const user = { uid: 'u1' }
    const http = fakeHttp(user)
    const repo = createTasksRepository(http)

    await expect(repo.getMe()).resolves.toEqual(user)
    expect(http.request).toHaveBeenCalledWith('GET', '/me', {})
  })

  it('listTasks sin q ni cursor solo envía limit', async () => {
    const http = fakeHttp({ items: [], nextCursor: null })
    const repo = createTasksRepository(http)

    await repo.listTasks({ q: '', cursor: undefined })

    expect(http.request).toHaveBeenCalledWith('GET', '/tasks', { query: { limit: 20 } })
  })

  it('listTasks con q y cursor los envía y devuelve data', async () => {
    const page = { items: [{ id: 'a' }], nextCursor: 'xyz' }
    const http = fakeHttp(page)
    const repo = createTasksRepository(http)

    await expect(repo.listTasks({ q: 'demo', cursor: 'abc' })).resolves.toEqual(page)
    expect(http.request).toHaveBeenCalledWith('GET', '/tasks', {
      query: { limit: 20, q: 'demo', cursor: 'abc' },
    })
  })

  it('listTasks respeta un limit explícito', async () => {
    const http = fakeHttp({ items: [], nextCursor: null })
    const repo = createTasksRepository(http)

    await repo.listTasks({ limit: 5 })

    expect(http.request).toHaveBeenCalledWith('GET', '/tasks', { query: { limit: 5 } })
  })

  it('createTask hace POST /tasks con título recortado y devuelve data', async () => {
    const task = { id: 't1', title: 'Hola' }
    const http = fakeHttp(task)
    const repo = createTasksRepository(http)

    await expect(repo.createTask({ title: '  Hola  ', description: '' })).resolves.toEqual(task)
    expect(http.request).toHaveBeenCalledWith('POST', '/tasks', {
      body: { title: 'Hola', description: '' },
    })
  })

  it('createTask usa descripción vacía por defecto', async () => {
    const http = fakeHttp({ id: 't1' })
    const repo = createTasksRepository(http)

    await repo.createTask({ title: 'Hola' })

    expect(http.request).toHaveBeenCalledWith('POST', '/tasks', {
      body: { title: 'Hola', description: '' },
    })
  })

  it('updateTask hace PATCH /tasks/:id con completed y devuelve data', async () => {
    const task = { id: 'id1', completed: true }
    const http = fakeHttp(task)
    const repo = createTasksRepository(http)

    await expect(repo.updateTask('id1', { completed: true })).resolves.toEqual(task)
    expect(http.request).toHaveBeenCalledWith('PATCH', '/tasks/id1', {
      body: { completed: true },
    })
  })

  it('deleteTask hace DELETE con id codificado y no devuelve nada', async () => {
    const http = fakeHttp(null)
    const repo = createTasksRepository(http)

    await expect(repo.deleteTask('id/raro')).resolves.toBeUndefined()
    expect(http.request).toHaveBeenCalledWith('DELETE', '/tasks/id%2Fraro', {})
  })

  it('propaga los errores de http sin modificarlos', async () => {
    const err = new ApiError({ status: 404, title: 'Not Found' })
    const http = { request: vi.fn().mockRejectedValue(err) }
    const repo = createTasksRepository(http)

    await expect(repo.getMe()).rejects.toBe(err)
  })
})
