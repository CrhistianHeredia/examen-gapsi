import { fileURLToPath } from 'node:url';
import * as OpenApiValidator from 'express-openapi-validator';

/** Ruta por defecto del contrato fuente de verdad (INV-3). */
export const DEFAULT_API_SPEC = fileURLToPath(new URL('../../../../oas/openapi.yaml', import.meta.url));

/**
 * Valida la forma de cada request contra oas/openapi.yaml (AD-3). Los errores
 * siguen la cadena hasta el manejador central, que responde 400 con
 * errors[{field, message}]. La seguridad ya la resolvió el middleware de auth.
 */
export function createValidator(apiSpec = DEFAULT_API_SPEC) {
  return OpenApiValidator.middleware({
    apiSpec,
    validateRequests: { allErrors: true },
    validateResponses: false,
    validateSecurity: false,
  });
}
