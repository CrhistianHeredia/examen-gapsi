import { ApiError } from './ApiError.js'

function buildUrl(baseUrl, path, query) {
  const url = new URL(baseUrl + path)
  for (const [k, v] of Object.entries(query ?? {})) {
    if (v === undefined || v === null || v === '') continue
    url.searchParams.set(k, String(v))
  }
  return url.toString()
}

async function parseJson(res) {
  const text = await res.text()
  if (!text) return null
  try {
    return JSON.parse(text)
  } catch {
    return null
  }
}

async function toApiError(res) {
  const body = await parseJson(res)
  const ra = parseInt(res.headers.get('Retry-After'), 10)
  return new ApiError({
    status: res.status,
    title: body?.title ?? res.statusText,
    detail: body?.detail,
    errors: body?.errors ?? [],
    retryAfter: Number.isInteger(ra) ? ra : null,
  })
}

export function createHttpClient({ baseUrl, getToken, onUnauthorized }) {
  async function send(method, path, { query, body } = {}, forceRefresh) {
    const headers = { Authorization: `Bearer ${await getToken(forceRefresh)}` }
    const init = { method, headers }
    if (body !== undefined) {
      headers['Content-Type'] = 'application/json'
      init.body = JSON.stringify(body)
    }
    try {
      return await fetch(buildUrl(baseUrl, path, query), init)
    } catch {
      throw new ApiError({ status: 0, title: 'Network Error' })
    }
  }

  async function request(method, path, opts) {
    let res = await send(method, path, opts, false)
    if (res.status === 401) {
      // Un solo reintento con token renovado; nunca en bucle
      res = await send(method, path, opts, true)
      if (res.status === 401) {
        onUnauthorized?.()
        throw await toApiError(res)
      }
    }
    if (!res.ok) throw await toApiError(res)
    return { status: res.status, data: await parseJson(res), headers: res.headers }
  }

  return { request }
}
