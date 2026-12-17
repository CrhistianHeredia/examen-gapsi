---
title: 'Consultar y gestionar mis tareas por GraphQL'
type: feature
ticket: '5'
created: '2026-12-16'
status: built
baseline_revision: 'c5f5264ac179e698cad465f8e5672d2eb5202168'
route: full
route_source: auto
risk: medium
review: quick
review_source: pinned
lenses_ran: [quick]
review_loop_iteration: 1
context: [ia/bmad/arch-spine-task-manager/arch-spine-task-manager.md, oas/openapi.yaml, ia/bmad/epic-backend-tasks-api/epic-backend-tasks-api.md]
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Traces:** REQ-40, REQ-41, REQ-42, REQ-43, REQ-44, REQ-45, REQ-46, REQ-47, REQ-48, REQ-49, REQ-50, REQ-51, INV-1, INV-2, INV-7

**Problem:** El gateway solo expone REST. El examen pide GraphQL como deseable, y la arquitectura lo dejó diferido (GraphQL Yoga sobre Express, reutilizando `TasksClient`).

**Approach:** Crear `oas/schema.graphql` y montar `POST /graphql` (GraphQL Yoga 6.2.0) en la cadena del gateway, después de auth y de los límites por uid. Los resolvers delegan en `TasksClient` reenviando el `Authorization` del usuario, y un adaptador traduce los errores del servicio (Problem Details) a errores GraphQL con `extensions`. El redespliegue en Cloud Run lo ejecuta la orquestación tras la confirmación explícita del usuario (hitl).

## Boundaries & Constraints

**Always:** INV-1 y INV-2: el `uid` sale solo de `req.user` y llega al servicio Go solo en el token reenviado; ningún argumento GraphQL lleva `uid`. INV-7: la capa GraphQL marca sus patrones con `// PATTERN:`. Los límites se cuentan por operación: `tasks` = 1 lectura (aunque pida también `me`), una mutation = 1 escritura, solo `me`/introspección = no cuenta; mismos contadores y topes que REST (REQ-26, REQ-27). **Decisión (usuario, 2026-12-16, tras la revisión):** una operación admite como máximo 1 campo de mutation y como máximo 1 campo `tasks` en el primer nivel; si trae más, el gateway responde `400` Problem Details sin llamar al servicio de tareas ni gastar el límite, así GraphQL equivale 1 a 1 con REST. Token inválido → `401` HTTP Problem Details antes de GraphQL; límite superado → `429` HTTP Problem Details. El resto de los errores va en `errors[]` con `extensions.status` y, si los hay, `extensions.errors`; en 5xx sin detalle interno. GraphiQL activo en local y apagado en Cloud Run. Validaciones de negocio (título, descripción, `limit`, `q`) siguen en el servicio Go.

**Never:** No cambiar las rutas REST, sus respuestas ni sus errores; ni `oas/openapi.yaml`, el servicio Go o el front-end. Sin suscripciones ni uso de GraphQL desde el front. La implementación (subagente) no despliega ni ejecuta `gcloud` con efectos: solo escribe y prueba en local.

## I/O & Edge-Case Matrix

