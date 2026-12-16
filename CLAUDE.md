# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Proyecto

Task manager evaluado contra una lista de requisitos con pesos (ver `docs/PLAN.md`: decisiones, arquitectura, fases y tareas). Responder al usuario en español.

Estado actual: Fase 2 en curso (back-end con BMad). Historias 1–3 implementadas (crear/listar, completar/eliminar, búsqueda `q`): gateway (`GET /me`, `GET/POST /tasks`, `PATCH/DELETE /tasks/{taskId}`), servicio Go y reglas de Firestore. Historia 4 "Uso protegido y desplegado" implementada en código (rate limit por IP y por uid, CORS, gzip, timeout 5 s → `504`, 5xx → `500`, token IAM, Dockerfiles y scripts en `infra/`); el despliegue real lo ejecuta el usuario/orquestación con `infra/deploy.sh` tras confirmación, y la operación con token, la escritura 31 → `429` en Cloud Run y el p95 (`infra/loadtest.mjs`) quedan para la Fase 4. Aún no hay front-end; **actualizar la sección "Comandos" cuando se creen paquetes nuevos**.

## Arquitectura

```
React SPA (Firebase Hosting)
  └─ Google Sign-In (Firebase Auth) → ID token Bearer
API Gateway Node.js (Cloud Run, público)      gateway/
  └─ verifica token con firebase-admin, expone REST (api/openapi.yaml) y luego GraphQL
  └─ llama al servicio Go con ID token de su service account
Tasks Service Go (Cloud Run, privado/IAM)     services/tasks/
  └─ lógica de negocio + acceso a Firestore
Firestore: users/{uid}/tasks/{taskId}         db/
```

- `api/openapi.yaml` es el **contrato fuente de verdad** entre front, gateway y servicio. Cambios de API empiezan ahí.
- El front nunca habla con Firestore ni con el servicio Go; solo con el gateway. Las reglas de Firestore niegan acceso de cliente.
- El `uid` viene siempre del token verificado en el gateway, nunca del body/query.

## Reglas de dominio (fijadas con el usuario)

- Cada usuario ve solo sus tareas. ID = ID automático de Firestore.
- Task: `id, title (1–120, obligatorio), description (opcional, ≤1000), completed, createdAt`.
- Completar es toggle; completadas se muestran tachadas (`line-through`).
- Eliminar requiere confirmación en la UI.
- Fecha `dd-MMM-yy` con mes en inglés (`16-Dec-26`), hora `HH:mm`, zona horaria del navegador.
- Paginado: 20 por página, por cursor (`startAfter`), orden `createdAt desc`; el front usa scroll infinito.
- Búsqueda: `GET /tasks?q=` filtra por palabra en título y descripción. Cada tarea guarda `searchTokens` (palabras en minúscula y sin acentos) y se consulta con `array-contains`, que necesita un índice compuesto con `createdAt desc`. No es búsqueda por subcadena.
- El front cachea las páginas ya cargadas por cada filtro.

## Metodologías obligatorias (son requisitos evaluados — respetarlas)

| Parte | Metodología | Evidencia |
|---|---|---|
| Contrato OpenAPI | VibeCoding (prompts iterativos) | log de prompts en `docs/vibecoding/` |
| Back-end (gateway + servicio Go) | BMad (config en `_bmad/`). Equipo: Architect (Winston) → PO (Sofia) → Dev (Amelia, `bmad-build`) → QA (Quinn, `bmad-qa-generate-e2e-tests`, `bmad-code-review`) | `_bmad-output/` |
| Front-end | SDD: spec → plan → tasks → implementación | `docs/frontend/spec.md`, `plan.md`, `tasks.md` |

No implementar back-end fuera del flujo BMad ni front-end sin spec/plan/tasks previos en `docs/frontend/`.

## Patrones de diseño

Requisito: ≥2 patrones en front y ≥2 en back, señalados en el código con un comentario `// PATTERN: <Nombre> — <por qué>` justo donde se aplican, y listados en el README.
Previstos: front → Custom Hooks, Context/Provider, Container/Presentational, Service/Repository; gateway → Facade/Proxy, Chain of Responsibility (middlewares), Adapter; Go → Repository, Dependency Injection/Factory.

## Stack y entorno

- Front: React + Vite + Tailwind + FontAwesome. Gateway: Node.js. Servicio: Go. GraphQL y tests deseables (GraphQL al final).
- Herramientas locales: Node 26 (nvm), Go en `~/.local/go`, JDK 21 en `~/.local/jdk` (para el emulador de Firestore), Firebase CLI, gcloud, Docker. Go y Java se añaden al PATH vía `~/.bashrc`.
- GCP: Cloud Run, Artifact Registry, Firestore Native, Firebase Hosting/Auth, Secret Manager. Project ID: `gipsatest-cb903` (nombre visible "gipsatest"; ya es el proyecto por defecto de gcloud), región `us-central1`.
- Recursos ya creados: Firestore `(default)` Native; Artifact Registry `task-manager` (docker); service accounts `sa-gateway@…` (ejecuta el gateway) y `sa-tasks@…` (ejecuta el servicio Go, con `roles/datastore.user`). Al desplegar el servicio Go, dar a `sa-gateway` `roles/run.invoker` **solo sobre ese servicio**.
- Nunca commitear claves de service account (ya cubierto en `.gitignore`).

