import { request as httpRequest } from 'node:http';
import request from 'supertest';
import { buildClientSchema, buildSchema, getIntrospectionQuery, lexicographicSortSchema, printSchema } from 'graphql';
import { describe, expect, it, vi } from 'vitest';
import { createTasksClient, UpstreamError } from '../src/clients/tasksClient.js';
import { analyzeOperation, classifyOperation } from '../src/graphql/operationKind.js';
import { loadTypeDefs } from '../src/graphql/schema.js';
import { setup, TOKEN, TOKEN_2 } from './helpers.js';

const auth = { Authorization: `Bearer ${TOKEN}` };
const auth2 = { Authorization: `Bearer ${TOKEN_2}` };
const task = { id: 'abc', title: 'Comprar pan', description: '', completed: false, createdAt: '2026-12-16T15:04:05Z' };
const problem400 = JSON.stringify({
  type: 'about:blank',
  title: 'Bad Request',
  status: 400,
  detail: 'La petición contiene campos inválidos',
  errors: [{ field: 'title', message: 'debe tener entre 1 y 120 caracteres' }],
});
const problem404 = JSON.stringify({ type: 'about:blank', title: 'Not Found', status: 404, detail: 'La tarea no existe' });

/** POST /graphql con un documento y variables. */
function gql(app, query, { headers = auth, variables, operationName } = {}) {
  return request(app).post('/graphql').set(headers).send({ query, variables, operationName });
}

function expectProblem(res, status) {
  expect(res.status).toBe(status);
  expect(res.headers['content-type']).toMatch(/application\/problem\+json/);
  expect(res.body).toMatchObject({ type: 'about:blank', status });
}

function expectRateLimited(res, policy) {
  expectProblem(res, 429);
  expect(res.headers.ratelimit).toMatch(new RegExp(`"${policy}"; r=0; t=\\d+`));
  expect(res.headers['retry-after']).toMatch(/^\d+$/);
}

async function repeat(n, fn) {
  const out = [];
  for (let i = 0; i < n; i++) out.push(await fn(i));
  return out;
}

/** createTasksClient real con un fetch simulado (5xx, timeout). */
function realClient(fetch, timeoutMs) {
  return createTasksClient({ baseUrl: 'http://tasks.internal', fetch, timeoutMs });
}

describe('esquema (REQ-40)', () => {
  it('la introspección por POST /graphql coincide con oas/schema.graphql', async () => {
    const { app, tasksClient } = setup();
    const res = await gql(app, getIntrospectionQuery({ descriptions: true, schemaDescription: true }));
    expect(res.status).toBe(200);
    expect(res.body.errors).toBeUndefined();
    const served = printSchema(lexicographicSortSchema(buildClientSchema(res.body.data)));
    const contract = printSchema(lexicographicSortSchema(buildSchema(loadTypeDefs())));
    expect(served).toBe(contract);
    expect(tasksClient.listTasks).not.toHaveBeenCalled();
  });

  it('ningún argumento del esquema lleva uid (INV-2)', () => {
    const schema = buildSchema(loadTypeDefs());
    for (const type of [schema.getQueryType(), schema.getMutationType()]) {
      for (const field of Object.values(type.getFields())) {
        expect(field.args.map((a) => a.name.toLowerCase())).not.toContain('uid');
      }
    }
  });
});

describe('me (REQ-41)', () => {
  it('devuelve nombre y correo de los claims sin llamar a TasksClient', async () => {
    const { app, tasksClient } = setup();
    const res = await gql(app, '{ me { uid name email picture } }');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      data: { me: { uid: 'u1', name: 'Ana Pérez', email: 'ana@example.com', picture: 'https://example.com/a.png' } },
    });
    for (const fn of Object.values(tasksClient)) expect(fn).not.toHaveBeenCalled();
  });

  it('picture es null si el token no la trae', async () => {
    const { app } = setup();
    const res = await gql(app, '{ me { name picture } }', { headers: auth2 });
    expect(res.body.data.me).toEqual({ name: 'Otro', picture: null });
  });
});

