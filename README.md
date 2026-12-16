# Task Manager

Gestor de tareas personal: cada usuario entra con su cuenta de Google y crea, lista, busca, completa y elimina sus propias tareas.

> Versión base. La versión completa (ejecución del front, GraphQL y la tabla de patrones) se cierra en la Fase 6 de [`ia/PLAN.md`](ia/PLAN.md).

## Estructura de entregables

| Carpeta | Contenido |
|---|---|
| [`sources/`](sources/) | Código fuente: [`gateway/`](sources/gateway/) (API Gateway Node.js), [`services/tasks/`](sources/services/tasks/) (servicio Go), [`frontend/`](sources/frontend/) (React, pendiente) e [`infra/`](sources/infra/) (despliegue en GCP) |
| [`oas/`](oas/) | Contrato [`openapi.yaml`](oas/openapi.yaml), fuente de verdad entre front, gateway y servicio |
| [`scripts-db/`](scripts-db/) | Reglas e índices de Firestore, sus tests y los scripts de estructura, semilla y limpieza |
| [`ia/`](ia/) | Evidencia de las metodologías con IA: VibeCoding, BMad y SDD (ver [`ia/README.md`](ia/README.md)) |
| [`video/`](video/) | Video de demostración |

## Arquitectura

```
React SPA (Firebase Hosting)
  └─ Google Sign-In (Firebase Auth) → ID token Bearer
API Gateway Node.js (Cloud Run, público)        sources/gateway/
  └─ verifica el token, valida contra oas/openapi.yaml, limita el uso (429)
  └─ llama al servicio Go con el ID token de su service account
Tasks Service Go (Cloud Run, privado por IAM)   sources/services/tasks/
  └─ lógica de negocio y acceso a Firestore
Firestore: users/{uid}/tasks/{taskId}           scripts-db/
```

- El front solo habla con el gateway; las reglas de Firestore niegan todo acceso de cliente.
- El `uid` sale siempre del token verificado, nunca del body ni de la query.
- Errores en formato Problem Details (RFC 9457) en todas las capas.

## Metodologías

| Parte | Metodología | Evidencia |
|---|---|---|
| Contrato OpenAPI | VibeCoding (prompts iterativos + linter) | [`ia/vibecoding/openapi-log.md`](ia/vibecoding/openapi-log.md) |
| Back-end (gateway + servicio Go) | BMad: arquitectura → épica → historias → `bmad-build` con revisión | [`ia/bmad/`](ia/bmad/) |
| Front-end | SDD: spec → plan → tasks → implementación | [`ia/sdd/`](ia/sdd/) |

## Ejecución local

Requisitos: Node 26, Go, JDK 21 (emulador de Firestore) y Firebase CLI.

```bash
# Emuladores (proyecto demo, nunca el real)
firebase emulators:start --only firestore,auth --project demo-task-manager

# Servicio Go (puerto 8081)
cd sources/services/tasks && GOOGLE_CLOUD_PROJECT=demo-task-manager \
  FIRESTORE_EMULATOR_HOST=127.0.0.1:8085 FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099 \
  go run ./cmd/server

# Gateway (puerto 8080)
cd sources/gateway && npm install && GOOGLE_CLOUD_PROJECT=demo-task-manager \
  FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099 npm start

# Datos de ejemplo en el emulador
scripts-db/seed.sh <uid>
```

## Pruebas

```bash
npx @redocly/cli lint oas/openapi.yaml                 # contrato
cd sources/gateway && npx vitest run                   # gateway
cd sources/services/tasks && go vet ./... && go test ./...   # servicio Go
cd scripts-db && npm install && npm test               # reglas de Firestore
```

El CI (`.github/workflows/ci.yml`) corre todo lo anterior, con el emulador de Firestore para la integración de Go.

## Despliegue (GCP)

Proyecto `gipsatest-cb903`, región `us-central1`. Ver [`sources/infra/README.md`](sources/infra/README.md).

```bash
sources/infra/deploy.sh --dry-run        # revisar sin cambiar nada
sources/infra/deploy.sh                  # Firestore + imágenes + Cloud Run
sources/infra/verify.sh                  # 401, CORS, gzip e IAM del servicio privado
```

Gateway desplegado: https://task-gateway-6623mlq3fa-uc.a.run.app
