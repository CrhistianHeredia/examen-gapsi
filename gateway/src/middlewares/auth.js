import { ProblemError } from '../errors/problem.js';

/**
 * Verifica "Authorization: Bearer <ID token de Firebase>" (AD-1). El uid y los
 * claims salen solo del token verificado (INV-2) y quedan en req.user.
 * @param {{ verifyIdToken: (token: string) => Promise<Record<string, any>> }} verifier
 */
export function createAuth(verifier) {
  return async (req, _res, next) => {
    const header = req.get('authorization') ?? '';
    const [scheme, token] = header.split(' ');
    if (scheme?.toLowerCase() !== 'bearer' || !token?.trim()) {
      next(new ProblemError(401, 'Falta el token Bearer'));
      return;
    }
    try {
      const claims = await verifier.verifyIdToken(token.trim());
      if (!claims?.uid) throw new Error('token sin uid');
      req.user = claims;
      next();
    } catch {
      next(new ProblemError(401, 'Token inválido o expirado'));
    }
  };
}
