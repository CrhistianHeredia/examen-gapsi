import { Writable } from 'node:stream';
import { vi } from 'vitest';
import { createApp } from '../src/app.js';
import { createLogger } from '../src/logger.js';

export const TOKEN = 'token-valido';

/** Verificador falso: solo acepta TOKEN. */
export function fakeVerifier() {
  return {
    verifyIdToken: vi.fn(async (token) => {
      if (token !== TOKEN) throw new Error('invalid');
      return { uid: 'u1', name: 'Ana Pérez', email: 'ana@example.com', picture: 'https://example.com/a.png' };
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

export function setup() {
  const verifier = fakeVerifier();
  const tasksClient = fakeTasksClient();
  const { logger, lines } = memoryLogger();
  const app = createApp({ verifier, tasksClient, logger });
  return { app, verifier, tasksClient, lines };
}
