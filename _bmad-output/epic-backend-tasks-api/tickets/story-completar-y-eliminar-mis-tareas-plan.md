---
title: 'Completar y eliminar mis tareas'
type: feature
ticket: '2'
created: '2026-12-16'
status: built
baseline_revision: 'af1753dc2d9e28e051f7bd65a423341d5e50341c'
route: full
route_source: auto
risk: low
review: quick
review_source: pinned
lenses_ran: [quick]
review_loop_iteration: 0
context: [_bmad-output/arch-spine-task-manager/arch-spine-task-manager.md, api/openapi.yaml]
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Traces:** REQ-17, REQ-18, REQ-19, REQ-20, REQ-33, INV-1, INV-2, INV-3

**Problem:** Un usuario puede crear y listar tareas, pero no marcarlas como completadas ni eliminarlas.

**Approach:** Añadir `PATCH /tasks/{taskId}` y `DELETE /tasks/{taskId}` de punta a punta sobre la cadena de la historia 1: rutas del gateway que delegan en `TasksClient`, y en Go handlers → `TaskService` → `TaskRepository` (Firestore y memoria), con `404` Problem Details cuando la tarea no está entre las del usuario.

## Boundaries & Constraints

**Always:** INV-1 (toda lectura/escritura en `users/{uid}/tasks` del `uid` verificado; una tarea ajena es indistinguible de una inexistente → `404`), INV-2 (el `uid` solo sale del token verificado, en gateway y en Go), INV-3 (el gateway cumple `api/openapi.yaml`: `TaskUpdate` = `{completed: boolean}` obligatorio y sin campos extra; `taskId` 1–128). Errores en `application/problem+json` (AD-7); el gateway reenvía los 4xx del Go sin cambios.

**Never:** cambiar `api/openapi.yaml` ni el comportamiento o formato de `GET /tasks` y `POST /tasks`; editar título o descripción por `PATCH`; búsqueda `q`/`searchTokens` (historia 3); rate limit, `504`, mapeo 5xx, IAM, gzip, CORS y despliegue (historia 4).

## I/O & Edge-Case Matrix

| ID | Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----|----------|--------------|---------------------------|----------------|
| REQ-17 | Completar y desmarcar | tarea propia; `PATCH {completed:true}`, luego `{completed:false}` | `200` con la tarea completa y `completed` actualizado; `GET /tasks` refleja cada valor; resto de campos sin cambios | — |
| REQ-18, REQ-33 | Eliminar | tarea propia; `DELETE` | `204` sin cuerpo; `GET /tasks` ya no la incluye | — |
| REQ-19, INV-1 | Tarea ajena | B hace `PATCH`/`DELETE` sobre la tarea de A | `404` Problem Details; la tarea de A sigue intacta | Problem Details del Go, reenviado |
| REQ-19 | Inexistente | `PATCH`/`DELETE` sobre id que no existe, o `DELETE` repetido | `404` Problem Details | Problem Details del Go, reenviado |
| REQ-20 | PATCH inválido (gateway) | `{title:"x"}`, `{completed:"si"}`, `{}` | `400` con `errors[{field,message}]`; no llama a `TasksClient` | validador del gateway |
| REQ-20 | PATCH inválido (Go directo) | sin `completed` o con campo extra | `400` Problem Details | Problem Details |
| INV-2 | Sin token | `PATCH`/`DELETE` sin Bearer, en gateway y en Go | `401` | Problem Details |

</frozen-after-approval>

## Code Map

Base: historia 1 más las correcciones de su revisión (`af1753d`). Reutilizar sus piezas; no reestructurar. El log de Go ya usa `r.Pattern`, así que `/tasks/{id}` cuenta como una sola ruta; `create` rechaza datos tras el JSON con un segundo `Decode` que debe devolver `io.EOF`, y el body de `PATCH` hace lo mismo.