describe('tasks (REQ-42)', () => {
  it('reenvía limit, cursor y q como en GET /tasks y devuelve items y nextCursor', async () => {
    const { app, tasksClient } = setup();
    tasksClient.listTasks.mockResolvedValue({ items: [task], nextCursor: 'n1' });
    const res = await gql(app, '{ tasks(limit: 5, cursor: "c", q: "pan") { items { id title description completed createdAt } nextCursor } }')
      .set('X-Cloud-Trace-Context', 't/1');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ data: { tasks: { items: [task], nextCursor: 'n1' } } });
    expect(tasksClient.listTasks).toHaveBeenCalledWith({
      authorization: `Bearer ${TOKEN}`,
      trace: 't/1',
      search: '?limit=5&cursor=c&q=pan',
    });
  });

  it('los argumentos ausentes no se envían', async () => {
    const { app, tasksClient } = setup();
    tasksClient.listTasks.mockResolvedValue({ items: [], nextCursor: null });
    const res = await gql(app, 'query($q: String) { tasks(q: $q) { nextCursor } }', { variables: {} });
    expect(res.body).toEqual({ data: { tasks: { nextCursor: null } } });
    expect(tasksClient.listTasks.mock.calls[0][0].search).toBe('');
  });

  it('el uid solo viaja en el token reenviado, nunca en la query al servicio (INV-1, INV-2)', async () => {
    const { app, tasksClient } = setup();
    tasksClient.listTasks.mockResolvedValue({ items: [], nextCursor: null });
    await gql(app, '{ tasks { nextCursor } }', { headers: { ...auth2, 'X-User-Id': 'u1' } });
    const call = tasksClient.listTasks.mock.calls[0][0];
    expect(call.authorization).toBe(`Bearer ${TOKEN_2}`);
    expect(call.search).not.toMatch(/uid/);
  });
});

describe('mutations (REQ-43, REQ-44, REQ-45)', () => {
  it('createTask devuelve la tarea del servicio; description por defecto ""', async () => {
    const { app, tasksClient } = setup();
    tasksClient.createTask.mockResolvedValue(task);
    const res = await gql(app, 'mutation { createTask(input: { title: "Comprar pan" }) { id title description completed createdAt } }');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ data: { createTask: task } });
    expect(tasksClient.createTask).toHaveBeenCalledWith({
      authorization: `Bearer ${TOKEN}`,
      trace: undefined,
      body: { title: 'Comprar pan', description: '' },
    });
  });

  it('createTask envía la descripción indicada', async () => {
    const { app, tasksClient } = setup();
    tasksClient.createTask.mockResolvedValue({ ...task, description: 'integral' });
    await gql(app, 'mutation($in: CreateTaskInput!) { createTask(input: $in) { id } }', {
      variables: { in: { title: 'Comprar pan', description: 'integral' } },
    });
    expect(tasksClient.createTask.mock.calls[0][0].body).toEqual({ title: 'Comprar pan', description: 'integral' });
  });

  it('updateTask devuelve la tarea con completed: true', async () => {
    const { app, tasksClient } = setup();
    tasksClient.updateTask.mockResolvedValue({ ...task, completed: true });
    const res = await gql(app, 'mutation { updateTask(id: "abc", completed: true) { id completed } }');
    expect(res.body).toEqual({ data: { updateTask: { id: 'abc', completed: true } } });
    expect(tasksClient.updateTask).toHaveBeenCalledWith({
      authorization: `Bearer ${TOKEN}`,
      trace: undefined,
      id: 'abc',
      body: { completed: true },
    });
  });

  it('deleteTask devuelve true', async () => {
    const { app, tasksClient } = setup();
    tasksClient.deleteTask.mockResolvedValue(undefined);
    const res = await gql(app, 'mutation { deleteTask(id: "abc") }');
    expect(res.body).toEqual({ data: { deleteTask: true } });
    expect(tasksClient.deleteTask).toHaveBeenCalledWith({ authorization: `Bearer ${TOKEN}`, trace: undefined, id: 'abc' });
  });
});

