---
type: epic
title: "Los usuarios gestionan sus tareas por la API"
okrs: [OKR-1, OKR-2]
invariants: [INV-1, INV-2, INV-3, INV-4, INV-5, INV-6, INV-7]
sources: [ia/bmad/arch-spine-task-manager/arch-spine-task-manager.md, oas/openapi.yaml, ia/PLAN.md]
companions: [ia/bmad/arch-spine-task-manager/arch-spine-task-manager.md, oas/openapi.yaml]
after: []
refined: true
risk: high
---

# Los usuarios gestionan sus tareas por la API

## Description

Al cerrar esta épica, el back-end completo funciona en Cloud Run. El gateway Node y el servicio Go exponen el contrato público de [openapi.yaml](../../api/openapi.yaml) para crear, listar, buscar, completar y eliminar tareas, aislando las de cada usuario. El diseño sigue la [arquitectura](../arch-spine-task-manager/arch-spine-task-manager.md).

## Outcome

Un usuario autenticado con Google gestiona solo sus tareas a través de la API pública, con un p95 de lectura de 300 ms como máximo.

## OKRs

| ID | Measure | Baseline | Passable | Good | Excellent | How Measured | Owning Stories |
| --- | --- | --- | --- | --- | --- | --- | --- |
| OKR-1 | p95 de `GET /tasks` con instancias activas | sin baseline (greenfield) | no definido | ≤ 300 ms | no definido | Métrica de latencia de Cloud Run del gateway, más el campo `latency_ms` de los logs | S1 (instrumenta), S4 (mide) |
| OKR-2 | p95 de escrituras (`POST`, `PATCH`, `DELETE`) con instancias activas | sin baseline (greenfield) | no definido | ≤ 500 ms | no definido | Igual que OKR-1 | S1 (instrumenta), S4 (mide) |

## Invariants

