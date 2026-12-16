---
id: 2
type: story
title: "Completar y eliminar mis tareas"
parent: epic-backend-tasks-api
covers: [REQ-17, REQ-18, REQ-19, REQ-20, REQ-33]
invariants: [INV-1, INV-2, INV-3]
context: [_bmad-output/arch-spine-task-manager/arch-spine-task-manager.md, api/openapi.yaml]
after: [1]
refined: true
hitl: false
risk: low
---

# Completar y eliminar mis tareas

## Description

Un usuario marca y desmarca sus tareas como completadas y las elimina. Las tareas de otros usuarios no se pueden tocar.

## Requirements

- **REQ-17 — Completar tarea:** WHEN un usuario envía `PATCH /tasks/{id}` con `completed`, el gateway shall responder `200` con la tarea actualizada.
- **REQ-18 — Eliminar tarea:** WHEN un usuario envía `DELETE /tasks/{id}` sobre su tarea, el gateway shall responder `204`.
- **REQ-19 — Tarea ajena o inexistente:** IF la tarea no existe entre las del usuario, THEN el servicio de tareas shall responder `404` en `PATCH` y `DELETE`.
- **REQ-20 — PATCH inválido:** IF el body de `PATCH` trae campos distintos de `completed`, THEN el gateway shall responder `400`.
- **REQ-33 — Tarea eliminada:** WHEN el gateway responde `204` a un `DELETE`, `GET /tasks` shall dejar de incluir esa tarea.

## Invariants & Boundaries

- Binding invariants: `INV-1` (aislamiento por usuario), `INV-2` (identidad verificada), `INV-3` (contrato público)
- Must not change: El contrato y el formato de `GET /tasks` y `POST /tasks` de la historia 1 no cambian.

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| REQ-17 | `PATCH /tasks/{id}` `{completed:true}` y después `{completed:false}` | `200` con `completed` actualizado; `GET /tasks` refleja el valor | Vitest + prueba de integración Go |
| REQ-18, REQ-33 | `DELETE /tasks/{id}` sobre una tarea propia | `204`; la tarea ya no aparece en `GET /tasks` | Prueba de integración Go con el emulador |
| REQ-19 | `PATCH` y `DELETE` sobre la tarea de otro uid, o sobre un id inexistente | `404` Problem Details; la tarea ajena sigue intacta | go test |
| REQ-20 | `PATCH` `{title:"x"}` o `{completed:"si"}` | `400` con `errors` | Vitest (validador OpenAPI) |

Verify: Con los emuladores: completar una tarea, desmarcarla, eliminarla y comprobar que un segundo usuario recibe `404` sobre ella.

## References

- parent — _bmad-output/epic-backend-tasks-api/epic-backend-tasks-api.md, sección Requirements
- architecture — _bmad-output/arch-spine-task-manager/arch-spine-task-manager.md (AD-1, AD-3, AD-4, AD-7)
- contract — api/openapi.yaml
