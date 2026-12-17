# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Proyecto

Task manager evaluado contra una lista de requisitos con pesos (ver `ia/PLAN.md`: decisiones, arquitectura, fases y tareas). Responder al usuario en español.

Estado actual: back-end completo con BMad (historias 1–5) y desplegado en Cloud Run: `task-gateway` público y `task-service` privado por IAM; `sources/infra/verify.sh` pasa 8/8 (incluye `POST /graphql` sin token → `401`). El gateway expone `GET /me`, `GET/POST /tasks` y `PATCH/DELETE /tasks/{taskId}`, con búsqueda `q`, límites de uso (`429`), CORS, gzip y timeout 5 s (`504`). La historia 5 (BMad) añade `POST /graphql` (GraphQL Yoga, esquema `oas/schema.graphql`), desplegado en Cloud Run (revisión `task-gateway-00003-75t`) y probado con token real el 17-Dec-26 (`me`, `tasks` y las 3 mutations; detalle en el plan de la historia 5). Quedan para la Fase 4 la escritura 31 → `429` en Cloud Run y el p95 (`sources/infra/loadtest.mjs`). Front-end React implementado por SDD (`ia/sdd/`) en `sources/frontend/`; **actualizar la sección "Comandos" cuando se creen paquetes nuevos**.

## Estructura de entregables (exigida; no mover)

- `sources/`: código (`gateway/`, `services/tasks/`, `frontend/`, `infra/`).
- `oas/openapi.yaml`: contrato. `oas/schema.graphql`: esquema GraphQL.
- `scripts-db/`: reglas e índices de Firestore, sus tests y los scripts de estructura, semilla y limpieza.
- `ia/`: evidencia de las metodologías con IA (`vibecoding/`, `bmad/` = salida de BMad configurada en `_bmad/config.toml`, `sdd/`, `PLAN.md`).
- `video/`: video de demostración.
- `README.md` en la raíz.

Los planes e historias de `ia/bmad/` anteriores a la reorganización citan las rutas viejas (`gateway/`, `services/tasks/`, `api/`, `db/`, `infra/`, `docs/`, `_bmad-output/`); son registro histórico y no se reescriben.

## Arquitectura

```
React SPA (Firebase Hosting)
  └─ Google Sign-In (Firebase Auth) → ID token Bearer
API Gateway Node.js (Cloud Run, público)      sources/gateway/
  └─ verifica token con firebase-admin, expone REST (oas/openapi.yaml) y GraphQL en POST /graphql (oas/schema.graphql)
  └─ llama al servicio Go con ID token de su service account
Tasks Service Go (Cloud Run, privado/IAM)     sources/services/tasks/
  └─ lógica de negocio + acceso a Firestore
Firestore: users/{uid}/tasks/{taskId}         scripts-db/
```

- `oas/openapi.yaml` es el **contrato fuente de verdad** entre front, gateway y servicio. Cambios de API empiezan ahí.
- El front nunca habla con Firestore ni con el servicio Go; solo con el gateway. Las reglas de Firestore niegan acceso de cliente.
- El `uid` viene siempre del token verificado en el gateway, nunca del body/query.

## Reglas de dominio (fijadas con el usuario)

- Cada usuario ve solo sus tareas. ID = ID automático de Firestore.
- Task: `id, title (1–120, obligatorio), description (opcional, ≤1000), completed, createdAt`.
- Completar es toggle; completadas se muestran tachadas (`line-through`).
- Eliminar requiere confirmación en la UI.
- Fecha `dd-MMM-yy` con mes en inglés (`16-Dec-26`), hora `HH:mm`, zona horaria del navegador.
- Paginado: 20 por página, por cursor (`startAfter`), orden `createdAt desc`; el front usa scroll infinito.
- Búsqueda: `GET /tasks?q=` filtra por palabra en título y descripción. Cada tarea guarda `searchTokens` (palabras en minúscula y sin acentos) y se consulta con `array-contains`, que necesita un índice compuesto con `createdAt desc`. No es búsqueda por subcadena. El front no lo usa: filtra en el navegador por subcadena sobre la lista completa (enmienda SDD en `ia/sdd/`).
- El front cachea las páginas ya cargadas de la lista completa.

## Metodologías obligatorias (son requisitos evaluados — respetarlas)

| Parte | Metodología | Evidencia |
|---|---|---|
| Contrato OpenAPI | VibeCoding (prompts iterativos) | log de prompts en `ia/vibecoding/` |
| Back-end (gateway + servicio Go) | BMad (config en `_bmad/`). Equipo: Architect (Winston) → PO (Sofia) → Dev (Amelia, `bmad-build`) → QA (Quinn, `bmad-qa-generate-e2e-tests`, `bmad-code-review`) | `ia/bmad/` |
| Front-end | SDD: spec → plan → tasks → implementación | `ia/sdd/spec.md`, `plan.md`, `tasks.md` |

