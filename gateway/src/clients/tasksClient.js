// Cliente HTTP hacia el servicio Go (rutas internas = rutas públicas /tasks).
import { ProblemError } from '../errors/problem.js';

/**
 * Ruta interna de una tarea. "." y ".." son segmentos de punto para WHATWG URL
 * (también codificados como %2E): fetch los resolvería a otra ruta del Go. No
 * pueden ser IDs de Firestore, así que se responde 404 sin llamar al servicio.
 */
function taskPath(id) {
  if (id === '.' || id === '..') throw new ProblemError(404, 'La tarea no existe');
  return `/tasks/${encodeURIComponent(id)}`;
}

/** 4xx del servicio Go: el gateway lo reenvía sin cambios (AD-7). */
export class UpstreamError extends Error {
  constructor(status, body, contentType) {
    super(`el servicio de tareas respondió ${status}`);
    this.status = status;
    this.body = body;
    this.contentType = contentType;
  }
}

// PATTERN: Adapter — traduce las llamadas del gateway (métodos JS) al HTTP
// interno del servicio Go: reenvía Authorization, query y body, y convierte las
// respuestas en objetos JS o en UpstreamError.
/**
 * @param {{ baseUrl: string, fetch?: typeof globalThis.fetch }} opts
 */
export function createTasksClient({ baseUrl, fetch = globalThis.fetch }) {
  const base = baseUrl.replace(/\/+$/, '');

  async function call(method, path, { authorization, trace, search = '', body }) {
    const headers = { authorization, accept: 'application/json' };
    if (trace) headers['x-cloud-trace-context'] = trace;
    if (body !== undefined) headers['content-type'] = 'application/json';

    const res = await fetch(`${base}${path}${search}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await res.text();
    if (res.status >= 400 && res.status < 500) {
      throw new UpstreamError(res.status, text, res.headers.get('content-type') ?? undefined);
    }
    if (!res.ok) {
      // 5xx: el manejador central responde 500 genérico (el mapeo dedicado es de la historia 4).
      throw new Error(`el servicio de tareas respondió ${res.status}`);
    }
    return text ? JSON.parse(text) : undefined;
  }

  return {
    /** GET /tasks reenviando la query tal cual (el cursor es opaco, AD-5). */
    listTasks: ({ authorization, trace, search }) => call('GET', '/tasks', { authorization, trace, search }),
    /** POST /tasks; devuelve la tarea creada. */
    createTask: ({ authorization, trace, body }) => call('POST', '/tasks', { authorization, trace, body }),
    /** PATCH /tasks/{id} con {completed}; devuelve la tarea actualizada. */
    updateTask: ({ authorization, trace, id, body }) =>
      call('PATCH', taskPath(id), { authorization, trace, body }),
    /** DELETE /tasks/{id}; el 204 no tiene cuerpo, así que resuelve a undefined. */
    deleteTask: ({ authorization, trace, id }) =>
      call('DELETE', taskPath(id), { authorization, trace }),
  };
}
