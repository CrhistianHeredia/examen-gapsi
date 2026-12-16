---
title: "Arquitectura del back-end — Task Manager"
template: arch-spine
label: "Architecture Spine"
version: 1.0.0
category: delivery
status: final
created: "2026-12-16"
updated: "2026-12-16"
sources: [CLAUDE.md, docs/PLAN.md, api/openapi.yaml, docs/vibecoding/openapi-log.md]
---

# Arquitectura del back-end — Task Manager


## Table of Contents
- [Context and inherited invariants](#context-and-inherited-invariants)
- [Design paradigm and boundaries](#design-paradigm-and-boundaries)
- [Invariants and decisions](#invariants-and-decisions)
- [Consistency conventions](#consistency-conventions)
- [Stack](#stack)
- [Structural seed and operations](#structural-seed-and-operations)
- [Contract index](#contract-index)
- [Explicitly deferred decisions](#explicitly-deferred-decisions)
- [Open questions](#open-questions)

## Context and inherited invariants
App standalone pequeña, de un solo equipo y greenfield. No hay PRD ni initiative: los requisitos vienen del enunciado y de las decisiones en [PLAN](../../docs/PLAN.md); el contrato público está cerrado en [openapi.yaml](../../api/openapi.yaml) v0.3.0.

Invariantes heredados (ya decididos con el usuario):
- **INV-1 — Aislamiento por usuario:** cada usuario solo lee y modifica sus tareas; una tarea ajena responde `404`.
- **INV-2 — Identidad verificada:** el `uid` sale solo del ID token de Firebase verificado; nunca del body ni de la query.
- **INV-3 — Contrato público:** el gateway cumple `api/openapi.yaml`; un cambio de contrato empieza ahí ([log VibeCoding](../../docs/vibecoding/openapi-log.md)).
- **INV-4 — Paginado:** 20 por defecto (máximo 50), por cursor opaco, orden `createdAt desc`.
- **INV-5 — Búsqueda:** `q` es una sola palabra, buscada completa en título y descripción, sin distinguir mayúsculas ni acentos.
- **INV-6 — IDs y fechas del sistema:** el ID es el de Firestore; `createdAt` lo asigna el servidor y viaja en UTC (RFC 3339).
- **INV-7 — Patrones visibles:** ≥2 patrones de diseño por capa, marcados con `// PATTERN:`.

Requisitos no funcionales: back-end hecho con BMad, despliegue en Cloud Run (GCP `gipsatest-cb903`, `us-central1`), Firestore Native, tests unitarios deseables, GraphQL al final.

## Design paradigm and boundaries
Dos servicios con capas internas. El gateway es una fachada HTTP (BFF) y el servicio Go aplica arquitectura en capas: handler → servicio de dominio → repositorio. Las dependencias apuntan siempre hacia adentro: el dominio no conoce HTTP ni Firestore.

```mermaid
flowchart LR
  FE[React SPA] -->|Bearer ID token| GW
  subgraph GW[Gateway Node · Cloud Run público]
    MW[Middlewares: rate limit IP → auth → rate limit uid → validación OpenAPI] --> RT[Rutas] --> TC[TasksClient]
  end
  TC -->|IAM + Bearer| GO
  subgraph GO[Tasks Service Go · Cloud Run privado]
    H[Handlers HTTP + auth] --> SVC[TaskService dominio] --> REPO[TaskRepository]
  end
  REPO --> FS[(Firestore)]
```

| Frontera | Dueño | Patrones (`// PATTERN:`) |
|---|---|---|
| Gateway | auth, rate limit, validación de forma, `/me`, mapeo de errores de transporte | **Chain of Responsibility** (cadena de middlewares), **Facade/Proxy** (rutas que delegan en `TasksClient`), **Adapter** (`TasksClient` traduce la API pública a HTTP interno con IAM) |
| Servicio Go | reglas de negocio, `searchTokens`, cursor, persistencia | **Repository** (interfaz `TaskRepository` con implementación Firestore y otra en memoria para tests), **Dependency Injection + Factory** (`main` construye y conecta todo; los constructores `New...` reciben interfaces) |
| Firestore | datos | `users/{uid}/tasks/{taskId}` |

Telemetría: logs JSON estructurados (`pino` en el gateway, `log/slog` en Go) con `X-Cloud-Trace-Context` propagado, `latency_ms` y `status`. La latencia de AD-11 se mide con las métricas nativas de Cloud Run (p95 de la request).

## Invariants and decisions
### AD-1 — Doble verificación del ID token
- **Binds:** all
- **Prevents:** suplantar a un usuario si alguien obtiene permiso de invocar el servicio Go (defensa en profundidad).
- **Rule:** el gateway verifica el ID token de Firebase con firebase-admin y lo reenvía en `Authorization: Bearer`. El servicio Go verifica de nuevo el mismo token con el Firebase Admin SDK de Go. El servicio Go toma el `uid` solo de su propia verificación. IF el token falta o es inválido, THEN el servicio Go responde `401`.
- **Why:** decisión del usuario: priorizar la seguridad. La segunda verificación es local (firma contra llaves públicas cacheadas) y añade poca latencia.

### AD-2 — Servicio Go privado por IAM
- **Binds:** all
- **Prevents:** llamadas directas de internet al servicio Go.
- **Rule:** el servicio Go se despliega con autenticación IAM obligatoria. `sa-gateway` tiene `roles/run.invoker` solo sobre ese servicio. El gateway envía su ID token de Google en `X-Serverless-Authorization`, y `Authorization` lleva el ID token de Firebase (AD-1).

### AD-3 — Validación en dos niveles
- **Binds:** all
- **Prevents:** reglas de negocio duplicadas o divergentes.
- **Rule:** el gateway valida la forma de cada request contra `api/openapi.yaml` y responde `400` antes de llamar al servicio Go. El servicio Go es dueño de las reglas de negocio: título no vacío tras recortar espacios, normalización, `searchTokens` y cursor.

### AD-4 — Firestore solo desde el servicio Go
- **Binds:** all
- **Prevents:** dos escritores con reglas distintas sobre las mismas tareas.
- **Rule:** solo el servicio Go lee y escribe Firestore (`sa-tasks`, `roles/datastore.user`). El gateway no tiene permisos sobre Firestore. Las reglas de Firestore niegan todo acceso de clientes.

### AD-5 — Cursor opaco generado por el servicio Go
- **Binds:** all
- **Prevents:** que el gateway o el front dependan del formato interno de la paginación.
- **Rule:** el cursor es base64url de `{createdAt, id}`. El servicio Go lo genera y lo interpreta; el gateway lo reenvía sin tocarlo. La consulta ordena por `createdAt desc, __name__ desc` y pide `limit+1` para saber si hay página siguiente. IF el cursor no se puede decodificar, THEN el servicio Go responde `400`.

### AD-6 — Tokens de búsqueda al escribir
- **Binds:** all
- **Prevents:** búsquedas inconsistentes entre tareas nuevas y antiguas.
- **Rule:** el servicio Go calcula `searchTokens` al crear la tarea: título más descripción, sin acentos, en minúsculas, separados por caracteres que no son letras ni dígitos y sin duplicados. El servicio Go aplica la misma normalización a `q`. La consulta usa `array-contains` con un índice compuesto `searchTokens` + `createdAt desc`.

### AD-7 — Problem Details de punta a punta
- **Binds:** all
- **Prevents:** formatos de error distintos según la capa que falla.
- **Rule:** el servicio Go responde errores en `application/problem+json`, y el gateway reenvía los 4xx del servicio Go sin cambios.
- **Rule:** IF el servicio Go responde 5xx, THEN el gateway responde `500` en Problem Details, sin exponer el detalle interno.
- **Rule:** IF el servicio Go no responde en 5 s, THEN el gateway responde `504` en Problem Details.

### AD-8 — `/me` sin llamar al servicio Go
- **Binds:** all
- **Prevents:** latencia y costo de una llamada interna solo para pintar el header.
- **Rule:** el gateway arma la respuesta de `GET /me` con los claims del token verificado (`uid`, `name`, `email`, `picture`).

### AD-9 — Frameworks mínimos
- **Binds:** all
- **Rule:** el gateway usa Express. El servicio Go usa solo `net/http` de la biblioteca estándar, con rutas por método.
- **Why:** son 5 rutas; Express encaja con GraphQL Yoga en la Fase 6.

### AD-10 — Rate limit en el gateway
- **Binds:** all
- **Prevents:** abuso y costo descontrolado de Firestore y Cloud Run.
- **Rule:** el gateway limita en memoria (`express-rate-limit`) con estos topes:
  - Por IP, antes de verificar el token: 300 req/min.
  - Por `uid`, en lecturas: 120 req/min.
  - Por `uid`, en escrituras: 30 req/min.
- **Rule:** IF se supera un límite, THEN el gateway responde `429` en Problem Details, con los headers `RateLimit` y `Retry-After`.
- **Rule:** el gateway corre con `max-instances=3`, así que el límite efectivo es como mucho 3× el nominal.
- **Why:** sin Redis ni balanceador; la aproximación es aceptable a esta escala.

### AD-11 — Envolvente de latencia
- **Binds:** all
- **Prevents:** decisiones que rompan la experiencia del scroll infinito.
- **Rule:** con instancias activas, medido en el gateway, el p95 objetivo es ≤ 300 ms en `GET /tasks` y ≤ 500 ms en escrituras.
- **Rule:** los dos servicios corren en `us-central1` con `min-instances=1` y *startup CPU boost*.
- **Rule:** el gateway reutiliza conexiones *keep-alive* hacia el servicio Go y cachea el token IAM hasta que expira.
- **Rule:** cada servicio crea sus clientes (Firestore, Firebase) una sola vez por instancia.
- **Rule:** el gateway comprime las respuestas con gzip.
- **Rule:** el timeout del gateway hacia el servicio Go es de 5 s (AD-7).

## Consistency conventions
| Tema | Convención |
|---|---|
| Rutas internas del servicio Go | Las mismas rutas y JSON que la API pública (`/tasks`, `/tasks/{id}`), sin `/me` |
| IDs | ID de documento de Firestore (auto) |
| Fechas | `createdAt` como timestamp de Firestore, serializado en RFC 3339 UTC |
| Errores | `application/problem+json` (RFC 9457) con `errors[{field, message}]` en validaciones |
| Campos JSON | `camelCase` |
| Logs | JSON estructurado; nunca registrar tokens ni descripciones de tareas |
| Configuración | Variables de entorno (`PORT`, `GOOGLE_CLOUD_PROJECT`, `TASKS_SERVICE_URL`, `CORS_ORIGIN`); sin secretos en el repo |
| Patrones | Comentario `// PATTERN: <Nombre> — <por qué>` en el sitio de uso |
| Tests | Go: `go test` con un repositorio en memoria y otro contra el emulador. Gateway: Vitest + Supertest con `TasksClient` simulado |

## Stack
Versiones verificadas en npm y en el proxy de Go el 2026-12-16.

| Nombre | Versión |
|---|---|
| Node.js | 26 LTS (local 26.15.0) |
| Express | 5.3.0 |
| firebase-admin (Node) | 14.7.0 |
| express-openapi-validator | 5.7.1 |
| express-rate-limit | 8.7.6 |
| google-auth-library | 11.4.1 |
| pino | 10.4.0 |
| Vitest / Supertest | 5.1.2 / 7.3.2 |
| Go | 1.27.5 |
| firebase.google.com/go/v4 | v4.23.0 |
| cloud.google.com/go/firestore | v1.30.0 |
| GraphQL Yoga (Fase 6) | 6.2.0 |

## Structural seed and operations
**Despliegue.** Un solo entorno (`prod`) en `gipsatest-cb903` / `us-central1`; en local se usan el emulador de Firestore y el de Auth.

| Servicio | Cloud Run | Cuenta | Escala |
|---|---|---|---|
| `task-gateway` | `--allow-unauthenticated` | `sa-gateway` | min 1 / max 3 |
| `task-service` | autenticación obligatoria | `sa-tasks` | min 1 / max 3 |

- Imágenes en Artifact Registry `task-manager`, construidas con Dockerfiles multi-etapa: Go sobre `distroless/static` y Node sobre `node:26-slim`.
- CORS del gateway restringido al dominio de Firebase Hosting.
- **Índice compuesto** en `db/firestore.indexes.json`: colección `tasks` (alcance de colección; aplica a la subcolección de cada usuario): `searchTokens CONTAINS, createdAt DESC, __name__ DESC`.
- Respaldo: la retención de versiones de Firestore está en 1 h (valor por defecto); a esta escala no hace falta más.
- **Tope de costo:** `max-instances=3` por servicio limita el gasto de Cloud Run. Firestore queda acotado por el rate limit (AD-10). Se recomienda una alerta de presupuesto en la cuenta de facturación.
- **Verificaciones antes de desplegar:** el contrato pasa `redocly lint` sin avisos; `go test ./...` y `vitest run` pasan; el emulador de Firestore valida que el índice compuesto cubre la consulta con `q`.

**Estructura de carpetas**
```
gateway/src/{app.js, middlewares/, routes/, clients/tasksClient.js, errors/}
gateway/test/
services/tasks/cmd/server/main.go
services/tasks/internal/{http/, auth/, task/ (dominio + servicio), store/ (firestore, memory)}
db/{firestore.indexes.json, firestore.rules, scripts/}
```

**Modelo de datos**
```mermaid
erDiagram
  USER ||--o{ TASK : "users/{uid}/tasks"
  TASK {
    string id
    string title
    string description
    bool completed
    timestamp createdAt
    array searchTokens
  }
```

## Contract index
| Contrato | Estado | Dueño | Ruta |
|---|---|---|---|
| API pública (gateway) | v0.3.0; falta agregar `429` y `504` (AD-7, AD-10) | VibeCoding | [openapi.yaml](../../api/openapi.yaml) |
| API interna (gateway → servicio Go) | Mismas rutas y esquemas que la pública, con autenticación por IAM y Bearer (AD-1, AD-2) | esta arquitectura | [openapi.yaml](../../api/openapi.yaml) (subconjunto `/tasks`) |
| Índices y reglas de Firestore | por crear | Fase 3 | `db/` |

## Explicitly deferred decisions
- **Esquema GraphQL** (Fase 6): cuando el REST esté desplegado. Se reutiliza `TasksClient`.
- **Revocación de tokens** (`checkRevoked`): se revisa si aparece un requisito de cierre de sesión inmediato.
- **Rate limit distribuido** (Redis o Cloud Armor): solo si `max-instances` sube de 3 o se detecta abuso.
- **CI/CD** (Cloud Build): en la Fase 5; mientras tanto, scripts en `infra/`.

## Open questions
- Iteración 4 de VibeCoding para agregar `429` y `504` a `openapi.yaml`: el prompt lo escribe el usuario.