| ID | Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----|----------|--------------|---------------------------|----------------|
| REQ-40 | Esquema servido | introspección por `POST /graphql` | igual a `oas/schema.graphql` | — |
| REQ-41 | me | `{ me { name email } }` con token válido | nombre y correo de los claims; `TasksClient` sin llamadas | — |
| REQ-42 | tasks | `tasks(limit: 5, cursor: "c", q: "pan")` | `listTasks` recibe `?limit=5&cursor=c&q=pan` y se devuelven sus `items` y `nextCursor` | args ausentes no se envían |
| REQ-43 | createTask | `createTask(input: { title: "Comprar pan" })` | la tarea del servicio, con `id` y `createdAt` | — |
| REQ-44 | updateTask | `updateTask(id: "abc", completed: true)` | la tarea con `completed: true` | — |
| REQ-45 | deleteTask | `deleteTask(id: "abc")` | `true` | — |
| REQ-46 | Sin token | `POST /graphql` sin `Authorization` o con token inválido | HTTP `401`, `application/problem+json` | — |
| REQ-47 | 4xx del servicio | `400` con `errors[{field:"title"}]`; `404` | error GraphQL con `extensions.status` 400 y `extensions.errors`; otro con 404 | mensaje = `detail` del Problem Details |
| REQ-48 | 5xx / timeout | `503` con detalle interno; sin respuesta en 5 s | `extensions.status` 500 sin el detalle; `504` en timeout | se registra `upstream_status` |
| REQ-49 | Lecturas | lecturas `tasks` por encima del tope (topes reducidos) | HTTP `429` Problem Details con `RateLimit` y `Retry-After`; `{ me }` sigue sin contar; comparte contador con `GET /tasks` | — |
| REQ-50 | Escrituras | mutations por encima del tope | HTTP `429` Problem Details; comparte contador con `POST/PATCH/DELETE /tasks` | — |
| REQ-51 | GraphiQL | `GET /graphql` con `Accept: text/html`, configuración de Cloud Run / local | Cloud Run: no se sirve GraphiQL (`401` Problem Details sin token); local: HTML de GraphiQL | — |
| REQ-49, REQ-50 | Varios campos por operación | `mutation { a: createTask(…) b: createTask(…) }`; `{ a: tasks { … } b: tasks { … } }` (alias o fragmentos) | HTTP `400` Problem Details; `TasksClient` sin llamadas; no gasta límite | `me` + 1 `tasks` sigue permitido |
| INV-1 | Tarea ajena | `updateTask` sobre una tarea de otro `uid` (el servicio responde `404`) | error GraphQL con `extensions.status` 404 | — |

</frozen-after-approval>

## Code Map

- `sources/gateway/src/app.js` -- `createApp`: cadena logger → compression → cors → límite IP → auth → límites uid → `express.json` → validator → `/me` → `/tasks` → 404 → errorHandler. Insertar el parseo JSON de `/graphql` antes de los límites por uid y el router GraphQL **antes del validator** (el validator rechaza rutas no documentadas). Nueva opción `graphiql` (por defecto `false`).
- `sources/gateway/src/middlewares/rateLimit.js` -- `isRead`/`isWrite` por ruta; ampliarlos para `/graphql` con la clase de operación (lectura/escritura/ninguna), sin crear limitadores nuevos (mismos contadores).
- `sources/gateway/src/middlewares/auth.js` -- sin cambios de reglas; solo dejar pasar `GET /graphql` con `Accept: text/html` cuando `graphiql` está activo (para servir la página).
- `sources/gateway/src/clients/tasksClient.js` -- reutilizar `listTasks({authorization, trace, search})`, `createTask`, `updateTask`, `deleteTask` y las clases `UpstreamError` (cuerpo Problem Details en texto), `UpstreamServerError`; `ProblemError(504/404)` de `errors/problem.js`. No cambiar.
- `sources/gateway/src/routes/tasks.js` -- referencia de `forwarded(req)` (authorization + `x-cloud-trace-context`) y del `// PATTERN: Facade/Proxy`. No cambiar.
- `sources/gateway/src/routes/me.js` -- forma de `me` (`uid`, `name`, `email`, `picture` opcional). No cambiar.
- `sources/gateway/src/middlewares/validator.js` -- patrón de ruta del contrato (`new URL('../../../../oas/…', import.meta.url)`) para cargar `oas/schema.graphql`.
- `sources/gateway/src/server.js` -- pasar `graphiql: !process.env.K_SERVICE` (Cloud Run define `K_SERVICE`).
- `sources/gateway/Dockerfile` -- hoy copia solo `oas/openapi.yaml`; copiar también `oas/schema.graphql`.
- `sources/gateway/test/helpers.js` -- `setup({limits, tasksClient, corsOrigins})`; añadir `graphiql`.
- `oas/openapi.yaml` `Task` -- `id, title, description (""), completed, createdAt (RFC 3339)`: el tipo GraphQL `Task` lo replica; `TaskPage { items, nextCursor }`.
- Versiones (npm, 2026-12-16): `graphql-yoga` 6.2.0 (peer `graphql` ^16 || ^17), `graphql` 17.1.0.

