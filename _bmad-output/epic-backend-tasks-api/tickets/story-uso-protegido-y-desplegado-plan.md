---
title: 'Uso protegido y desplegado'
type: feature
ticket: '4'
created: '2026-12-16'
status: built
baseline_revision: 'bb25c0a968ff6780cc2f081022462cf2784c6605'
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

**Traces:** REQ-25, REQ-26, REQ-27, REQ-28, REQ-29, REQ-30, REQ-31, REQ-32, REQ-34, REQ-35, REQ-36, REQ-37, INV-1, INV-2, INV-3, OKR-1, OKR-2

**Problem:** El gateway no limita peticiones, no corta llamadas lentas al servicio Go, no comprime ni restringe CORS, y nada está desplegado: el back-end no existe en Cloud Run ni tiene IAM ni latencia medida.

**Approach:** Completar la cadena del gateway (CORS → límite por IP → auth → límites por uid → …), con timeout de 5 s, mapeo 5xx → 500, token IAM en `X-Serverless-Authorization` y gzip. Añadir Dockerfiles y scripts en `infra/` para desplegar ambos servicios, reglas e índice, y un script de carga que mida el p95. El despliegue real y la carga los ejecuta la orquestación tras la confirmación explícita del usuario en la sesión (hitl).

## Boundaries & Constraints

**Always:** INV-1, INV-2 (el `uid` de los límites sale de `req.user` verificado, nunca de la petición), INV-3 (respuestas `429`/`504` según `api/openapi.yaml` v0.4.0, Problem Details). Las respuestas de éxito de las historias 1–3 no cambian. Límites de AD-10 en memoria con `express-rate-limit`; `GET /me` no cuenta para los límites por uid. `sa-gateway` recibe `roles/run.invoker` **solo** sobre `task-service`. Sin secretos ni claves en el repo. Todo despliegue va a `gipsatest-cb903` / `us-central1`.

**Decisions (usuario, 2026-12-16):**
- Sin token por ahora: en el entorno desplegado se comprueba solo lo que no necesita token (gateway `401` sin token, REQ-30, CORS, gzip). La operación con token de las 5 rutas, la escritura 31 → `429` en Cloud Run y la medición del p95 (REQ-32, OKR-1, OKR-2) se hacen en la Fase 4, con el inicio de sesión del front. `infra/loadtest.mjs` se entrega listo, sin ejecutarse en esta historia.
- Costo: `deploy.sh` acepta `MIN_INSTANCES` (por defecto 1, AD-11). Se despliega con 1 y, tras verificar, se baja a 0 con el mismo script hasta la entrega.

**Never:** No cambiar `api/openapi.yaml`. Sin Redis, Cloud Build CI/CD ni balanceador. Sin front-end (Fase 4) ni GraphQL (Fase 6). La implementación (subagente) no despliega, no ejecuta `gcloud` con efectos ni la prueba de carga contra el entorno real: solo escribe y prueba en local.

## I/O & Edge-Case Matrix

| ID | Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----|----------|--------------|---------------------------|----------------|
| REQ-25, REQ-34 | Límite por IP | 301 peticiones en un minuto desde una IP | la 301 → `429` Problem Details con `RateLimit` y `Retry-After` | — |
| REQ-25 | IP real tras proxy | 300 con `X-Forwarded-For: 1.1.1.1`, 1 con `2.2.2.2` | la de `2.2.2.2` → `200` | `trust proxy` de un salto |
| REQ-26 | Lecturas por uid | 121 `GET /tasks` del mismo uid; `GET /me` después | la 121 → `429` con headers; `/me` sigue `200` | — |
| REQ-27 | Escrituras por uid | 31 `POST /tasks` del mismo uid; luego otro uid | la 31 → `429` con headers; el otro uid → `201` | `PATCH`/`DELETE` cuentan como escrituras |
| REQ-28 | Timeout | servicio Go que tarda 6 s | `504` Problem Details a los 5 s | la petición saliente se aborta |
| REQ-29 | 5xx interno | servicio Go responde `503` con detalle interno | `500` sin el detalle interno; se registra el status | — |
| REQ-35 | IAM | llamada con proveedor de token IAM configurado | saliente con `X-Serverless-Authorization: Bearer <token Google>` y `Authorization` con el token de Firebase | sin audiencia configurada (local) no se envía |
| REQ-36 | gzip | `GET /tasks` con `Accept-Encoding: gzip` y respuesta > 1 kB | `Content-Encoding: gzip` | — |
| REQ-37 | CORS | `Origin: https://evil.example` / origen de Hosting; preflight `OPTIONS` del origen permitido | sin `Access-Control-Allow-Origin` / presente; preflight responde sin pedir token | — |
| REQ-30 | Servicio privado | curl directo a `task-service` sin `run.invoker`; con `sa-gateway` | `401`/`403` de Cloud Run; con `sa-gateway` pasa | — |
| REQ-31 | Despliegue | `infra/deploy.sh` (con `MIN_INSTANCES`) | ambos servicios en `us-central1`, min `MIN_INSTANCES` (1 por defecto) / max 3, CPU boost; reglas e índice desplegados; el gateway responde `401` sin token | el script se detiene al primer error |
| REQ-32, OKR-1, OKR-2 | Carga (script listo; se ejecuta en la Fase 4) | `loadtest.mjs` con `TOKEN` y `N` contra un gateway local con fakes o el emulador | calcula y muestra el p95 de lecturas y de escrituras; escrituras al ritmo del límite (≤30/min/uid) | sin `TOKEN` → error de uso |

