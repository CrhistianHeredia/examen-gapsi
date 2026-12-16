import express from 'express';
import compression from 'compression';
import { createRequestLogger } from './middlewares/requestLogger.js';
import { createCors } from './middlewares/cors.js';
import { createIpRateLimit, createUserRateLimits, DEFAULT_LIMITS } from './middlewares/rateLimit.js';
import { createAuth } from './middlewares/auth.js';
import { createValidator } from './middlewares/validator.js';
import { createMeRouter } from './routes/me.js';
import { createTasksRouter } from './routes/tasks.js';
import { createGraphQLRouter, graphqlFieldLimit, graphqlJsonParser, GRAPHQL_PATH } from './graphql/router.js';
import { createErrorHandler } from './errors/errorHandler.js';
import { ProblemError } from './errors/problem.js';

/**
 * Construye la app Express. Recibe sus dependencias para que los tests no
 * necesiten Firebase ni el servicio Go.
 * @param {{
 *   verifier: { verifyIdToken: (token: string) => Promise<Record<string, any>> },
 *   tasksClient: ReturnType<typeof import('./clients/tasksClient.js').createTasksClient>,
 *   logger: import('pino').Logger,
 *   apiSpec?: string,
 *   corsOrigins?: string[],
 *   limits?: Partial<typeof DEFAULT_LIMITS>,
 *   graphiql?: boolean,
 * }} deps `graphiql` sirve GraphiQL en GET /graphql (solo en local, REQ-51).
 */
export function createApp({ verifier, tasksClient, logger, apiSpec, corsOrigins = [], limits = {}, graphiql = false }) {
  const app = express();
  app.disable('x-powered-by');
  // Un solo proxy delante (Google Front End en Cloud Run): req.ip es el último
  // salto de X-Forwarded-For. express-rate-limit v8 rechaza `true`.
  app.set('trust proxy', 1);
  const rateLimits = { ...DEFAULT_LIMITS, ...limits };

  // PATTERN: Chain of Responsibility — cada middleware atiende su parte (log,
  // compresión, CORS, límites, auth, parseo, GraphQL, validación del contrato, ruta) y
  // pasa la petición o un error al siguiente eslabón; el último convierte
  // cualquier error en Problem Details.
  app.use(createRequestLogger(logger));
  app.use(compression());
  app.use(createCors(corsOrigins));
  app.use(createIpRateLimit(rateLimits));
  app.use(createAuth(verifier, { graphiql }));
  // El JSON de /graphql se parsea antes de los límites por uid, que clasifican
  // la operación GraphQL (lectura, escritura o ninguna).
  app.use(GRAPHQL_PATH, graphqlJsonParser());
  // Más de 1 mutation o más de 1 tasks por operación → 400, sin gastar límite.
  app.use(graphqlFieldLimit());
  app.use(createUserRateLimits(rateLimits));
  app.use(express.json({ limit: '64kb' }));
  // GraphQL va antes del validador, que rechaza las rutas que no están en openapi.yaml.
  app.use(createGraphQLRouter({ tasksClient, logger, graphiql }));
  app.use(createValidator(apiSpec));
  app.use(createMeRouter());
  app.use(createTasksRouter(tasksClient));
  app.use((_req, _res, next) => next(new ProblemError(404, 'Ruta no encontrada')));
  app.use(createErrorHandler({ logger }));

  return app;
}
