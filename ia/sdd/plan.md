# Plan técnico — Front-end del Task Manager

> SDD, paso 2 de 3 ([spec](spec.md) → plan → [tasks](tasks.md)). Este documento fija el **cómo**: arquitectura, librerías, estructura de archivos e interfaces. Las tareas ordenadas con sus tests van en `tasks.md`.

**Objetivo:** SPA React que cumple `FE-01…FE-31` y `NF-01…NF-08` del spec hablando solo con el gateway.

**Arquitectura:** Firebase Auth en el cliente da el ID token. Un repositorio HTTP (`tasksRepository`) es la única puerta al gateway. TanStack Query guarda las páginas por filtro (la caché de FE-26/27) y hooks propios exponen lista y mutaciones a componentes presentacionales.

**Spec:** [ia/sdd/spec.md](spec.md) (commit `81f2075`).

## 1. Stack (versiones verificadas en npm el 2026-12-16)

| Paquete | Versión | Para qué |
|---|---|---|
| react / react-dom | 19.3.1 | UI |
| vite / @vitejs/plugin-react | 8.4.4 / 6.3.1 | build y dev server |
| tailwindcss / @tailwindcss/vite | 4.3.5 | estilos (Tailwind v4, plugin de Vite, sin `tailwind.config.js`) |
| @fortawesome/fontawesome-svg-core, free-solid-svg-icons, free-brands-svg-icons / react-fontawesome | 7.3.1 / 3.5.0 | iconos (Google, basura, lupa, salir) |
| firebase | 13.5.1 | Auth con Google (API modular) |
| @tanstack/react-query | 5.108.7 | `useInfiniteQuery` + caché por filtro |
| vitest / jsdom | 5.1.2 / 31.3.0 | tests |
| @testing-library/react / user-event / jest-dom | 16.3.3 / 14.6.15 / 8.0.0 | tests de componentes |

**Lenguaje:** JavaScript (ESM + JSX), igual que el gateway. Sin router: dos vistas (login / tareas) decididas por el estado de auth.

## 2. Decisiones técnicas

| # | Decisión | Por qué |
|---|---|---|
| D1 | **TanStack Query** para lista y caché, con `queryKey: ['tasks', q]` (`q = ''` para la lista completa) y `staleTime: Infinity` | `useInfiniteQuery` resuelve cursor, páginas y deduplicación (FE-08/09); la caché por clave es exactamente la caché por filtro (FE-26) y vive solo en memoria (FE-28) |
| D2 | Mutaciones actualizan la caché a mano con funciones puras (`cacheUpdates.js`) aplicadas con `setQueryData`/`setQueriesData` | FE-27 sin refetch; las funciones puras se prueban sin React |
| D3 | Reglas de caché al escribir: **crear** → insertar al inicio de `['tasks','']` y `removeQueries` de toda búsqueda; **toggle** → reemplazar la tarea en todas las claves `['tasks', *]`; **borrar / 404** → quitarla de todas | Spec §8 |
| D4 | Toggle optimista (`onMutate` guarda snapshot, `onError` lo restaura); crear y borrar esperan respuesta | FE-17/18, spec §8 |
| D5 | `httpClient` reintenta **una vez** ante `401` pidiendo `getIdToken(true)`; si vuelve `401`, llama `onUnauthorized()` → `signOut` + aviso «Tu sesión expiró» | FE-06 |
| D6 | Errores del gateway → `ApiError {status, title, detail, errors[], retryAfter}`; `errorMessage(err)` produce el texto de FE-30 | Un solo lugar para los mensajes; `429`/`504` ya previstos (spec §7) |
| D7 | Fecha con `Intl.DateTimeFormat('en-GB', …)` + `formatToParts` → `dd-MMM-yy HH:mm` en la zona del navegador; sin librería de fechas | FE-11; `en-GB` da 24 h y mes corto en inglés |
| D8 | ~~Validación de búsqueda y debounce 300 ms~~ — sustituida por D22–D25 (búsqueda en el navegador, §11) | FE-22…25 |
| D9 | Scroll infinito con `IntersectionObserver` sobre un centinela al final; solo pide si `hasNextPage && !isFetchingNextPage && !isError` | FE-08/09/31 sin pedidos duplicados |
| D10 | Dependencias inyectadas por contexto: `ServicesProvider` entrega `tasksRepository`; los tests montan un repositorio falso | Tests sin red ni Firebase (NF-07) |
| D11 | Configuración por variables `VITE_*` (`.env.example`); si existe `VITE_AUTH_EMULATOR_HOST` se llama `connectAuthEmulator` | NF-02, NF-08 |
| D12 | Diálogo de confirmación propio (`role="dialog"`, `aria-modal`, foco al botón Cancelar, `Escape` cancela, foco devuelto al disparador) | NF-05; `<dialog>.showModal` no está completo en jsdom |
| D13 | `App` llama `queryClient.clear()` cuando `auth.status` pasa a `signedOut` | FE-05; ningún dato de un usuario queda para el siguiente |

