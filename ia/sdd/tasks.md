# Tasks — Front-end del Task Manager

> SDD, paso 3 de 3 ([spec](spec.md) → [plan](plan.md) → tasks).
> **Para agentes:** sub-skill obligatoria: `superpowers:subagent-driven-development` (recomendada) o `superpowers:executing-plans`. Cada paso usa casillas `- [ ]`.

**Objetivo:** implementar `FE-01…FE-31` y `NF-01…NF-08` del spec en `sources/frontend/`.

**Arquitectura y decisiones:** las del [plan](plan.md) (D1–D13, interfaces §5). Este documento no las repite; cada tarea dice qué consume y qué produce.

**Stack:** React 19.3.1, Vite 8.4.4, Tailwind 4.3.5, Firebase 13.5.1, TanStack Query 5.108.7, FontAwesome 7.3.1, Vitest 5.1.2, Testing Library.

**Spec:** [ia/sdd/spec.md](spec.md) · **Plan:** [ia/sdd/plan.md](plan.md)

## Global Constraints

Las del plan §7, más:
- Todos los comandos se ejecutan desde `sources/frontend/`. Tests: `npx vitest run <ruta>`.
- Commits pequeños por tarea con prefijo `feat(frontend):` y la línea `Co-Authored-By` del proyecto.
- Cada test de componente usa un repositorio falso vía `ServicesProvider` (D10) y un `QueryClient` nuevo con `retry: false`.

## Review Focus

Los 5 casos del plan §8. Cada uno tiene su test en la tarea indicada: (1) doble clic en Agregar → T7; (2) centinela durante la carga → T6; (3) toggle doble → T8; (4) búsqueda `Demó` → T1 y T9; (5) cambio de filtro durante la carga → T9.

---

### Task 1: Proyecto, harness de tests y utilidades puras

**Files:**
- Create: `sources/frontend/package.json`, `sources/frontend/vite.config.js`, `sources/frontend/index.html`, `sources/frontend/.env.example`, `sources/frontend/src/index.css`, `sources/frontend/test/setup.js`
- Create: `sources/frontend/src/lib/formatDate.js`, `sources/frontend/src/lib/searchQuery.js`
- Test: `sources/frontend/src/lib/formatDate.test.js`, `sources/frontend/src/lib/searchQuery.test.js`

**Interfaces:**
- Produces: `formatTaskDate(iso: string) → string`; `normalizeSearch(text: string) → { q: string, valid: boolean }` (`q` recortado; `''` es válido y significa «sin filtro»).

- [ ] **Step 1: Scaffold.** `package.json` con `"type": "module"`, scripts `dev`, `build`, `preview`, `test: vitest run`, y las versiones exactas del plan §1. `vite.config.js` con `react()`, `tailwindcss()` y `test: { environment: 'jsdom', setupFiles: ['./test/setup.js'], env: { TZ: 'UTC' } }`. `setup.js` importa `@testing-library/jest-dom/vitest` y define un `IntersectionObserver` falso global que expone `trigger(isIntersecting)`. `.env.example` como plan §6. `npm install`.
- [ ] **Step 2: Tests que fallan**

```js
// formatDate.test.js
expect(formatTaskDate('2026-12-16T15:04:05Z')).toBe('16-Dec-26 15:04')
expect(formatTaskDate('2026-01-05T00:09:00Z')).toBe('05-Jan-26 00:09')
// searchQuery.test.js
expect(normalizeSearch('  demo ')).toEqual({ q: 'demo', valid: true })
expect(normalizeSearch('Demó')).toEqual({ q: 'Demó', valid: true })        // Review Focus 4
expect(normalizeSearch('')).toEqual({ q: '', valid: true })
expect(normalizeSearch('pan dulce').valid).toBe(false)
expect(normalizeSearch('pan-dulce').valid).toBe(false)
expect(normalizeSearch('a'.repeat(51)).valid).toBe(false)
```

- [ ] **Step 3:** `npx vitest run src/lib` → FAIL (módulos inexistentes).
- [ ] **Step 4: Implementar** `formatTaskDate` con D7 (`Intl.DateTimeFormat('en-GB', {day:'2-digit', month:'short', year:'2-digit', hour:'2-digit', minute:'2-digit', hourCycle:'h23'})` + `formatToParts`) y `normalizeSearch` con la regex de D8.
- [ ] **Step 5:** `npx vitest run src/lib` → PASS. `npm run build` → OK.
- [ ] **Step 6: Commit** `feat(frontend): scaffold Vite + utilidades de fecha y búsqueda`.

