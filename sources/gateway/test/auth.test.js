import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { setup, TOKEN } from './helpers.js';

describe('autenticación (REQ-11)', () => {
  it.each([
    ['sin header', undefined],
    ['token inválido o expirado', 'Bearer expirado'],
    ['esquema distinto', `Basic ${TOKEN}`],
    ['texto extra tras el token', `Bearer ${TOKEN} extra`],
  ])('%s → 401 Problem sin llamar al servicio', async (_name, header) => {
    const { app, tasksClient } = setup();
    const req = request(app).get('/tasks');
    if (header) req.set('Authorization', header);
    const res = await req;

    expect(res.status).toBe(401);
    expect(res.headers['content-type']).toMatch(/application\/problem\+json/);
    expect(res.body).toMatchObject({ type: 'about:blank', title: 'Unauthorized', status: 401 });
    expect(tasksClient.listTasks).not.toHaveBeenCalled();
  });
});

describe('GET /me (REQ-10)', () => {
  it('responde con los claims del token sin llamar a TasksClient', async () => {
    const { app, tasksClient } = setup();
    const res = await request(app).get('/me').set('Authorization', `Bearer ${TOKEN}`);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      uid: 'u1',
      name: 'Ana Pérez',
      email: 'ana@example.com',
      picture: 'https://example.com/a.png',
    });
    expect(tasksClient.listTasks).not.toHaveBeenCalled();
    expect(tasksClient.createTask).not.toHaveBeenCalled();
  });

  it('token sin name ni email → strings vacíos y sin picture (contrato User)', async () => {
    const { app, verifier } = setup();
    verifier.verifyIdToken.mockResolvedValue({ uid: 'u2' });
    const res = await request(app).get('/me').set('Authorization', `Bearer ${TOKEN}`);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ uid: 'u2', name: '', email: '' });
  });

  it('sin token → 401', async () => {
    const { app } = setup();
    expect((await request(app).get('/me')).status).toBe(401);
  });
});

describe('log de peticiones (REQ-16)', () => {
  it('escribe una línea JSON con route, status y latency_ms y sin token', async () => {
    const { app, tasksClient, lines } = setup();
    tasksClient.listTasks.mockResolvedValue({ items: [], nextCursor: null });

    await request(app).get('/tasks?limit=5').set('Authorization', `Bearer ${TOKEN}`);
    await request(app).get('/tasks');

    await vi.waitFor(() => expect(lines.filter((l) => l.message === 'request')).toHaveLength(2));
    const reqLines = lines.filter((l) => l.message === 'request');
    expect(reqLines[0]).toMatchObject({ method: 'GET', route: '/tasks', status: 200 });
    expect(reqLines[1]).toMatchObject({ route: '/tasks', status: 401 });
    for (const l of reqLines) expect(l.severity).toBe('INFO');
    for (const l of reqLines) expect(typeof l.latency_ms).toBe('number');
    expect(JSON.stringify(lines)).not.toContain(TOKEN);
  });

  it('también escribe la línea si el cliente se desconecta antes de la respuesta', async () => {
    const { app, tasksClient, lines } = setup();
    // El servicio Go "tarda"; el cliente corta en cuanto la petición llegó a él.
    let reached;
    const called = new Promise((r) => { reached = r; });
    tasksClient.listTasks.mockImplementation(() => {
      reached();
      return new Promise((resolve) => setTimeout(() => resolve({ items: [], nextCursor: null }), 300));
    });

    const req = request(app).get('/tasks').set('Authorization', `Bearer ${TOKEN}`);
    const done = req.then(() => 'respondió', () => 'cortada');
    await called;
    req.abort();
    expect(await done).toBe('cortada');

    await vi.waitFor(() => {
      const reqLines = lines.filter((l) => l.message === 'request');
      expect(reqLines).toHaveLength(1);
      expect(reqLines[0]).toMatchObject({ method: 'GET', route: '/tasks' });
      expect(typeof reqLines[0].latency_ms).toBe('number');
    });
    // Cuando el handler termina después, no se escribe una segunda línea.
    await new Promise((r) => setTimeout(r, 350));
    expect(lines.filter((l) => l.message === 'request')).toHaveLength(1);
  });
});
