import { initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { GoogleAuth } from 'google-auth-library';
import { createApp } from './app.js';
import { createTasksClient } from './clients/tasksClient.js';
import { parseOrigins } from './middlewares/cors.js';
import { createLogger } from './logger.js';

// Clientes creados una sola vez por instancia (AD-11). firebase-admin respeta
// FIREBASE_AUTH_EMULATOR_HOST en local.
const logger = createLogger();
const projectId = process.env.GOOGLE_CLOUD_PROJECT;
const firebaseApp = initializeApp(projectId ? { projectId } : undefined);
const auth = getAuth(firebaseApp);

const tasksServiceUrl = (process.env.TASKS_SERVICE_URL ?? 'http://localhost:8081').replace(/\/+$/, '');
const corsOrigins = parseOrigins(process.env.CORS_ORIGIN ?? 'http://localhost:5173');

/**
 * ID token de Google de la cuenta del gateway (sa-gateway) con audiencia = URL
 * del servicio Go (AD-2). Solo con URL https:// (Cloud Run); en local no hay
 * IAM. IdTokenClient cachea el token hasta que expira (AD-11).
 */
function createIamIdToken(audience) {
  let clientPromise;
  return async () => {
    clientPromise ??= new GoogleAuth().getIdTokenClient(audience).catch((err) => {
      clientPromise = undefined;
      throw err;
    });
    const headers = await (await clientPromise).getRequestHeaders(audience);
    return String(headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '');
  };
}

const app = createApp({
  verifier: { verifyIdToken: (token) => auth.verifyIdToken(token) },
  tasksClient: createTasksClient({
    baseUrl: tasksServiceUrl,
    idToken: tasksServiceUrl.startsWith('https://') ? createIamIdToken(tasksServiceUrl) : undefined,
  }),
  logger,
  corsOrigins,
  // GraphiQL solo en local: Cloud Run define K_SERVICE (REQ-51).
  graphiql: !process.env.K_SERVICE,
});

const port = Number(process.env.PORT ?? 8080);
const server = app.listen(port, () =>
  logger.info(
    { port, tasksServiceUrl, corsOrigins, iam: tasksServiceUrl.startsWith('https://'), graphiql: !process.env.K_SERVICE },
    'gateway escuchando',
  ),
);

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => server.close(() => process.exit(0)));
}