### Task 2: Errores y cliente HTTP

**Files:**
- Create: `sources/frontend/src/api/ApiError.js`, `sources/frontend/src/api/httpClient.js`
- Test: `sources/frontend/src/api/httpClient.test.js`, `sources/frontend/src/api/ApiError.test.js`

**Interfaces:**
- Produces: `class ApiError extends Error { status, title, detail, errors: {field,message}[], retryAfter: number|null }`; `errorMessage(err) → string`; `createHttpClient({ baseUrl, getToken, onUnauthorized }) → { request(method, path, { query, body }) }` (plan §5). Un fallo de red lanza `ApiError` con `status: 0`.

- [ ] **Step 1: Tests que fallan** (con `fetch` simulado por `vi.fn`)

```js
it('envía Bearer y la query sin vacíos')       // GET /tasks?limit=20 ; header Authorization: 'Bearer t1'
it('201 devuelve data y headers')
it('204 devuelve data null')
it('400 problem+json → ApiError con errors')    // errors[0].field === 'title'
it('401 reintenta una vez con getToken(true)')  // 2 llamadas a fetch; la 2.ª con 'Bearer t2'
it('401 dos veces → onUnauthorized y lanza')    // onUnauthorized llamado 1 vez; err.status === 401
it('fallo de red → ApiError status 0')
// ApiError.test.js
expect(errorMessage(new ApiError({status:429, retryAfter:30}))).toBe('Demasiadas peticiones, prueba en 30 s')
expect(errorMessage(new ApiError({status:429}))).toBe('Demasiadas peticiones, prueba en unos segundos')
for (const s of [0, 500, 504]) expect(errorMessage(new ApiError({status:s}))).toBe('No se pudo conectar con el servidor')
expect(errorMessage(new ApiError({status:400, title:'Bad Request', detail:'Campos inválidos'}))).toBe('Campos inválidos')
```

- [ ] **Step 2:** `npx vitest run src/api` → FAIL.
- [ ] **Step 3: Implementar.** `retryAfter` sale del header `Retry-After` (segundos, entero). Para otros 4xx, `errorMessage` usa `detail` y, si falta, `title`. `// PATTERN: Service/Repository` va en la Task 3; aquí no.
- [ ] **Step 4:** `npx vitest run src/api` → PASS.
- [ ] **Step 5: Commit** `feat(frontend): cliente HTTP con Problem Details y reintento de 401`.

### Task 3: Repositorio de tareas

**Files:**
- Create: `sources/frontend/src/api/tasksRepository.js`
- Test: `sources/frontend/src/api/tasksRepository.test.js`

**Interfaces:**
- Consumes: `createHttpClient` (T2).
- Produces: `createTasksRepository(http)` con `getMe`, `listTasks`, `createTask`, `updateTask`, `deleteTask` (plan §5).

- [ ] **Step 1: Tests que fallan** con un `http` falso que registra llamadas:

```js
await repo.listTasks({ q: '', cursor: undefined })   // request('GET','/tasks',{query:{limit:20}})
await repo.listTasks({ q: 'demo', cursor: 'abc' })   // query {limit:20, q:'demo', cursor:'abc'}
await repo.createTask({ title: '  Hola  ', description: '' })  // body {title:'Hola', description:''}
await repo.updateTask('id1', { completed: true })    // PATCH /tasks/id1 body {completed:true}
await repo.deleteTask('id/raro')                     // DELETE /tasks/id%2Fraro
```

- [ ] **Step 2:** FAIL → **Step 3:** implementar con `// PATTERN: Service/Repository — única puerta al gateway; los componentes no conocen URLs ni fetch` → **Step 4:** PASS.
- [ ] **Step 5: Commit** `feat(frontend): repositorio de tareas`.

### Task 4: Sesión con Google, providers y pantalla de login

**Files:**
- Create: `sources/frontend/src/config.js`, `sources/frontend/src/lib/firebase.js`, `sources/frontend/src/auth/AuthProvider.jsx`, `sources/frontend/src/services/ServicesProvider.jsx`, `sources/frontend/src/components/LoginScreen.jsx`, `sources/frontend/src/App.jsx`, `sources/frontend/src/main.jsx`
- Test: `sources/frontend/src/auth/AuthProvider.test.jsx`, `sources/frontend/src/App.test.jsx`, `sources/frontend/test/renderWithProviders.jsx`

