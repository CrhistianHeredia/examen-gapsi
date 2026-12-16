import express from 'express';
import { createRequestLogger } from './middlewares/requestLogger.js';
import { createAuth } from './middlewares/auth.js';
import { createValidator } from './middlewares/validator.js';
import { createMeRouter } from './routes/me.js';
import { createTasksRouter } from './routes/tasks.js';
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
 * }} deps
 */
export function createApp({ verifier, tasksClient, logger, apiSpec }) {
  const app = express();
  app.disable('x-powered-by');

  // PATTERN: Chain of Responsibility — cada middleware atiende su parte (log,
  // auth, parseo, validación del contrato, ruta) y pasa la petición o un error
  // al siguiente eslabón; el último convierte cualquier error en Problem Details.
  app.use(createRequestLogger(logger));
  app.use(createAuth(verifier));
  app.use(express.json({ limit: '64kb' }));
  app.use(createValidator(apiSpec));
  app.use(createMeRouter());
  app.use(createTasksRouter(tasksClient));
  app.use((_req, _res, next) => next(new ProblemError(404, 'Ruta no encontrada')));
  app.use(createErrorHandler({ logger }));

  return app;
}