describe('auth (REQ-46)', () => {
  it.each([
    ['sin Authorization', {}],
    ['con token inválido', { Authorization: 'Bearer malo' }],
  ])('POST /graphql %s → 401 Problem Details antes de GraphQL', async (_name, headers) => {
    const { app, tasksClient } = setup();
    const res = await gql(app, '{ me { name } }', { headers });
    expectProblem(res, 401);
    expect(res.body.data).toBeUndefined();
    for (const fn of Object.values(tasksClient)) expect(fn).not.toHaveBeenCalled();
  });
});

describe('errores del servicio (REQ-47, REQ-48, INV-1)', () => {
  it('400 con errors por campo → extensions.status 400 y extensions.errors; mensaje = detail', async () => {
    const { app, tasksClient } = setup();
    tasksClient.createTask.mockRejectedValue(new UpstreamError(400, problem400, 'application/problem+json'));
    const res = await gql(app, 'mutation { createTask(input: { title: "  " }) { id } }');
    expect(res.status).toBe(200);
    expect(res.body.data).toBeNull();
    expect(res.body.errors).toHaveLength(1);
    expect(res.body.errors[0]).toMatchObject({
      message: 'La petición contiene campos inválidos',
      path: ['createTask'],
      extensions: { status: 400, errors: [{ field: 'title', message: 'debe tener entre 1 y 120 caracteres' }] },
    });
  });

  it('updateTask sobre una tarea ajena (el servicio responde 404) → extensions.status 404', async () => {
    const { app, tasksClient } = setup();
    tasksClient.updateTask.mockRejectedValue(new UpstreamError(404, problem404, 'application/problem+json'));
    const res = await gql(app, 'mutation { updateTask(id: "de-otro", completed: true) { id } }');
    expect(res.body.errors[0]).toMatchObject({ message: 'La tarea no existe', extensions: { status: 404 } });
    expect(res.body.errors[0].extensions.errors).toBeUndefined();
  });

  it('5xx con detalle interno → extensions.status 500 sin el detalle; se registra upstream_status', async () => {
    const fetch = vi.fn(async () => new Response('firestore: deadline exceeded en users/u1', { status: 503 }));
    const { app, lines } = setup({ tasksClient: realClient(fetch) });
    const res = await gql(app, '{ tasks { nextCursor } }');
    expect(res.body.errors[0]).toMatchObject({ message: 'Error inesperado', extensions: { status: 500 } });
    expect(JSON.stringify(res.body)).not.toMatch(/firestore|deadline/);
    expect(lines.some((l) => l.upstream_status === 503 && l.severity === 'ERROR')).toBe(true);
  });

  it('sin respuesta del servicio en el timeout → extensions.status 504', async () => {
    const fetch = vi.fn(
      (_url, { signal }) =>
        new Promise((_resolve, reject) => signal.addEventListener('abort', () => reject(new Error('aborted')))),
    );
    const { app } = setup({ tasksClient: realClient(fetch, 50) });
    const res = await gql(app, 'mutation { deleteTask(id: "abc") }');
    expect(res.body.errors[0]).toMatchObject({
      message: 'El servicio de tareas no respondió a tiempo',
      extensions: { status: 504 },
    });
  });

  it('un error inesperado del resolver → 500 sin detalle (maskError)', async () => {
    const { app, tasksClient } = setup();
    tasksClient.listTasks.mockRejectedValue(new TypeError('secreto interno'));
    const res = await gql(app, '{ tasks { nextCursor } }');
    expect(res.body.errors[0]).toMatchObject({ message: 'Error inesperado', extensions: { status: 500 } });
    expect(JSON.stringify(res.body)).not.toMatch(/secreto/);
  });

  it('un valor inválido del servicio (campo no nulo ausente) → 500 sin detalle', async () => {
    const { app, tasksClient } = setup();
    tasksClient.listTasks.mockResolvedValue({ items: [{ id: 'x' }], nextCursor: null });
    const res = await gql(app, '{ tasks { items { id title } } }');
    expect(res.body.errors[0]).toMatchObject({ extensions: { status: 500 } });
  });

  it('los errores de sintaxis, validación y parseo llevan extensions.status 400 y conservan code', async () => {
    const { app, tasksClient } = setup();
    const syntax = await gql(app, '{ me { ');
    expect(syntax.body.errors[0].message).toMatch(/Syntax Error/);
    expect(syntax.body.errors[0].extensions).toMatchObject({ status: 400, code: 'GRAPHQL_PARSE_FAILED' });
    const invalid = await gql(app, '{ noExiste }');
    expect(invalid.body.errors[0].message).toMatch(/noExiste/);
    expect(invalid.body.errors[0].extensions).toMatchObject({ status: 400, code: 'GRAPHQL_VALIDATION_FAILED' });
    const empty = await request(app).post('/graphql').set(auth).send({});
    expect(empty.body.errors.length).toBeGreaterThan(0);
    for (const err of empty.body.errors) expect(err.extensions.status).toBe(400);
    for (const fn of Object.values(tasksClient)) expect(fn).not.toHaveBeenCalled();
  });

  it('todo error en errors[] lleva extensions.status', async () => {
    const { app, tasksClient } = setup();
    tasksClient.listTasks.mockRejectedValue(new UpstreamError(404, problem404, 'application/problem+json'));
    const docs = ['{ me { ', '{ noExiste }', 'query A { me { name } } query B { me { email } }', '{ tasks { nextCursor } }'];
    for (const query of docs) {
      const res = await gql(app, query);
      expect(res.body.errors.length).toBeGreaterThan(0);
      for (const err of res.body.errors) expect(Number.isInteger(err.extensions?.status)).toBe(true);
    }
  });
});