**Interfaces:**
- Consumes: T2, T3.
- Produces: `useAuth()` (plan §5); `useServices() → { tasksRepository }`; `renderWithProviders(ui, { repository, auth })` para todos los tests de componentes siguientes (monta `QueryClient` con `retry:false`, `ServicesContext` y un `AuthContext` con valores dados).

- [ ] **Step 1: Tests que fallan.** `AuthProvider` con `vi.mock('../lib/firebase')` (expone `auth`, `onIdTokenChanged`, `signInWithPopup`, `signOut`):

```js
it('status loading → signedOut cuando Firebase no tiene usuario')
it('signedIn con user cuando llega un usuario')               // FE-02, FE-03
it('signOut llama a firebase signOut')                        // FE-05
it('onUnauthorized marca expired y cierra sesión')            // FE-06: expired === true
// App.test.jsx
it('sin sesión solo muestra «Continuar con Google»')          // A1
it('con expired muestra «Tu sesión expiró»')                  // A4
it('al pasar a signedOut vacía la caché')                     // D13: queryClient.getQueryCache().getAll().length === 0
```

- [ ] **Step 2:** FAIL.
- [ ] **Step 3: Implementar.** `config.js` lee `import.meta.env.VITE_*` y lanza un error claro si falta `VITE_API_URL`. `firebase.js` aplica D11. `AuthProvider` usa `onIdTokenChanged`, `GoogleAuthProvider` + `signInWithPopup`, y `getToken(force)` = `auth.currentUser.getIdToken(force)`; marca `// PATTERN: Context/Provider — un solo dueño de la sesión y del token`. `main.jsx` crea el `httpClient` con `getToken` y `onUnauthorized` del `AuthProvider` y lo pasa a `ServicesProvider` (también con `// PATTERN: Context/Provider`). `App` decide entre `LoginScreen` y `TasksPage` (de momento, un marcador) y aplica D13. `LoginScreen` lleva el icono de Google de FontAwesome.
- [ ] **Step 4:** `npx vitest run src/auth src/App.test.jsx` → PASS.
- [ ] **Step 5: Commit** `feat(frontend): login con Google y providers`.

### Task 5: Header con el usuario

**Files:**
- Create: `sources/frontend/src/components/Header.jsx`, `sources/frontend/src/auth/useMe.js`
- Test: `sources/frontend/src/components/Header.test.jsx`

**Interfaces:**
- Consumes: `useServices`, `useAuth`, `renderWithProviders` (T4).
- Produces: `useMe() → { me, isPending }` (`queryKey ['me']`); `<Header />`.

- [ ] **Step 1: Tests que fallan**

```js
it('muestra nombre y correo de GET /me')                 // A2: 'Ana Pérez', 'ana.perez@gmail.com'
it('muestra la foto solo si viene picture')              // img con alt 'Ana Pérez' presente / ausente
it('«Cerrar sesión» llama auth.signOut')
```

- [ ] **Step 2:** FAIL → **Step 3:** implementar → **Step 4:** PASS.
- [ ] **Step 5: Commit** `feat(frontend): header con el usuario actual`.

### Task 6: Lista con scroll infinito

**Files:**
- Create: `sources/frontend/src/tasks/queryKeys.js`, `sources/frontend/src/tasks/cacheUpdates.js`, `sources/frontend/src/tasks/useTasks.js`, `sources/frontend/src/hooks/useInfiniteScroll.js`, `sources/frontend/src/components/{TaskList,TaskItem,EmptyState,Notice}.jsx`, `sources/frontend/src/containers/TasksPage.jsx`
- Test: `sources/frontend/src/tasks/cacheUpdates.test.js`, `sources/frontend/src/containers/TasksPage.list.test.jsx`, `sources/frontend/src/components/TaskItem.test.jsx`

**Interfaces:**
- Consumes: T1 (`formatTaskDate`), T4, T5.
- Produces: `taskKeys = { all: ['tasks'], list: (q) => ['tasks', q] }`; `prependTask(data, task)`, `replaceTask(data, task)`, `removeTask(data, id)` sobre `{pages, pageParams}` (devuelven el mismo `data` si no hay cambio; toleran `undefined`); `useTasks(q)` (plan §5); `useInfiniteScroll({ onLoadMore, enabled }) → ref`; `<Notice kind message onRetry? onClose? />`.

