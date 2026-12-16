import { Kind, parse } from 'graphql';

export const GRAPHQL_PATH = '/graphql';

/**
 * ¿La ruta es exactamente la de GraphQL? Sin variantes (`/GRAPHQL`, `/graphql/`):
 * el router GraphQL es estricto y sensible a mayúsculas, así que esas variantes
 * no gastan límite y terminan en el 404 Problem Details de la cadena.
 */
export const isGraphQLPath = (path) => path === GRAPHQL_PATH;

/** Clase de una operación GraphQL para los límites por uid (REQ-49, REQ-50). */
export const OPERATION_KIND = Object.freeze({ READ: 'read', WRITE: 'write', NONE: 'none' });

/** Campo de primer nivel de Query que cuenta como lectura (equivale a GET /tasks). */
const READ_FIELD = 'tasks';

/** Máximo de campos por operación: 1 mutation o 1 `tasks` (equivalencia 1 a 1 con REST). */
export const MAX_FIELDS_PER_OPERATION = 1;

/**
 * Recorre los campos de primer nivel de una selección, siguiendo fragmentos
 * inline y spreads (con protección contra ciclos), y llama a `visit` con cada
 * campo. El ejecutor fusiona los campos con la misma clave de respuesta (alias
 * o nombre), así que quien cuenta debe contar claves distintas.
 */
function visitRootFields(selectionSet, fragments, visit, seen = new Set()) {
  for (const sel of selectionSet?.selections ?? []) {
    if (sel.kind === Kind.FIELD) visit(sel);
    else if (sel.kind === Kind.INLINE_FRAGMENT) visitRootFields(sel.selectionSet, fragments, visit, seen);
    else if (sel.kind === Kind.FRAGMENT_SPREAD) {
      const name = sel.name.value;
      if (seen.has(name)) continue;
      seen.add(name);
      visitRootFields(fragments.get(name)?.selectionSet, fragments, visit, seen);
    }
  }
}

const NO_OPERATION = Object.freeze({ kind: OPERATION_KIND.NONE, fieldCount: 0 });

/**
 * Analiza la operación que se va a ejecutar, en una sola pasada:
 * - `kind`: `mutation` → escritura; `query` que pide `tasks` → lectura; el resto
 *   (solo `me`, introspección) → ninguna.
 * - `fieldCount`: campos que llaman al servicio de tareas, contados por clave de
 *   respuesta (un alias no cambia el nombre del campo): en una mutation, sus
 *   campos de primer nivel (sin los de introspección `__*`); en una query, los
 *   `tasks`.
 * Elige la operación por `operationName` (o la única del documento), igual que
 * el ejecutor. Un documento inválido o ambiguo → ninguna: Yoga responde el error
 * sin llamar al servicio de tareas.
 * @param {unknown} query
 * @param {unknown} [operationName]
 * @returns {{ kind: 'read' | 'write' | 'none', fieldCount: number }}
 */
export function analyzeOperation(query, operationName) {
  if (typeof query !== 'string' || query.trim() === '') return NO_OPERATION;
  let document;
  try {
    document = parse(query);
  } catch {
    return NO_OPERATION;
  }
  const operations = [];
  const fragments = new Map();
  for (const def of document.definitions) {
    if (def.kind === Kind.OPERATION_DEFINITION) operations.push(def);
    else if (def.kind === Kind.FRAGMENT_DEFINITION) fragments.set(def.name.value, def);
  }
  const op =
    typeof operationName === 'string' && operationName !== ''
      ? operations.find((o) => o.name?.value === operationName)
      : operations.length === 1
        ? operations[0]
        : undefined;
  if (!op || op.operation === 'subscription') return NO_OPERATION;

  const isMutation = op.operation === 'mutation';
  const keys = new Set();
  visitRootFields(op.selectionSet, fragments, (field) => {
    const name = field.name.value;
    const counts = isMutation ? !name.startsWith('__') : name === READ_FIELD;
    if (counts) keys.add(field.alias?.value ?? name);
  });

  if (isMutation) return { kind: OPERATION_KIND.WRITE, fieldCount: keys.size };
  return { kind: keys.size > 0 ? OPERATION_KIND.READ : OPERATION_KIND.NONE, fieldCount: keys.size };
}

/** Solo la clase de la operación (lectura, escritura o ninguna). */
export function classifyOperation(query, operationName) {
  return analyzeOperation(query, operationName).kind;
}

/**
 * Análisis de la petición a /graphql, calculado una vez y guardado en la request.
 * Fuente: el body JSON en POST y la query string en GET.
 * @param {import('express').Request} req
 */
export function graphqlOperation(req) {
  if (req.graphqlOperation) return req.graphqlOperation;
  const source = req.method === 'GET' ? req.query : req.body;
  const params = source && typeof source === 'object' && !Array.isArray(source) ? source : {};
  req.graphqlOperation = analyzeOperation(params.query, params.operationName);
  return req.graphqlOperation;
}

/** Clase de la petición a /graphql (para los límites por uid). */
export function graphqlOperationKind(req) {
  return graphqlOperation(req).kind;
}