describe('límites por uid (REQ-49, REQ-50)', () => {
  it('lecturas tasks por encima del tope → 429 con RateLimit y Retry-After; { me } no cuenta', async () => {
    const { app, tasksClient } = setup({ limits: { reads: 2 } });
    tasksClient.listTasks.mockResolvedValue({ items: [], nextCursor: null });
    const ok = await repeat(2, () => gql(app, '{ tasks { nextCursor } }'));
    expect(ok.every((r) => r.status === 200 && !r.body.errors)).toBe(true);
    expectRateLimited(await gql(app, '{ me { name } tasks { nextCursor } }'), 'por-usuario-lecturas');

    const me = await repeat(3, () => gql(app, '{ me { name } }'));
    expect(me.every((r) => r.status === 200 && r.body.data.me.name === 'Ana Pérez')).toBe(true);
    expect(tasksClient.listTasks).toHaveBeenCalledTimes(2);
  });

  it('las lecturas GraphQL comparten contador con GET /tasks', async () => {
    const { app, tasksClient } = setup({ limits: { reads: 2 } });
    tasksClient.listTasks.mockResolvedValue({ items: [], nextCursor: null });
    expect((await request(app).get('/tasks').set(auth)).status).toBe(200);
    expect((await gql(app, '{ tasks { nextCursor } }')).status).toBe(200);
    expectRateLimited(await request(app).get('/tasks').set(auth), 'por-usuario-lecturas');
    expectRateLimited(await gql(app, '{ tasks { nextCursor } }'), 'por-usuario-lecturas');
  });

  it('la introspección y solo me no cuentan como lectura', async () => {
    const { app } = setup({ limits: { reads: 1 } });
    const res = await repeat(3, () => gql(app, '{ __schema { queryType { name } } me { email } }'));
    expect(res.every((r) => r.status === 200)).toBe(true);
  });

  it('mutations por encima del tope → 429; comparten contador con POST/PATCH/DELETE /tasks', async () => {
    const { app, tasksClient } = setup({ limits: { writes: 3 } });
    tasksClient.createTask.mockResolvedValue(task);
    tasksClient.deleteTask.mockResolvedValue(undefined);
    expect((await request(app).post('/tasks').set(auth).send({ title: 'x' })).status).toBe(201);
    expect((await gql(app, 'mutation { createTask(input: { title: "x" }) { id } }')).status).toBe(200);
    expect((await request(app).delete('/tasks/abc').set(auth)).status).toBe(204);
    expectRateLimited(await gql(app, 'mutation { deleteTask(id: "abc") }'), 'por-usuario-escrituras');
    expectRateLimited(await request(app).post('/tasks').set(auth).send({ title: 'x' }), 'por-usuario-escrituras');
    expect(tasksClient.deleteTask).toHaveBeenCalledTimes(1);
  });

  it('una mutation no cuenta como lectura ni una lectura como escritura', async () => {
    const { app, tasksClient } = setup({ limits: { reads: 1, writes: 1 } });
    tasksClient.listTasks.mockResolvedValue({ items: [], nextCursor: null });
    tasksClient.deleteTask.mockResolvedValue(undefined);
    expect((await gql(app, '{ tasks { nextCursor } }')).status).toBe(200);
    expect((await gql(app, 'mutation { deleteTask(id: "a") }')).status).toBe(200);
  });

  it('el contador es por uid del token (INV-2)', async () => {
    const { app, tasksClient } = setup({ limits: { reads: 1 } });
    tasksClient.listTasks.mockResolvedValue({ items: [], nextCursor: null });
    await gql(app, '{ tasks { nextCursor } }');
    expect((await gql(app, '{ tasks { nextCursor } }')).status).toBe(429);
    expect((await gql(app, '{ tasks { nextCursor } }', { headers: auth2 })).status).toBe(200);
  });

  it('variantes de ruta (/graphql/, /GRAPHQL) → 404 Problem Details sin gastar límite', async () => {
    const { app, tasksClient } = setup({ limits: { reads: 1 } });
    tasksClient.listTasks.mockResolvedValue({ items: [], nextCursor: null });
    for (const path of ['/graphql/', '/GRAPHQL', '/GraphQL']) {
      const res = await request(app).post(path).set(auth).send({ query: '{ tasks { nextCursor } }' });
      expectProblem(res, 404);
    }
    expect(tasksClient.listTasks).not.toHaveBeenCalled();
    expect((await gql(app, '{ tasks { nextCursor } }')).status).toBe(200);
    expect(tasksClient.listTasks).toHaveBeenCalledTimes(1);
  });

  it('POST /graphql que no es JSON → 415 (no esquiva la clasificación)', async () => {
    const { app, tasksClient } = setup();
    for (const type of ['application/graphql', 'application/x-www-form-urlencoded', 'text/plain']) {
      const res = await request(app).post('/graphql').set(auth).set('Content-Type', type).send('{ tasks { nextCursor } }');
      expectProblem(res, 415);
    }
    expect(tasksClient.listTasks).not.toHaveBeenCalled();
  });

  it('GET /graphql?query= también clasifica la lectura', async () => {
    const { app, tasksClient } = setup({ limits: { reads: 1 } });
    tasksClient.listTasks.mockResolvedValue({ items: [], nextCursor: null });
    const url = `/graphql?query=${encodeURIComponent('{ tasks { nextCursor } }')}`;
    const first = await request(app).get(url).set(auth).set('Accept', 'application/json');
    expect(first.status).toBe(200);
    expect(first.body.data.tasks.nextCursor).toBeNull();
    expectRateLimited(await request(app).get(url).set(auth).set('Accept', 'application/json'), 'por-usuario-lecturas');
  });
});