- [ ] **Step 1: Tests que fallan**

```js
// cacheUpdates.test.js
it('prependTask pone la tarea al inicio de la primera página')
it('replaceTask cambia la tarea en cualquier página')
it('removeTask la quita de cualquier página')
it('las tres toleran data undefined')
// TaskItem.test.jsx
it('título tachado si completed')                        // A7: clase line-through
it('fecha 16-Dec-26 15:04 y descripción solo si no está vacía')  // A6
// TasksPage.list.test.jsx (repositorio falso con 25 tareas en páginas 20 + 5)
it('muestra 20 y al ver el centinela pide la página 2 con su cursor')  // A5
it('tras la última página no vuelve a pedir')                        // A5
it('centinela visible dos veces durante la carga → una sola petición')  // Review Focus 2
it('sin tareas muestra el estado vacío')                             // FE-10
it('muestra «Cargando…» mientras llega la primera página')           // FE-29
it('si falla la página 2 conserva la 1 y ofrece «Reintentar»')       // A20
```

- [ ] **Step 2:** FAIL.
- [ ] **Step 3: Implementar.** `useTasks` con D1 (`initialPageParam: undefined`, `getNextPageParam: (last) => last.nextCursor ?? undefined`, `staleTime: Infinity`) y `// PATTERN: Custom Hooks — la UI no conoce TanStack Query ni el cursor`. `useInfiniteScroll` aplica D9. `TasksPage` lleva `// PATTERN: Container/Presentational — datos y estado aquí; components/ solo recibe props`. `TaskItem` tiene checkbox y botón de eliminar con nombres accesibles (`Completar «título»`, `Eliminar «título»`), conectados en T8.
- [ ] **Step 4:** `npx vitest run src/tasks src/containers src/components/TaskItem.test.jsx` → PASS.
- [ ] **Step 5: Commit** `feat(frontend): lista paginada con scroll infinito`.

### Task 7: Crear tarea

**Files:**
- Create: `sources/frontend/src/components/TaskForm.jsx`, `sources/frontend/src/tasks/useTaskMutations.js` (solo `useCreateTask`)
- Modify: `sources/frontend/src/containers/TasksPage.jsx`
- Test: `sources/frontend/src/components/TaskForm.test.jsx`, `sources/frontend/src/tasks/useCreateTask.test.jsx`

**Interfaces:**
- Consumes: `prependTask`, `taskKeys` (T6).
- Produces: `useCreateTask() → mutation`; `<TaskForm onSubmit({title, description}) pending fieldErrors />`.

- [ ] **Step 1: Tests que fallan**

```js
it('título "   " muestra error y no llama a onSubmit')               // A8
it('contadores 0/120 y 0/1000; no deja pasar de 120 y 1000')         // FE-13
it('400 con errors[title] muestra el mensaje bajo el título')        // A9
it('201 → la tarea sale primera y el formulario se vacía')           // A10
it('doble clic en Agregar → createTask llamado 1 vez')               // Review Focus 1
it('crear descarta las búsquedas cacheadas y conserva la lista completa')  // D3, FE-27
```

- [ ] **Step 2:** FAIL → **Step 3:** implementar (D3 para crear) → **Step 4:** PASS.
- [ ] **Step 5: Commit** `feat(frontend): crear tareas`.

### Task 8: Completar y eliminar

**Files:**
- Create: `sources/frontend/src/components/ConfirmDialog.jsx`
- Modify: `sources/frontend/src/tasks/useTaskMutations.js` (`useToggleTask`, `useDeleteTask`), `sources/frontend/src/containers/TasksPage.jsx`, `sources/frontend/src/components/TaskItem.jsx`
- Test: `sources/frontend/src/containers/TasksPage.actions.test.jsx`, `sources/frontend/src/components/ConfirmDialog.test.jsx`

**Interfaces:**
- Consumes: `replaceTask`, `removeTask`, `Notice`, `errorMessage`.
- Produces: `useToggleTask()`, `useDeleteTask()`; `<ConfirmDialog open title onConfirm onCancel />`.

- [ ] **Step 1: Tests que fallan**

