---
title: 'Crear y listar mis tareas'
type: feature
ticket: '1'
created: '2026-12-16'
status: built
baseline_revision: '894bb3cb0592c87b5ed7ff079d6d31ddc8e994f6'
route: full
route_source: auto
risk: high
review: quick
review_source: pinned
lenses_ran: [quick]
review_loop_iteration: 0
context: [_bmad-output/arch-spine-task-manager/arch-spine-task-manager.md, api/openapi.yaml]
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Traces:** REQ-01, REQ-02, REQ-03, REQ-04, REQ-05, REQ-06, REQ-07, REQ-08, REQ-09, REQ-10, REQ-11, REQ-12, REQ-13, REQ-16, INV-1, INV-2, INV-3, INV-4, INV-6, INV-7, OKR-1, OKR-2

**Problem:** No existe back-end: un usuario autenticado no puede crear ni listar sus tareas, y no hay cadena de autenticación, cursor ni repositorio para las historias 2–4.

**Approach:** Primer corte de punta a punta: gateway Express (auth firebase-admin → validación OpenAPI → rutas que delegan en `TasksClient`) y servicio Go `net/http` (auth Firebase → `TaskService` → `TaskRepository` Firestore/memoria), más reglas de Firestore que niegan clientes y log JSON de latencia.

## Boundaries & Constraints

**Always:** INV-1 (cada consulta va a `users/{uid}/tasks` del `uid` verificado), INV-2 (el `uid` sale solo de la verificación del token, en el gateway y de nuevo en Go — AD-1), INV-3 (el gateway cumple `api/openapi.yaml`), INV-4 (20 por defecto, máximo 50, cursor opaco, `createdAt desc`), INV-6 (ID automático de Firestore y `createdAt` UTC asignado en Go), INV-7 (≥2 `// PATTERN:` por capa). Errores en `application/problem+json` (AD-7). Logs sin tokens ni descripciones.

**Never:** `PATCH`/`DELETE` (historia 2); `q`, `searchTokens`, índice compuesto y `db/scripts/` (historia 3); rate limit, timeout 504, mapeo 5xx→500 dedicado, IAM `X-Serverless-Authorization`, gzip, CORS y despliegue (historia 4). El gateway no accede a Firestore (AD-4). No cambiar `api/openapi.yaml`.

## I/O & Edge-Case Matrix

| ID | Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----|----------|--------------|---------------------------|----------------|
| REQ-01, REQ-02 | Crear | `POST /tasks {title:"Preparar demo"}`, token válido | `201`, `id`, `description:""`, `completed:false`, `createdAt` UTC; `Location: /tasks/{id}` | — |
| REQ-03…06 | Paginar | 25 tareas de un uid; `GET /tasks`, luego `?cursor=<nextCursor>` | 20 (más nueva primero) + `nextCursor`; luego 5 + `nextCursor:null`, sin repetidas | — |
| REQ-04 | Límite | 8 tareas, `?limit=5` / `?limit=51` | 5 + `nextCursor` no nulo / `400` | Problem Details |
| REQ-07 | Cursor basura | `?cursor=basura` | `400` | Problem Details del servicio Go, reenviado |
| REQ-08 | Body inválido | sin `title`, o campo extra | `400` con `errors[{field,message}]` | validador del gateway |
| REQ-09 | Título en blanco | `{title:"   "}` directo al servicio Go | `400` con error en `title` | Problem Details |
| REQ-10 | Usuario actual | `GET /me` con token | `200` `uid`, `name`, `email` (+`picture`); 0 llamadas a `TasksClient` | — |
| REQ-11 | Sin token / expirado | gateway | `401` | Problem Details |
| REQ-12 | Directo al Go sin Bearer / inválido | servicio Go | `401` | Problem Details |
| AD-7 | 4xx del Go | `TasksClient` devuelve `404`/`400` | mismo status y body | reenvío sin cambios |
| REQ-13 | SDK cliente | lectura/escritura en `users/{uid}/tasks` | denegado | — |
| REQ-16 | Cualquier petición | — | 1 línea JSON con `route`, `status`, `latency_ms`, sin token | — |
| INV-1 | Otro usuario | B lista tras crear A | B no ve tareas de A | — |

</frozen-after-approval>

## Code Map

Greenfield: `gateway/` y `services/tasks/` están vacíos. Estructura fijada por la arquitectura (Structural seed).

- `api/openapi.yaml` -- fuente que carga `express-openapi-validator` (ruta relativa al repo); no se edita.
- `.gitignore` -- ya ignora `node_modules/`, `services/tasks/bin/`, claves; no requiere cambios.
- `CLAUDE.md` -- sección "Comandos" a actualizar con los comandos nuevos.
- Versiones: las de la tabla Stack de la arquitectura (Express 5.3.0, firebase-admin 14.7.0, express-openapi-validator 5.7.1, pino 10.4.0, Vitest 5.1.2, Supertest 7.3.2; Go 1.27.5, firebase go v4.23.0, firestore v1.30.0).