describe('varios campos por operación (REQ-49, REQ-50)', () => {
  it.each([
    ['mutation { a: createTask(input: { title: "x" }) { id } b: createTask(input: { title: "y" }) { id } }'],
    ['mutation { createTask(input: { title: "x" }) { id } deleteTask(id: "a") }'],
    ['mutation { ...M } fragment M on Mutation { a: deleteTask(id: "a") b: deleteTask(id: "b") }'],
    ['mutation { deleteTask(id: "a") ... on Mutation { otra: deleteTask(id: "b") } }'],
    ['{ a: tasks { nextCursor } b: tasks { nextCursor } }'],
    ['{ tasks { nextCursor } ...F } fragment F on Query { otra: tasks(q: "pan") { nextCursor } }'],
    ['{ me { name } a: tasks { nextCursor } ... on Query { b: tasks { nextCursor } } }'],
  ])('%s → 400 Problem Details sin llamar al servicio ni gastar límite', async (query) => {
    const { app, tasksClient } = setup({ limits: { reads: 1, writes: 1 } });
    tasksClient.listTasks.mockResolvedValue({ items: [], nextCursor: null });
    tasksClient.createTask.mockResolvedValue(task);
    tasksClient.deleteTask.mockResolvedValue(undefined);
    for (let i = 0; i < 3; i++) expectProblem(await gql(app, query), 400);
    for (const fn of Object.values(tasksClient)) expect(fn).not.toHaveBeenCalled();
    // El límite sigue intacto: una lectura y una escritura válidas pasan.
    expect((await gql(app, '{ tasks { nextCursor } }')).status).toBe(200);
    expect((await gql(app, 'mutation { deleteTask(id: "a") }')).status).toBe(200);
  });

  it('también en GET /graphql?query=', async () => {
    const { app, tasksClient } = setup();
    const url = `/graphql?query=${encodeURIComponent('{ a: tasks { nextCursor } b: tasks { nextCursor } }')}`;
    expectProblem(await request(app).get(url).set(auth).set('Accept', 'application/json'), 400);
    expect(tasksClient.listTasks).not.toHaveBeenCalled();
  });

  it('respeta operationName: solo cuenta la operación que se ejecuta', async () => {
    const { app, tasksClient } = setup();
    tasksClient.listTasks.mockResolvedValue({ items: [], nextCursor: null });
    const doc = 'query A { tasks { nextCursor } } query B { a: tasks { nextCursor } b: tasks { nextCursor } }';
    expect((await gql(app, doc, { operationName: 'A' })).status).toBe(200);
    expectProblem(await gql(app, doc, { operationName: 'B' }), 400);
    expect(tasksClient.listTasks).toHaveBeenCalledTimes(1);
  });

  it('me + 1 tasks sigue permitido y cuenta 1 lectura; el mismo campo repetido sin alias se fusiona', async () => {
    const { app, tasksClient } = setup({ limits: { reads: 2 } });
    tasksClient.listTasks.mockResolvedValue({ items: [], nextCursor: null });
    const both = await gql(app, '{ me { name } tasks { nextCursor } }');
    expect(both.status).toBe(200);
    expect(both.body.data).toEqual({ me: { name: 'Ana Pérez' }, tasks: { nextCursor: null } });
    const merged = await gql(app, '{ tasks { nextCursor } tasks { items { id } } }');
    expect(merged.status).toBe(200);
    expect(tasksClient.listTasks).toHaveBeenCalledTimes(2);
    expect((await gql(app, '{ tasks { nextCursor } }')).status).toBe(429);
  });

  it('__typename en una mutation no cuenta como campo', async () => {
    const { app, tasksClient } = setup();
    tasksClient.deleteTask.mockResolvedValue(undefined);
    const res = await gql(app, 'mutation { __typename deleteTask(id: "a") }');
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ __typename: 'Mutation', deleteTask: true });
  });
});