```js
it('toggle se refleja al instante y envía PATCH {completed:true}')      // FE-17
it('si PATCH falla vuelve al estado anterior y muestra aviso')          // A11
it('checkbox desactivado mientras el PATCH está pendiente')             // Review Focus 3
it('toggle actualiza la tarea también en la búsqueda cacheada')         // A18
it('Eliminar → Cancelar no llama a deleteTask y devuelve el foco')      // A12, NF-05
it('Escape cierra la confirmación')                                    // NF-05
it('Eliminar → Confirmar → 204 quita la tarea')                         // A13
it('DELETE 404 quita la tarea y avisa «La tarea ya no existe»')         // A14
it('429 con Retry-After 30 muestra el aviso de FE-30')                  // A19
```

- [ ] **Step 2:** FAIL → **Step 3:** implementar D3/D4/D12 → **Step 4:** PASS.
- [ ] **Step 5: Commit** `feat(frontend): completar y eliminar con confirmación`.

### Task 9: Búsqueda

**Files:**
- Create: `sources/frontend/src/hooks/useDebouncedValue.js`, `sources/frontend/src/components/SearchBar.jsx`
- Modify: `sources/frontend/src/containers/TasksPage.jsx`, `sources/frontend/src/components/EmptyState.jsx`
- Test: `sources/frontend/src/containers/TasksPage.search.test.jsx`

**Interfaces:**
- Consumes: `normalizeSearch` (T1), `useTasks` (T6).
- Produces: `useDebouncedValue(value, ms) → value`; `<SearchBar value onChange error />`.

- [ ] **Step 1: Tests que fallan** (con `vi.useFakeTimers({ shouldAdvanceTime: true })`)

```js
it('«demo» pide GET ?q=demo una sola vez tras 300 ms')                 // A15
it('«pan dulce» y «pan-dulce» avisan y no piden nada')                 // A16: 'Busca una sola palabra (letras y números)'
it('«Demó» se envía tal cual')                                         // Review Focus 4
it('demo → vacío → demo: la segunda vez no hay petición')              // A17, FE-24, FE-26
it('sin resultados muestra la palabra buscada')                        // FE-25
it('cambiar de filtro durante la carga muestra solo el filtro actual') // Review Focus 5
```

- [ ] **Step 2:** FAIL → **Step 3:** implementar; `useDebouncedValue` con `// PATTERN: Custom Hooks` → **Step 4:** PASS.
- [ ] **Step 5: Commit** `feat(frontend): búsqueda por palabra con caché por filtro`.

### Task 10: Pulido, verificación completa y documentación

**Files:**
- Modify: componentes (responsive y foco), `CLAUDE.md` (sección «Comandos» y «Estado actual»)

- [ ] **Step 1:** revisar a 360 px y en escritorio con `npm run dev` (NF-04); navegar todo con teclado (NF-05).
- [ ] **Step 2:** `npx vitest run` → todo PASS; `npm run build` → OK.
- [ ] **Step 3:** `grep -rn "// PATTERN:" src` → 4 patrones distintos.
- [ ] **Step 4: Prueba manual de punta a punta** (cuando el back de la historia 1 esté en la rama): `firebase emulators:start --only firestore,auth --project demo-task-manager`, servicio Go y gateway levantados, `npm run dev`: iniciar sesión con un usuario del emulador, crear, completar, eliminar, buscar y hacer scroll con 25 tareas.
- [ ] **Step 5:** añadir a `CLAUDE.md` → «Comandos»: `cd frontend && npm install`, `npm run dev`, `npx vitest run`, `npm run build`, variables `VITE_*`.
- [ ] **Step 6: Commit** `docs(frontend): comandos y verificación final`.

### Task 11: Ajustes de integración con el back-end desplegado

Enmienda (plan §9, D14–D17) tras el contrato 0.4.0 y el despliegue en Cloud Run.

**Files:**
- Modify: `sources/frontend/src/lib/searchQuery.js`, `sources/frontend/.env.example`, `firebase.json`, `.github/workflows/ci.yml`
- Test: `sources/frontend/src/lib/searchQuery.test.js`

