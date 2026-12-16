---
name: task-manager
description: Contexto y ejecución del proyecto Task Manager (examen GAPSI) — mapa del repo, reglas de dominio, metodologías obligatorias (VibeCoding, BMad, SDD), cómo levantar el stack local completo con emuladores, correr las pruebas, sembrar datos y desplegar en GCP. Úsala al empezar a trabajar en este repo, cuando pidan "levanta/corre/arranca el proyecto", "corre los tests", "siembra datos", "despliega", "dónde está X", o antes de cambiar el contrato, el back-end o el front-end.
---

# Task Manager — contexto y ejecución

Responde al usuario en español. Esta skill resume el proyecto y trae scripts para operarlo; el detalle vive en `CLAUDE.md` y `README.md` (léelos si necesitas más de lo que hay aquí).

## Qué es

Task manager evaluado contra un examen con pesos (requisitos en `ia/PLAN.md`). Cada usuario entra con Google y gestiona solo sus tareas.

```
React SPA (Firebase Hosting)  sources/frontend/   → https://gipsatest-cb903.web.app
  └─ ID token de Firebase Auth (Google) como Bearer
API Gateway Node (Cloud Run, público)  sources/gateway/   → https://task-gateway-6623mlq3fa-uc.a.run.app
  └─ verifica token, valida contra oas/openapi.yaml, 429, CORS, gzip, timeout 5 s (504)
  └─ POST /graphql (GraphQL Yoga, esquema oas/schema.graphql; GraphiQL solo en local)
Tasks Service Go (Cloud Run, privado IAM)  sources/services/tasks/
  └─ vuelve a verificar el token; lógica + Firestore
Firestore: users/{uid}/tasks/{taskId}   scripts-db/
```

## Mapa del repo (estructura exigida: no mover carpetas)

| Ruta | Contenido |
|---|---|
| `oas/openapi.yaml` | Contrato, **fuente de verdad**. Todo cambio de API empieza aquí |
| `oas/schema.graphql` | Esquema GraphQL de `POST /graphql` (mismas operaciones que REST) |
| `sources/frontend/` | React 19 + Vite + Tailwind + FontAwesome + TanStack Query |
| `sources/gateway/` | Express 5 + firebase-admin + GraphQL Yoga (ESM); GraphQL en `src/graphql/` |
| `sources/services/tasks/` | Go: `cmd/server`, `cmd/dbtool`, `internal/{task,store,http,auth,logging}` |
| `sources/infra/` | `deploy.sh`, `verify.sh`, `loadtest.mjs`, `config.sh` |
| `scripts-db/` | Reglas, índices, sus tests, `structure.sh`, `seed.sh`, `cleanup.sh` |
| `ia/` | Evidencia: `vibecoding/`, `bmad/`, `sdd/`, `PLAN.md`, `inventario.md` |
| `_bmad/` | Configuración de BMad (salida en `ia/bmad/`) |

## Reglas que no se rompen

- **Metodologías (son requisitos evaluados):** contrato → nueva iteración en `ia/vibecoding/openapi-log.md` y subir `info.version`; back-end → solo por flujo BMad (`bmad-build`, revisión con `bmad-code-review`); front-end → primero enmienda en `ia/sdd/` (spec/plan/tasks), luego código.
- **Patrones:** marcar con `// PATTERN: <Nombre> — <por qué>` y mantener la tabla del `README.md`.
- **Dominio:** el `uid` sale siempre del token; ID automático de Firestore; title 1–120, description ≤1000; fecha `dd-MMM-yy` (mes en inglés) y hora `HH:mm` en zona del navegador; 20 por página por cursor; completadas con `line-through`; eliminar pide confirmación; el front busca en el navegador por subcadena.
- **GCP real (`gipsatest-cb903`, `us-central1`):** nunca desplegar ni tocar datos reales sin confirmación explícita del usuario. En local usar siempre el proyecto `demo-task-manager`. Nunca commitear claves de service account ni `.env*.local`.

## Ejecución local

Los scripts están en `.claude/skills/task-manager/scripts/` (rutas relativas a la raíz del repo). Añaden Go (`~/.local/go`) y JDK 21 (`~/.local/jdk`) al PATH por su cuenta.

| Script | Qué hace |
|---|---|
| `dev-up.sh` | Instala dependencias si faltan, crea `sources/frontend/.env.local` desde `.env.example`, levanta emuladores (8085/9099) con reglas cargadas, servicio Go (8081), gateway (8080) y front (5173). Es idempotente |
| `status.sh` | Qué puertos responden y dónde están los logs |
| `uid.sh` | uid y correo de las cuentas del emulador de Auth |
| `dev-down.sh` | Detiene todo lo que levantó `dev-up.sh` |
| `check.sh [contract\|frontend\|gateway\|go\|rules\|all]` | Las mismas verificaciones que el CI; reutiliza el emulador si ya corre |

Flujo típico:

1. Ejecuta `dev-up.sh` en segundo plano o espera a que termine (los `go run` y `npm install` tardan la primera vez). Si algo falla, lee `$RUN_DIR/<nombre>.log` (por defecto `${TMPDIR:-/tmp}/task-manager-dev/`).
2. Pide al usuario que entre en http://localhost:5173 (el emulador de Auth muestra una cuenta de prueba en lugar de Google).
3. Con `uid.sh` obtén su uid y siembra: `scripts-db/seed.sh <uid>` (25 tareas). Limpieza: `scripts-db/cleanup.sh <uid>`.
4. Al terminar, `dev-down.sh`.

Comandos sueltos (si no usas los scripts):

- Emuladores: `firebase emulators:start --only firestore,auth --project demo-task-manager`
- Go: `cd sources/services/tasks && go vet ./... && go test ./...` (integración solo con `FIRESTORE_EMULATOR_HOST`)
- Gateway: `cd sources/gateway && npx vitest run` · Front: `cd sources/frontend && npx vitest run && npm run build`
- Contrato: `npx @redocly/cli lint oas/openapi.yaml` (sin avisos)
- Patrones: `grep -rn "// PATTERN:" sources --include=*.js --include=*.jsx --include=*.go`

## Despliegue (solo con confirmación explícita)

- Back-end: `sources/infra/deploy.sh --dry-run`, luego `sources/infra/deploy.sh`; verificar con `sources/infra/verify.sh` (debe dar 8/8). Bajar a 0 instancias: `MIN_INSTANCES=0 sources/infra/deploy.sh --scale-only`.
- Firestore real: `scripts-db/structure.sh --project gipsatest-cb903`; semilla real exige `--project` explícito.
- Front: `sources/frontend/.env.production.local` (ver `.env.example`, con `VITE_AUTH_EMULATOR_HOST=` vacío), `cd sources/frontend && npm run build`, luego `firebase deploy --only hosting --project gipsatest-cb903` desde la raíz.

Requieren `gcloud` con sesión, Docker y `firebase login`; si falta sesión, pide al usuario que la abra con `! gcloud auth login` o `! firebase login`.

## Pendientes conocidos

GraphQL desplegado en Cloud Run (implementado en local; falta redesplegar el gateway con confirmación y probarlo con token real), video en `video/`, y el correo final con el zip de entregables.
