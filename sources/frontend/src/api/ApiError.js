// Error de la API con los campos de Problem Details
export class ApiError extends Error {
  constructor({ status, title, detail, errors = [], retryAfter = null } = {}) {
    super(detail ?? title ?? 'Error')
    this.name = 'ApiError'
    this.status = status
    this.title = title
    this.detail = detail
    this.errors = errors
    this.retryAfter = retryAfter
  }
}

const SERVER_DOWN = 'No se pudo conectar con el servidor'

// Texto para el usuario según el tipo de error
export function errorMessage(err) {
  if (!(err instanceof ApiError)) return SERVER_DOWN
  if (err.status === 429) {
    return err.retryAfter != null
      ? `Demasiadas peticiones, prueba en ${err.retryAfter} s`
      : 'Demasiadas peticiones, prueba en unos segundos'
  }
  if (err.status === 0 || err.status >= 500) return SERVER_DOWN
  return err.detail || err.title || SERVER_DOWN
}
