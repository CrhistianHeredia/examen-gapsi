---
id: 5
type: story
title: "Consultar y gestionar mis tareas por GraphQL"
parent: epic-backend-tasks-api
covers: [REQ-40, REQ-41, REQ-42, REQ-43, REQ-44, REQ-45, REQ-46, REQ-47, REQ-48, REQ-49, REQ-50, REQ-51]
okrs: []
invariants: [INV-1, INV-2, INV-7]
context: [ia/bmad/arch-spine-task-manager/arch-spine-task-manager.md, oas/openapi.yaml, ia/bmad/epic-backend-tasks-api/epic-backend-tasks-api.md]
after: [4]
refined: true
hitl: true
risk: medium
---

# Consultar y gestionar mis tareas por GraphQL

## Description

Un usuario autenticado hace por `POST /graphql` lo mismo que por REST: consulta `me` y sus tareas paginadas, y crea, completa y elimina tareas, con los mismos límites, errores y aislamiento. Paso humano: el usuario confirma el redespliegue del gateway en Cloud Run.

## Requirements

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

## Invariants & Boundaries

- Binding invariants: `INV-1` (aislamiento por usuario), `INV-2` (identidad verificada), `INV-7` (patrones visibles)
- Must not change: las rutas REST, sus respuestas y sus errores; `oas/openapi.yaml`; el servicio Go; el front-end.
- Must not change: el `uid` llega al servicio de tareas solo en el token reenviado, nunca como argumento GraphQL.
- Out: suscripciones GraphQL y su uso desde el front-end.

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| REQ-40 | El esquema de `oas/schema.graphql` frente al que sirve el gateway | Son el mismo esquema | Test de Vitest |
| REQ-41 | `{ me { name email } }` con token válido | Nombre y correo del token; el servicio de tareas no recibe llamadas | Test de Vitest con `TasksClient` falso |
| REQ-42 | `tasks(limit: 5, cursor: <c>, q: "pan")` | Mismos `items` y `nextCursor` que `GET /tasks?limit=5&cursor=<c>&q=pan` | Test de Vitest |
| REQ-43 | `createTask(input: { title: "Comprar pan" })` | La tarea creada, con `id` y `createdAt` del servicio | Test de Vitest |
| REQ-44 | `updateTask(id: <id>, completed: true)` | La tarea con `completed: true` | Test de Vitest |
| REQ-45 | `deleteTask(id: <id>)` sobre una tarea propia | `true` | Test de Vitest |
| REQ-46 | `POST /graphql` sin header `Authorization` o con un token inválido | HTTP `401`, `application/problem+json` | Test de Vitest |
| REQ-47 | El servicio responde `400` con `errors[{field: "title"}]`; otro caso responde `404` | Error GraphQL con `extensions.status` 400 y `extensions.errors`; otro con 404 | Test de Vitest |
| REQ-48 | El servicio responde `503`; otro caso no responde en 5 s | `extensions.status` 500 sin el detalle del servicio; 504 en el timeout | Test de Vitest |
| REQ-49 | Lecturas por `tasks` por encima del tope en un minuto | `429` en Problem Details con `RateLimit` y `Retry-After`; `{ me }` sigue sin contar | Test de Vitest con topes reducidos |
| REQ-50 | Mutations por encima del tope en un minuto | `429` en Problem Details | Test de Vitest con topes reducidos |
| REQ-51 | `GET /graphql` desde un navegador con la configuración de Cloud Run | No se sirve GraphiQL | Test de Vitest |
| INV-1 | `updateTask` sobre una tarea de otro `uid` | Error GraphQL con `extensions.status` 404 | Test de Vitest |
| INV-7 | `grep -rn "// PATTERN:" sources/gateway/src` | Marca el patrón que aplica la capa GraphQL | CLI |

Verify: tras el redespliegue, con un token real, `{ me { name email } tasks { items { id title } } }` contra `https://task-gateway-6623mlq3fa-uc.a.run.app/graphql` responde tu nombre, tu correo y tus tareas; sin token responde `401`.

## References

- parent — ia/bmad/epic-backend-tasks-api/epic-backend-tasks-api.md, section Requirements
- architecture — ia/bmad/arch-spine-task-manager/arch-spine-task-manager.md (AD-7, AD-8, AD-9, AD-10; section Explicitly deferred decisions)
- contract — oas/openapi.yaml (respuestas REST que GraphQL replica)

## Notes

- Decision (2026-12-16): el usuario fija el esquema GraphQL en `oas/schema.graphql`, junto al contrato REST; esta historia lo crea.
- Decision (2026-12-16): GraphiQL queda activo en local para probar y para el video.
- Decision (2026-12-16): una operación que pide `me` y `tasks` cuenta una sola lectura.
- Decision (2026-12-16): las validaciones de título, descripción, `limit` y `q` siguen en el servicio de tareas; GraphQL traduce sus `400` (REQ-47).