No implementar back-end fuera del flujo BMad ni front-end sin spec/plan/tasks previos en `ia/sdd/`.

## Patrones de diseño

Requisito: ≥2 patrones en front y ≥2 en back, señalados en el código con un comentario `// PATTERN: <Nombre> — <por qué>` justo donde se aplican, y listados en el README.
Previstos: front → Custom Hooks, Context/Provider, Container/Presentational, Service/Repository; gateway → Facade/Proxy, Chain of Responsibility (middlewares), Adapter (también en la capa GraphQL: resolvers = Facade/Proxy, `graphql/errors.js` = Adapter); Go → Repository, Dependency Injection/Factory.

## Stack y entorno

- Front: React + Vite + Tailwind + FontAwesome. Gateway: Node.js. Servicio: Go. GraphQL y tests deseables (GraphQL al final).
- Herramientas locales: Node 26 (nvm), Go en `~/.local/go`, JDK 21 en `~/.local/jdk` (para el emulador de Firestore), Firebase CLI, gcloud, Docker. Go y Java se añaden al PATH vía `~/.bashrc`.
- GCP: Cloud Run, Artifact Registry, Firestore Native, Firebase Hosting/Auth, Secret Manager. Project ID: `gipsatest-cb903` (nombre visible "gipsatest"; ya es el proyecto por defecto de gcloud), región `us-central1`.
- Recursos ya creados: Firestore `(default)` Native; Artifact Registry `task-manager` (docker); service accounts `sa-gateway@…` (ejecuta el gateway) y `sa-tasks@…` (ejecuta el servicio Go, con `roles/datastore.user`). Al desplegar el servicio Go, dar a `sa-gateway` `roles/run.invoker` **solo sobre ese servicio**.
- Nunca commitear claves de service account (ya cubierto en `.gitignore`).

## Comandos

- Skill del proyecto `task-manager` (`.claude/skills/task-manager/`): contexto resumido y scripts `dev-up.sh` / `status.sh` / `uid.sh` / `dev-down.sh` (stack local completo con emuladores) y `check.sh [contract|frontend|gateway|go|rules|all]` (lo mismo que el CI).

- Lint del contrato: `npx @redocly/cli lint oas/openapi.yaml` (config en `redocly.yaml`; debe quedar sin avisos).
- Cualquier cambio al contrato se registra como nueva iteración en `ia/vibecoding/openapi-log.md` (prompt → resultado → linter) y sube `info.version`.

- Emuladores (`firebase.json` en la raíz: Firestore 8085, Auth 9099, sin UI). Usar siempre el proyecto `demo-task-manager` para no tocar `gipsatest-cb903`: `firebase emulators:start --only firestore,auth --project demo-task-manager`.
- Servicio Go (`sources/services/tasks`, requiere Go en el PATH):
  - Vet + tests unitarios: `cd sources/services/tasks && go vet ./... && go test ./...` (la integración con Firestore se omite sin `FIRESTORE_EMULATOR_HOST`).
  - Con integración: `firebase emulators:exec --only firestore --project demo-task-manager "cd sources/services/tasks && go test ./..."`.
  - Compilar / ejecutar: `cd sources/services/tasks && go build -o bin/server ./cmd/server`; variables `PORT` (8081), `GOOGLE_CLOUD_PROJECT`, `FIRESTORE_EMULATOR_HOST`, `FIREBASE_AUTH_EMULATOR_HOST`.