## Tasks & Acceptance

**Execution:**
- [x] `oas/schema.graphql` -- SDL: `Query { me: User!, tasks(limit: Int, cursor: String, q: String): TaskPage! }`, `Mutation { createTask(input: CreateTaskInput!): Task!, updateTask(id: ID!, completed: Boolean!): Task!, deleteTask(id: ID!): Boolean! }`, tipos `User`, `Task`, `TaskPage`, `CreateTaskInput { title: String!, description: String }`, con descripciones en español -- REQ-40.
- [x] `sources/gateway/package.json` -- `graphql-yoga` 6.2.0 y `graphql` 17.1.0 exactos (o la mayor 16 si Yoga 6.2.0 falla con 17).
- [x] `sources/gateway/src/graphql/{schema.js,resolvers.js,errors.js,operationKind.js}` -- carga del SDL; resolvers que delegan en `TasksClient` (Facade); adaptador de errores → `GraphQLError` con `extensions` y `maskError` para lo inesperado (500 sin detalle); clasificación de la operación (respeta `operationName`, fragmentos y alias) -- REQ-41…45, 47, 48.
- [x] `sources/gateway/src/graphql/router.js` + `src/app.js` + `src/middlewares/{rateLimit.js,auth.js}` -- montaje de Yoga en `/graphql`, JSON de `/graphql` antes de los límites, clasificación GraphQL en los límites por uid, GraphiQL según `graphiql` -- REQ-40, 46, 49…51.
- [x] `sources/gateway/src/server.js`, `sources/gateway/Dockerfile` -- `graphiql` fuera de Cloud Run; copiar el SDL en la imagen.
- [x] `sources/gateway/test/graphql.test.js` (+ `helpers.js`) -- todas las filas de la matriz con `TasksClient` falso y `createTasksClient` con `fetch` simulado para 5xx/timeout; los tests REST existentes pasan sin cambios.
- [x] `CLAUDE.md`, `README.md`, `.claude/skills/task-manager/SKILL.md`, `sources/infra/verify.sh` -- documentar `/graphql`, GraphiQL local y el patrón; `verify.sh` añade `POST /graphql` sin token → `401`.

**Acceptance Criteria:**
- INV-7: WHEN se ejecuta `grep -rn "// PATTERN:" sources/gateway/src`, the output shall incluir los patrones de la capa GraphQL.
- WHEN corren los tests de las historias 1–4, the system shall pasar sin cambios en las respuestas REST.
- WHEN la orquestación redespliega tras la confirmación del usuario, `POST /graphql` en Cloud Run shall responder `401` sin token y, con un token real, `me`, `tasks` y las 3 mutations.

## Implementation Notes

- `graphql` 17.1.0 funciona con Yoga 6.2.0 (no hizo falta bajar a 16).
- graphql 17 publica builds distintos por condición (`development` en Vitest y producción en Node), así que Yoga y el gateway pueden cargar copias distintas. Por eso `graphql/errors.js` reconoce un `GraphQLError` por su etiqueta (`[object GraphQLError]`) y no con `instanceof`. Se comprobó también con Node sin Vitest: el 404 queda en `extensions.status` 404 y un error inesperado sale como 500 sin detalle.
- Yoga se monta con `router.all('/graphql', (req, res) => yoga(req, res))` y no con `app.use(prefijo)`. Así Yoga ve la URL completa y el log registra `route: /graphql`. Yoga lee el `req.body` ya parseado (cubierto por un test).
- Endurecimiento no pedido en el plan, añadido porque sin él se podían esquivar los límites:
  - `POST /graphql` solo acepta `application/json` o `application/graphql+json` y cualquier otro tipo responde `415` Problem Details. Yoga también acepta `application/graphql` y formularios, que no pasan por el parseo previo, y la operación se habría ejecutado sin clasificar.
  - Las variantes de ruta que acepta Express (`/graphql/`, `/GRAPHQL`) se clasifican igual.
  - Yoga se configura con `cors: false`, para que no añada sus propios headers CORS (REQ-37), con `logging: false` y con `multipart: false`.
