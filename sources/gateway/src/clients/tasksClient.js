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

/** 5xx del servicio Go: el gateway responde 500 sin el detalle interno (AD-7). */
export class UpstreamServerError extends Error {
  constructor(status) {
    super(`el servicio de tareas respondió ${status}`);
    this.status = status;
  }
}

/** Resuelve como `promise`, o rechaza en cuanto se aborta `signal`. */
function untilAborted(promise, signal) {
  return new Promise((resolve, reject) => {
    const onAbort = () => reject(new Error('abortado'));
    if (signal.aborted) onAbort();
    signal.addEventListener('abort', onAbort, { once: true });
    promise.then(resolve, reject).finally(() => signal.removeEventListener('abort', onAbort));
  });
}

/** Timeout hacia el servicio Go (AD-7, AD-11). */
export const DEFAULT_TIMEOUT_MS = 5000;
export const TIMEOUT_DETAIL = 'El servicio de tareas no respondió a tiempo';

// PATTERN: Adapter — traduce las llamadas del gateway (métodos JS) al HTTP
// interno del servicio Go: añade el token IAM, reenvía Authorization, query y
// body, y convierte las respuestas en objetos JS, UpstreamError o 504.
/**
 * @param {{
 *   baseUrl: string,
 *   fetch?: typeof globalThis.fetch,
 *   timeoutMs?: number,
 *   idToken?: () => Promise<string>,
 * }} opts `idToken` devuelve el ID token de Google de la cuenta del gateway
 *   (audiencia = URL del servicio Go). Sin él (local) no se envía el header IAM.
 */
export function createTasksClient({ baseUrl, fetch = globalThis.fetch, timeoutMs = DEFAULT_TIMEOUT_MS, idToken }) {
  const base = baseUrl.replace(/\/+$/, '');

  async function call(method, path, { authorization, trace, search = '', body }) {
    const headers = { authorization, accept: 'application/json' };
    if (trace) headers['x-cloud-trace-context'] = trace;
    if (body !== undefined) headers['content-type'] = 'application/json';

    // El timeout cubre el token IAM y la respuesta completa (headers y cuerpo);
    // al vencer se aborta la petición saliente.
    const controller = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeoutMs);

    let res;
    let text;
    try {
      // Cloud Run valida IAM con X-Serverless-Authorization y deja Authorization
      // (token de Firebase) intacto para el servicio Go (AD-1, AD-2).
      if (idToken) {
        headers['x-serverless-authorization'] = `Bearer ${await untilAborted(idToken(), controller.signal)}`;
      }
      res = await fetch(`${base}${path}${search}`, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: controller.signal,
      });
      text = await res.text();
    } catch (err) {
      if (timedOut) throw new ProblemError(504, TIMEOUT_DETAIL);
      throw err;
    } finally {
      clearTimeout(timer);
    }

    if (res.status >= 400 && res.status < 500) {
      throw new UpstreamError(res.status, text, res.headers.get('content-type') ?? undefined);
    }
    if (!res.ok) throw new UpstreamServerError(res.status);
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
