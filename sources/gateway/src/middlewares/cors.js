import cors from 'cors';

/**
 * CORS restringido a los orígenes permitidos (Firebase Hosting en producción,
 * REQ-37). Va antes de auth para que el preflight OPTIONS no exija token. Un
 * origen no listado no recibe `Access-Control-Allow-Origin`, así que el
 * navegador bloquea la respuesta.
 * @param {string[]} origins
 */
export function createCors(origins) {
  const allowed = new Set(origins);
  return cors({
    origin: (origin, cb) => cb(null, origin !== undefined && allowed.has(origin)),
    methods: ['GET', 'POST', 'PATCH', 'DELETE'],
    allowedHeaders: ['Authorization', 'Content-Type'],
    exposedHeaders: ['Location', 'RateLimit', 'RateLimit-Policy', 'Retry-After'],
    maxAge: 600,
  });
}

/** Lista separada por comas (variable CORS_ORIGIN) → array sin vacíos. */
export function parseOrigins(value) {
  return String(value ?? '')
    .split(',')
    .map((o) => o.trim().replace(/\/+$/, ''))
    .filter(Boolean);
}
