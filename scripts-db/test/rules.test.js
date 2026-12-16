// REQ-13 / AD-4: las reglas niegan todo acceso de clientes a Firestore,
// incluso al propio usuario autenticado sobre users/{uid}/tasks.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, it } from 'vitest';
import {
  assertFails,
  initializeTestEnvironment,
} from '@firebase/rules-unit-testing';
import { collection, doc, getDoc, getDocs, setDoc, addDoc } from 'firebase/firestore';

const rulesPath = fileURLToPath(new URL('../firestore.rules', import.meta.url));
const [host, port] = (process.env.FIRESTORE_EMULATOR_HOST ?? '127.0.0.1:8085').split(':');

let env;

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-task-manager',
    firestore: { rules: readFileSync(rulesPath, 'utf8'), host, port: Number(port) },
  });
});

afterAll(async () => {
  await env?.cleanup();
});

describe('firestore.rules', () => {
  it('niega al dueño leer sus tareas', async () => {
    const db = env.authenticatedContext('alice').firestore();
    await assertFails(getDocs(collection(db, 'users/alice/tasks')));
    await assertFails(getDoc(doc(db, 'users/alice/tasks/t1')));
  });

  it('niega al dueño escribir sus tareas', async () => {
    const db = env.authenticatedContext('alice').firestore();
    await assertFails(addDoc(collection(db, 'users/alice/tasks'), { title: 'x' }));
    await assertFails(setDoc(doc(db, 'users/alice/tasks/t1'), { title: 'x' }));
  });

  it('niega a otro usuario y a anónimos', async () => {
    const bob = env.authenticatedContext('bob').firestore();
    const anon = env.unauthenticatedContext().firestore();
    await assertFails(getDocs(collection(bob, 'users/alice/tasks')));
    await assertFails(getDocs(collection(anon, 'users/alice/tasks')));
    await assertFails(setDoc(doc(anon, 'users/alice/tasks/t1'), { title: 'x' }));
  });
});
