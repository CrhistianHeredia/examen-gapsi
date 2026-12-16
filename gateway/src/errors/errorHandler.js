import { ProblemError, sendProblem } from './problem.js';
import { UpstreamError, UpstreamServerError } from '../clients/tasksClient.js';

/** Traduce un item de express-openapi-validator a {field, message}. */
function toFieldError(item) {
  // path llega como "/body/title", "/query/limit" o "/body" (p. ej. campo extra).
  const segments = String(item.path ?? '').split('/').filter(Boolean);
  let field = segments.slice(1).join('.') || segments[0] || 'request';
  if (item.errorCode?.startsWith('additionalProperties') && item.params?.additionalProperty) {
    field = item.params.additionalProperty;
  }
  return { field, message: item.message };
}

/**
 * Último eslabón de la cadena: todo error termina en Problem Details.
 * - 4xx del servicio Go: se reenvían sin cambios (AD-7).
 * - Errores de validación del contrato: 400 con errors[{field, message}].
 * - 5xx del servicio Go: 500 genérico; se registra el status interno.
 * - 429 (límites) y 504 (timeout) llegan como ProblemError.
 * - Cualquier otro: 500 genérico, sin exponer el detalle interno.
 */
export function createErrorHandler({ logger }) {
  // eslint-disable-next-line no-unused-vars
  return (err, req, res, _next) => {
    const instance = req.path;

    if (err instanceof UpstreamError) {
      res.status(err.status);
      if (err.contentType) res.type(err.contentType);
      res.send(err.body);
      return;
    }

    if (err instanceof UpstreamServerError) {
      logger.error({ upstream_status: err.status, route: instance }, 'el servicio de tareas falló');
      sendProblem(res, 500, { detail: 'Error inesperado', instance });
      return;
    }

    if (err instanceof ProblemError) {
      sendProblem(res, err.status, { detail: err.detail, errors: err.errors, instance });
      return;
    }

    // JSON mal formado (express.json).
    if (err?.type === 'entity.parse.failed') {
      sendProblem(res, 400, { detail: 'El cuerpo no es un JSON válido', instance });
      return;
    }
    if (err?.type === 'entity.too.large') {
      sendProblem(res, 413, { detail: 'El cuerpo es demasiado grande', instance });
      return;
    }

    // express-openapi-validator (400, 404, 405, 415...).
    const status = Number(err?.status);
    if (Number.isInteger(status) && status >= 400 && status < 500) {
      const errors = Array.isArray(err.errors) ? err.errors.map(toFieldError) : undefined;
      const detail = status === 400 ? 'La petición contiene campos inválidos' : err.message;
      sendProblem(res, status, { detail, errors: status === 400 ? errors : undefined, instance });
      return;
    }

    logger.error({ err: { message: err?.message, name: err?.name }, route: instance }, 'error interno');
    sendProblem(res, 500, { detail: 'Error inesperado', instance });
  };
}
