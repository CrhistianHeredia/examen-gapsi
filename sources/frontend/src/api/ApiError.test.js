import { describe, it, expect } from 'vitest'
import { ApiError, errorMessage } from './ApiError.js'

describe('errorMessage', () => {
  it('429 con retryAfter', () => {
    expect(errorMessage(new ApiError({ status: 429, retryAfter: 30 }))).toBe('Demasiadas peticiones, prueba en 30 s')
  })
  it('429 sin retryAfter', () => {
    expect(errorMessage(new ApiError({ status: 429 }))).toBe('Demasiadas peticiones, prueba en unos segundos')
  })
  it('0, 500 y 504', () => {
    for (const s of [0, 500, 504]) {
      expect(errorMessage(new ApiError({ status: s }))).toBe('No se pudo conectar con el servidor')
    }
  })
  it('otro 4xx usa detail, luego title', () => {
    expect(errorMessage(new ApiError({ status: 400, title: 'Bad Request', detail: 'Campos inválidos' }))).toBe('Campos inválidos')
    expect(errorMessage(new ApiError({ status: 404, title: 'Not Found' }))).toBe('Not Found')
  })
  it('no ApiError', () => {
    expect(errorMessage(new Error('x'))).toBe('No se pudo conectar con el servidor')
  })
  it('defaults', () => {
    const e = new ApiError({ status: 400, title: 'T' })
    expect(e.errors).toEqual([])
    expect(e.retryAfter).toBeNull()
    expect(e.message).toBe('T')
  })
})