## Tasks & Acceptance

**Execution:**
- [x] `services/tasks/internal/task/{task.go,service.go,cursor.go}` -- entidad `Task`, `TaskService` (Create recorta y valida título 1–120 y descripción ≤1000; List con limit 1–50, default 20), errores tipados con `errors[]`, cursor base64url `{createdAt,id}` -- reglas de negocio de AD-3/AD-5.
- [x] `services/tasks/internal/store/{memory.go,firestore.go}` -- `TaskRepository` en memoria y Firestore (`users/{uid}/tasks`, `NewDoc()`, `OrderBy createdAt desc, DocumentID desc`, `StartAfter`, `limit+1`) -- Repository.
- [x] `services/tasks/internal/auth/auth.go` -- middleware que verifica `Authorization: Bearer` con una interfaz `Verifier` (impl. Firebase `VerifyIDToken`) y pone el `uid` en el contexto -- AD-1/REQ-12.
- [x] `services/tasks/internal/http/{handlers.go,problem.go}` -- `GET /tasks`, `POST /tasks` (201 + `Location`), Problem Details -- rutas por método de `net/http`.
- [x] `services/tasks/cmd/server/main.go` -- construye clientes una vez, inyecta dependencias, `PORT` (default 8081) -- DI/Factory.
- [x] Tests Go: `task/service_test.go`, `task/cursor_test.go`, `http/handlers_test.go` (verificador falso + repo en memoria: 401, 400 cursor, 400 título, 201), `store/firestore_test.go` (emulador; se omite sin `FIRESTORE_EMULATOR_HOST`: 25 tareas, limit 5, aislamiento INV-1).
- [x] `gateway/src/{app.js,server.js}` -- `createApp({verifier, tasksClient, logger})` con la cadena logger → auth → validador → rutas → manejador de errores -- Chain of Responsibility.
- [x] `gateway/src/middlewares/{auth.js,requestLogger.js,validator.js}` y `gateway/src/errors/{problem.js,errorHandler.js}` -- 401 Problem, log JSON `route/status/latency_ms`, validación contra el contrato con `errors[{field,message}]`.
- [x] `gateway/src/routes/{me.js,tasks.js}` y `gateway/src/clients/tasksClient.js` -- `/me` con claims; rutas que delegan; cliente `fetch` a `TASKS_SERVICE_URL` que reenvía `Authorization`, query y body, y propaga 4xx con su body -- Facade/Proxy + Adapter.
- [x] `gateway/test/*.test.js` -- Vitest + Supertest con verificador y `TasksClient` simulados: casos REQ-01, 04 (limit 51), 08, 10, 11, 16, AD-7.
- [x] `db/firestore.rules`, `firebase.json` (raíz: emuladores Firestore 8085, Auth 9099, UI desactivada), `db/package.json` + `db/test/rules.test.js` (`@firebase/rules-unit-testing`) -- REQ-13.
- [x] `CLAUDE.md` -- actualizar "Comandos" y "Estado actual".

**Acceptance Criteria:**
- INV-7: WHEN se ejecuta `grep -rn "// PATTERN:" gateway/src services/tasks`, the system shall mostrar ≥2 patrones distintos en el gateway y ≥2 en Go.
- OKR-1, OKR-2: WHEN el gateway responde, the gateway shall dejar `latency_ms` medible por ruta para la medición de la historia 4.
- WHEN se crean tareas con curl al gateway con emuladores y un token del emulador de Auth, the system shall listarlas primero en `GET /tasks` y responder `401` sin token.

## Implementation Notes

- Módulo Go `github.com/CrhistianHeredia/examen-gapsi/services/tasks`; el paquete de `internal/http` se llama `httpapi` para no chocar con `net/http`.
- `TaskRepository.List` recibe `limit` y devuelve `(items, hasMore)`; cada implementación pide `limit+1` internamente.
- `auth.Verifier` expone `Verify(ctx, token) (uid, error)`; `FirebaseVerifier` envuelve `VerifyIDToken`.
- El validador del gateway aplica el `default: ''` de `description` del contrato, así que el body reenviado al Go incluye `description:""`; es inocuo.
- El gateway reenvía la query original (`req.originalUrl`), no la coaccionada por el validador, para no alterar el cursor opaco. El parámetro `q` lo acepta el contrato pero el servicio Go lo ignora hasta la historia 3.
- Los errores de campos extra del validador se mapean al nombre del campo (`params.additionalProperty`).
- Se añadió `GET /healthz` (204, sin auth) al servicio Go para sondas de Cloud Run.
- Verificado de punta a punta con emuladores Firestore + Auth, ambos servicios y curl (201 + Location, orden desc, cursor, aislamiento entre usuarios, 401 sin token en gateway y en Go, 400 de cursor basura reenviado desde Go).