- El JSON mal formado en `/graphql` responde `400` Problem Details (lo genera `express.json`, antes de GraphQL), igual que en REST.
- `verify.sh` pasa de 7 a 8 comprobaciones. `.dockerignore` deja entrar `oas/schema.graphql` en el contexto de la imagen.

- Revisión (iteración 0): se revirtió el código por un intent_gap (conteo por operación con varios campos). Respaldo de la implementación revertida, reutilizable como base: `/tmp/claude-1000/s/832738083152/scratchpad/s5-impl-backup.patch` (puede borrarse al reiniciar). Conservar de ella: la detección por etiqueta de `GraphQLError`, `router.all` con ruta exacta, el `415` para tipos no JSON, `cors: false`/`logging: false`/`multipart: false`, el `.dockerignore` y los 52 tests (ajustando el de variantes de ruta y el de errores de sintaxis a las nuevas notas).

- Iteración 1 (reimplementación sobre el respaldo):
  - `graphql/operationKind.js` analiza la operación en una pasada (`analyzeOperation` → `{kind, fieldCount}`): en una mutation cuenta sus campos de primer nivel (sin los `__*`), en una query los `tasks`; ambos por clave de respuesta (alias o nombre), siguiendo fragmentos inline y spreads, porque el ejecutor fusiona los campos con la misma clave (`{ tasks {…} tasks {…} }` se ejecuta una vez y se permite).
  - `graphqlFieldLimit()` (en `graphql/router.js`) va entre el parseo JSON de `/graphql` y los límites por uid: más de 1 campo → `ProblemError(400)`, sin llamar al servicio ni gastar límite; aplica a POST y GET.
  - Ruta exacta: `isGraphQLPath` compara con `/graphql` y el router es `caseSensitive` + `strict`; `/GRAPHQL` y `/graphql/` terminan en el `404` Problem Details del validador sin gastar límite.
  - `extensions.status` en todo error: `maskError` lo añade a los de sintaxis/parseo (400 o `extensions.http.status`); los de validación GraphQL no pasan por `maskError` en Yoga, así que un plugin `onValidate` (`validationStatusPlugin`) se lo añade. Se conserva `code`.
  - Comprobado también con Node sin Vitest (build de producción de graphql 17): 404 → `extensions.status` 404, 500 sin detalle, sintaxis/validación con status 400, dos mutations → 400 sin llamadas, `/GRAPHQL` → 404.
  - Tests: 134 (62 REST sin cambios + 72 GraphQL).
- Despliegue (2026-12-16, confirmado por el usuario): push de `deb738e` a `origin/master` y `sources/infra/deploy.sh --skip-firestore` (reglas e índices sin cambios). Gateway en la revisión `task-gateway-00003-75t`, imagen `deb738e221bd`. `sources/infra/verify.sh` → 8/8, incluido `POST /graphql` sin token → `401` Problem Details; `GET /graphql` con `Accept: text/html` en Cloud Run → `401` Problem Details, sin GraphiQL (REQ-51). Después, `MIN_INSTANCES=0 sources/infra/deploy.sh --scale-only` → min 0 / max 3.
- Prueba con token real hecha el 17-Dec-26 desde la app en Chrome (complemento Claude in Chrome; el usuario inició sesión, el ID token se leyó en la página y no salió de ella) contra `POST /graphql` en Cloud Run: `me` → 200 con uid y nombre (210 ms); `tasks(limit:3)` → 200, 3 items y `nextCursor` (220 ms); `createTask` → 200 (190 ms); `tasks(q:"prueba")` encuentra la tarea creada; `updateTask(completed:true)` → 200 (181 ms); `createTask` con título vacío → `errors[].extensions.status` 400 con `errors[{field:title}]`; `deleteTask` → `true`; borrarla otra vez → `extensions.status` 404; dos `deleteTask` en una operación → `400` Problem Details; sin token → `401`. La tarea de prueba quedó borrada. Criterio 3 cumplido.

