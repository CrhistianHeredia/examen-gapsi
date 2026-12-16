# Task Manager

Gestor de tareas personal. Cada usuario entra con su cuenta de Google y gestiona solo sus propias tareas: las ve en una lista con scroll infinito, las crea, las busca, las marca como completadas (tachadas) y las elimina con confirmación.

- **Aplicación:** https://gipsatest-cb903.web.app
- **API (gateway):** https://task-gateway-6623mlq3fa-uc.a.run.app (contrato REST en [`oas/openapi.yaml`](oas/openapi.yaml) y esquema GraphQL en [`oas/schema.graphql`](oas/schema.graphql))

## Estructura de entregables

| Carpeta | Contenido |
|---|---|
| [`sources/`](sources/) | Código fuente: [`frontend/`](sources/frontend/) (React), [`gateway/`](sources/gateway/) (API Gateway Node.js), [`services/tasks/`](sources/services/tasks/) (servicio Go) e [`infra/`](sources/infra/) (despliegue en GCP) |
| [`oas/`](oas/) | Contrato [`openapi.yaml`](oas/openapi.yaml), fuente de verdad entre front, gateway y servicio, y esquema GraphQL [`schema.graphql`](oas/schema.graphql) |
| [`scripts-db/`](scripts-db/) | Reglas e índices de Firestore, sus tests y los scripts de estructura, semilla y limpieza |
| [`ia/`](ia/) | Evidencia de IA: VibeCoding, BMad, SDD y el [inventario](ia/inventario.md) de agentes, skills, MCP, herramientas y prompts |
| [`video/`](video/) | Video del proceso de desarrollo ([ver en Google Drive](https://drive.google.com/file/d/1aaGVfmF1Sj15pgUC6eIxj50RLo3EuMKy/view?usp=sharing)) |

## Arquitectura

```mermaid
flowchart LR
  U([Usuario]) --> SPA["React SPA<br/>Firebase Hosting"]
  SPA -- "Google Sign-In" --> FA["Firebase Auth"]
  SPA -- "REST + ID token (Bearer)" --> GW["API Gateway Node.js<br/>Cloud Run, público"]
  GW -- "token IAM de sa-gateway<br/>+ ID token del usuario" --> SVC["Tasks Service Go<br/>Cloud Run, privado (IAM)"]
  SVC --> FS[("Firestore<br/>users/{uid}/tasks/{taskId}")]
```

| Capa | Tecnología | Responsabilidad |
|---|---|---|
| Front-end | React 19, Vite, Tailwind 4, FontAwesome, TanStack Query, Firebase Auth | Login con Google, header con nombre y correo, lista con scroll infinito, alta en diálogo, completar, eliminar con confirmación, búsqueda y animaciones |
| API Gateway | Node.js 26, Express 5, firebase-admin, GraphQL Yoga | API pública REST y GraphQL: verifica el token de Google, valida cada petición contra el contrato, limita el uso (`429`), aplica CORS y gzip y orquesta al servicio Go con un timeout de 5 s (`504`) |
| Servicio | Go 1.27, `net/http`, Firestore SDK | Lógica de negocio y acceso a datos: vuelve a verificar el token, asigna el ID, guarda `createdAt` y pagina por cursor |
| Datos | Firestore Native | `users/{uid}/tasks/{taskId}`; las reglas niegan todo acceso directo de cliente |

Reglas clave:

- **Doble verificación:** el gateway y el servicio Go verifican el ID token de Firebase por separado. El servicio Go solo acepta llamadas del gateway gracias a IAM (`roles/run.invoker` sobre ese servicio para `sa-gateway`).
- **Aislamiento por usuario:** el `uid` sale siempre del token verificado, nunca del body ni de la query.
- **Paginado:** 20 tareas por página, por cursor opaco y ordenadas por `createdAt` descendente. El front pide la siguiente página al llegar al final de la lista.
- **Errores:** formato Problem Details (RFC 9457) en todas las capas.
- **Fechas:** `dd-MMM-yy` con el mes en inglés (`16-Dec-26`) y hora `HH:mm`, en la zona horaria del navegador.

### API

| Método | Ruta | Descripción |
|---|---|---|
| `GET` | `/me` | Nombre y correo del usuario, tomados del token |
| `GET` | `/tasks?limit=&cursor=&q=` | Página de tareas (20 por defecto), con búsqueda opcional por palabra |
| `POST` | `/tasks` | Crea una tarea (`title` obligatorio, `description` opcional) |
| `PATCH` | `/tasks/{taskId}` | Marca o desmarca la tarea como completada |
| `DELETE` | `/tasks/{taskId}` | Elimina la tarea |
| `POST` | `/graphql` | API GraphQL ([`oas/schema.graphql`](oas/schema.graphql)) |

### GraphQL

`POST /graphql` ofrece lo mismo que la API REST sobre el esquema de [`oas/schema.graphql`](oas/schema.graphql): la query `me` (claims del token, sin llamar al servicio Go), la query `tasks(limit, cursor, q)` y las mutations `createTask(input)`, `updateTask(id, completed)` y `deleteTask(id)`. El front-end sigue usando REST.

```bash
curl -s -X POST http://localhost:8080/graphql \
  -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"query":"{ me { name email } tasks(limit: 5) { items { id title completed } nextCursor } }"}'
```

- Pide el mismo `Authorization: Bearer` que REST: sin token o con un token inválido responde `401` en Problem Details, antes de llegar a GraphQL.
- Comparte los límites por usuario con REST: una operación con `tasks` cuenta como lectura (como `GET /tasks`), una mutation como escritura y una que solo pide `me` no cuenta. Al superarlos responde `429` en Problem Details.
- Para que cada operación equivalga a una petición REST, admite como máximo 1 campo de mutation y 1 campo `tasks` por operación (aunque usen alias o fragmentos); si trae más, responde `400` en Problem Details sin llamar al servicio ni gastar el límite. `me` junto a un `tasks` sigue permitido.
- Los demás errores van en `errors[]` con `extensions.status` (por ejemplo `400` en errores de sintaxis o validación, `404`, `500` o `504`) y, en validaciones, `extensions.errors` por campo. Los `5xx` no exponen el detalle interno.
- GraphiQL: en local, abre http://localhost:8080/graphql en el navegador y pega `{"Authorization": "Bearer <token>"}` en la pestaña *Headers*. En Cloud Run está desactivado.

## Patrones de diseño

Cada patrón está marcado en el código con un comentario `// PATTERN: <Nombre> — <por qué>`. Para listarlos todos: `grep -rn "// PATTERN:" sources --include=*.js --include=*.jsx --include=*.go`.

| Capa | Patrón | Dónde | Para qué |
|---|---|---|---|
| Front-end | Custom Hooks | [`tasks/useTasks.js`](sources/frontend/src/tasks/useTasks.js), [`tasks/useTaskMutations.js`](sources/frontend/src/tasks/useTaskMutations.js) | La UI no conoce TanStack Query, el cursor ni la caché; el toggle optimista y su reversión viven en el hook |
| Front-end | Context/Provider | [`auth/AuthProvider.jsx`](sources/frontend/src/auth/AuthProvider.jsx), [`services/ServicesProvider.jsx`](sources/frontend/src/services/ServicesProvider.jsx) | Un solo dueño de la sesión y del token; inyección del repositorio (los tests ponen uno falso) |
| Front-end | Container/Presentational | [`containers/TasksPage.jsx`](sources/frontend/src/containers/TasksPage.jsx) | El contenedor tiene datos y estado; los componentes de `components/` solo reciben props |
| Front-end | Service/Repository | [`api/tasksRepository.js`](sources/frontend/src/api/tasksRepository.js) | Única puerta al gateway; los componentes no conocen URLs ni `fetch` |
| Gateway | Chain of Responsibility | [`app.js`](sources/gateway/src/app.js) | Cada middleware atiende su parte (log, CORS, límites, auth, validación) y pasa al siguiente |
| Gateway | Facade/Proxy | [`routes/tasks.js`](sources/gateway/src/routes/tasks.js) | Las rutas públicas no tienen lógica de negocio: delegan en el servicio Go |
| Gateway | Adapter | [`clients/tasksClient.js`](sources/gateway/src/clients/tasksClient.js) | Traduce llamadas JS al HTTP del servicio Go, con token IAM y timeout |
| Gateway (GraphQL) | Facade/Proxy | [`graphql/resolvers.js`](sources/gateway/src/graphql/resolvers.js) | Los resolvers no tienen lógica de negocio: delegan en el mismo `TasksClient` que REST con el token del usuario |
| Gateway (GraphQL) | Adapter | [`graphql/errors.js`](sources/gateway/src/graphql/errors.js) | Traduce los Problem Details del servicio Go a errores GraphQL con `extensions.status` y `extensions.errors` |
| Servicio Go | Repository | [`task/task.go`](sources/services/tasks/internal/task/task.go), [`store/firestore.go`](sources/services/tasks/internal/store/firestore.go), [`store/memory.go`](sources/services/tasks/internal/store/memory.go) | El dominio depende de una interfaz; hay una implementación en Firestore y otra en memoria para los tests |
| Servicio Go | Dependency Injection | [`cmd/server/main.go`](sources/services/tasks/cmd/server/main.go), [`task/service.go`](sources/services/tasks/internal/task/service.go) | `main` es la raíz de composición; el servicio recibe el repositorio por constructor |
| Servicio Go | Factory | [`http/handlers.go`](sources/services/tasks/internal/http/handlers.go) | `New` arma el árbol de handlers (rutas, auth y log) a partir de sus dependencias |

## Metodologías con IA

| Parte | Metodología | Evidencia |
|---|---|---|
| Contrato OpenAPI | VibeCoding: prompts iterativos con el linter de Redocly como juez | [`ia/vibecoding/openapi-log.md`](ia/vibecoding/openapi-log.md) |
| Back-end (gateway y servicio Go) | BMad: Winston (arquitectura) → Sofia (épica e historias) → Amelia (`bmad-build`) → QA (`bmad-code-review`) | [`ia/bmad/`](ia/bmad/) |
| Front-end | SDD: spec → plan → tasks → implementación con subagentes | [`ia/sdd/`](ia/sdd/) |

## Ejecución local

### Requisitos

Node 26, Go 1.27, JDK 21 (para el emulador de Firestore), Firebase CLI y git. En local todo corre contra los emuladores de Firebase con el proyecto `demo-task-manager`, sin tocar GCP.

### 1. Bajar el código

```bash
git clone https://github.com/CrhistianHeredia/examen-gapsi.git
cd examen-gapsi
```

### 2. Emuladores de Firestore y Auth

```bash
firebase emulators:start --only firestore,auth --project demo-task-manager
```

Firestore escucha en el puerto 8085 y Auth en el 9099.

### 3. Servicio Go (puerto 8081)

```bash
cd sources/services/tasks
GOOGLE_CLOUD_PROJECT=demo-task-manager \
FIRESTORE_EMULATOR_HOST=127.0.0.1:8085 \
FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099 \
go run ./cmd/server
```

### 4. API Gateway (puerto 8080)

```bash
cd sources/gateway
npm install
GOOGLE_CLOUD_PROJECT=demo-task-manager \
FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099 \
npm start
```

Por defecto llama al servicio en `http://localhost:8081` y acepta CORS desde `http://localhost:5173`. Fuera de Cloud Run sirve GraphiQL en http://localhost:8080/graphql.

### 5. Front-end (puerto 5173)

```bash
cd sources/frontend
npm install
cp .env.example .env.local     # ya apunta al gateway local y al emulador de Auth
npm run dev
```

Abre http://localhost:5173 y entra con Google. El emulador de Auth muestra una cuenta de prueba en lugar del login real.

### 6. Estructura y datos de ejemplo

Con los emuladores corriendo:

```bash
scripts-db/structure.sh          # carga las reglas de Firestore en el emulador
scripts-db/seed.sh <uid>         # crea 25 tareas de ejemplo para ese usuario
scripts-db/cleanup.sh <uid>      # borra todas las tareas de ese usuario
```

El `<uid>` es el del usuario con el que entraste (campo `localId`). Para listar las cuentas del emulador:

```bash
curl -s -H "Authorization: Bearer owner" \
  "http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/projects/demo-task-manager/accounts:batchGet"
```

## Pruebas

```bash
npx @redocly/cli lint oas/openapi.yaml                       # contrato
cd sources/frontend && npx vitest run                        # front-end
cd sources/gateway && npx vitest run                         # gateway
cd sources/services/tasks && go vet ./... && go test ./...   # servicio Go (unitarios)
cd scripts-db && npm install && npm test                     # reglas de Firestore
```

Para incluir la integración de Go con Firestore:

```bash
firebase emulators:exec --only firestore --project demo-task-manager \
  "cd sources/services/tasks && go test ./..."
```

El CI ([`.github/workflows/ci.yml`](.github/workflows/ci.yml)) corre todo lo anterior en cada push y PR.

## Despliegue en GCP

Proyecto `gipsatest-cb903`, región `us-central1`. Requiere `gcloud`, Docker y `firebase login`. Detalle en [`sources/infra/README.md`](sources/infra/README.md).

### Base de datos y back-end (Cloud Run)

```bash
scripts-db/structure.sh --project gipsatest-cb903   # reglas e índice compuesto de Firestore
sources/infra/deploy.sh --dry-run                   # revisar sin cambiar nada
sources/infra/deploy.sh                             # imágenes en Artifact Registry + Cloud Run
sources/infra/verify.sh                             # 401 (REST y GraphQL), CORS, gzip e IAM del servicio privado
```

### Front-end (Firebase Hosting)

1. Crea `sources/frontend/.env.production.local` siguiendo los comentarios de [`.env.example`](sources/frontend/.env.example). Necesita la URL del gateway, los valores de `firebase apps:sdkconfig WEB --project gipsatest-cb903` y `VITE_AUTH_EMULATOR_HOST=` vacío.
2. Compila y despliega:

```bash
cd sources/frontend && npm run build && cd ../..
firebase deploy --only hosting --project gipsatest-cb903
```

El dominio de Hosting debe estar en `CORS_ORIGIN` del gateway (`deploy.sh` lo incluye por defecto).