Heredados de la [arquitectura, sección Context](../arch-spine-task-manager/arch-spine-task-manager.md#context-and-inherited-invariants).

- **INV-1 — Aislamiento por usuario:** el sistema shall leer y modificar solo las tareas del usuario autenticado.
- **INV-2 — Identidad verificada:** el sistema shall tomar el `uid` solo del ID token de Firebase verificado.
- **INV-3 — Contrato público:** el gateway shall cumplir `oas/openapi.yaml`.
- **INV-4 — Paginado:** el sistema shall paginar con cursor opaco en orden `createdAt desc`.
- **INV-5 — Búsqueda:** el sistema shall buscar una palabra completa sin distinguir mayúsculas ni acentos.
- **INV-6 — IDs y fechas del sistema:** el servicio de tareas shall asignar el ID de Firestore y el `createdAt` en UTC.
- **INV-7 — Patrones visibles:** el código shall marcar al menos 2 patrones por capa con `// PATTERN:`.

## Requirements

- **REQ-01 — Crear tarea:** WHEN un usuario autenticado envía un `POST /tasks` válido, el gateway shall responder `201` con la tarea y el header `Location`.
- **REQ-02 — Datos del sistema:** WHEN el servicio de tareas crea una tarea, el servicio de tareas shall asignar el ID de Firestore y `createdAt` en UTC.
- **REQ-03 — Listar tareas:** WHEN un usuario autenticado pide `GET /tasks`, el servicio de tareas shall devolver solo sus tareas en orden `createdAt` descendente.
- **REQ-04 — Tamaño de página:** el servicio de tareas shall devolver como máximo `limit` tareas por página, con 20 cuando falta `limit`.
- **REQ-05 — Página siguiente:** WHEN existen más tareas después de la página, el servicio de tareas shall devolver un `nextCursor` que trae la página siguiente sin repetir tareas.
- **REQ-06 — Última página:** WHEN la página es la última, el servicio de tareas shall devolver `nextCursor` igual a `null`.
- **REQ-07 — Cursor inválido:** IF el cursor no se puede decodificar, THEN el servicio de tareas shall responder `400` en Problem Details.
- **REQ-08 — Creación inválida:** IF el body de `POST /tasks` incumple el contrato, THEN el gateway shall responder `400` con `errors` por campo.
- **REQ-09 — Título vacío:** IF el título queda vacío al recortar espacios, THEN el servicio de tareas shall responder `400` con `errors` por campo.
- **REQ-10 — Usuario actual:** WHEN un usuario autenticado pide `GET /me`, el gateway shall responder con los claims del token sin llamar al servicio de tareas.
- **REQ-11 — Token rechazado en el gateway:** IF una petición no trae un ID token de Firebase válido, THEN el gateway shall responder `401` en Problem Details.
- **REQ-12 — Segunda verificación:** IF el servicio de tareas recibe una petición sin un ID token de Firebase válido, THEN el servicio de tareas shall responder `401`.
- **REQ-13 — Reglas de Firestore:** las reglas de Firestore shall negar toda lectura y escritura desde clientes.
- **REQ-14 — Recrear estructura:** WHEN un operador ejecuta el script de estructura, el script shall desplegar los índices y las reglas de `scripts-db/` en el proyecto o el emulador.
- **REQ-15 — Datos semilla:** WHEN un operador ejecuta el script de semilla con un `uid`, el script shall crear tareas de ejemplo para ese `uid`.
- **REQ-16 (OKR-1, OKR-2) — Telemetría de latencia:** WHEN el gateway responde, el gateway shall escribir un log JSON con ruta, `status` y `latency_ms`.
- **REQ-17 — Completar tarea:** WHEN un usuario envía `PATCH /tasks/{id}` con `completed`, el gateway shall responder `200` con la tarea actualizada.
- **REQ-18 — Eliminar tarea:** WHEN un usuario envía `DELETE /tasks/{id}` sobre su tarea, el gateway shall responder `204`.
- **REQ-19 — Tarea ajena o inexistente:** IF la tarea no existe entre las del usuario, THEN el servicio de tareas shall responder `404` en `PATCH` y `DELETE`.
- **REQ-20 — PATCH inválido:** IF el body de `PATCH` trae campos distintos de `completed`, THEN el gateway shall responder `400`.
- **REQ-21 — Tokens de búsqueda:** WHEN el servicio de tareas crea una tarea, el servicio de tareas shall guardar las palabras normalizadas de título y descripción en `searchTokens`.
- **REQ-22 — Buscar:** WHEN un usuario pide `GET /tasks?q=<palabra>`, el servicio de tareas shall devolver solo sus tareas cuyo `searchTokens` contiene la palabra normalizada.
- **REQ-23 — Búsqueda paginada:** WHILE `q` está presente, el servicio de tareas shall paginar con el mismo cursor y el mismo orden que sin `q`.
- **REQ-24 — Búsqueda inválida:** IF `q` contiene espacios o supera 50 caracteres, THEN el gateway shall responder `400`.
- **REQ-25 — Límite por IP:** IF una IP supera 300 peticiones por minuto, THEN el gateway shall responder `429` en Problem Details.
- **REQ-26 — Límite de lecturas:** IF un `uid` supera 120 peticiones `GET /tasks` por minuto, THEN el gateway shall responder `429` en Problem Details.
- **REQ-27 — Límite de escrituras:** IF un `uid` supera 30 escrituras por minuto, THEN el gateway shall responder `429` en Problem Details.
- **REQ-28 — Timeout interno:** IF el servicio de tareas no responde en 5 s, THEN el gateway shall responder `504` en Problem Details.
- **REQ-29 — Falla interna:** IF el servicio de tareas responde 5xx, THEN el gateway shall responder `500` sin el detalle interno.
- **REQ-30 — Servicio privado:** IF un llamante sin `roles/run.invoker` invoca el servicio de tareas, THEN Cloud Run shall rechazar la petición.
- **REQ-31 — Despliegue:** WHEN el script de despliegue termina, el gateway y el servicio de tareas shall responder en Cloud Run en `us-central1`.
- **REQ-33 — Tarea eliminada:** WHEN el gateway responde `204` a un `DELETE`, `GET /tasks` shall dejar de incluir esa tarea.
- **REQ-34 — Headers de límite:** WHEN el gateway responde `429`, el gateway shall incluir los headers `RateLimit` y `Retry-After`.
- **REQ-35 — Invocación con IAM:** WHEN el gateway llama al servicio de tareas, el gateway shall enviar el ID token de `sa-gateway` en `X-Serverless-Authorization`.
- **REQ-36 — Compresión:** WHEN el cliente acepta gzip, el gateway shall comprimir las respuestas JSON.
- **REQ-37 — CORS:** IF el `Origin` de una petición no es el dominio de Firebase Hosting, THEN el gateway shall omitir los headers CORS.
- **REQ-38 — Búsqueda con símbolos:** IF `q` contiene caracteres que no son letras ni dígitos, THEN el servicio de tareas shall responder `400`.
- **REQ-39 — Limpieza:** WHEN un operador ejecuta el script de limpieza con un `uid`, el script shall borrar todas las tareas de ese `uid`.
- **REQ-32 (OKR-1, OKR-2) — Medición de latencia:** WHEN termina la prueba de carga con instancias activas, el operador shall registrar el p95 de lecturas y de escrituras.
- **REQ-40 — Endpoint GraphQL:** WHEN un usuario autenticado envía una operación a `POST /graphql`, el gateway shall ejecutarla contra el esquema de `oas/schema.graphql`.
- **REQ-41 — Consulta me:** WHEN una operación pide `me`, el gateway shall devolver nombre y correo de los claims sin llamar al servicio de tareas.
- **REQ-42 — Consulta tasks:** WHEN una operación pide `tasks(limit, cursor, q)`, el gateway shall devolver la misma página que `GET /tasks` con esos parámetros.
- **REQ-43 — Mutation createTask:** WHEN una operación ejecuta `createTask`, el gateway shall devolver la tarea que crea el servicio de tareas.
- **REQ-44 — Mutation updateTask:** WHEN una operación ejecuta `updateTask(id, completed)`, el gateway shall devolver la tarea actualizada por el servicio de tareas.
- **REQ-45 — Mutation deleteTask:** WHEN una operación ejecuta `deleteTask(id)` y el servicio de tareas la elimina, el gateway shall devolver `true`.
- **REQ-46 — Token rechazado en GraphQL:** IF `POST /graphql` no trae un ID token de Firebase válido, THEN el gateway shall responder `401` en Problem Details.
- **REQ-47 — Errores de negocio en GraphQL:** IF el servicio de tareas responde 4xx, THEN el gateway shall devolver un error GraphQL con el `status` y los `errors` del Problem Details.
- **REQ-48 — Falla interna en GraphQL:** IF el servicio de tareas falla con 5xx o timeout, THEN el gateway shall devolver un error GraphQL 500 o 504 sin detalle interno.
- **REQ-49 — Límite de lecturas en GraphQL:** WHEN una operación GraphQL pide `tasks`, el gateway shall contarla en el límite de lecturas por `uid` de REQ-26.
- **REQ-50 — Límite de escrituras en GraphQL:** WHEN una operación GraphQL es una mutation, el gateway shall contarla en el límite de escrituras por `uid` de REQ-27.
- **REQ-51 — GraphiQL en producción:** WHILE el gateway corre en Cloud Run, el gateway shall deshabilitar GraphiQL.

## Story Coverage Matrix

| Story | Chunky Vertical Slice | Requirements Covered | Binding Invariants | OKRs Moved |
| --- | --- | --- | --- | --- |
| **S1** | Crear y listar mis tareas: cadena de autenticación, gateway, servicio Go, Firestore y reglas | REQ-01 … REQ-13, REQ-16 | INV-1, INV-2, INV-3, INV-4, INV-6, INV-7 | OKR-1, OKR-2 (instrumenta) |
| **S2** | Completar y eliminar mis tareas | REQ-17 … REQ-20, REQ-33 | INV-1, INV-2, INV-3 | — |
| **S3** | Buscar mis tareas por palabra, con índice y scripts de estructura, semilla y limpieza | REQ-14, REQ-15, REQ-21 … REQ-24, REQ-38, REQ-39 | INV-1, INV-4, INV-5 | — |
| **S4** | Uso protegido y desplegado: límites, timeouts, Cloud Run, medición | REQ-25 … REQ-32, REQ-34 … REQ-37 | INV-1, INV-2, INV-3 | OKR-1, OKR-2 (mide) |
| **S5** | Consultar y gestionar mis tareas por GraphQL, con los mismos límites y errores, desplegado | REQ-40 … REQ-51 | INV-1, INV-2, INV-7 | — |

## Done when

- `go test ./...` y `vitest run` pasan, y `npx @redocly/cli lint oas/openapi.yaml` no da avisos.
- Con un token real de Google, el gateway desplegado responde a las 5 operaciones del contrato (INV-3).
- Una llamada directa al servicio de tareas sin `roles/run.invoker` es rechazada (REQ-30).
- El p95 medido cumple los valores Good de OKR-1 y OKR-2 en al menos 100 peticiones con instancias activas.
- `grep -r "// PATTERN:"` encuentra al menos 2 patrones en `sources/gateway/` y al menos 2 en `sources/services/tasks/` (INV-7).
- Los scripts de `scripts-db/` recrean índices, reglas y datos semilla en un emulador vacío, y el de limpieza los borra.
- Con un token real, `POST /graphql` en Cloud Run responde a `me`, a `tasks` y a las 3 mutations, y sin token responde `401` (REQ-40 … REQ-46).

## Boundaries

- Non-goal: el front-end React (Fase 4, metodología SDD).
- Non-goal: que el front-end use GraphQL; sigue con REST.
- Non-goal: suscripciones GraphQL.
- Non-goal: CI/CD con Cloud Build; los despliegues usan scripts de `sources/infra/`.
- Touch point: `oas/openapi.yaml` — la iteración 4 de VibeCoding agrega `429` y `504`; la escribe el usuario; owner: el usuario (VibeCoding).

## References

- architecture — ia/bmad/arch-spine-task-manager/arch-spine-task-manager.md, sección Invariants and decisions (AD-1 … AD-11)
- contract — oas/openapi.yaml
- contract — oas/schema.graphql (esquema GraphQL, historia 5)
- plan — ia/PLAN.md, Fase 2

## Notes

- Decision (2026-12-16): no hay `prd-epic`; la arquitectura, el contrato y el PLAN fijan las reglas de negocio y los errores.
- Decision (2026-12-16): épica independiente con 4 historias verticales, aprobadas por el usuario. La 4 agrupa protección y despliegue.
- Decision (2026-12-16): los scripts de `scripts-db/` (estructura, índice y semilla) pasan de la historia 1 a la 3, porque la semilla necesita `searchTokens`; las reglas de Firestore se quedan en la 1.
- Decision (2026-12-16): la historia 4 suma la invocación con IAM, gzip y CORS (REQ-35 … REQ-37). El *keep-alive* y la caché del token IAM siguen AD-11 como detalle de implementación.
- Decision (2026-12-16): `q` con símbolos (por ejemplo `pan-dulce`) responde `400` (REQ-38). La iteración 4 de VibeCoding debería ajustar el `pattern` de `q` en el contrato.
- Decision (2026-12-16): `GET /me` no cuenta para el límite de lecturas (REQ-26).
- Decision (2026-12-16): se incluye el script de limpieza del PLAN (Fase 3) en la historia 3 (REQ-39); esta épica absorbe la Fase 3.
- Decision (2026-12-16): la historia 4 espera la iteración 4 de VibeCoding (`429` y `504` en el contrato), que escribe el usuario.
- Decision (2026-12-16): replanteo — GraphQL (Fase 6) entra como historia 5 de esta épica, sin tocar las historias 1–4. Los detalles técnicos los fija el usuario sin pasar por Winston; la arquitectura ya fijaba GraphQL Yoga sobre Express reutilizando `TasksClient`.
- Decision (2026-12-16): las operaciones GraphQL cuentan por tipo: `tasks` como lectura y una mutation como escritura, con los topes de REST; una operación que solo pide `me` no cuenta.
- Decision (2026-12-16): errores GraphQL por convención: el token inválido responde `401` HTTP en Problem Details antes de GraphQL; el resto va en `errors[]` con `extensions` (`status`, `errors`) tomados del Problem Details.
- Decision (2026-12-16): GraphiQL solo en local. El esquema SDL vive en `oas/schema.graphql`; `openapi.yaml` no cambia e INV-3 sigue aplicando a las rutas REST.