- `services/tasks/internal/task/task.go` -- `TaskRepository`: añadir `Update(ctx, uid, id, completed) (Task, error)` y `Delete(ctx, uid, id) error`; añadir `ErrNotFound` (sentinel). `ValidationError`/`invalid()` ya existen.
- `services/tasks/internal/task/service.go` -- añadir `Service.Update` y `Service.Delete`; pasan `ErrNotFound` del repo tal cual. Validar `id` (ver Design Notes).
- `services/tasks/internal/store/memory.go` -- implementar `Update`/`Delete` bajo `m.mu`, devolviendo `task.ErrNotFound`.
- `services/tasks/internal/store/firestore.go` -- implementar con `f.tasks(uid).Doc(id)`; mapear `codes.NotFound` (`google.golang.org/grpc/status`) a `task.ErrNotFound`.
- `services/tasks/internal/http/handlers.go` -- registrar `PATCH /tasks/{id}` y `DELETE /tasks/{id}` con `protected(...)`, leer `r.PathValue("id")`; en `fail`, `errors.Is(err, task.ErrNotFound)` → `404`. Reutilizar `writeProblem`, `writeJSON`, `maxBodyBytes`, `DisallowUnknownFields`.
- `services/tasks/internal/http/handlers_test.go`, `internal/task/service_test.go`, `internal/store/firestore_test.go` -- ampliar con los casos de la matriz.
- `gateway/src/routes/tasks.js` -- `router.patch('/tasks/:taskId')` → `200` JSON; `router.delete('/tasks/:taskId')` → `204` sin cuerpo. Reutilizar `forwarded(req)`.
- `gateway/src/clients/tasksClient.js` -- añadir `updateTask({authorization, trace, id, body})` y `deleteTask({authorization, trace, id})`; ruta `/tasks/${encodeURIComponent(id)}`. `call()` ya devuelve `undefined` con cuerpo vacío (204) y lanza `UpstreamError` en 4xx.
- `gateway/test/helpers.js` -- añadir `updateTask`/`deleteTask` a `fakeTasksClient`.
- `gateway/test/tasks.test.js`, `gateway/test/tasksClient.test.js` -- ampliar.
- No tocar: `app.js`, middlewares, `errorHandler.js` (el validador ya cubre `PATCH`/`DELETE` por el contrato), `api/openapi.yaml`.

## Tasks & Acceptance

**Execution:**
- [x] `services/tasks/internal/task/{task.go,service.go}` -- `ErrNotFound`, métodos de repositorio y servicio `Update`/`Delete`, validación de `id` -- reglas en el dueño (AD-3).
- [x] `services/tasks/internal/store/{memory.go,firestore.go}` -- implementaciones con aislamiento por `uid` y `404` en inexistente -- INV-1.
- [x] `services/tasks/internal/http/handlers.go` -- rutas `PATCH`/`DELETE`, body `{completed}` obligatorio sin extras, `404` Problem Details -- REQ-17…20.
- [x] Tests Go: `service_test.go` y `handlers_test.go` (memoria: 200 toggle y reflejo en `GET`, 204 + desaparece, 404 ajena/inexistente/`DELETE` repetido, 400 sin `completed` o con extra, 401 sin token) y `firestore_test.go` (emulador: toggle, delete + no listada, 404 de otro uid con la tarea intacta).
- [x] `gateway/src/{routes/tasks.js,clients/tasksClient.js}` -- rutas que delegan y métodos del cliente -- Facade/Proxy + Adapter existentes.
- [x] `gateway/test/{helpers.js,tasks.test.js,tasksClient.test.js}` -- `PATCH` 200 reenviando `Authorization` y body; `{title:"x"}`, `{completed:"si"}`, `{}` → 400 sin llamar al cliente; `DELETE` 204 sin cuerpo; 404 del Go reenviado; el cliente codifica el id en la URL y usa el método correcto.
- [x] `CLAUDE.md` -- "Estado actual": historia 2 implementada.

**Acceptance Criteria:**
- WHEN se ejecutan los tests de la historia 1, the system shall seguir pasándolos sin cambios en sus expectativas.
- WHEN, con emuladores y dos tokens del emulador de Auth, A completa, desmarca y elimina una tarea por el gateway, the system shall reflejar cada cambio en `GET /tasks` y responder `404` a B sobre esa tarea.

## Implementation Notes