- Patch de revisión (#6): `requestLogger` escucha `close` en lugar de `finish`; test nuevo de desconexión del cliente, determinista (aborta cuando la petición ya llegó a `TasksClient`).

## Plan Change Log

## Review Triage Log

Iteración 0 — lente `quick`.

| # | Ubicación | Hallazgo | Veredicto | Evidencia | Ruta |
|---|-----------|----------|-----------|-----------|------|
| 1 | `gateway/src/routes/me.js:8` | `email: ''` incumple `User.email` (`format: email`, requerido) si el token no trae `email` | low | Real con tokens del emulador sin email; en producción solo hay Google Sign-In, que siempre trae `email`. La corrección exige decidir 401 vs 500 (rama nueva) | rechazado (low, improbable en uso real, fix no directo) |
| 2 | `services/tasks/internal/http/handlers.go:31-37` | 404/405 del `ServeMux` en `text/plain`, no Problem Details (AD-7) | low | Real solo en llamadas directas al Go a rutas no definidas; el gateway solo reenvía rutas del contrato. Corregirlo requiere un manejador catch-all nuevo | rechazado (low, improbable, fix no directo) |
| 3 | `services/tasks/internal/http/handlers.go:70-73` | 400 por JSON roto / campo extra / tipo incorrecto sin `errors[]` | low | Real solo en llamadas directas; vía gateway el validador responde antes con `errors[]`. Mapear errores del decoder a campos añade lógica | rechazado (low, improbable, fix no directo) |
| 4 | `services/tasks/internal/http/handlers.go:71` | Se acepta basura tras el primer valor JSON | low | Real en llamadas directas; el gateway re-serializa `req.body`, así que nunca llega vía gateway. Requiere rama adicional | rechazado (low, improbable, fix no directo) |
| 5 | `gateway/src/middlewares/auth.js:16` vs `auth.go` | Parseo distinto de `Authorization` (espacios extra) | low | `Bearer t extra` → gateway acepta, Go responde 401 y el gateway reenvía 401: resultado final 401. `Bearer  t` → gateway 401. Solo cabeceras malformadas, ninguna aceptada indebidamente | rechazado (low, sin daño ni uso real) |
| 6 | `gateway/src/middlewares/requestLogger.js:8` | Log solo en `finish`: peticiones abortadas no dejan línea (REQ-16, OKR-1/2) | medium | `finish` no se emite si el cliente corta antes de terminar la respuesta; justo las lentas quedan fuera de la medición. Cambiar a `close` es corrección directa | patch |

## Design Notes

- `createdAt = time.Now().UTC().Truncate(time.Microsecond)`: Firestore guarda microsegundos, así el cursor coincide exactamente con lo almacenado.
- Cursor: `base64.RawURLEncoding` de `{"createdAt":"<RFC3339Nano>","id":"<docId>"}`; si falla el decode, el JSON o falta algún campo → `400`.
- El Go valida también las longitudes (no solo el blanco): es dueño de las reglas y puede recibir llamadas directas.
- Emuladores con proyecto `demo-task-manager` para no tocar `gipsatest-cb903`; los SDK detectan `FIRESTORE_EMULATOR_HOST` y `FIREBASE_AUTH_EMULATOR_HOST`.
- Error de red hacia el Go en esta historia → `500` genérico desde el manejador de errores; el `504` y el mapeo 5xx dedicado son de la historia 4.
- Gateway en ESM; `createApp` recibe dependencias para que los tests no necesiten Firebase.

## Verification

**Commands:**
- `cd services/tasks && go vet ./... && go test ./...` -- expected: todo pasa (integración omitida sin emulador).
- `firebase emulators:exec --only firestore --project demo-task-manager "cd services/tasks && go test ./..."` -- expected: pasan también las pruebas de integración.
- `cd gateway && npx vitest run` -- expected: todo pasa.
- `firebase emulators:exec --only firestore --project demo-task-manager "cd db && npx vitest run"` -- expected: reglas niegan lectura y escritura.
- `npx @redocly/cli lint api/openapi.yaml` -- expected: sin avisos.
- `grep -rn "// PATTERN:" gateway/src services/tasks` -- expected: ≥2 por capa.

**Manual checks (if no CLI):**
- Emuladores + ambos servicios: crear con curl y token del emulador de Auth, verla primera en `GET /tasks`, y `401` sin token.
