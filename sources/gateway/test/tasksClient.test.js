import { describe, expect, it, vi } from 'vitest';
import { createTasksClient, UpstreamError, UpstreamServerError } from '../src/clients/tasksClient.js';
import { ProblemError } from '../src/errors/problem.js';

function response(status, body, contentType = 'application/json') {
  return new Response(body, { status, headers: { 'content-type': contentType } });
}

describe('TasksClient (Adapter)', () => {
  it('reenvía Authorization, query y body al servicio Go', async () => {
    const fetch = vi.fn(async () => response(200, '{"items":[],"nextCursor":null}'));
    const client = createTasksClient({ baseUrl: 'http://go:8081/', fetch });

    const page = await client.listTasks({ authorization: 'Bearer t', search: '?limit=5' });

    expect(page).toEqual({ items: [], nextCursor: null });
    const [url, init] = fetch.mock.calls[0];
    expect(url).toBe('http://go:8081/tasks?limit=5');
    expect(init.method).toBe('GET');
    expect(init.headers.authorization).toBe('Bearer t');

    fetch.mockResolvedValueOnce(response(201, '{"id":"x"}'));
    await client.createTask({ authorization: 'Bearer t', body: { title: 'a' } });
    const [url2, init2] = fetch.mock.calls[1];
    expect(url2).toBe('http://go:8081/tasks');
    expect(init2.method).toBe('POST');
    expect(init2.body).toBe('{"title":"a"}');
  });

  it('PATCH y DELETE usan el método correcto y codifican el id en la URL', async () => {
    const fetch = vi.fn(async () => response(200, '{"id":"a/b","completed":true}'));
    const client = createTasksClient({ baseUrl: 'http://go:8081', fetch });

    const updated = await client.updateTask({ authorization: 'Bearer t', id: 'a/b ?', body: { completed: true } });
    expect(updated).toEqual({ id: 'a/b', completed: true });
    const [url, init] = fetch.mock.calls[0];
    expect(url).toBe('http://go:8081/tasks/a%2Fb%20%3F');
    expect(init.method).toBe('PATCH');
    expect(init.headers.authorization).toBe('Bearer t');
    expect(init.body).toBe('{"completed":true}');

    fetch.mockResolvedValueOnce(new Response(null, { status: 204 }));
    const deleted = await client.deleteTask({ authorization: 'Bearer t', id: 'abc' });
    expect(deleted).toBeUndefined();
    const [url2, init2] = fetch.mock.calls[1];
    expect(url2).toBe('http://go:8081/tasks/abc');
    expect(init2.method).toBe('DELETE');
    expect(init2.body).toBeUndefined();
    expect(init2.headers['content-type']).toBeUndefined();
  });

  it.each(['.', '..'])('id %s → ProblemError 404 sin llamar al servicio Go', async (id) => {
    const fetch = vi.fn();
    const client = createTasksClient({ baseUrl: 'http://go:8081', fetch });
    for (const call of [
      () => client.updateTask({ authorization: 'Bearer t', id, body: { completed: true } }),
      () => client.deleteTask({ authorization: 'Bearer t', id }),
    ]) {
      const err = await Promise.resolve().then(call).catch((e) => e);
      expect(err).toBeInstanceOf(ProblemError);
      expect(err.status).toBe(404);
    }
    expect(fetch).not.toHaveBeenCalled();
  });

  it('convierte un 4xx en UpstreamError con el mismo body', async () => {
    const body = '{"type":"about:blank","title":"Bad Request","status":400}';
    const fetch = vi.fn(async () => response(400, body, 'application/problem+json'));
    const client = createTasksClient({ baseUrl: 'http://go:8081', fetch });

    const err = await client.listTasks({ authorization: 'Bearer t', search: '' }).catch((e) => e);
    expect(err).toBeInstanceOf(UpstreamError);
    expect(err).toMatchObject({ status: 400, body, contentType: 'application/problem+json' });
  });

  it('un 5xx es un error genérico (no se reenvía)', async () => {
    const fetch = vi.fn(async () => response(503, 'down', 'text/plain'));
    const client = createTasksClient({ baseUrl: 'http://go:8081', fetch });
    const err = await client.listTasks({ authorization: 'Bearer t' }).catch((e) => e);
    expect(err).not.toBeInstanceOf(UpstreamError);
  });
});

