import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createTasksClient } from '../src/clients/tasksClient.js';
import { setup, TOKEN, TOKEN_2 } from './helpers.js';

const auth = { Authorization: `Bearer ${TOKEN}` };
const auth2 = { Authorization: `Bearer ${TOKEN_2}` };
const HOSTING = 'https://gipsatest-cb903.web.app';
const task = { id: 'abc', title: 't', description: '', completed: false, createdAt: '2026-12-16T15:04:05Z' };

/** Problem Details de api/openapi.yaml (INV-3). */
function expectProblem(res, status) {
  expect(res.status).toBe(status);
  expect(res.headers['content-type']).toMatch(/application\/problem\+json/);
  expect(res.body).toMatchObject({ type: 'about:blank', status });
  expect(typeof res.body.title).toBe('string');
}

/** 429 con los headers del contrato: RateLimit de la política y Retry-After en segundos. */
function expectRateLimited(res, policy) {
  expectProblem(res, 429);
  expect(res.body.title).toBe('Too Many Requests');
  expect(res.headers.ratelimit).toMatch(new RegExp(`"${policy}"; r=0; t=\\d+`));
  expect(res.headers['retry-after']).toMatch(/^\d+$/);
}

async function repeat(n, fn) {
  const out = [];
  for (let i = 0; i < n; i++) out.push(await fn(i));
  return out;
}

describe('límite por IP (REQ-25, REQ-34)', () => {
  it('la petición 301 en un minuto desde una IP → 429 Problem con RateLimit y Retry-After', async () => {
    const { app } = setup();
    const res = await repeat(301, () => request(app).get('/me'));
    expect(res.slice(0, 300).every((r) => r.status === 401)).toBe(true);
    expectRateLimited(res[300], 'por-ip');
  });

  it('usa la IP real tras un proxy (X-Forwarded-For, trust proxy de un salto)', async () => {
    const { app } = setup();
    await repeat(300, () => request(app).get('/me').set(auth).set('X-Forwarded-For', '1.1.1.1'));
    const blocked = await request(app).get('/me').set(auth).set('X-Forwarded-For', '1.1.1.1');
    expectRateLimited(blocked, 'por-ip');

    const other = await request(app).get('/me').set(auth).set('X-Forwarded-For', '2.2.2.2');
    expect(other.status).toBe(200);
  });

  it('el límite por IP corre antes de auth: no se verifica el token al bloquear', async () => {
    const { app, verifier } = setup({ limits: { ip: 2 } });
    await repeat(2, () => request(app).get('/me').set(auth));
    const res = await request(app).get('/me').set(auth);
    expectRateLimited(res, 'por-ip');
    expect(verifier.verifyIdToken).toHaveBeenCalledTimes(2);
  });
});

describe('límite de lecturas por uid (REQ-26)', () => {
  it('el GET /tasks 121 → 429; GET /me sigue en 200', async () => {
    const { app, tasksClient } = setup();
    tasksClient.listTasks.mockResolvedValue({ items: [], nextCursor: null });

    const res = await repeat(121, () => request(app).get('/tasks').set(auth));
    expect(res.slice(0, 120).every((r) => r.status === 200)).toBe(true);
    expectRateLimited(res[120], 'por-usuario-lecturas');
    expect(tasksClient.listTasks).toHaveBeenCalledTimes(120);

    const me = await request(app).get('/me').set(auth);
    expect(me.status).toBe(200);
    expect(me.body.uid).toBe('u1');
  });

  it('el uid del límite sale del token verificado, no de la petición (INV-2)', async () => {
    const { app, tasksClient } = setup({ limits: { reads: 1 } });
    tasksClient.listTasks.mockResolvedValue({ items: [], nextCursor: null });
    await request(app).get('/tasks').set(auth);
    const res = await request(app).get('/tasks?uid=u2').set(auth).set('X-User-Id', 'u2');
    expect(res.status).toBe(429);
  });
});

describe('límite de escrituras por uid (REQ-27)', () => {
  it('el POST /tasks 31 → 429; otro uid sigue creando (201)', async () => {
    const { app, tasksClient } = setup();
    tasksClient.createTask.mockResolvedValue(task);

    const res = await repeat(31, () => request(app).post('/tasks').set(auth).send({ title: 'x' }));
    expect(res.slice(0, 30).every((r) => r.status === 201)).toBe(true);
    expectRateLimited(res[30], 'por-usuario-escrituras');
    expect(tasksClient.createTask).toHaveBeenCalledTimes(30);

    const other = await request(app).post('/tasks').set(auth2).send({ title: 'x' });
    expect(other.status).toBe(201);
  });

  it('PATCH y DELETE cuentan como escrituras; las lecturas no', async () => {
    const { app, tasksClient } = setup();
    tasksClient.createTask.mockResolvedValue(task);
    tasksClient.updateTask.mockResolvedValue({ ...task, completed: true });
    tasksClient.deleteTask.mockResolvedValue(undefined);
    tasksClient.listTasks.mockResolvedValue({ items: [], nextCursor: null });

    await repeat(10, () => request(app).post('/tasks').set(auth).send({ title: 'x' }));
    await repeat(10, () => request(app).patch('/tasks/abc').set(auth).send({ completed: true }));
    await repeat(10, () => request(app).delete('/tasks/abc').set(auth));
    expect((await request(app).get('/tasks').set(auth)).status).toBe(200);

    const res = await request(app).delete('/tasks/abc').set(auth);
    expectRateLimited(res, 'por-usuario-escrituras');
  });
});

