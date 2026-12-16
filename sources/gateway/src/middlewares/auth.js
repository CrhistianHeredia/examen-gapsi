import { ProblemError } from '../errors/problem.js';
import { isGraphiQLPageRequest } from '../graphql/router.js';

/**
 * Verifica "Authorization: Bearer <ID token de Firebase>" (AD-1). El uid y los
 * claims salen solo del token verificado (INV-2) y quedan en req.user.
 * Única excepción: con GraphiQL activo (solo en local), la página HTML de
 * GET /graphql se sirve sin token; los resolvers siguen exigiendo req.user.
 * @param {{ verifyIdToken: (token: string) => Promise<Record<string, any>> }} verifier
 * @param {{ graphiql?: boolean }} [opts]
 */
export function createAuth(verifier, { graphiql = false } = {}) {
  return async (req, _res, next) => {
    if (isGraphiQLPageRequest(req, graphiql)) {
      next();
      return;
    }
    // Exactamente "Bearer <token>", sin espacios dentro del token: la misma
    // regla que aplica el servicio Go, para que ambas capas acepten lo mismo.
    const match = /^bearer +(\S+)\s*$/i.exec(req.get('authorization') ?? '');
    if (!match) {
      next(new ProblemError(401, 'Falta el token Bearer'));
      return;
    }
    try {
      const claims = await verifier.verifyIdToken(match[1]);
      if (!claims?.uid) throw new Error('token sin uid');
      req.user = claims;
      next();
    } catch {
      next(new ProblemError(401, 'Token inválido o expirado'));
    }
  };
}
