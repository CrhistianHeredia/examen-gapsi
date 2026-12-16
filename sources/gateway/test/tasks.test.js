import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { UpstreamError } from '../src/clients/tasksClient.js';
import { setup, TOKEN } from './helpers.js';

const auth = { Authorization: `Bearer ${TOKEN}` };
const task = {
  id: 'abc123',
  title: 'Preparar demo',
  description: '',
  completed: false,
  createdAt: '2026-12-16T15:04:05Z',
};

describe('POST /tasks (REQ-01, REQ-02)', () => {
  it('crea la tarea, responde 201 con Location y reenvía Authorization y body', async () => {
    const { app, tasksClient } = setup();
    tasksClient.createTask.mockResolvedValue(task);

    const res = await request(app).post('/tasks').set(auth).send({ title: 'Preparar demo' });

    expect(res.status).toBe(201);
    expect(res.headers.location).toBe('/tasks/abc123');
    expect(res.body).toEqual(task);
    expect(tasksClient.createTask).toHaveBeenCalledWith(
      expect.objectContaining({ authorization: `Bearer ${TOKEN}`, body: { title: 'Preparar demo', description: '' } }),
    );
  });
});

describe('validación del contrato (REQ-08)', () => {
  it.each([
    ['sin title', {}, 'title'],
    ['campo extra', { title: 'x', uid: 'otro' }, 'uid'],
    ['title demasiado largo', { title: 'a'.repeat(121) }, 'title'],
    ['title solo con espacios', { title: '   ' }, 'title'],
  ])('%s → 400 con errors[{field,message}]', async (_name, body, field) => {
    const { app, tasksClient } = setup();
    const res = await request(app).post('/tasks').set(auth).send(body);

    expect(res.status).toBe(400);
    expect(res.headers['content-type']).toMatch(/application\/problem\+json/);
    expect(res.body).toMatchObject({ type: 'about:blank', status: 400 });
    expect(res.body.errors).toEqual(expect.arrayContaining([expect.objectContaining({ field })]));
    expect(res.body.errors.every((e) => typeof e.message === 'string')).toBe(true);
    expect(tasksClient.createTask).not.toHaveBeenCalled();
  });

  it('JSON mal formado → 400 Problem', async () => {
    const { app } = setup();
    const res = await request(app)
      .post('/tasks')
      .set(auth)
      .set('Content-Type', 'application/json')
      .send('{"title":');
    expect(res.status).toBe(400);
    expect(res.headers['content-type']).toMatch(/application\/problem\+json/);
  });
});

describe('GET /tasks (REQ-03…07)', () => {
  it('delega en TasksClient reenviando la query original', async () => {
    const { app, tasksClient } = setup();
    const page = { items: [task], nextCursor: 'eyJ4Ijox' };
    tasksClient.listTasks.mockResolvedValue(page);

    const res = await request(app).get('/tasks?limit=5&cursor=eyJ4Ijox').set(auth);

    expect(res.status).toBe(200);
    expect(res.body).toEqual(page);
    expect(tasksClient.listTasks).toHaveBeenCalledWith(
      expect.objectContaining({ authorization: `Bearer ${TOKEN}`, search: '?limit=5&cursor=eyJ4Ijox' }),
    );
  });

  it.each(['51', '0', 'abc'])('limit=%s → 400 sin llamar al servicio (REQ-04)', async (limit) => {
    const { app, tasksClient } = setup();
    const res = await request(app).get(`/tasks?limit=${limit}`).set(auth);
    expect(res.status).toBe(400);
    expect(res.body.errors).toEqual(expect.arrayContaining([expect.objectContaining({ field: 'limit' })]));
    expect(tasksClient.listTasks).not.toHaveBeenCalled();
  });
});

describe('GET /tasks?q= (REQ-24)', () => {
  it.each([
    ['con espacio', 'dos%20palabras'],
    ['de 51 caracteres', 'a'.repeat(51)],
  ])('q %s → 400 en q sin llamar al servicio', async (_name, q) => {
    const { app, tasksClient } = setup();
    const res = await request(app).get(`/tasks?q=${q}`).set(auth);
    expect(res.status).toBe(400);
    expect(res.headers['content-type']).toMatch(/application\/problem\+json/);
    expect(res.body.errors).toEqual(expect.arrayContaining([expect.objectContaining({ field: 'q' })]));
    expect(tasksClient.listTasks).not.toHaveBeenCalled();
  });

  it('q válido se reenvía tal cual al servicio', async () => {
    const { app, tasksClient } = setup();
    const page = { items: [task], nextCursor: null };
    tasksClient.listTasks.mockResolvedValue(page);

    const res = await request(app).get('/tasks?q=reunion&limit=5').set(auth);

    expect(res.status).toBe(200);
    expect(res.body).toEqual(page);
    expect(tasksClient.listTasks).toHaveBeenCalledWith(
      expect.objectContaining({ authorization: `Bearer ${TOKEN}`, search: '?q=reunion&limit=5' }),
    );
  });
});