</frozen-after-approval>

## Code Map

- `gateway/src/app.js` -- `createApp({verifier, tasksClient, logger, apiSpec})`: cadena actual logger → auth → json → validator → rutas → 404 → errorHandler. Aquí se insertan CORS (antes de auth, para el preflight), límite por IP (antes de auth) y límites por uid (después de auth). Ampliar `createApp` con opciones (`corsOrigins`, límites) con valores por defecto de AD-10 para que los tests puedan reducirlos.
- `gateway/src/clients/tasksClient.js` -- `createTasksClient({baseUrl, fetch})`: añadir `timeoutMs` (5000, `AbortSignal.timeout`) → `ProblemError(504)`; 5xx → error propio que el manejador traduce a `500` genérico (hoy ya es 500 genérico vía `Error`); `idToken` opcional (función async que devuelve el token IAM) → header `x-serverless-authorization`. Mantener el `// PATTERN: Adapter`.
- `gateway/src/errors/{errorHandler.js,problem.js}` -- `sendProblem` ya arma Problem Details; el `429` del limitador debe salir por aquí (handler del limitador → `ProblemError(429)` o `sendProblem` conservando los headers que pone `express-rate-limit`).
- `gateway/src/server.js` -- construye clientes una vez; leer `CORS_ORIGIN` (lista separada por comas) y `TASKS_SERVICE_URL`; si la URL es `https://`, crear el proveedor IAM con `google-auth-library` (`GoogleAuth#getIdTokenClient(audience=TASKS_SERVICE_URL)`; cachea el token hasta que expira, AD-11).
- `gateway/src/middlewares/validator.js` -- carga `api/openapi.yaml` con ruta relativa al repo (`../../../api/openapi.yaml`): la imagen Docker debe conservar esa estructura (`/app/gateway/src`, `/app/api/openapi.yaml`).
- `gateway/test/helpers.js` -- `setup()` crea la app con fakes; los tests de límites necesitan poder pasar límites/opciones a `createApp`.
- Versiones (AD stack / npm, 2026-12-16): `express-rate-limit` 8.7.6, `google-auth-library` 11.4.1, `compression` 1.8.2, `cors` 2.8.6.
- `services/tasks/cmd/server/main.go` -- lee `PORT` y `GOOGLE_CLOUD_PROJECT`; no necesita cambios para Cloud Run (Cloud Run valida IAM con `X-Serverless-Authorization` y deja pasar `Authorization`).
- `db/scripts/structure.sh --project <id>` -- ya despliega reglas e índice con Firebase CLI; `deploy.sh` lo reutiliza. El Firebase CLI requiere `firebase login` (hoy sin sesión).
- GCP (consultado en solo lectura): proyecto `gipsatest-cb903`, Firestore `(default)` en `us-central1`, Artifact Registry `task-manager` en `us-central1`, cuentas `sa-gateway` y `sa-tasks`, APIs de Run/Artifact Registry/IAM Credentials habilitadas, **sin servicios de Cloud Run** todavía. Docker 29 disponible en local.
- `infra/.gitkeep`, `CLAUDE.md` ("Comandos": despliegue y carga; "Estado actual").

## Tasks & Acceptance