describe('métodos de /graphql', () => {
  /** Petición con un método arbitrario (QUERY no lo expone supertest). */
  function raw(app, method, body, headers) {
    return new Promise((resolve, reject) => {
      const srv = app.listen(0, () => {
        const req = httpRequest(
          { port: srv.address().port, path: '/graphql', method, headers: { ...auth, ...headers } },
          (res) => {
            let data = '';
            res.on('data', (c) => (data += c));
            res.on('end', () => srv.close(() => resolve({ status: res.statusCode, type: res.headers['content-type'], body: data })));
          },
        );
        req.on('error', (e) => srv.close(() => reject(e)));
        req.end(body);
      });
    });
  }

  it('QUERY /graphql → 405 Problem Details sin ejecutar ni contar', async () => {
    const { app, tasksClient } = setup({ limits: { reads: 1 } });
    tasksClient.listTasks.mockResolvedValue({ items: [], nextCursor: null });
    const res = await raw(app, 'QUERY', '{ a: tasks { nextCursor } b: tasks { nextCursor } }', {
      'Content-Type': 'application/graphql',
    });
    expect(res.status).toBe(405);
    expect(res.type).toMatch(/application\/problem\+json/);
    expect(tasksClient.listTasks).not.toHaveBeenCalled();
    expect((await gql(app, '{ tasks { nextCursor } }')).status).toBe(200);
  });

  it.each(['put', 'patch', 'delete'])('%s /graphql con JSON → 405 sin gastar escritura', async (method) => {
    const { app, tasksClient } = setup({ limits: { writes: 1 } });
    tasksClient.deleteTask.mockResolvedValue(undefined);
    const res = await request(app)[method]('/graphql').set(auth).send({ query: 'mutation { deleteTask(id: "a") }' });
    expectProblem(res, 405);
    expect(tasksClient.deleteTask).not.toHaveBeenCalled();
    expect((await gql(app, 'mutation { deleteTask(id: "a") }')).status).toBe(200);
  });

  it('GET /graphql con una mutation → 405 Problem Details sin gastar escritura', async () => {
    const { app, tasksClient } = setup({ limits: { writes: 1 } });
    tasksClient.deleteTask.mockResolvedValue(undefined);
    const url = `/graphql?query=${encodeURIComponent('mutation { deleteTask(id: "a") }')}`;
    expectProblem(await request(app).get(url).set(auth).set('Accept', 'application/json'), 405);
    expect(tasksClient.deleteTask).not.toHaveBeenCalled();
    expect((await gql(app, 'mutation { deleteTask(id: "a") }')).status).toBe(200);
  });
});