## 3. Patrones (NF-06, comentario `// PATTERN:` en el sitio)

| Patrón | Dónde |
|---|---|
| Context/Provider | `src/auth/AuthProvider.jsx`, `src/services/ServicesProvider.jsx` |
| Custom Hooks | `src/tasks/useTasks.js`, `src/tasks/useTaskMutations.js`, `src/hooks/useInfiniteScroll.js` |
| Container/Presentational | `src/containers/TasksPage.jsx` (estado y datos) → `src/components/*` (solo props) |
| Service/Repository | `src/api/tasksRepository.js` sobre `src/api/httpClient.js` |

## 4. Estructura de archivos

```
sources/frontend/
  package.json  vite.config.js  index.html  .env.example
  src/
    main.jsx                 monta providers: QueryClient → Services → Auth → App
    App.jsx                  login o TasksPage según auth.status
    index.css                @import "tailwindcss"
    config.js                lee y valida VITE_*
    lib/firebase.js          initializeApp + getAuth (+ emulador)
    lib/formatDate.js        formatTaskDate(iso) → "16-Dec-26 15:04"
    lib/searchQuery.js       normalizeText(text), matchesSearch(task, text)
    api/ApiError.js          ApiError, errorMessage(err)
    api/httpClient.js        createHttpClient({baseUrl, getToken, onUnauthorized})
    api/tasksRepository.js   createTasksRepository(http)
    services/ServicesProvider.jsx  ServicesContext, useServices()
    auth/AuthProvider.jsx    AuthContext, useAuth()
    tasks/queryKeys.js       taskKeys.list(q)
    tasks/cacheUpdates.js    prependTask, replaceTask, removeTask
    tasks/useTasks.js        useTasks(q)
    tasks/useTaskMutations.js useCreateTask, useToggleTask, useDeleteTask
    hooks/useInfiniteScroll.js
    containers/TasksPage.jsx
    components/  LoginScreen  Header  UserMenu  SearchBar  TaskForm  TaskFormDialog
                 TaskList  TaskItem  Modal  ConfirmDialog  Notice  EmptyState
                 (cada uno .jsx + .test.jsx)
  test/setup.js              jest-dom, IntersectionObserver falso, TZ=UTC
```

## 5. Interfaces

```js
// api/httpClient.js
createHttpClient({ baseUrl, getToken: (force?: boolean) => Promise<string>, onUnauthorized: () => void })
  → { request(method, path, { query?, body? }) : Promise<{ status, data, headers }> }   // lanza ApiError

// api/tasksRepository.js
createTasksRepository(http) → {
  getMe(): Promise<User>,
  listTasks({ q?, cursor?, limit? }): Promise<{ items: Task[], nextCursor: string|null }>,
  createTask({ title, description }): Promise<Task>,
  updateTask(id, { completed }): Promise<Task>,
  deleteTask(id): Promise<void>,
}

// auth/AuthProvider.jsx → useAuth()
{ status: 'loading'|'signedOut'|'signedIn', user: User|null, expired: boolean,
  signIn(): Promise<void>, signOut(): Promise<void>, getToken(force?): Promise<string> }

// tasks/useTasks.js
useTasks(q: string) → { tasks: Task[], fetchNextPage, hasNextPage, isPending, isFetchingNextPage, isError, error, refetch }

// tasks/useTaskMutations.js
useCreateTask() / useToggleTask() / useDeleteTask()   // mutaciones de TanStack Query con D3/D4
```