describe('errores del servicio Go (AD-7)', () => {
  it.each([400, 404])('reenvía un %i con el mismo status y body', async (status) => {
    const { app, tasksClient } = setup();
    const body = JSON.stringify({ type: 'about:blank', title: 'X', status, detail: 'del Go' });
    tasksClient.listTasks.mockRejectedValue(new UpstreamError(status, body, 'application/problem+json'));

    const res = await request(app).get('/tasks?cursor=basura').set(auth);

    expect(res.status).toBe(status);
    expect(res.headers['content-type']).toMatch(/application\/problem\+json/);
    expect(res.text).toBe(body);
  });

  it('un error inesperado → 500 genérico sin detalle interno', async () => {
    const { app, tasksClient } = setup();
    tasksClient.listTasks.mockRejectedValue(new Error('connect ECONNREFUSED 10.0.0.1:8081'));

    const res = await request(app).get('/tasks').set(auth);

    expect(res.status).toBe(500);
    expect(res.body).toMatchObject({ status: 500, detail: 'Error inesperado' });
    expect(res.text).not.toContain('ECONNREFUSED');
  });
});

describe('PATCH /tasks/:taskId (REQ-17, REQ-20)', () => {
  it('responde 200 con la tarea y reenvía Authorization, id y body', async () => {
    const { app, tasksClient } = setup();
    tasksClient.updateTask.mockResolvedValue({ ...task, completed: true });

    const res = await request(app).patch('/tasks/abc123').set(auth).send({ completed: true });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ...task, completed: true });
    expect(tasksClient.updateTask).toHaveBeenCalledWith(
      expect.objectContaining({ authorization: `Bearer ${TOKEN}`, id: 'abc123', body: { completed: true } }),
    );
  });

  it.each([
    ['solo title', { title: 'x' }, ['title', 'completed']],
    ['completed no booleano', { completed: 'si' }, ['completed']],
    ['vacío', {}, ['completed']],
  ])('%s → 400 con errors[{field,message}] sin llamar al servicio', async (_name, body, fields) => {
    const { app, tasksClient } = setup();
    const res = await request(app).patch('/tasks/abc123').set(auth).send(body);

    expect(res.status).toBe(400);
    expect(res.headers['content-type']).toMatch(/application\/problem\+json/);
    for (const field of fields) {
      expect(res.body.errors).toEqual(expect.arrayContaining([expect.objectContaining({ field })]));
    }
    expect(tasksClient.updateTask).not.toHaveBeenCalled();
  });

  it('id de más de 128 caracteres → 400 sin llamar al servicio', async () => {
    const { app, tasksClient } = setup();
    const res = await request(app).patch(`/tasks/${'a'.repeat(129)}`).set(auth).send({ completed: true });
    expect(res.status).toBe(400);
    expect(tasksClient.updateTask).not.toHaveBeenCalled();
  });

  it('sin token → 401 sin llamar al servicio (INV-2)', async () => {
    const { app, tasksClient } = setup();
    const res = await request(app).patch('/tasks/abc123').send({ completed: true });
    expect(res.status).toBe(401);
    expect(tasksClient.updateTask).not.toHaveBeenCalled();
  });
});

describe('DELETE /tasks/:taskId (REQ-18, REQ-33)', () => {
  it('responde 204 sin cuerpo y reenvía Authorization e id', async () => {
    const { app, tasksClient } = setup();
    tasksClient.deleteTask.mockResolvedValue(undefined);

    const res = await request(app).delete('/tasks/abc123').set(auth);

    expect(res.status).toBe(204);
    expect(res.text).toBe('');
    expect(tasksClient.deleteTask).toHaveBeenCalledWith(
      expect.objectContaining({ authorization: `Bearer ${TOKEN}`, id: 'abc123' }),
    );
  });

  it('sin token → 401 sin llamar al servicio (INV-2)', async () => {
    const { app, tasksClient } = setup();
    const res = await request(app).delete('/tasks/abc123');
    expect(res.status).toBe(401);
    expect(tasksClient.deleteTask).not.toHaveBeenCalled();
  });
});

describe('404 del servicio Go en PATCH y DELETE (REQ-19, INV-1)', () => {
  const body = JSON.stringify({ type: 'about:blank', title: 'Not Found', status: 404, detail: 'La tarea no existe' });

  it('PATCH reenvía el 404 sin cambios', async () => {
    const { app, tasksClient } = setup();
    tasksClient.updateTask.mockRejectedValue(new UpstreamError(404, body, 'application/problem+json'));
    const res = await request(app).patch('/tasks/ajena').set(auth).send({ completed: true });
    expect(res.status).toBe(404);
    expect(res.headers['content-type']).toMatch(/application\/problem\+json/);
    expect(res.text).toBe(body);
  });

  it('DELETE reenvía el 404 sin cambios', async () => {
    const { app, tasksClient } = setup();
    tasksClient.deleteTask.mockRejectedValue(new UpstreamError(404, body, 'application/problem+json'));
    const res = await request(app).delete('/tasks/ajena').set(auth);
    expect(res.status).toBe(404);
    expect(res.headers['content-type']).toMatch(/application\/problem\+json/);
    expect(res.text).toBe(body);
  });
});
