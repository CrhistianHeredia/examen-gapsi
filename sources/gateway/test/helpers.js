import { Writable } from 'node:stream';
import { vi } from 'vitest';
import { createApp } from '../src/app.js';
import { createLogger } from '../src/logger.js';

export const TOKEN = 'token-valido';
/** Token de un segundo usuario (u2). */
export const TOKEN_2 = 'token-valido-2';

/** Verificador falso: solo acepta TOKEN. */
export function fakeVerifier() {
  return {
    verifyIdToken: vi.fn(async (token) => {
      if (token === TOKEN) {
        return { uid: 'u1', name: 'Ana Pérez', email: 'ana@example.com', picture: 'https://example.com/a.png' };
      }
      if (token === TOKEN_2) return { uid: 'u2', name: 'Otro', email: 'otro@example.com' };
      throw new Error('invalid');
    }),
  };
}

/** TasksClient simulado. */
export function fakeTasksClient() {
  return { listTasks: vi.fn(), createTask: vi.fn(), updateTask: vi.fn(), deleteTask: vi.fn() };
}

/** Logger pino que guarda cada línea JSON en un array. */
export function memoryLogger() {
  const lines = [];
  const stream = new Writable({
    write(chunk, _enc, cb) {
      lines.push(...chunk.toString().trim().split('\n').map((l) => JSON.parse(l)));
      cb();
    },
  });
  return { logger: createLogger(stream), lines };
}

/** @param {{ corsOrigins?: string[], limits?: object, tasksClient?: object, graphiql?: boolean }} [opts] */
export function setup(opts = {}) {
  const verifier = fakeVerifier();
  const tasksClient = opts.tasksClient ?? fakeTasksClient();
  const { logger, lines } = memoryLogger();
  const app = createApp({
    verifier,
    tasksClient,
    logger,
    corsOrigins: opts.corsOrigins,
    limits: opts.limits,
    graphiql: opts.graphiql,
  });
  return { app, verifier, tasksClient, lines };
}