describe('clasificación de la operación', () => {
  it.each([
    ['{ me { name } }', undefined, 'none'],
    ['{ tasks { nextCursor } }', undefined, 'read'],
    ['{ lista: tasks { nextCursor } }', undefined, 'read'],
    ['{ ... on Query { tasks { nextCursor } } }', undefined, 'read'],
    ['query { ...F } fragment F on Query { tasks { nextCursor } }', undefined, 'read'],
    ['query { ...F } fragment F on Query { ...F }', undefined, 'none'],
    ['mutation { deleteTask(id: "a") }', undefined, 'write'],
    ['query A { me { name } } mutation B { deleteTask(id: "a") }', 'B', 'write'],
    ['query A { tasks { nextCursor } } mutation B { deleteTask(id: "a") }', 'A', 'read'],
    ['query A { me { name } } query B { tasks { nextCursor } }', undefined, 'none'],
    ['query A { me { name } }', 'Otra', 'none'],
    ['{ me { ', undefined, 'none'],
    [undefined, undefined, 'none'],
  ])('%s (%s) → %s', (query, operationName, kind) => {
    expect(classifyOperation(query, operationName)).toBe(kind);
  });

  it.each([
    ['{ me { name } }', 0],
    ['{ me { name } tasks { nextCursor } }', 1],
    ['{ tasks { nextCursor } tasks { items { id } } }', 1],
    ['{ a: tasks { nextCursor } b: tasks { nextCursor } }', 2],
    ['query { ...F ...F } fragment F on Query { tasks { nextCursor } }', 1],
    ['mutation { deleteTask(id: "a") }', 1],
    ['mutation { a: deleteTask(id: "a") b: deleteTask(id: "b") }', 2],
    ['mutation { __typename deleteTask(id: "a") }', 1],
  ])('%s → %i campo(s)', (query, fieldCount) => {
    expect(analyzeOperation(query).fieldCount).toBe(fieldCount);
  });
});