- La validación de `id` del servicio reutiliza `validDocID` (de `cursor.go`) más el tope de 128: además de vacío, `/`, `.` y `..`, también trata `__x__` como `ErrNotFound` (Firestore no acepta esos IDs).
- El `nil` de `completed` se responde en el handler con `FieldError{completed, "es obligatorio"}` (mismo `detail` que `invalid()`, que no se exporta).
- `google.golang.org/grpc` pasa de dependencia indirecta a directa en `go.mod` (`status`/`codes`).
- Verificado de punta a punta con emuladores de Firestore y Auth, ambos servicios y dos tokens: toggle reflejado en `GET`, `404` para B en `PATCH`/`DELETE`, `204` + desaparece, `DELETE` repetido `404`, `401` sin token en gateway y Go, `400` en gateway y Go.

## Plan Change Log

## Review Triage Log

Iteración 0 — lente `quick`. Veredictos: 0 high, 0 medium, 3 low, 0 false, 0 maybe-false.

| # | Ubicación | Hallazgo | Veredicto | Evidencia | Ruta |
|---|-----------|----------|-----------|-----------|------|
| 1 | `gateway/src/clients/tasksClient.js` | `taskId` `.`/`..` sale del segmento: `fetch(".../tasks/..")` se normaliza a `/` y el Go responde 404 `text/plain` (AD-7) | low | Real: `encodeURIComponent` no codifica `.`, el WHATWG URL resuelve los segmentos de punto y el gateway reenvía el 4xx tal cual. Status correcto (404), formato no. Aplicado: `%2E%2E` también es segmento de punto para WHATWG URL, así que `taskPath()` responde `404` Problem Details para `.`/`..` sin llamar al Go | patch (aplicado) |
| 2 | gateway, validador + `DELETE` | `DELETE` con `taskId` de 129 caracteres → `400`, que el contrato no lista para `DELETE` (INV-3) | low | Real, pero lo produce el propio contrato (`TaskId.maxLength: 128` sin `400` en `delete`); solo con ids imposibles. Corregirlo exige cambiar el contrato (lo escribe el usuario, VibeCoding) o una rama especial en el manejador de errores | rechazado (low, improbable, fix no directo); anotado para la iteración 4 del contrato |
| 3 | `services/tasks/internal/task/service.go` (`validTaskID`) | Límite de 128 cuenta bytes y el contrato cuenta caracteres | low | Real; sin impacto con IDs automáticos ASCII. Aplicado: `utf8.RuneCountInString` | patch (aplicado) |

## Design Notes

- Firestore `Update`: transacción `RunTransaction` → `tx.Get(ref)` (NotFound → `ErrNotFound`) → `tx.Update(ref, []firestore.Update{{Path: "completed", Value: v}})` y devolver la tarea leída con `Completed = v`. Un solo viaje coherente, sin re-leer.
- Firestore `Delete`: `ref.Delete(ctx, firestore.Exists)`; sin la precondición, borrar un doc inexistente "funciona" y no daría `404`.
- `id` en Go: `r.PathValue` decodifica `%2F`, y `CollectionRef.Doc` no valida: con `a/b` arma una ruta inválida (error RPC → `500`) y con `a/b/c` apunta a una subcolección bajo la tarea `a`. El servicio trata como `ErrNotFound` (no `400`: el contrato no define `400` en `DELETE`) un id vacío, con `/`, igual a `.` o `..`, o de más de 128 caracteres; así nunca llega al repositorio.
- Body Go de `PATCH`: `struct{ Completed *bool }` + `DisallowUnknownFields`; `nil` → `invalid("completed", "es obligatorio")`.
- Gateway: el `id` llega decodificado en `req.params.taskId`; el cliente lo vuelve a codificar con `encodeURIComponent`.
- Mantener la duplicación pequeña de handlers (decode → servicio → `fail`) en vez de extraer helpers: son 4 rutas y cada una difiere en entrada y status.

## Verification

**Commands:**
- `cd services/tasks && go vet ./... && go test ./...` -- expected: todo pasa (integración omitida sin emulador).
- `firebase emulators:exec --only firestore --project demo-task-manager "cd services/tasks && go test -count=1 ./..."` -- expected: pasan también las pruebas de integración.
- `cd gateway && npx vitest run` -- expected: todo pasa.
- `npx @redocly/cli lint api/openapi.yaml` -- expected: sin avisos (contrato sin cambios).

**Manual checks (if no CLI):**
- Emuladores + ambos servicios + curl con dos tokens del emulador de Auth: A completa, desmarca y elimina una tarea (verificando `GET /tasks` tras cada paso) y B recibe `404` en `PATCH` y `DELETE` sobre ella.
