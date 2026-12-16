import { describe, it, expect, vi, afterEach } from 'vitest'
import { createHttpClient } from './httpClient.js'
import { ApiError } from './ApiError.js'

const json = (obj, status = 200, headers = {}) =>
  new Response(JSON.stringify(obj), { status, headers: { 'Content-Type': 'application/json', ...headers } })

function setup(...responses) {
  const fetchMock = vi.fn()
  for (const r of responses) {
    r instanceof Error ? fetchMock.mockRejectedValueOnce(r) : fetchMock.mockResolvedValueOnce(r)
  }
  vi.stubGlobal('fetch', fetchMock)
  const getToken = vi.fn(async (force) => (force ? 't2' : 't1'))
  const onUnauthorized = vi.fn()
  const client = createHttpClient({ baseUrl: 'http://localhost:8080', getToken, onUnauthorized })
  return { fetchMock, getToken, onUnauthorized, client }
}

afterEach(() => vi.unstubAllGlobals())

describe('httpClient', () => {
  it('envía Bearer y la query sin vacíos', async () => {
    const { client, fetchMock } = setup(json({ items: [] }))
    await client.request('GET', '/tasks', { query: { limit: 20, q: '', cursor: undefined, x: null } })
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe('http://localhost:8080/tasks?limit=20')
    expect(init.headers.Authorization).toBe('Bearer t1')
  })

  it('201 devuelve data y headers', async () => {
    const { client } = setup(json({ id: 'a' }, 201, { Location: '/tasks/a' }))
    const res = await client.request('POST', '/tasks', { body: { title: 'x' } })
    expect(res.status).toBe(201)
    expect(res.data).toEqual({ id: 'a' })
    expect(res.headers.get('Location')).toBe('/tasks/a')
  })

  it('envía el body como JSON', async () => {
    const { client, fetchMock } = setup(json({}, 201))
    await client.request('POST', '/tasks', { body: { title: 'x' } })
    const init = fetchMock.mock.calls[0][1]
    expect(init.headers['Content-Type']).toBe('application/json')
    expect(init.body).toBe('{"title":"x"}')
  })

  it('204 devuelve data null', async () => {
    const { client } = setup(new Response(null, { status: 204 }))
    const res = await client.request('DELETE', '/tasks/a')
    expect(res.status).toBe(204)
    expect(res.data).toBeNull()
  })

  it('400 problem+json → ApiError con errors', async () => {
    const { client } = setup(json({ type: 't', title: 'Bad Request', status: 400, detail: 'Campos inválidos', errors: [{ field: 'title', message: 'obligatorio' }] }, 400, { 'Content-Type': 'application/problem+json' }))
    const err = await client.request('POST', '/tasks', { body: {} }).catch((e) => e)
    expect(err).toBeInstanceOf(ApiError)
    expect(err.status).toBe(400)
    expect(err.errors[0].field).toBe('title')
  })

  it('error no JSON usa statusText', async () => {
    const { client } = setup(new Response('boom', { status: 502, statusText: 'Bad Gateway' }))
    const err = await client.request('GET', '/tasks').catch((e) => e)
    expect(err).toBeInstanceOf(ApiError)
    expect(err.status).toBe(502)
    expect(err.title).toBe('Bad Gateway')
  })

  it('429 lee Retry-After', async () => {
    const { client } = setup(json({ title: 'Too Many', status: 429 }, 429, { 'Retry-After': '30' }))
    const err = await client.request('GET', '/tasks').catch((e) => e)
    expect(err.retryAfter).toBe(30)
  })

  it('401 reintenta una vez con getToken(true)', async () => {
    const { client, fetchMock, getToken } = setup(json({ title: 'Unauthorized', status: 401 }, 401), json({ items: [] }))
    const res = await client.request('GET', '/tasks')
    expect(res.status).toBe(200)
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(fetchMock.mock.calls[1][1].headers.Authorization).toBe('Bearer t2')
    expect(getToken).toHaveBeenLastCalledWith(true)
  })

  it('401 dos veces → onUnauthorized y lanza', async () => {
    const { client, fetchMock, onUnauthorized } = setup(json({ title: 'U', status: 401 }, 401), json({ title: 'U', status: 401 }, 401))
    const err = await client.request('GET', '/tasks').catch((e) => e)
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(onUnauthorized).toHaveBeenCalledTimes(1)
    expect(err.status).toBe(401)
  })

  it('fallo de red → ApiError status 0', async () => {
    const { client } = setup(new TypeError('Failed to fetch'))
    const err = await client.request('GET', '/tasks').catch((e) => e)
    expect(err).toBeInstanceOf(ApiError)
    expect(err.status).toBe(0)
    expect(err.title).toBe('Network Error')
  })

  it('si getToken rechaza (sin sesión) no llama a fetch ni a onUnauthorized', async () => {
    const { client, getToken, fetchMock, onUnauthorized } = setup()
    getToken.mockRejectedValue(new ApiError({ status: 401, title: 'Unauthorized' }))
    await expect(client.request('GET', '/tasks')).rejects.toMatchObject({ status: 401 })
    expect(fetchMock).not.toHaveBeenCalled()
    expect(onUnauthorized).not.toHaveBeenCalled()
  })
})