describe('servicio Go lento o caído (REQ-28, REQ-29)', () => {
  it('sin respuesta antes del timeout → 504 Problem Details', async () => {
    const fetch = vi.fn(
      (_url, init) =>
        new Promise((_resolve, reject) => {
          init.signal.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
        }),
    );
    const tasksClient = createTasksClient({ baseUrl: 'http://go:8081', fetch, timeoutMs: 50 });
    const { app } = setup({ tasksClient });

    const res = await request(app).get('/tasks').set(auth);
    expectProblem(res, 504);
    expect(res.body).toMatchObject({ title: 'Gateway Timeout', detail: 'El servicio de tareas no respondió a tiempo' });
    expect(fetch.mock.calls[0][1].signal.aborted).toBe(true);
  });

  it('503 con detalle interno → 500 sin el detalle; se registra el status', async () => {
    const fetch = vi.fn(async () => new Response('detalle interno: pool agotado', { status: 503 }));
    const tasksClient = createTasksClient({ baseUrl: 'http://go:8081', fetch });
    const { app, lines } = setup({ tasksClient });

    const res = await request(app).post('/tasks').set(auth).send({ title: 'x' });
    expectProblem(res, 500);
    expect(res.text).not.toContain('pool');
    expect(lines).toEqual(expect.arrayContaining([expect.objectContaining({ severity: 'ERROR', upstream_status: 503 })]));
  });
});

describe('compresión gzip (REQ-36)', () => {
  it('GET /tasks con Accept-Encoding: gzip y respuesta > 1 kB → Content-Encoding: gzip', async () => {
    const { app, tasksClient } = setup();
    const items = Array.from({ length: 20 }, (_, i) => ({ ...task, id: `t${i}`, title: `Tarea número ${i}` }));
    tasksClient.listTasks.mockResolvedValue({ items, nextCursor: null });

    const res = await request(app).get('/tasks').set(auth).set('Accept-Encoding', 'gzip');
    expect(res.status).toBe(200);
    expect(res.headers['content-encoding']).toBe('gzip');
    expect(res.body.items).toHaveLength(20);
  });

  it('sin Accept-Encoding no se comprime', async () => {
    const { app, tasksClient } = setup();
    const items = Array.from({ length: 20 }, (_, i) => ({ ...task, id: `t${i}` }));
    tasksClient.listTasks.mockResolvedValue({ items, nextCursor: null });
    const res = await request(app).get('/tasks').set(auth).set('Accept-Encoding', 'identity');
    expect(res.headers['content-encoding']).toBeUndefined();
  });
});

describe('CORS (REQ-37)', () => {
  it('origen no permitido → sin Access-Control-Allow-Origin', async () => {
    const { app } = setup({ corsOrigins: [HOSTING] });
    const res = await request(app).get('/me').set(auth).set('Origin', 'https://evil.example');
    expect(res.status).toBe(200);
    expect(res.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('origen de Hosting → Access-Control-Allow-Origin y headers de límite expuestos', async () => {
    const { app } = setup({ corsOrigins: [HOSTING] });
    const res = await request(app).get('/me').set(auth).set('Origin', HOSTING);
    expect(res.headers['access-control-allow-origin']).toBe(HOSTING);
    expect(res.headers['access-control-expose-headers']).toMatch(/Retry-After/);
  });

  it('preflight OPTIONS del origen permitido responde sin pedir token', async () => {
    const { app, verifier } = setup({ corsOrigins: [HOSTING] });
    const res = await request(app)
      .options('/tasks')
      .set('Origin', HOSTING)
      .set('Access-Control-Request-Method', 'POST')
      .set('Access-Control-Request-Headers', 'authorization,content-type');
    expect(res.status).toBe(204);
    expect(res.headers['access-control-allow-origin']).toBe(HOSTING);
    expect(res.headers['access-control-allow-methods']).toMatch(/PATCH/);
    expect(res.headers['access-control-allow-headers']).toMatch(/Authorization/);
    expect(verifier.verifyIdToken).not.toHaveBeenCalled();
  });

  it('un 401 del origen permitido también lleva CORS (el front puede leer el error)', async () => {
    const { app } = setup({ corsOrigins: [HOSTING] });
    const res = await request(app).get('/tasks').set('Origin', HOSTING);
    expectProblem(res, 401);
    expect(res.headers['access-control-allow-origin']).toBe(HOSTING);
  });
});
