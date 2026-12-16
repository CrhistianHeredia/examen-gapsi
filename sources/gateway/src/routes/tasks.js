import { Router } from 'express';

/** Query original (sin coerción del validador) para reenviarla tal cual. */
function rawSearch(req) {
  const i = req.originalUrl.indexOf('?');
  return i === -1 ? '' : req.originalUrl.slice(i);
}

function forwarded(req) {
  return { authorization: req.get('authorization'), trace: req.get('x-cloud-trace-context') };
}

// PATTERN: Facade/Proxy — las rutas públicas de tareas no tienen lógica de
// negocio: delegan en TasksClient, que oculta el servicio Go detrás de una API simple.
/**
 * @param {ReturnType<typeof import('../clients/tasksClient.js').createTasksClient>} tasksClient
 */
export function createTasksRouter(tasksClient) {
  const router = Router();

  router.get('/tasks', async (req, res) => {
    const page = await tasksClient.listTasks({ ...forwarded(req), search: rawSearch(req) });
    res.json(page);
  });

  router.post('/tasks', async (req, res) => {
    const task = await tasksClient.createTask({ ...forwarded(req), body: req.body });
    res.status(201).location(`/tasks/${encodeURIComponent(task.id)}`).json(task);
  });

  router.patch('/tasks/:taskId', async (req, res) => {
    const task = await tasksClient.updateTask({ ...forwarded(req), id: req.params.taskId, body: req.body });
    res.json(task);
  });

  router.delete('/tasks/:taskId', async (req, res) => {
    await tasksClient.deleteTask({ ...forwarded(req), id: req.params.taskId });
    res.status(204).end();
  });

  return router;
}