- Gateway (`sources/gateway`, Node ESM): `cd sources/gateway && npm install`, tests `npx vitest run`, arranque `npm start`; variables `PORT` (8080), `TASKS_SERVICE_URL` (http://localhost:8081; con `https://` envía el token IAM en `X-Serverless-Authorization`), `CORS_ORIGIN` (lista separada por comas; por defecto `http://localhost:5173`), `GOOGLE_CLOUD_PROJECT`, `FIREBASE_AUTH_EMULATOR_HOST`. Carga `oas/openapi.yaml` con ruta relativa al repo. Límites (AD-10) en `sources/gateway/src/middlewares/rateLimit.js`; `createApp` acepta `limits`, `corsOrigins` y `graphiql` para los tests.
- GraphQL del gateway (`sources/gateway/src/graphql/`, GraphQL Yoga 6.2.0 + graphql 17.1.0): `POST /graphql` con el esquema `oas/schema.graphql` (cambios del esquema empiezan ahí; el test de introspección compara lo servido con el SDL). Mismo `Authorization` que REST (sin token → `401` Problem Details); límites por operación (`tasks` = lectura, mutation = escritura, solo `me` = no cuenta) con los contadores de REST; como máximo 1 campo de mutation y 1 `tasks` por operación (más → `400` Problem Details sin gastar límite); ruta exacta `/graphql` (`/GRAPHQL`, `/graphql/` → `404`); solo acepta `Content-Type: application/json` (otro → `415`); errores en `errors[].extensions.status`/`extensions.errors`. GraphiQL en `GET /graphql` desde el navegador solo fuera de Cloud Run (`graphiql: !process.env.K_SERVICE`).
- Imágenes Docker: `docker build -f sources/gateway/Dockerfile .` (contexto = raíz, `.dockerignore` en la raíz) y `docker build -f sources/services/tasks/Dockerfile sources/services/tasks`.
- Despliegue (`sources/infra/`, ver `sources/infra/README.md`; destino fijo `gipsatest-cb903`/`us-central1`): `sources/infra/deploy.sh [--dry-run] [--skip-firestore]` (variables `MIN_INSTANCES`=1, `MAX_INSTANCES`=3, `CORS_ORIGIN`), bajar a 0 con `MIN_INSTANCES=0 sources/infra/deploy.sh --scale-only`; verificación sin token `sources/infra/verify.sh` (incluye `POST /graphql` → `401`; contra local: `GATEWAY_URL=http://localhost:8080 sources/infra/verify.sh --skip-iam`); carga `TOKEN=<id token> [GATEWAY_URL=…] [N=100] node sources/infra/loadtest.mjs`. Requieren `gcloud`, Docker y `firebase login`; nunca desplegar sin confirmación explícita del usuario.
- Reglas de Firestore (`scripts-db/firestore.rules`): `cd scripts-db && npm install && npm test` (levanta el emulador con `emulators:exec`; con el emulador ya corriendo: `npm run test:running-emulator`).
- Scripts de datos (`scripts-db/`). Sin `--project` trabajan sobre el emulador de Firestore ya corriendo (`FIRESTORE_EMULATOR_HOST` o `127.0.0.1:8085`, proyecto `demo-task-manager`); con `--project <id>` van al proyecto real sin emulador. **Tocar el proyecto real exige `--project <id>` explícito**. Requisitos: `structure.sh` usa Node y curl (emulador) o Firebase CLI (`--project`); `seed.sh` y `cleanup.sh` usan Go:
  - Estructura: `scripts-db/structure.sh` carga `scripts-db/firestore.rules` en el emulador (el emulador no usa índices); `scripts-db/structure.sh --project <id>` despliega reglas e índices (`scripts-db/firestore.indexes.json`, referenciado en `firebase.json`).
  - Semilla: `scripts-db/seed.sh <uid> [--project <id>]` crea 25 tareas de ejemplo con `searchTokens` (usa `sources/services/tasks/cmd/dbtool`).
  - Limpieza: `scripts-db/cleanup.sh <uid> [--project <id>]` borra todas las tareas de ese uid, sin tocar otros.
- CI: `.github/workflows/ci.yml` (GitHub Actions) corre el lint del contrato, `vitest` del gateway, `vitest` + build del front, `go vet` + `go test` con el emulador de Firestore y las reglas de `scripts-db/`. Con `CI=true`, los tests de integración de Go fallan si falta `FIRESTORE_EMULATOR_HOST`.
- Logs: gateway (`sources/gateway/src/logger.js`) y Go (`internal/logging`) escriben `severity` y `message` para Cloud Logging.
- Patrones marcados: `grep -rn "// PATTERN:" sources/gateway/src sources/services/tasks`.

- Front-end (`sources/frontend`): `cd sources/frontend && npm install`; `npm run dev` (Vite, puerto 5173); tests `npx vitest run`; build `npm run build`. Variables (copiar `.env.example` a `.env.local`): `VITE_API_URL` (http://localhost:8080), `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID` (`demo-task-manager` en local), `VITE_FIREBASE_APP_ID`, `VITE_AUTH_EMULATOR_HOST` (127.0.0.1:9099).
- Patrones del front: `grep -rn "// PATTERN:" sources/frontend/src`.
- Hosting del front (`firebase.json` → `sources/frontend/dist`, NF-09): `cd sources/frontend && npm run build` con `.env.production.local` (gateway de Cloud Run y Web App real; ver `.env.example`) y `firebase deploy --only hosting --project gipsatest-cb903`; nunca sin confirmación explícita del usuario.