## Plan Change Log

## Review Triage Log

Iteración 0 — lente `quick`. Veredictos: 0 high, 2 medium, 2 low, 1 false.

| # | Ubicación | Hallazgo | Veredicto | Evidencia | Ruta |
|---|-----------|----------|-----------|-----------|------|
| 1 | `src/graphql/operationKind.js` (`classifyOperation`) | Una operación con varias mutations (alias) cuenta 1 escritura y ejecuta todas: se esquiva el tope de 30/min | medium | Real: sonda con `mutation { a: createTask … b: createTask … }` y `writes: 1` → 200 y 2 llamadas a `createTask`. Lo fija el bloque congelado ("se cuentan por operación") | intent_gap |
| 2 | `src/graphql/operationKind.js` (`selectsReadField`) | Varios `tasks` con alias en una query cuentan 1 lectura y llaman N veces al servicio | medium | Misma causa que #1 (conteo por operación del bloque congelado); cada alias ejecuta su `listTasks` | intent_gap (agrupado con #1) |
| 3 | `src/graphql/operationKind.js` (`graphqlOperationKind`, GET) | `query` repetido en la query string esquiva la lectura | false | Sonda: `GET /graphql?query={tasks…}&query=x` (y al revés) → Yoga responde error de sintaxis y `listTasks` recibe 0 llamadas; no se ejecuta `tasks` sin contar | rechazado |
| 4 | `src/graphql/router.js` / `isGraphQLPath` | `/GRAPHQL` cuenta en el límite y Yoga responde 404 sin Problem Details | low | Real: sonda `POST /GRAPHQL` → 404 sin `content-type` problem+json; el router de Express (insensible a mayúsculas) lo entrega a Yoga, que exige `/graphql` exacto | patch |
| 5 | `src/graphql/errors.js` (`createMaskError`) | Errores de sintaxis/validación/parseo sin `extensions.status`, contra el Always del bloque congelado | low | Real: sonda `{ me { ` → `extensions: {code: "GRAPHQL_PARSE_FAILED"}` sin `status` | patch |

Iteración 1 — lente `quick`. Veredictos: 0 high, 1 medium, 2 low, 1 false.

| # | Ubicación | Hallazgo | Veredicto | Evidencia | Ruta |
|---|-----------|----------|-----------|-----------|------|
| 1 | `src/graphql/router.js` (`graphqlFieldLimit`, `router.all`) | El método `QUERY` (y otros que no son GET/POST) llega a Yoga sin clasificar: con `application/graphql` ejecuta N `tasks` sin contar lecturas | medium | Real: sonda `QUERY /graphql` con `{ a: tasks… b: tasks… }`, `reads: 1` → 200 y 2 llamadas a `listTasks` | patch |
| 2 | `src/middlewares/rateLimit.js` (`isWrite`) + `router.js` | `GET /graphql?query=mutation…` (o PUT/PATCH/DELETE) gasta una escritura y Yoga responde 405 sin Problem Details | low | Real: sonda GET mutation → 405 `application/json`; el POST siguiente → 429. Misma causa que #1 (el método no se acota antes de clasificar) | patch (agrupado con #1) |
| 3 | `src/graphql/router.js` (`isGraphiQLPageRequest`) | Con GraphiQL activo (solo local), `Accept: text/*` salta auth pero Yoga ejecuta la operación en vez de servir la página | low | Real: sonda `GET /graphql?query={__typename}` con `Accept: text/*` sin token → 200 con respuesta en flujo; Yoga solo sirve GraphiQL si `accept` contiene `text/html` | patch |
| 4 | plan, criterio 3 (Cloud Run) | El redespliegue y la verificación con token real no están hechos | false | No es un defecto del código: el plan asigna el redespliegue a la orquestación tras la confirmación del usuario (hitl), después de la revisión | rechazado |