- [ ] **Step 1: Test que falla.** `normalizeSearch('cafe\u0301').valid` (NFD) es `true` y `normalizeSearch('café!').valid` sigue siendo `false`.
- [ ] **Step 2: Implementar D14** y pasar `npx vitest run src/lib/searchQuery.test.js`.
- [ ] **Step 3: Hosting (D15).** Bloque `hosting` en `firebase.json`; `.env.example` documenta `VITE_API_URL=https://task-gateway-6623mlq3fa-uc.a.run.app` y la Web App real para `.env.production.local`. Comprobar `firebase.json` con `node -e "JSON.parse(require('fs').readFileSync('firebase.json'))"`.
- [ ] **Step 4: CI (D16).** Job `frontend` en `ci.yml` con Node 26.
- [ ] **Step 5: Verificación.** `npx vitest run` y `npm run build` en verde; commit.
- [ ] **Step 6: Proyecto real (D17, con confirmación del usuario).** Crear la Web App (`firebase apps:create WEB`), activar Google en Authentication (consola), escribir `.env.production.local` con `firebase apps:sdkconfig WEB`, `npm run build` y `firebase deploy --only hosting --project gipsatest-cb903`.
- [ ] **Step 7: Verificación en la nube.** En `https://gipsatest-cb903.web.app` repetir los pasos 3–9 de la verificación manual con una cuenta Google real.

### Task 12: `Modal` accesible y confirmación de borrado sobre él

Enmienda UI/UX (plan §10, D18; spec NF-10, A27).

**Files:**
- Create: `sources/frontend/src/components/Modal.jsx`, `sources/frontend/src/components/Modal.test.jsx`
- Modify: `sources/frontend/src/components/ConfirmDialog.jsx`, `sources/frontend/src/containers/TasksPage.jsx` (quitar `openerRef`)
- Test: `sources/frontend/src/components/ConfirmDialog.test.jsx`, `sources/frontend/src/containers/TasksPage.actions.test.jsx` (siguen en verde)

**Interfaces:**
- Produces: `<Modal open labelledBy onClose locked initialFocusRef>` (plan §10).

- [ ] **Step 1: Tests que fallan** (`Modal.test.jsx`)

```js
it('con open=false no renderiza nada')
it('foco inicial en initialFocusRef, o en el primer enfocable si no hay')
it('Tab en el último enfocable vuelve al primero y Shift+Tab en el primero va al último')   // A27
it('Escape llama a onClose; con locked=true no')
it('al cerrar devuelve el foco al elemento que lo tenía al abrir, si sigue en el DOM')
```

- [ ] **Step 2:** FAIL → **Step 3:** implementar `Modal` y reescribir `ConfirmDialog` sobre él (mismos textos y `pending` → `locked`) → **Step 4:** PASS de toda la suite (los tests de borrado y foco al encabezado no cambian).
- [ ] **Step 5: Commit** `feat(frontend): modal accesible con foco retenido`.

### Task 13: Barra de herramientas y alta en diálogo

Enmienda UI/UX (plan §10, D19–D20; spec FE-13, 15, 32, 33; A21–A25).

**Files:**
- Create: `sources/frontend/src/components/TaskFormDialog.jsx`, `sources/frontend/src/components/TaskFormDialog.test.jsx`
- Modify: `sources/frontend/src/components/TaskForm.jsx`, `SearchBar.jsx`, `EmptyState.jsx`, `sources/frontend/src/containers/TasksPage.jsx`
- Test: `sources/frontend/src/components/TaskForm.test.jsx`, `EmptyState.test.jsx`, `sources/frontend/src/containers/TasksPage.create.test.jsx` (nuevo; los tests de alta que hoy usan el formulario en línea se adaptan para abrir el diálogo primero)

**Interfaces:**
- Consumes: `Modal` (T12), `useCreateTask` (T7).
- Produces: `<TaskFormDialog open onSubmit onClose pending fieldErrors error />`, `<EmptyState q onCreate />`.

- [ ] **Step 1: Tests que fallan**

```js
it('la pantalla no muestra el formulario; el botón «Agregar tarea» está en la fila del buscador')  // A21
it('pulsar «Agregar tarea» abre «Nueva tarea» con el foco en Título')                          // A22
it('201 → el diálogo se cierra, la tarea sale primera y el foco vuelve a «Agregar tarea»')      // A23
it('429 → «Demasiadas peticiones, prueba en 30 s» dentro del diálogo, que conserva lo escrito') // A24
it('Escape y «Cancelar» cierran sin crear; al reabrir los campos están vacíos')                // A25
it('con la creación en curso Escape no cierra y «Cancelar» está desactivado')                  // D19 locked
it('400 con errors[title] muestra el mensaje bajo el título dentro del diálogo')               // FE-16
it('estado vacío sin búsqueda muestra «Agregar tarea» y abre el diálogo; con búsqueda no')     // D20
```