`User` y `Task` son los esquemas de `oas/openapi.yaml`.

## 6. Configuración

`.env.example`: `VITE_API_URL=http://localhost:8080`, `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID=demo-task-manager`, `VITE_FIREBASE_APP_ID`, `VITE_AUTH_EMULATOR_HOST=127.0.0.1:9099`. En local con el emulador basta un `apiKey` ficticio; la configuración real de la app web de `gipsatest-cb903` se pone al desplegar (Fase 5).

## 7. Global Constraints

- Solo se llama al gateway; nunca a Firestore ni al servicio Go (NF-02).
- Toda petición lleva `Authorization: Bearer <ID token>`.
- Formato de fecha exacto `dd-MMM-yy HH:mm`, mes en inglés, zona del navegador.
- Página de 20; el cursor se reenvía sin interpretarlo (NF-03).
- Título 1–120 sin solo espacios (se envía recortado); descripción ≤1000.
- Textos de la UI en español, copiados del spec cuando el spec los fija.
- ≥2 `// PATTERN:` en `sources/frontend/src` (aquí se marcan 4).

## 8. Review Focus

Casos que el spec implica sin un test propio; cada uno tiene su test en `tasks.md`:

1. **Doble clic en «Agregar»** → una sola tarea creada (botón desactivado mientras la mutación está pendiente).
2. **El centinela visible mientras ya se carga una página** → una sola petición por página.
3. **Toggle dos veces seguidas** → el checkbox queda desactivado hasta la respuesta; no hay respuestas fuera de orden.
4. **Búsqueda con mayúsculas o acentos (`Demó`)** → válida; se envía tal cual y el back normaliza.
5. **Cambiar de filtro mientras carga el anterior** → la lista muestra solo los resultados del filtro actual.

## 9. Ajustes de integración (contrato 0.4.0 y Cloud Run)

Enmienda tras integrar el back-end (spec §7 y NF-09):

- **D14 — Patrón de búsqueda:** `searchQuery.js` usa `/^[\p{L}\p{M}\p{N}]{1,50}$/u`, el mismo conjunto que el `pattern` de `q` en el contrato, para que una palabra con acento combinado (NFD) no se rechace en el front y se acepte en el gateway.
- **D15 — Hosting:** `firebase.json` gana un bloque `hosting` con `public: sources/frontend/dist`, reescritura de `**` a `/index.html` y `Cache-Control` largo e inmutable solo para `/assets/**` (los nombres llevan hash). Todas las rutas llevan `Cross-Origin-Opener-Policy: same-origin-allow-popups` (el popup de Google Sign-In necesita comunicarse con la ventana que lo abrió); `vite.config.js` envía la misma cabecera en `server.headers` y `preview.headers` para que local y Hosting se comporten igual. El build de producción lee `sources/frontend/.env.production.local` (ignorado por git, como todo `.env.*`); `.env.example` documenta los valores de producción.
- **D16 — CI:** `.github/workflows/ci.yml` gana un job `frontend` (`npm ci`, `npx vitest run`, `npm run build`) en `sources/frontend`.
- **D17 — Proyecto real:** crear la Web App de Firebase, activar el proveedor Google en Auth y `firebase deploy --only hosting --project gipsatest-cb903` son acciones sobre `gipsatest-cb903`: se hacen solo con confirmación explícita del usuario, igual que el despliegue del back-end.

## 10. Enmienda UI/UX (FE-32…34, NF-10)