## Design Notes

- Orden: … auth → `app.use('/graphql', express.json({limit:'64kb'}))` → límites uid → `express.json` (no reparsea: body-parser marca `req._body`) → router GraphQL → validator → REST. Así REST no cambia y los límites ya ven el documento GraphQL.
- Clasificación (fuente: `req.body` en POST, `req.query` en GET): `parse(query)`, elegir la operación por `operationName` (o la única); `mutation` → escritura; `query` cuyo primer nivel (siguiendo fragmentos inline y spreads) incluye `tasks` → lectura; si no, ninguna. Documento inválido → ninguna (Yoga responde el error de sintaxis).
- Yoga con Express: `app.use(yoga.graphqlEndpoint, yoga)` con `graphqlEndpoint: '/graphql'`, `graphiql`, `landingPage: false`, `context: ({ req }) => ({ user: req.user, forwarded })`. Comprobar en un test que Yoga lee el `req.body` ya parseado; si no, reemplazar el body desde el JSON.
- Errores: el resolver captura y lanza `toGraphQLError(err)`. Ejemplo para un `UpstreamError` 400: `{ message: detail, extensions: { status: 400, errors: [{field:'title', …}] } }`. Para `UpstreamServerError`: `'Error inesperado'`, `extensions.status` 500 y log con `upstream_status`. `ProblemError` 504/404 conserva su `status`. `maskError` convierte cualquier otro error en `'Error inesperado'` con status 500; los errores de validación GraphQL (sin `originalError`) pasan tal cual.
- `tasks` arma `search` con `URLSearchParams` solo de los args presentes. `createTask` envía `{title, description: description ?? ''}`, igual que el default de REST.
- Campos por operación: la misma pasada que clasifica la operación cuenta los campos de primer nivel (siguiendo fragmentos inline y spreads; un alias no cambia el nombre del campo). Más de 1 campo en una `mutation`, o más de 1 `tasks` en una `query` → `ProblemError(400)` antes de los límites por uid. La clasificación usa el mismo análisis para GET (query string) y POST.
- Ruta exacta: el router GraphQL con `caseSensitive` y `strict`, e `isGraphQLPath` exacto (`/graphql`), para que `/GRAPHQL` o `/graphql/` no gasten límite y terminen en el `404` Problem Details de la cadena (Yoga solo atiende `/graphql`).
- Todo error en `errors[]` lleva `extensions.status`: los de sintaxis, validación o parseo de la petición de Yoga (sin `status`) reciben `400` (o el `extensions.http.status` de Yoga si existe), conservando `code`.
- GraphiQL local: el navegador pide la página sin token, así que auth deja pasar solo `GET /graphql` con `Accept: text/html` cuando `graphiql` está activo; los resolvers exigen `context.user` (sin él → error 401 en `errors[]`). El token se pega en la pestaña *Headers* de GraphiQL.

## Verification

**Commands:**
- `cd sources/gateway && npx vitest run` -- expected: todo pasa (REST 62 + GraphQL nuevos).
- `cd /home/crhist/repositorio/task-manager-app && npx @redocly/cli lint oas/openapi.yaml` -- expected: sin avisos (sin cambios).
- `grep -rn "// PATTERN:" sources/gateway/src` -- expected: incluye la capa GraphQL.
- `docker build -f sources/gateway/Dockerfile .` -- expected: la imagen se construye y contiene `/app/oas/schema.graphql`.
- `bash -n sources/infra/verify.sh` -- expected: sin errores.

**Manual checks (if no CLI):**
- Local con `.claude/skills/task-manager/scripts/dev-up.sh`: `http://localhost:8080/graphql` en el navegador sirve GraphiQL; con un token del emulador, `{ me { name email } tasks { items { id title } } }` responde.
- Tras confirmación del usuario: redesplegar el gateway (`sources/infra/deploy.sh`), `verify.sh` y la consulta con token real; luego `MIN_INSTANCES=0 sources/infra/deploy.sh --scale-only`.