- [ ] **Step 2:** FAIL → **Step 3:** implementar D19 y D20 → **Step 4:** PASS de toda la suite (el doble clic en Agregar sigue creando una sola tarea, Review Focus 1).
- [ ] **Step 5: Commit** `feat(frontend): alta de tareas en diálogo y barra con buscador`.

### Task 14: Menú de usuario

Enmienda UI/UX (plan §10, D21; spec FE-04, 05, 34; A2, A26).

**Files:**
- Create: `sources/frontend/src/components/UserMenu.jsx`, `sources/frontend/src/components/UserMenu.test.jsx`
- Modify: `sources/frontend/src/components/Header.jsx`
- Test: `sources/frontend/src/components/Header.test.jsx` (se adapta: nombre y correo se ven al abrir el menú)

**Interfaces:**
- Consumes: `useAuth()`, `useMe()` (T5).
- Produces: `<UserMenu person onSignOut />`.

- [ ] **Step 1: Tests que fallan**

```js
it('el botón muestra la foto (o las iniciales «AP» para «Ana Pérez» sin picture) y aria-expanded=false')
it('clic abre el menú con nombre, correo y el item «Cerrar sesión» enfocado')     // A26
it('Enter, Espacio y ↓ abren el menú desde el teclado')
it('Escape cierra y devuelve el foco al botón; clic fuera cierra')               // A26
it('elegir «Cerrar sesión» llama a onSignOut')                                    // FE-05
it('Header: si /me falla usa el usuario de Firebase; mientras carga, esqueleto') // FE-04
```

- [ ] **Step 2:** FAIL → **Step 3:** implementar D21 → **Step 4:** PASS de toda la suite.
- [ ] **Step 5: Commit** `feat(frontend): menú de usuario en el header`.
- [ ] **Step 6: Cierre de la enmienda.** `npx vitest run` y `npm run build` en verde; revisión a 360 px y con teclado (pasos 3, 4, 5 y 8 de la verificación manual).

### Task 15: Búsqueda en el navegador

Enmienda de búsqueda (plan §11, D22–D25; spec FE-22…27).

**Files:**
- Modify: `sources/frontend/src/lib/searchQuery.js`, `sources/frontend/src/containers/TasksPage.jsx`, `sources/frontend/src/components/EmptyState.jsx`, `sources/frontend/src/components/SearchBar.jsx` (sin error de validación), `sources/frontend/src/tasks/useTaskMutations.js`
- Delete si quedan sin uso: `sources/frontend/src/hooks/useDebouncedValue.js` (y su test)
- Test: `sources/frontend/src/lib/searchQuery.test.js`, `sources/frontend/src/containers/TasksPage.search.test.jsx` (se reescribe), `sources/frontend/src/tasks/useCreateTask.test.jsx`

- [ ] **Step 1: Tests que fallan**

```js
it('matchesSearch: «nu» encuentra «Nueva tarea»; «CAFE» encuentra «café»; «cafe\u0301» encuentra «café»')
it('matchesSearch: busca también en la descripción; varias palabras exigen todas; vacío = todas')
it('escribir «nu» filtra al momento sin llamar a listTasks con q')                  // FE-22
it('con filtro y nextCursor, carga las páginas restantes y muestra coincidencias de la página 2') // FE-23
it('sin coincidencias tras cargar todo: «No hay tareas que coincidan con «zzz».»')   // FE-25
it('vaciar el buscador vuelve a la lista completa sin pedir páginas de nuevo')      // FE-24, FE-26
it('crear una tarea que coincide con el filtro activo la muestra filtrada')         // FE-27
```

- [ ] **Step 2:** FAIL → **Step 3:** implementar D22–D25 → **Step 4:** PASS de toda la suite y `npm run build`.
- [ ] **Step 5: Commit** `feat(frontend): búsqueda en el navegador por subcadena`.

### Task 16: Animaciones de alta, check y menú

Enmienda de animaciones (plan §12, D26–D28; spec FE-12, 35–37, NF-11; A28–A30).

**Files:**
- Modify: `sources/frontend/src/index.css`, `sources/frontend/src/components/TaskItem.jsx`, `TaskList.jsx`, `UserMenu.jsx`, `sources/frontend/src/containers/TasksPage.jsx`
- Test: `TaskItem.test.jsx`, `UserMenu.test.jsx`, `TasksPage.actions.test.jsx`, `TasksPage.create.test.jsx`

- [ ] **Step 1: Tests que fallan**

