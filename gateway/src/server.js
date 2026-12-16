import { initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import pino from 'pino';
import { createApp } from './app.js';
import { createTasksClient } from './clients/tasksClient.js';

// Clientes creados una sola vez por instancia (AD-11). firebase-admin respeta
// FIREBASE_AUTH_EMULATOR_HOST en local.
const logger = pino({ base: undefined, messageKey: 'message' });
const projectId = process.env.GOOGLE_CLOUD_PROJECT;
const firebaseApp = initializeApp(projectId ? { projectId } : undefined);
const auth = getAuth(firebaseApp);

const app = createApp({
  verifier: { verifyIdToken: (token) => auth.verifyIdToken(token) },
  tasksClient: createTasksClient({ baseUrl: process.env.TASKS_SERVICE_URL ?? 'http://localhost:8081' }),
  logger,
});

const port = Number(process.env.PORT ?? 8080);
const server = app.listen(port, () => logger.info({ port }, 'gateway escuchando'));

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => server.close(() => process.exit(0)));
}