- **D18 — `Modal` propio:** jsdom no implementa `HTMLDialogElement.showModal`, así que el modal es un componente: fondo fijo, `role="dialog"`, `aria-modal`, `aria-labelledby`; guarda el elemento con foco al abrir y lo restaura al cerrar si sigue en el DOM; Tab/Shift+Tab ciclan entre los elementos enfocables del panel (NF-10); Escape llama a `onClose` salvo con `locked`; el foco inicial va a `initialFocusRef` o al primer enfocable. `ConfirmDialog` pasa a usarlo (desaparece el `openerRef` de `TasksPage`; tras borrar con éxito el foco sigue yendo al encabezado «Tus tareas»).
- **D19 — Alta en diálogo:** `TaskFormDialog` = `Modal` + `TaskForm`. `TaskForm` gana `onCancel` y `error` (mensaje general del gateway, mostrado con `role="alert"` encima de los botones). El formulario se monta al abrir, así que cerrar descarta lo escrito sin código extra. Al abrir y al cerrar el container llama a `create.reset()` para no arrastrar errores. `onSubmit` resuelve → cerrar; rechaza → sigue abierto. `locked` = `create.isPending`.
- **D20 — Barra:** `TasksPage` envuelve `SearchBar` y el botón en `flex items-start gap-2`; `SearchBar` pierde su `mb-4` (el margen lo pone la fila). El botón: icono `faPlus` + texto «Agregar tarea» en `sr-only sm:not-sr-only`, de modo que a 360 px solo se ve el icono y el nombre accesible no cambia. `EmptyState` acepta `onCreate` y, sin búsqueda activa, muestra también el botón «Agregar tarea».
- **D21 — `UserMenu`:** patrón *menu button* de WAI-ARIA: botón con `aria-haspopup="menu"`, `aria-expanded`, `aria-controls`; panel `role="menu"` con la cabecera (nombre, correo) como texto no interactivo (`role="none"`) y un `role="menuitem"` «Cerrar sesión». Enter/Espacio/↓ abren y enfocan el item; Escape y Tab cierran (Escape devuelve el foco al botón); `pointerdown` fuera cierra. Iniciales = primera letra de las dos primeras palabras de `name` (o del correo). `Header` conserva el fallback a `auth.user` si `/me` falla y el esqueleto mientras carga.

Archivos nuevos: `src/components/Modal.jsx`, `src/components/TaskFormDialog.jsx`, `src/components/UserMenu.jsx` (con sus `.test.jsx`). Modificados: `ConfirmDialog`, `TaskForm`, `SearchBar`, `EmptyState`, `Header`, `TasksPage`.

```js
<Modal open labelledBy={id} onClose locked={false} initialFocusRef?>{children}</Modal>
<TaskFormDialog open onSubmit={(v) => Promise} onClose pending fieldErrors error? />
<TaskForm onSubmit pending fieldErrors onCancel? error? />
<EmptyState q? onCreate? />
<UserMenu person={User|null} onSignOut />
```

## 11. Enmienda de búsqueda en el navegador (FE-22…27)

- **D22 — Una sola caché:** `TasksPage` usa siempre `useTasks('')`; la clave `['tasks', '']` es la única lista. Desaparecen el debounce, `lastValidQ` y la validación de «una palabra» (`lib/searchQuery.js` pasa a exportar `normalizeText(text)` y `matchesSearch(task, text)`).
- **D23 — Coincidencia:** `normalizeText` = `text.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase()`; `matchesSearch` parte el texto recortado por espacios y exige que cada palabra normalizada aparezca como subcadena en `normalizeText(title + ' ' + description)`. Texto vacío = todas.
- **D24 — Cargar el resto:** mientras el filtro no está vacío y `hasNextPage`, un efecto llama a `fetchNextPage()` cuando no hay una carga en curso ni error de página (una petición a la vez; con 120 lecturas/min por usuario del gateway alcanza para unas 2400 tareas por minuto). Mientras carga se muestra «Buscando en todas tus tareas…»; un fallo usa el mismo aviso con «Reintentar» de FE-31. Con filtro el centinela del scroll infinito no se usa.
- **D25 — Limpieza:** `useCreateTask` ya no descarta ni invalida búsquedas (ya no hay claves con `q`); `tasksRepository.listTasks` conserva el parámetro `q` porque es parte del contrato. `EmptyState` muestra «No hay tareas que coincidan con «texto».» con filtro.

