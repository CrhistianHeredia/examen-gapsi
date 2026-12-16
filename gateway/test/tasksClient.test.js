import { describe, expect, it, vi } from 'vitest';
import { createTasksClient, UpstreamError } from '../src/clients/tasksClient.js';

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
