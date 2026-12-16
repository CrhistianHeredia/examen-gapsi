import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createSchema } from 'graphql-yoga';
import { createResolvers } from './resolvers.js';

/** Ruta del esquema SDL, fuente de verdad de la API GraphQL (REQ-40). */
export const DEFAULT_GRAPHQL_SCHEMA = fileURLToPath(new URL('../../../../oas/schema.graphql', import.meta.url));

/** Lee el SDL de oas/schema.graphql. */
export function loadTypeDefs(path = DEFAULT_GRAPHQL_SCHEMA) {
  return readFileSync(path, 'utf8');
}

/**
 * Esquema ejecutable: el SDL del contrato más los resolvers que delegan en TasksClient.
 * @param {Parameters<typeof createResolvers>[0] & { schemaPath?: string }} deps
 */
export function createGraphQLSchema({ tasksClient, logger, schemaPath }) {
  return createSchema({ typeDefs: loadTypeDefs(schemaPath), resolvers: createResolvers({ tasksClient, logger }) });
}