## Comandos

- Lint del contrato: `npx @redocly/cli lint api/openapi.yaml` (config en `redocly.yaml`; debe quedar sin avisos).
- Cualquier cambio al contrato se registra como nueva iteración en `docs/vibecoding/openapi-log.md` (prompt → resultado → linter) y sube `info.version`.

- Emuladores (`firebase.json` en la raíz: Firestore 8085, Auth 9099, sin UI). Usar siempre el proyecto `demo-task-manager` para no tocar `gipsatest-cb903`: `firebase emulators:start --only firestore,auth --project demo-task-manager`.
- Servicio Go (`services/tasks`, requiere Go en el PATH):
  - Vet + tests unitarios: `cd services/tasks && go vet ./... && go test ./...` (la integración con Firestore se omite sin `FIRESTORE_EMULATOR_HOST`).
  - Con integración: `firebase emulators:exec --only firestore --project demo-task-manager "cd services/tasks && go test ./..."`.
  - Compilar / ejecutar: `cd services/tasks && go build -o bin/server ./cmd/server`; variables `PORT` (8081), `GOOGLE_CLOUD_PROJECT`, `FIRESTORE_EMULATOR_HOST`, `FIREBASE_AUTH_EMULATOR_HOST`.
- Gateway (`gateway`, Node ESM): `cd gateway && npm install`, tests `npx vitest run`, arranque `npm start`; variables `PORT` (8080), `TASKS_SERVICE_URL` (http://localhost:8081; con `https://` envía el token IAM en `X-Serverless-Authorization`), `CORS_ORIGIN` (lista separada por comas; por defecto `http://localhost:5173`), `GOOGLE_CLOUD_PROJECT`, `FIREBASE_AUTH_EMULATOR_HOST`. Carga `api/openapi.yaml` con ruta relativa al repo. Límites (AD-10) en `gateway/src/middlewares/rateLimit.js`; `createApp` acepta `limits` y `corsOrigins` para los tests.
- Imágenes Docker: `docker build -f gateway/Dockerfile .` (contexto = raíz, `.dockerignore` en la raíz) y `docker build -f services/tasks/Dockerfile services/tasks`.
- Despliegue (`infra/`, ver `infra/README.md`; destino fijo `gipsatest-cb903`/`us-central1`): `infra/deploy.sh [--dry-run] [--skip-firestore]` (variables `MIN_INSTANCES`=1, `MAX_INSTANCES`=3, `CORS_ORIGIN`), bajar a 0 con `MIN_INSTANCES=0 infra/deploy.sh --scale-only`; verificación sin token `infra/verify.sh` (contra local: `GATEWAY_URL=http://localhost:8080 infra/verify.sh --skip-iam`); carga `TOKEN=<id token> [GATEWAY_URL=…] [N=100] node infra/loadtest.mjs`. Requieren `gcloud`, Docker y `firebase login`; nunca desplegar sin confirmación explícita del usuario.
- Reglas de Firestore (`db/firestore.rules`): `cd db && npm install && npm test` (levanta el emulador con `emulators:exec`; con el emulador ya corriendo: `npm run test:running-emulator`).
- Scripts de datos (`db/scripts/`). Sin `--project` trabajan sobre el emulador de Firestore ya corriendo (`FIRESTORE_EMULATOR_HOST` o `127.0.0.1:8085`, proyecto `demo-task-manager`); con `--project <id>` van al proyecto real sin emulador. **Tocar el proyecto real exige `--project <id>` explícito**. Requisitos: `structure.sh` usa Node y curl (emulador) o Firebase CLI (`--project`); `seed.sh` y `cleanup.sh` usan Go:
  - Estructura: `db/scripts/structure.sh` carga `db/firestore.rules` en el emulador (el emulador no usa índices); `db/scripts/structure.sh --project <id>` despliega reglas e índices (`db/firestore.indexes.json`, referenciado en `firebase.json`).
  - Semilla: `db/scripts/seed.sh <uid> [--project <id>]` crea 25 tareas de ejemplo con `searchTokens` (usa `services/tasks/cmd/dbtool`).
  - Limpieza: `db/scripts/cleanup.sh <uid> [--project <id>]` borra todas las tareas de ese uid, sin tocar otros.
- CI: `.github/workflows/ci.yml` (GitHub Actions) corre el lint del contrato, `vitest` del gateway, `go vet` + `go test` con el emulador de Firestore y las reglas de `db/`. Con `CI=true`, los tests de integración de Go fallan si falta `FIRESTORE_EMULATOR_HOST`.
- Logs: gateway (`gateway/src/logger.js`) y Go (`internal/logging`) escriben `severity` y `message` para Cloud Logging.
- Patrones marcados: `grep -rn "// PATTERN:" gateway/src services/tasks`.

_Pendiente: comandos del front-end._
