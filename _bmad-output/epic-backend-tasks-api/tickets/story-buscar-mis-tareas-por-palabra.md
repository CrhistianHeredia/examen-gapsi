---
id: 3
type: story
title: "Buscar mis tareas por palabra"
parent: epic-backend-tasks-api
covers: [REQ-14, REQ-15, REQ-21, REQ-22, REQ-23, REQ-24, REQ-38, REQ-39]
invariants: [INV-1, INV-4, INV-5]
context: [_bmad-output/arch-spine-task-manager/arch-spine-task-manager.md, api/openapi.yaml]
after: [1]
refined: true
hitl: false
risk: medium
---

# Buscar mis tareas por palabra

## Description

Un usuario filtra sus tareas por una palabra del título o de la descripción, sin importar mayúsculas ni acentos, y el resultado sigue paginado con scroll infinito. Incluye el índice compuesto y los scripts de `db/` para recrear la estructura, cargar la semilla (que ya genera `searchTokens`) y limpiar.

## Requirements

- **REQ-14 — Recrear estructura:** WHEN un operador ejecuta el script de estructura, el script shall desplegar los índices y las reglas de `db/` en el proyecto o el emulador.
- **REQ-15 — Datos semilla:** WHEN un operador ejecuta el script de semilla con un `uid`, el script shall crear tareas de ejemplo para ese `uid`.
- **REQ-21 — Tokens de búsqueda:** WHEN el servicio de tareas crea una tarea, el servicio de tareas shall guardar las palabras normalizadas de título y descripción en `searchTokens`.
- **REQ-22 — Buscar:** WHEN un usuario pide `GET /tasks?q=<palabra>`, el servicio de tareas shall devolver solo sus tareas cuyo `searchTokens` contiene la palabra normalizada.
- **REQ-23 — Búsqueda paginada:** WHILE `q` está presente, el servicio de tareas shall paginar con el mismo cursor y el mismo orden que sin `q`.
- **REQ-24 — Búsqueda inválida:** IF `q` contiene espacios o supera 50 caracteres, THEN el gateway shall responder `400`.
- **REQ-38 — Búsqueda con símbolos:** IF `q` contiene caracteres que no son letras ni dígitos, THEN el servicio de tareas shall responder `400`.
- **REQ-39 — Limpieza:** WHEN un operador ejecuta el script de limpieza con un `uid`, el script shall borrar todas las tareas de ese `uid`.

## Invariants & Boundaries

- Binding invariants: `INV-1` (aislamiento por usuario), `INV-4` (paginado), `INV-5` (búsqueda)
- Must not change: Sin `q`, `GET /tasks` devuelve lo mismo que en la historia 1.
- Must not change: La búsqueda es por palabra completa, no por subcadena (INV-5).

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| REQ-21 | Crear `{title:"Reunión con Equipo", description:"revisar la demo de la reunión"}` | `searchTokens` = `[reunion, con, equipo, revisar, la, demo, de]`: "reunion" y "la" aparecen una sola vez | go test (normalizador) |
| REQ-22 | Tareas "Reunión con equipo" y "Comprar pan"; `GET /tasks?q=REUNION` | Solo devuelve "Reunión con equipo" | Prueba de integración Go con el emulador |
| REQ-22, INV-1 | Otro uid tiene "Reunión semanal" | No aparece en los resultados del primer usuario | Prueba de integración Go con el emulador |
| REQ-23 | 25 tareas que contienen "demo"; `GET /tasks?q=demo` y la página siguiente | 20 + 5 resultados, `nextCursor:null` al final, sin repetidos | Prueba de integración Go con el emulador (usa el índice compuesto) |
| REQ-24 | `q=dos palabras` o `q` de 51 caracteres | `400` | Vitest (validador OpenAPI) |
| REQ-38 | `q=pan-dulce` o `q=hola!` | `400` del servicio de tareas | go test |
| REQ-14, REQ-15 | Emulador vacío; se ejecutan el script de estructura y el de semilla con un uid | Índices y reglas cargados; las tareas semilla aparecen en `GET /tasks` y con `?q=` de una de sus palabras | Ejecución manual con el CLI y captura de salida |
| REQ-39 | Se ejecuta el script de limpieza con el uid sembrado | `GET /tasks` de ese uid devuelve `items: []`; los demás uid no cambian | Ejecución manual con el CLI |

Verify: Con los emuladores y datos semilla: buscar `?q=reunion` y `?q=REUNIÓN` devuelve las mismas tareas, y una palabra que no existe devuelve `items: []`.

## References

- parent — _bmad-output/epic-backend-tasks-api/epic-backend-tasks-api.md, sección Requirements
- architecture — _bmad-output/arch-spine-task-manager/arch-spine-task-manager.md (AD-5, AD-6)
- contract — api/openapi.yaml

## Notes

- Heredado de la revisión de la historia 1 (2026-12-16): hoy `GET /tasks?q=<palabra>` responde 200 con **todas** las tareas, porque el servicio Go ignora `q` (`services/tasks/internal/http/handlers.go`, `list`). Esta historia debe hacer que `q` filtre y añadir un test que falle si vuelve a ignorarse. Ver `deferred-work.md`.