## 12. Enmienda de animaciones (FE-35…37, NF-11)

Sin librerías nuevas: CSS con Tailwind 4 (`@theme` para `--animate-*` y `@keyframes` en `src/index.css`) y variantes `motion-safe:`/`motion-reduce:` (NF-11).

- **D26 — Lista y alta:** cada `TaskItem` monta con `motion-safe:animate-fade-in` (keyframes `fade-in`: `opacity 0 → 1`, 200 ms `ease-out`); como la animación es de montaje, se ve al cargar, al paginar (solo las tarjetas nuevas) y cuando un filtro hace aparecer una tarjeta, no al hacer toggle. `TasksPage` guarda el id de la última tarea creada (resultado de `mutateAsync`) y lo pasa a `TaskList` → `TaskItem` como `isNew`, que usa en su lugar `motion-safe:animate-task-in` (keyframes `task-in`: `opacity 0 → 1`, `translateY(-8px) → 0`, 250 ms `ease-out`). El id se limpia en `onAnimationEnd`.
- **D27 — Tachado:** el título deja la clase `line-through` y usa un subrayado-tachado dibujado con `background-image: linear-gradient(currentColor, currentColor)` en `background-position: 0 55%`, `background-repeat: no-repeat`, `box-decoration-break: clone` sobre un `<span>` en línea, con `background-size` de `0% 2px` a `100% 2px` (`transition: background-size 300ms ease-out, color 300ms`). Clase utilitaria `task-strike` en `index.css`; el estado se expresa con `data-completed="true"` (los tests comprueban ese atributo en vez de `line-through`). La casilla añade `motion-safe:animate-check-pop` al cambiar (keyframes `check-pop`: escala 1 → 1.2 → 1, 200 ms).
- **D28 — Menú:** el panel queda siempre montado mientras se anima: abrir/cerrar alterna `opacity-0 scale-95 pointer-events-none invisible` ↔ `opacity-100 scale-100 visible` con `transition duration-150 ease-out origin-top-right` (al cerrar `ease-in`); para lectores y tests, cerrado lleva `hidden`-equivalente (`invisible` + `aria-hidden`), y el item no es enfocable. La flecha usa `transition-transform` y `rotate-180` cuando `aria-expanded`. Con `motion-reduce:transition-none`.

## 13. Enmienda de diseño fijo (FE-38)

- **D29 — Layout de altura completa:** con sesión, `App` envuelve `Header` y `TasksPage` en `div.flex.h-dvh.flex-col` (`dvh` para que la barra del navegador móvil no tape el final; `h-screen` delante como respaldo sin soporte de `dvh`). `Header` es `shrink-0`. `TasksPage` (`main`) pasa a `flex min-h-0 flex-1 flex-col`: el bloque superior (h1, fila buscador + botón y los avisos de acción) es `shrink-0`, y el listado va en un `div` (`role="region"`, `aria-label="Lista de tareas"`, `tabIndex=0` para desplazarlo con el teclado) con `min-h-32 flex-1 overflow-y-auto` (con `overscroll-contain`) que contiene `body` (lista, cargando, errores, estado vacío y centinela). El ancho sigue siendo `max-w-3xl` centrado; la barra de scroll del listado queda dentro de esa columna.
- **D30 — Scroll infinito:** `useInfiniteScroll` no cambia de API: con `root` nulo el `IntersectionObserver` ya tiene en cuenta el recorte del contenedor desplazable. Se añade un test que comprueba que el centinela está dentro del contenedor de scroll (`data-testid="task-scroll"`).
- **D31 — Foco:** enfocar el h1 tras borrar (y el botón tras crear) no desplaza la página, porque ambos están en la parte fija; el contenedor del listado conserva su posición de scroll al crear, completar o borrar.

## 14. Fuera de este plan






Despliegue en Firebase Hosting y configuración real de Firebase (Fase 5); GraphQL (Fase 6).
