---
id: 1
type: story
title: "Crear y listar mis tareas"
parent: epic-backend-tasks-api
covers: [REQ-01, REQ-02, REQ-03, REQ-04, REQ-05, REQ-06, REQ-07, REQ-08, REQ-09, REQ-10, REQ-11, REQ-12, REQ-13, REQ-16]
okrs: [OKR-1, OKR-2]
invariants: [INV-1, INV-2, INV-3, INV-4, INV-6, INV-7]
context: [_bmad-output/arch-spine-task-manager/arch-spine-task-manager.md, api/openapi.yaml]
after: []
refined: true
hitl: false
risk: high
---

# Crear y listar mis tareas

## Description

Primer corte de punta a punta y la ruta más riesgosa: un usuario autenticado crea tareas y las lista paginadas a través del gateway y del servicio Go, con doble verificación del token. Deja listos `/me`, las reglas de Firestore y la telemetría de latencia que usan las historias siguientes.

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
- **REQ-16 (OKR-1, OKR-2) — Telemetría de latencia:** WHEN el gateway responde, el gateway shall escribir un log JSON con ruta, `status` y `latency_ms`.

## Invariants & Boundaries

- Binding invariants: `INV-1` (aislamiento por usuario), `INV-2` (identidad verificada), `INV-3` (contrato público), `INV-4` (paginado), `INV-6` (IDs y fechas del sistema), `INV-7` (patrones visibles)
- Must not change: No se implementan `PATCH`, `DELETE`, `q` ni los scripts de `db/`; son de las historias 2 y 3.
- Must not change: El gateway no accede a Firestore (AD-4).

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| REQ-01, REQ-02 | `POST /tasks` `{title:"Preparar demo"}` con token válido | `201`; la tarea trae `id`, `completed:false` y `createdAt` UTC; header `Location: /tasks/{id}` | Vitest + Supertest; prueba de integración Go con el emulador |
| REQ-03, REQ-04, REQ-05, REQ-06 | 25 tareas del mismo uid; `GET /tasks` y después `GET /tasks?cursor=<nextCursor>` | Página 1: 20 tareas, la más nueva primero, con `nextCursor`; página 2: 5 tareas y `nextCursor:null`, sin repetidas | Prueba de integración Go con el emulador |
| REQ-04 | `GET /tasks?limit=51` | `400` Problem Details | Vitest (validador OpenAPI) |
| REQ-04 | 8 tareas; `GET /tasks?limit=5` | 5 tareas y `nextCursor` no nulo | Prueba de integración Go con el emulador |
| REQ-07 | `GET /tasks?cursor=basura` | `400` Problem Details | go test |
| REQ-08 | `POST /tasks` sin `title`, o con un campo extra | `400` con `errors[{field,message}]` | Vitest |
| REQ-09 | `POST /tasks` `{title:"   "}` | `400` con un error en `title` | go test (servicio con repositorio en memoria) |
| REQ-10 | `GET /me` con token válido | `200` con `uid`, `name` y `email` del token; cero llamadas a `TasksClient` | Vitest con `TasksClient` simulado |
| REQ-11 | Sin `Authorization`, o con un token expirado | `401` Problem Details del gateway | Vitest |
| REQ-12 | Llamada directa al servicio Go sin Bearer, o con un token inválido | `401` del servicio Go | go test |
| AD-7 | `TasksClient` simulado responde `404` o `400` en Problem Details | El gateway reenvía el mismo status y el mismo body | Vitest |
| REQ-13 | Un SDK cliente intenta leer `users/{uid}/tasks` | Acceso denegado | Prueba de reglas con el emulador |
| REQ-16 | Cualquier petición al gateway | Una línea de log JSON con `route`, `status` y `latency_ms`, sin el token | Vitest (captura del logger) |
| INV-1 | Usuario B lista después de que el usuario A crea tareas | B no ve las tareas de A | Prueba de integración Go con el emulador |
| INV-7 | `grep -rn "// PATTERN:" gateway services/tasks` | ≥ 2 patrones en el gateway y ≥ 2 en Go | CLI |

Verify: Con los emuladores levantados y un token de prueba del emulador de Auth: crear una tarea con curl al gateway, verla primera en `GET /tasks`, y comprobar que sin token responde `401`.

## References

- parent — _bmad-output/epic-backend-tasks-api/epic-backend-tasks-api.md, sección Requirements
- architecture — _bmad-output/arch-spine-task-manager/arch-spine-task-manager.md (AD-1, AD-3, AD-4, AD-5, AD-7, AD-8, AD-9)
- contract — api/openapi.yaml

## Notes

- Riesgo alto: fija la cadena de autenticación, el cursor y el repositorio que reutilizan las demás historias. Comprobación extra: un usuario B no ve ni pagina las tareas de A (caso INV-1).
