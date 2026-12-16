import { GraphQLError } from 'graphql';
import { UpstreamError, UpstreamServerError } from '../clients/tasksClient.js';
import { ProblemError } from '../errors/problem.js';

export const UNEXPECTED_MESSAGE = 'Error inesperado';

/**
 * ¿Es un GraphQLError? Por etiqueta y no con instanceof: graphql 17 publica
 * builds distintos por condición de exportación (development/producción), y
 * Yoga puede cargar otra copia del módulo que la de este archivo.
 */
export function isGraphQLError(value) {
  return value instanceof Error && Object.prototype.toString.call(value) === '[object GraphQLError]';
}

/** Problem Details de un 4xx del servicio Go (cuerpo en texto); null si no es JSON. */
function parseProblem(body) {
  try {
    const parsed = JSON.parse(body);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

/** Error GraphQL con el status (y, si los hay, los errores por campo) en `extensions`. */
function graphQLError(message, status, errors) {
  const extensions = { status };
  if (Array.isArray(errors) && errors.length > 0) extensions.errors = errors;
  return new GraphQLError(message, { extensions });
}

// PATTERN: Adapter — traduce los errores del servicio de tareas y del gateway
// (Problem Details de UpstreamError, UpstreamServerError, ProblemError) al
// formato de GraphQL: `errors[]` con `extensions.status` y `extensions.errors`,
// sin el detalle interno en los 5xx (AD-7, REQ-47, REQ-48).
/**
 * @param {unknown} err
 * @param {{ logger: import('pino').Logger, route?: string }} deps
 * @returns {GraphQLError}
 */
export function toGraphQLError(err, { logger, route = '/graphql' }) {
  if (isGraphQLError(err)) return err;

  if (err instanceof UpstreamError) {
    const problem = parseProblem(err.body);
    const message = typeof problem?.detail === 'string' && problem.detail !== ''
      ? problem.detail
      : (typeof problem?.title === 'string' && problem.title) || err.message;
    return graphQLError(message, err.status, problem?.errors);
  }

  if (err instanceof UpstreamServerError) {
    logger.error({ upstream_status: err.status, route }, 'el servicio de tareas falló');
    return graphQLError(UNEXPECTED_MESSAGE, 500);
  }

  if (err instanceof ProblemError) {
    return graphQLError(err.detail ?? err.message, err.status, err.errors);
  }

  logger.error({ err: { message: err?.message, name: err?.name }, route }, 'error interno');
  return graphQLError(UNEXPECTED_MESSAGE, 500);
}

/**
 * Todo error de `errors[]` lleva `extensions.status`. Los de sintaxis,
 * validación o parseo de la petición (Yoga/graphql-js) no lo traen: reciben el
 * `extensions.http.status` de Yoga si existe, o 400; se conservan `code` y el
 * resto de `extensions`.
 */
export function withStatus(error) {
  const extensions = error.extensions ?? {};
  if (Number.isInteger(extensions.status)) return error;
  const httpStatus = Number(extensions.http?.status);
  const status = Number.isInteger(httpStatus) && httpStatus >= 400 ? httpStatus : 400;
  return new GraphQLError(error.message, {
    nodes: error.nodes,
    source: error.source,
    positions: error.positions,
    path: error.path,
    originalError: error.originalError,
    extensions: { ...extensions, status },
  });
}

/**
 * `maskError` de Yoga: los errores GraphQL propios (lanzados por los resolvers
 * con `toGraphQLError`) pasan tal cual; los de sintaxis/validación (sin
 * `originalError`) pasan con `extensions.status` (400 por defecto); cualquier
 * otro error inesperado se convierte en un 500 sin detalle.
 * @param {import('pino').Logger} logger
 */
export function createMaskError(logger) {
  return (error) => {
    if (isGraphQLError(error)) {
      const original = error.originalError;
      if (isGraphQLError(original)) return withStatus(error);
      if (!original) return withStatus(error);
      logger.error({ err: { message: original.message, name: original.name }, route: '/graphql' }, 'error interno');
      return new GraphQLError(UNEXPECTED_MESSAGE, {
        nodes: error.nodes,
        source: error.source,
        positions: error.positions,
        path: error.path,
        extensions: { status: 500 },
      });
    }
    logger.error({ err: { message: error?.message, name: error?.name }, route: '/graphql' }, 'error interno');
    return new GraphQLError(UNEXPECTED_MESSAGE, { extensions: { status: 500 } });
  };
}

/**
 * Plugin de Yoga: los errores de validación GraphQL no pasan por `maskError`;
 * este plugin les añade `extensions.status` (400) al terminar la validación.
 */
export function validationStatusPlugin() {
  return {
    onValidate: () => ({ result, setResult }) => {
      if (result.length > 0) setResult(result.map((e) => (isGraphQLError(e) ? withStatus(e) : e)));
    },
  };
}
