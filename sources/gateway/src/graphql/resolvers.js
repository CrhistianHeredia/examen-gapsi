import { toGraphQLError } from './errors.js';
import { ProblemError } from '../errors/problem.js';

/**
 * Exige el usuario verificado por el middleware de auth (INV-2). Solo falta en
 * la página de GraphiQL local, que se sirve sin token.
 */
function requireUser(context) {
  if (!context.user?.uid) throw new ProblemError(401, 'Falta el token Bearer');
  return context.user;
}

/** Query de GET /tasks solo con los argumentos presentes (el cursor es opaco, AD-5). */
function searchFrom({ limit, cursor, q }) {
  const params = new URLSearchParams();
  if (limit !== undefined && limit !== null) params.set('limit', String(limit));
  if (cursor !== undefined && cursor !== null) params.set('cursor', cursor);
  if (q !== undefined && q !== null) params.set('q', q);
  const search = params.toString();
  return search ? `?${search}` : '';
}

// PATTERN: Facade/Proxy — los resolvers no tienen lógica de negocio: delegan en
// TasksClient (las mismas llamadas que las rutas REST) reenviando el token del
// usuario, y el servicio Go aplica las reglas y el aislamiento por uid (INV-1).
/**
 * @param {{
 *   tasksClient: ReturnType<typeof import('../clients/tasksClient.js').createTasksClient>,
 *   logger: import('pino').Logger,
 * }} deps
 */
export function createResolvers({ tasksClient, logger }) {
  /** Ejecuta `fn` con el usuario exigido y traduce cualquier error a GraphQL. */
  const guarded = (fn) => async (parent, args, context) => {
    try {
      requireUser(context);
      return await fn(args, context, parent);
    } catch (err) {
      throw toGraphQLError(err, { logger });
    }
  };

  return {
    Query: {
      // Claims del token verificado, sin llamar al servicio Go (AD-8).
      me: guarded((_args, context) => {
        const { uid, name, email, picture } = context.user;
        return { uid, name: name ?? '', email: email ?? '', picture: picture ?? null };
      }),
      tasks: guarded((args, { forwarded }) => tasksClient.listTasks({ ...forwarded, search: searchFrom(args) })),
    },
    Mutation: {
      createTask: guarded(({ input }, { forwarded }) =>
        tasksClient.createTask({
          ...forwarded,
          body: { title: input.title, description: input.description ?? '' },
        }),
      ),
      updateTask: guarded(({ id, completed }, { forwarded }) =>
        tasksClient.updateTask({ ...forwarded, id, body: { completed } }),
      ),
      deleteTask: guarded(async ({ id }, { forwarded }) => {
        await tasksClient.deleteTask({ ...forwarded, id });
        return true;
      }),
    },
  };
}