describe('TasksClient: timeout, 5xx e IAM (REQ-28, REQ-29, REQ-35)', () => {
  /** fetch que no responde hasta que se aborta la petición. */
  function hangingFetch() {
    return vi.fn(
      (_url, init) =>
        new Promise((_resolve, reject) => {
          init.signal.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
        }),
    );
  }

  it('el servicio Go tarda 6 s → ProblemError 504 a los 5 s y se aborta la petición', async () => {
    vi.useFakeTimers();
    try {
      const fetch = hangingFetch();
      const client = createTasksClient({ baseUrl: 'http://go:8081', fetch });
      const result = client.listTasks({ authorization: 'Bearer t' }).catch((e) => e);

      await vi.advanceTimersByTimeAsync(4999);
      expect(fetch.mock.calls[0][1].signal.aborted).toBe(false);
      await vi.advanceTimersByTimeAsync(1);

      const err = await result;
      expect(err).toBeInstanceOf(ProblemError);
      expect(err.status).toBe(504);
      expect(fetch.mock.calls[0][1].signal.aborted).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it('un token IAM que no llega en 5 s → ProblemError 504 sin llamar al servicio Go', async () => {
    vi.useFakeTimers();
    try {
      const fetch = vi.fn();
      const idToken = vi.fn(() => new Promise(() => {}));
      const client = createTasksClient({ baseUrl: 'https://task-service.run.app', fetch, idToken });
      const result = client.listTasks({ authorization: 'Bearer t' }).catch((e) => e);

      await vi.advanceTimersByTimeAsync(5000);

      const err = await result;
      expect(err).toBeInstanceOf(ProblemError);
      expect(err.status).toBe(504);
      expect(fetch).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it('un error de red que no es timeout no se convierte en 504', async () => {
    const fetch = vi.fn(async () => {
      throw new TypeError('fetch failed');
    });
    const client = createTasksClient({ baseUrl: 'http://go:8081', fetch });
    const err = await client.listTasks({ authorization: 'Bearer t' }).catch((e) => e);
    expect(err).toBeInstanceOf(TypeError);
  });

  it('un 5xx es UpstreamServerError con el status y sin el cuerpo interno', async () => {
    const fetch = vi.fn(async () => response(503, 'detalle interno: pool agotado', 'text/plain'));
    const client = createTasksClient({ baseUrl: 'http://go:8081', fetch });
    const err = await client.listTasks({ authorization: 'Bearer t' }).catch((e) => e);
    expect(err).toBeInstanceOf(UpstreamServerError);
    expect(err.status).toBe(503);
    expect(err.message).not.toContain('pool');
  });

  it('con proveedor IAM envía X-Serverless-Authorization y conserva Authorization', async () => {
    const fetch = vi.fn(async () => response(200, '{"items":[],"nextCursor":null}'));
    const idToken = vi.fn(async () => 'google-id-token');
    const client = createTasksClient({ baseUrl: 'https://task-service.run.app', fetch, idToken });

    await client.listTasks({ authorization: 'Bearer firebase-token' });

    const { headers } = fetch.mock.calls[0][1];
    expect(headers['x-serverless-authorization']).toBe('Bearer google-id-token');
    expect(headers.authorization).toBe('Bearer firebase-token');
  });

  it('sin proveedor IAM (local) no envía X-Serverless-Authorization', async () => {
    const fetch = vi.fn(async () => response(200, '{"items":[],"nextCursor":null}'));
    const client = createTasksClient({ baseUrl: 'http://localhost:8081', fetch });
    await client.listTasks({ authorization: 'Bearer t' });
    expect(fetch.mock.calls[0][1].headers).not.toHaveProperty('x-serverless-authorization');
  });
});
