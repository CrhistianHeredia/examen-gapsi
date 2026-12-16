import express, { Router } from 'express';
import { createYoga } from 'graphql-yoga';
import { createGraphQLSchema } from './schema.js';
import { createMaskError, validationStatusPlugin } from './errors.js';
import { GRAPHQL_PATH, graphqlOperation, isGraphQLPath, MAX_FIELDS_PER_OPERATION, OPERATION_KIND } from './operationKind.js';
import { ProblemError } from '../errors/problem.js';

export { GRAPHQL_PATH };

/** Tipos de contenido que se parsean (y se aceptan) en POST /graphql. */
const JSON_TYPES = ['application/json', 'application/graphql+json'];

/**
 * Parseo JSON de /graphql. Va antes de los límites por uid para que estos vean
 * el documento GraphQL; el express.json global ya no lo reparsea (req._body).
 */
export function graphqlJsonParser() {
  return express.json({ limit: '64kb', type: JSON_TYPES });
}

export const TOO_MANY_FIELDS_DETAIL =
  'Una operación GraphQL admite como máximo 1 campo de mutation y 1 campo tasks';

/**
 * Solo GET y POST (GET sin mutations); otro método → 405.
 * Como máximo 1 campo de mutation o 1 `tasks` por operación (contados por clave
 * de respuesta, siguiendo alias y fragmentos), para que una operación GraphQL
 * equivalga 1 a 1 con una petición REST. Va antes de los límites por uid: si se
 * supera responde 400 sin gastar límite ni llamar al servicio de tareas.
 * @returns {import('express').RequestHandler}
 */
export function graphqlFieldLimit() {
  return (req, _res, next) => {
    if (!isGraphQLPath(req.path)) {
      next();
      return;
    }
    // Solo GET y POST, y GET solo para queries: otros métodos (QUERY, PUT…) o una
    // mutation por GET llegarían a Yoga sin clasificar o gastando límite → 405.
    if (req.method !== 'GET' && req.method !== 'POST') {
      next(new ProblemError(405, '/graphql solo admite GET y POST'));
      return;
    }
    const { kind, fieldCount } = graphqlOperation(req);
    if (req.method === 'GET' && kind === OPERATION_KIND.WRITE) {
      next(new ProblemError(405, 'Las mutations requieren POST'));
      return;
    }
    const tooMany = kind !== OPERATION_KIND.NONE && fieldCount > MAX_FIELDS_PER_OPERATION;
    next(tooMany ? new ProblemError(400, TOO_MANY_FIELDS_DETAIL) : undefined);
  };
}

/**
 * GET /graphql pidiendo HTML con GraphiQL activo: la página se sirve sin token
 * (el token se pega en la pestaña Headers de GraphiQL).
 */
export function isGraphiQLPageRequest(req, graphiql) {
  // Misma regla que Yoga para servir GraphiQL: el Accept literal incluye text/html
  // (`text/*` pasaría req.accepts pero Yoga ejecutaría la query sin token).
  return (
    Boolean(graphiql) &&
    req.method === 'GET' &&
    isGraphQLPath(req.path) &&
    (req.get('accept') ?? '').includes('text/html') &&
    req.accepts(['json', 'html']) === 'html'
  );
}

/**
 * Router de POST /graphql (GraphQL Yoga sobre Express), REQ-40 … REQ-51.
 * @param {{
 *   tasksClient: ReturnType<typeof import('../clients/tasksClient.js').createTasksClient>,
 *   logger: import('pino').Logger,
 *   graphiql?: boolean,
 *   schemaPath?: string,
 * }} deps
 */
export function createGraphQLRouter({ tasksClient, logger, graphiql = false, schemaPath }) {
  const yoga = createYoga({
    schema: createGraphQLSchema({ tasksClient, logger, schemaPath }),
    graphqlEndpoint: GRAPHQL_PATH,
    graphiql,
    landingPage: false,
    // CORS y logs los resuelve la cadena del gateway (REQ-37, REQ-16).
    cors: false,
    logging: false,
    multipart: false,
    maskedErrors: { maskError: createMaskError(logger) },
    plugins: [validationStatusPlugin()],
    context: ({ req }) => ({
      user: req.user,
      forwarded: { authorization: req.get('authorization'), trace: req.get('x-cloud-trace-context') },
    }),
  });

  // Ruta exacta: /GRAPHQL o /graphql/ no llegan a Yoga (404 Problem Details).
  const router = Router({ caseSensitive: true, strict: true });
  // Solo JSON: otros formatos que Yoga aceptaría (application/graphql,
  // formularios) no pasarían por la clasificación de los límites por uid.
  router.post(GRAPHQL_PATH, (req, _res, next) => {
    next(req.is(JSON_TYPES) ? undefined : new ProblemError(415, 'POST /graphql requiere Content-Type application/json'));
  });
  // Ruta exacta (no app.use con prefijo): Yoga ve la URL completa y el log
  // registra la ruta /graphql.
  router.all(GRAPHQL_PATH, (req, res) => yoga(req, res));
  return router;
}