```js
it('tarea completada: el título tiene data-completed="true" y la clase task-strike; al desmarcar, "false"')   // FE-12, A29
it('al marcar, la casilla recibe la animación check-pop')                                                  // FE-36
it('las tarjetas cargadas tienen animate-fade-in; tras crear, la nueva tiene animate-task-in')              // FE-35, A28
it('menú cerrado: panel invisible y aria-hidden, item no enfocable; abierto: visible y flecha rotate-180') // FE-37, A30
it('las clases de animación van con motion-safe: (o motion-reduce:transition-none)')                      // NF-11
```

- [ ] **Step 2:** FAIL → **Step 3:** implementar D26–D28 → **Step 4:** PASS de toda la suite y `npm run build`.
- [ ] **Step 5: Commit** `feat(frontend): animaciones de alta, check y menú de usuario`.
- [ ] **Step 6:** revisión visual en el navegador (y con «reducir movimiento» del sistema activado).

### Task 17: Navbar y buscador fijos, solo el listado se desplaza

Enmienda de diseño fijo (plan §13, D29–D31; spec FE-38; A31).

**Files:**
- Modify: `sources/frontend/src/App.jsx`, `sources/frontend/src/components/Header.jsx`, `sources/frontend/src/containers/TasksPage.jsx`
- Test: `sources/frontend/src/App.test.jsx`, `sources/frontend/src/containers/TasksPage.list.test.jsx`

- [ ] **Step 1: Tests que fallan**

```js
it('con sesión, el layout es una columna de alto completo: header fijo y main flexible')         // FE-38
it('el listado, los avisos de carga y el centinela están dentro de [data-testid=task-scroll] con overflow-y-auto') // D29, D30
it('el h1, el buscador y «Agregar tarea» están fuera del contenedor desplazable')               // FE-38
it('el scroll infinito sigue cargando la página 2 al ver el centinela')                        // FE-08, A31
```

- [ ] **Step 2:** FAIL → **Step 3:** implementar D29–D31 → **Step 4:** PASS de toda la suite y `npm run build`.
- [ ] **Step 5: Commit** `feat(frontend): navbar y buscador fijos con scroll solo en el listado`.
- [ ] **Step 6:** revisión en el navegador a 360 px y en escritorio con 25 tareas.

## Cobertura del spec

| FE / NF | Tarea |
|---|---|
| FE-01…03, 05, 06 | T4 |
| FE-04 | T5 |
| FE-07…12, 29, 31 | T6 |
| FE-13…16 | T7 |
| FE-17…21, 30 | T8 (FE-30 también en T2) |
| FE-22…26 | T9 |
| FE-27 | T7 (crear), T8 (toggle, borrar) |
| FE-28 | T4 (D13) y D1 |
| NF-01, 02, 03, 08 | T1, T2, T4 |
| NF-04, 05 | T8, T10 |
| NF-06 | T3, T4, T6, T9; comprobado en T10 |
| NF-07 | todas |
| FE-32, 33 (y FE-13, 15 en diálogo) | T13 |
| FE-34 (y FE-04, 05 en el menú) | T14 |
| NF-10 | T12 |
| FE-22…27 (enmienda de búsqueda) | T15 |
| FE-35…37, NF-11 (y FE-12 animado) | T16 |
| FE-38 | T17 |

## Verificación manual de punta a punta

1. `firebase emulators:start --only firestore,auth --project demo-task-manager`; levantar servicio Go y gateway (8080).
2. `sources/frontend/.env.local` desde `.env.example`; `npm run dev`.
3. Login con usuario del emulador de Auth; verificar header (nombre/email/foto) y «Cerrar sesión».
4. Crear tarea (título vacío -> error; >120 -> tope), ver fecha `dd-MMM-yy HH:mm`.
5. Completar/descompletar (tachado), eliminar (diálogo, Escape, Cancelar, Confirmar; foco al encabezado).
6. Sembrar 25 tareas: scroll infinito carga 20 + 5; volver a un filtro usa caché.
7. Buscar parte de una palabra («nu» → «Nueva»), con y sin acentos y en la descripción; con más de 20 tareas encuentra coincidencias de páginas aún no cargadas; sin coincidencias muestra «No hay tareas que coincidan con «texto».».
8. Ancho 360 px y navegación solo con teclado (Tab/Shift+Tab/Enter/Space/Escape).
9. Cerrar sesión limpia caché; sesión expirada (401) muestra «Tu sesión expiró».