describe('GraphiQL (REQ-51)', () => {
  it('local (graphiql activo): GET /graphql con Accept text/html sirve GraphiQL sin token', async () => {
    const { app } = setup({ graphiql: true });
    const res = await request(app).get('/graphql').set('Accept', 'text/html');
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/text\/html/);
    expect(res.text).toMatch(/graphiql/i);
  });

  it('local: Accept text/* sin token → 401 (Yoga no serviría GraphiQL y ejecutaría la query)', async () => {
    const { app } = setup({ graphiql: true });
    const res = await request(app).get(`/graphql?query=${encodeURIComponent('{ __typename }')}`).set('Accept', 'text/*');
    expectProblem(res, 401);
  });

  it('local: sin token, la página no abre la API (POST sigue en 401)', async () => {
    const { app } = setup({ graphiql: true });
    expectProblem(await gql(app, '{ me { name } }', { headers: {} }), 401);
  });

  it('Cloud Run (graphiql apagado): GET /graphql con Accept text/html → 401 Problem Details sin token', async () => {
    const { app } = setup();
    const res = await request(app).get('/graphql').set('Accept', 'text/html');
    expectProblem(res, 401);
  });

  it('Cloud Run: con token, GET /graphql con Accept text/html no sirve GraphiQL', async () => {
    const { app } = setup();
    const res = await request(app).get('/graphql').set(auth).set('Accept', 'text/html');
    expect(res.headers['content-type'] ?? '').not.toMatch(/text\/html/);
  });
});

describe('cadena del gateway', () => {
  it('Yoga lee el body ya parseado por express.json', async () => {
    const { app } = setup();
    const res = await gql(app, 'query Q($x: Boolean!) { me @include(if: $x) { name } }', {
      variables: { x: true },
      operationName: 'Q',
    });
    expect(res.body).toEqual({ data: { me: { name: 'Ana Pérez' } } });
  });

  it('un body JSON vacío responde un error GraphQL (sin colgarse)', async () => {
    const { app } = setup();
    const res = await request(app).post('/graphql').set(auth).send({});
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(res.body.errors?.[0]?.message ?? res.body.detail).toBeTruthy();
  });

  it('JSON mal formado → 400 Problem Details', async () => {
    const { app } = setup();
    const res = await request(app).post('/graphql').set(auth).set('Content-Type', 'application/json').send('{"query":');
    expectProblem(res, 400);
  });

  it('CORS: Yoga no añade sus propios headers; un origen no permitido no recibe Access-Control-Allow-Origin', async () => {
    const { app } = setup({ corsOrigins: ['https://gipsatest-cb903.web.app'] });
    const bad = await gql(app, '{ me { name } }').set('Origin', 'https://evil.example');
    expect(bad.headers['access-control-allow-origin']).toBeUndefined();
    const good = await gql(app, '{ me { name } }').set('Origin', 'https://gipsatest-cb903.web.app');
    expect(good.headers['access-control-allow-origin']).toBe('https://gipsatest-cb903.web.app');
  });

  it('registra la ruta /graphql con status y latency_ms', async () => {
    const { app, lines } = setup();
    await gql(app, '{ me { name } }');
    await new Promise((r) => setImmediate(r));
    expect(lines.some((l) => l.route === '/graphql' && l.status === 200 && typeof l.latency_ms === 'number')).toBe(true);
  });

  it('las rutas REST siguen igual (GET /me)', async () => {
    const { app } = setup();
    const res = await request(app).get('/me').set(auth);
    expect(res.body).toEqual({ uid: 'u1', name: 'Ana Pérez', email: 'ana@example.com', picture: 'https://example.com/a.png' });
  });
});
