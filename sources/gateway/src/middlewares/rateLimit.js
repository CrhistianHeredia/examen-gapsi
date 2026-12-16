import { rateLimit } from 'express-rate-limit';
import { ProblemError } from '../errors/problem.js';
import { graphqlOperationKind, isGraphQLPath, OPERATION_KIND } from '../graphql/operationKind.js';

/** Topes de AD-10 (peticiones por ventana de 1 min). Los tests pueden reducirlos. */
export const DEFAULT_LIMITS = Object.freeze({ windowMs: 60_000, ip: 300, reads: 120, writes: 30 });

export const RATE_LIMIT_DETAIL = 'Se superó el límite de peticiones; reintenta más tarde';

const TASKS_PATH = /^\/tasks(\/|$)/;
const WRITE_METHODS = new Set(['POST', 'PATCH', 'DELETE']);

// En /graphql cuenta la operación, no el método HTTP (REQ-49, REQ-50): `tasks`
// es una lectura, una mutation es una escritura y solo `me`/introspección no
// cuenta. Mismos contadores que GET /tasks y POST/PATCH/DELETE /tasks.
const isGraphQL = (req) => isGraphQLPath(req.path) && req.user !== undefined;
const isRead = (req) =>
  (req.method === 'GET' && TASKS_PATH.test(req.path)) ||
  (isGraphQL(req) && graphqlOperationKind(req) === OPERATION_KIND.READ);
const isWrite = (req) =>
  (WRITE_METHODS.has(req.method) && TASKS_PATH.test(req.path)) ||
  (isGraphQL(req) && graphqlOperationKind(req) === OPERATION_KIND.WRITE);

/**
 * Limitador en memoria (AD-10). Emite los headers `RateLimit`/`RateLimit-Policy`
 * (draft IETF 8, con el nombre de la política) y, al bloquear, `Retry-After`.
 * El 429 sigue la cadena hasta el manejador central → Problem Details (INV-3).
 */
function limiter({ name, windowMs, limit, keyGenerator, skip }) {
  return rateLimit({
    windowMs,
    limit,
    identifier: name,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    ...(keyGenerator && { keyGenerator }),
    ...(skip && { skip }),
    handler: (_req, _res, next) => next(new ProblemError(429, RATE_LIMIT_DETAIL)),
  });
}

/**
 * Límite por IP, antes de verificar el token (protege también la verificación).
 * La IP sale de req.ip, que respeta `trust proxy` = 1 (Cloud Run: el último
 * salto de X-Forwarded-For lo añade el Google Front End).
 */
export function createIpRateLimit({ windowMs, ip }) {
  return limiter({ name: 'por-ip', windowMs, limit: ip });
}

/**
 * Límites por usuario, después de auth: el uid sale de req.user (token
 * verificado, INV-2), nunca de la petición. Lecturas = GET /tasks y la query
 * GraphQL `tasks`; escrituras = POST/PATCH/DELETE en /tasks y las mutations
 * GraphQL. GET /me y la query GraphQL que solo pide `me` no cuentan.
 * @returns {import('express').RequestHandler[]}
 */
export function createUserRateLimits({ windowMs, reads, writes }) {
  const byUid = (req) => `uid:${req.user.uid}`;
  return [
    limiter({ name: 'por-usuario-lecturas', windowMs, limit: reads, keyGenerator: byUid, skip: (req) => !isRead(req) }),
    limiter({ name: 'por-usuario-escrituras', windowMs, limit: writes, keyGenerator: byUid, skip: (req) => !isWrite(req) }),
  ];
}