**Execution:**
- [x] `gateway/package.json` -- añadir `express-rate-limit`, `cors`, `compression`, `google-auth-library` con versiones exactas.
- [x] `gateway/src/middlewares/{rateLimit.js,cors.js}` + `gateway/src/app.js` -- `trust proxy` 1; CORS con lista de orígenes; límite por IP (300/min) antes de auth; por uid lecturas `GET /tasks` (120/min) y escrituras `POST/PATCH/DELETE` (30/min) después de auth, con `standardHeaders` que emitan `RateLimit` y `Retry-After`; `429` en Problem Details; `compression` -- REQ-25…27, 34, 36, 37.
- [x] `gateway/src/clients/tasksClient.js` + `gateway/src/errors/errorHandler.js` -- timeout 5 s → `504`; 5xx → `500` sin detalle (se registra el status); header IAM opcional -- REQ-28, 29, 35.
- [x] `gateway/src/server.js` -- `CORS_ORIGIN`, proveedor IAM con `google-auth-library` solo para URL `https://`.
- [x] `gateway/test/{protection.test.js,tasksClient.test.js}` -- filas REQ-25…29, 34…37 de la matriz (fetch simulado / reloj simulado; sin red real).
- [x] `gateway/Dockerfile`, `services/tasks/Dockerfile`, `.dockerignore` -- multi-etapa: Node sobre `node:26-slim` (contexto = raíz del repo, incluye `api/openapi.yaml`), Go `CGO_ENABLED=0` sobre `distroless/static`; usuario no root.
- [x] `infra/{config.sh,deploy.sh,verify.sh,loadtest.mjs}` + `infra/README.md` -- `deploy.sh`: build y push a Artifact Registry con la etiqueta del commit, `task-service` (`--no-allow-unauthenticated`, `sa-tasks`), binding `run.invoker` de `sa-gateway` solo en ese servicio, `task-gateway` (`--allow-unauthenticated`, `sa-gateway`, `TASKS_SERVICE_URL`, `CORS_ORIGIN`, `GOOGLE_CLOUD_PROJECT`), ambos min/max/CPU boost, y `db/scripts/structure.sh --project`; `verify.sh`: REQ-30 (sin IAM → 401/403, con `sa-gateway` por impersonación → pasa) y 401 del gateway sin token; `loadtest.mjs`: N lecturas y N escrituras con un token, p95 por tipo, escrituras al ritmo del límite (probado en local contra el gateway con emuladores y un token del emulador de Auth). Los `.sh` se prueban en local solo con `bash -n`/`--help`/dry-run.
- [x] `CLAUDE.md` -- comandos de `infra/` y estado.

**Acceptance Criteria:**
- INV-3: WHEN el gateway responde `429` o `504`, the response shall ser Problem Details conforme a `api/openapi.yaml` v0.4.0.
- WHEN se ejecutan los tests de las historias 1–3, the system shall seguir pasando sin cambios en las respuestas de éxito.
- WHEN la orquestación despliega tras la confirmación del usuario, the gateway shall responder `401` Problem Details sin token, con CORS solo para el origen de Hosting y gzip, y la llamada directa a `task-service` sin IAM shall ser rechazada mientras la de `sa-gateway` pasa.
- WHEN se termina la verificación del despliegue, the operator shall bajar `MIN_INSTANCES` a 0 con `deploy.sh`.

## Implementation Notes

- Despliegue (2026-12-16, confirmado por el usuario): `infra/deploy.sh` publicó reglas e índice de Firestore e imágenes `d86769ff5561`; `task-service` (privado, `sa-tasks`) y `task-gateway` (público, `sa-gateway`) en `us-central1`, min 1 / max 3, CPU boost; `run.invoker` de `sa-gateway` solo sobre `task-service`. Gateway: `https://task-gateway-6623mlq3fa-uc.a.run.app`.
- Incidencia: `docker push` → `unauthorized` porque `docker-credential-gcloud` no estaba en el PATH; `deploy.sh` ahora hace `docker login` con access token en un `DOCKER_CONFIG` temporal (commit aparte).
- `infra/verify.sh`: OK 401 Problem Details sin token, CORS (ajeno sin header, Hosting permitido, preflight 204), gzip, `task-service` sin IAM → 403. La impersonación de `sa-gateway` falló en la primera corrida porque la cuenta del operador no tenía `roles/iam.serviceAccountTokenCreator`. Con el visto bueno del usuario se le dio ese rol solo sobre `sa-gateway`, y la segunda corrida pasó 7/7: con `sa-gateway`, el servicio Go responde 401 Problem Details, así que la petición pasó IAM.
- Tras verificar: `MIN_INSTANCES=0 infra/deploy.sh --scale-only` → ambos servicios min 0 / max 3.

