---
id: 4
type: story
title: "Uso protegido y desplegado"
parent: epic-backend-tasks-api
covers: [REQ-25, REQ-26, REQ-27, REQ-28, REQ-29, REQ-30, REQ-31, REQ-32, REQ-34, REQ-35, REQ-36, REQ-37]
okrs: [OKR-1, OKR-2]
invariants: [INV-1, INV-2, INV-3]
context: [_bmad-output/arch-spine-task-manager/arch-spine-task-manager.md, api/openapi.yaml]
after: [1, 2, 3]
refined: true
hitl: true
risk: medium
---

# Uso protegido y desplegado

## Description

El gateway frena el abuso y responde de forma controlada ante fallas internas, y ambos servicios quedan desplegados en Cloud Run con IAM y la latencia medida. Paso humano: el usuario escribe antes la iteración 4 de VibeCoding, que agrega `429` y `504` a `api/openapi.yaml`.

## Requirements

- **REQ-25 — Límite por IP:** IF una IP supera 300 peticiones por minuto, THEN el gateway shall responder `429` en Problem Details.
- **REQ-26 — Límite de lecturas:** IF un `uid` supera 120 peticiones `GET /tasks` por minuto, THEN el gateway shall responder `429` en Problem Details.
- **REQ-27 — Límite de escrituras:** IF un `uid` supera 30 escrituras por minuto, THEN el gateway shall responder `429` en Problem Details.
- **REQ-28 — Timeout interno:** IF el servicio de tareas no responde en 5 s, THEN el gateway shall responder `504` en Problem Details.
- **REQ-29 — Falla interna:** IF el servicio de tareas responde 5xx, THEN el gateway shall responder `500` sin el detalle interno.
- **REQ-30 — Servicio privado:** IF un llamante sin `roles/run.invoker` invoca el servicio de tareas, THEN Cloud Run shall rechazar la petición.
- **REQ-31 — Despliegue:** WHEN el script de despliegue termina, el gateway y el servicio de tareas shall responder en Cloud Run en `us-central1`.
- **REQ-32 (OKR-1, OKR-2) — Medición de latencia:** WHEN termina la prueba de carga con instancias activas, el operador shall registrar el p95 de lecturas y de escrituras.
- **REQ-34 — Headers de límite:** WHEN el gateway responde `429`, el gateway shall incluir los headers `RateLimit` y `Retry-After`.
- **REQ-35 — Invocación con IAM:** WHEN el gateway llama al servicio de tareas, el gateway shall enviar el ID token de `sa-gateway` en `X-Serverless-Authorization`.
- **REQ-36 — Compresión:** WHEN el cliente acepta gzip, el gateway shall comprimir las respuestas JSON.
- **REQ-37 — CORS:** IF el `Origin` de una petición no es el dominio de Firebase Hosting, THEN el gateway shall omitir los headers CORS.

## Invariants & Boundaries

- Binding invariants: `INV-1` (aislamiento por usuario), `INV-2` (identidad verificada), `INV-3` (contrato público)
- Must not change: Las respuestas de éxito de las historias 1 a 3 no cambian.

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| REQ-25, REQ-34 | 301 peticiones en un minuto desde una IP | La 301 recibe `429` en Problem Details con `RateLimit` y `Retry-After` | Vitest con reloj simulado |
| REQ-25 | 300 peticiones con `X-Forwarded-For: 1.1.1.1` y 1 con `2.2.2.2` | La de `2.2.2.2` recibe `200`; el gateway usa `trust proxy` | Vitest |
| REQ-26 | 121 `GET /tasks` en un minuto del mismo uid; `GET /me` sin límite | La 121 recibe `429` con `RateLimit` y `Retry-After` | Vitest |
| REQ-27 | 31 `POST /tasks` en un minuto del mismo uid | La 31 recibe `429` con `RateLimit` y `Retry-After`; otro uid no se ve afectado | Vitest |
| REQ-28 | `TasksClient` simulado que tarda 6 s | `504` Problem Details a los 5 s | Vitest |
| REQ-29 | `TasksClient` simulado que responde `503` con detalle interno | `500` sin el detalle interno | Vitest |
| REQ-35 | Cualquier llamada del gateway al servicio de tareas | La petición saliente lleva `X-Serverless-Authorization: Bearer <token de Google>` y `Authorization` con el token de Firebase | Vitest con interceptor HTTP |
| REQ-36 | `GET /tasks` con `Accept-Encoding: gzip` | `Content-Encoding: gzip` | Vitest |
| REQ-37 | Petición con `Origin: https://evil.example` y otra con el dominio de Hosting | Sin `Access-Control-Allow-Origin` en la primera; presente en la segunda | Vitest |
| REQ-30 | `curl` directo a la URL del servicio Go con una cuenta sin `run.invoker` | `401` o `403` de Cloud Run | CLI contra el entorno desplegado |
| REQ-31 | Ejecutar el script de despliegue de `infra/` | Ambos servicios en `us-central1` con min 1 y max 3; el gateway responde con un token real | CLI (`gcloud run services describe`) y curl |
| REQ-32 (OKR-1, OKR-2) | Prueba de carga de ≥ 100 peticiones con instancias activas | p95 de lectura ≤ 300 ms y de escritura ≤ 500 ms, registrados en el ticket | Herramienta de carga + métricas de Cloud Run |

Verify: Con el gateway desplegado y un token real de Google: las 5 operaciones funcionan, la escritura 31 dentro de un minuto recibe `429`, y la llamada directa al servicio Go sin IAM es rechazada.

## References

- parent — _bmad-output/epic-backend-tasks-api/epic-backend-tasks-api.md, sección Requirements
- architecture — _bmad-output/arch-spine-task-manager/arch-spine-task-manager.md (AD-2, AD-7, AD-10, AD-11)
- contract — api/openapi.yaml

## Notes

- Paso humano (hitl): antes de empezar, el usuario escribe la iteración 4 de VibeCoding, que agrega `429` y `504` a `api/openapi.yaml`.
- Riesgo medio: un error de IAM o de rate limit expone el servicio o bloquea a usuarios legítimos. Comprobación extra: repetir REQ-30 con la cuenta `sa-gateway` y verificar que sí pasa.