- Límites con `express-rate-limit` `standardHeaders: 'draft-8'` y `identifier` por política (`por-ip`, `por-usuario-lecturas`, `por-usuario-escrituras`): `RateLimit: "<política>"; r=…; t=…`, `RateLimit-Policy` y, al bloquear, `Retry-After`. El handler pasa `ProblemError(429)` al manejador central, que conserva esos headers.
- Timeout con `AbortController` + `setTimeout` (en vez de `AbortSignal.timeout`) para poder probarlo con reloj simulado; cubre headers y cuerpo. Solo el vencimiento propio produce `504`; otros errores de red siguen siendo `500`.
- 5xx del servicio Go → `UpstreamServerError` (log `upstream_status`) → `500` genérico.
- CORS: un origen no permitido no recibe `Access-Control-Allow-Origin`; su preflight sigue la cadena (y recibe `401`), lo que el navegador bloquea igual.
- `verify.sh` comprueba gzip sin token con una ruta larga: el `401` incluye la ruta en `instance` y supera 1 kB. Con `sa-gateway` (impersonación) el servicio Go responde `401` Problem Details, prueba de que pasó IAM; sin IAM, Cloud Run responde `401`/`403` sin Problem Details.
- `deploy.sh --scale-only` cambia solo min/max (para bajar a 0 sin reconstruir). Las reglas e índice se despliegan primero: si falta `firebase login`, el script se detiene antes de tocar Cloud Run.
- Verificado en local: ambas imágenes construidas y ejecutadas con `--network host` contra los emuladores; `verify.sh --skip-iam` pasa contra el contenedor del gateway; `loadtest.mjs` (N=10, token del emulador de Auth) mide p95 ~25 ms; la escritura 31 responde `429` con `RateLimit` y `Retry-After`.

## Plan Change Log

## Review Triage Log

Iteración 0 — lente `quick`. Veredictos: 0 high, 1 medium, 2 low, 0 false.

| # | Ubicación | Hallazgo | Veredicto | Evidencia | Ruta |
|---|-----------|----------|-----------|-----------|------|
| 1 | `gateway/src/clients/tasksClient.js` (`await idToken()`) | El token IAM se obtiene antes del timer: un servidor de metadatos lento no queda cubierto por los 5 s ni da `504` | medium | Real: el `setTimeout` se crea después de `await idToken()`; en Cloud Run `idToken` llama al servidor de metadatos al renovar. La petición quedaría colgada hasta el timeout de Cloud Run | patch |
| 2 | `infra/loadtest.mjs`, `infra/README.md` | El p95 se mide en el cliente (incluye la red del operador) y se presenta como `cumple` frente a AD-11, que se mide en el gateway / métricas de Cloud Run | low | Real: `performance.now()` en el cliente; la arquitectura fija la métrica nativa de Cloud Run. Corrección directa: etiquetar el valor como del cliente y documentar la métrica oficial | patch |
| 3 | `infra/verify.sh` (`header`, `req`) | Con `set -euo pipefail`, un header ausente o un curl sin conexión corta el script sin `FALLA` ni resumen | low | Real: `grep` devuelve 1 sin coincidencias y `pipefail` lo propaga a la asignación; `curl -sS` sin conexión sale ≠ 0. Corrección directa (`|| true` / status `000`) | patch |

## Design Notes

- Orden de la cadena: logger → compression → CORS → límite IP → auth → límites uid → json → validator → rutas → errorHandler. CORS antes de auth para que el preflight no exija token; el límite por IP antes de auth (AD-10) protege también la verificación del token.
- `trust proxy` = 1: en Cloud Run el último salto es el Google Front End; `express-rate-limit` v8 rechaza `trust proxy = true`.
- Los límites viven en memoria por instancia (AD-10): con max 3 instancias, el límite efectivo es hasta 3×.
- El cliente IAM es opcional e inyectable: en local (`http://localhost:8081`) no hay token IAM; en Cloud Run la audiencia es la URL de `task-service`.
- Escrituras de la prueba de carga (Fase 4): 30/min/uid limita el ritmo; 100 escrituras toman ~4 min con un uid (o menos con varios uid de prueba). Las tareas de prueba se borran al final con `db/scripts/cleanup.sh <uid> --project`.

## Verification

**Commands:**
- `cd gateway && npx vitest run` -- expected: todo pasa (incluidos los tests de historias 1–3).
- `cd services/tasks && gofmt -l . && go vet ./... && go test ./...` -- expected: sin cambios de comportamiento; todo pasa.
- `npx @redocly/cli lint api/openapi.yaml` -- expected: sin avisos.
- `docker build -f gateway/Dockerfile .` y `docker build -f services/tasks/Dockerfile services/tasks` -- expected: ambas imágenes se construyen.
- `bash -n infra/*.sh db/scripts/*.sh` -- expected: sin errores de sintaxis.

**Manual checks (if no CLI):**
- Tras confirmación del usuario: `infra/deploy.sh`, `infra/verify.sh` (401 sin token, CORS, gzip, REQ-30) y luego `MIN_INSTANCES=0 infra/deploy.sh`. Operación con token, escritura 31 y p95 → Fase 4.
