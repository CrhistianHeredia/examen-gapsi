# Plan — Task Manager

## Decisiones tomadas

| Tema | Decisión |
|---|---|
| Visibilidad | Cada usuario ve solo sus tareas (`users/{uid}/tasks/{taskId}`) |
| ID de tarea | ID automático de Firestore |
| Eliminar | Requiere confirmación en la UI |
| Fecha / hora | `dd-MMM-yy` con mes en inglés (`16-Dec-26`), hora `HH:mm`, zona horaria del navegador |
| Paginado | 20 tareas por página, cursor-based (`startAfter`), orden `createdAt desc`, scroll infinito |
| Servicio de negocio | Go |
| Cloud | GCP: Cloud Run (gateway público + servicio privado), Firestore Native, Firebase Hosting, Firebase Auth (Google) |
| Front | React + Vite + Tailwind + FontAwesome |
| GraphQL | Se implementa al final (Fase 6) |
| Búsqueda | Filtro de texto sobre título y descripción, en backend: se guarda `searchTokens` (palabras en minúscula y sin acentos) y se consulta con `array-contains`, compatible con el paginado por cursor |
| Caching (front) | Caché de páginas ya cargadas por filtro en el cliente |
| GCP | Proyecto `gipsatest-cb903`, región `us-central1` |

### Supuestos por defecto (no confirmados explícitamente)
- Una tarea completada se puede volver a marcar como pendiente (toggle).
- `title` obligatorio, 1–120 caracteres; `description` opcional, máx. 1000.
- Tests unitarios se escriben en cada fase (no al final).

## Arquitectura

```
[React SPA] ── Firebase Hosting
   │ Google Sign-In (Firebase Auth) → ID token (Bearer)
   ▼
[API Gateway — Node.js]  Cloud Run público
   - Verifica ID token (firebase-admin), extrae uid/name/email
   - REST según oas/openapi.yaml (+ GraphQL en Fase 6)
   - Invoca al servicio Go con ID token de su service account
   ▼
[Tasks Service — Go]  Cloud Run privado (solo IAM)
   - Lógica de negocio, validaciones, paginación por cursor
   ▼
[Firestore]  users/{uid}/tasks/{taskId}
```

### Estructura del monorepo
```
README.md                    arquitectura, ejecución y evidencias
sources/gateway/             Node.js API Gateway (BMad)
sources/services/tasks/      servicio Go (BMad)
sources/frontend/            React (SDD)
sources/infra/               scripts de despliegue GCP
oas/openapi.yaml             contrato (VibeCoding)
scripts-db/                  reglas, índices y scripts de estructura, semilla y limpieza
ia/vibecoding/               log de prompts del contrato
ia/bmad/                     artefactos BMad del back (arquitectura, épica, historias, planes)
ia/sdd/                      spec, plan y tasks del front
ia/PLAN.md                   este plan
video/                       video de demostración
_bmad/                       configuración de BMad
```

### Patrones de diseño (marcar en código con `// PATTERN: <nombre>`)
- Front: Custom Hooks, Context/Provider (auth), Container/Presentational, Service/Repository (cliente API)
- Gateway: Facade/Proxy, Chain of Responsibility (middlewares), Adapter (cliente HTTP)
- Servicio Go: Repository, Dependency Injection/Factory

## Fases y tareas

### Fase 0 — Base
1. ✅ `git init` + estructura del monorepo
2. ✅ Instalar Go, Firebase CLI, BMad Method
3. ✅ Configurar GCP: facturación, APIs (run, artifactregistry, cloudbuild, firestore, secretmanager, iamcredentials), Firestore Native, Firebase Auth con Google, OAuth consent, Artifact Registry, service accounts
4. ✅ CLAUDE.md con convenciones

### Fase 1 — Contrato OpenAPI (VibeCoding)
5. ✅ Generar `oas/openapi.yaml` por prompts iterativos; guardar log en `ia/vibecoding/`
6. ✅ Endpoints: `GET /me`, `GET /tasks?limit=20&cursor=&q=`, `POST /tasks`, `PATCH /tasks/{id}`, `DELETE /tasks/{id}`
7. ✅ Schemas: `Task {id, title, description, completed, createdAt}`, `TaskPage {items, nextCursor}`, `Error`; `bearerAuth`
8. ✅ Lint del spec (Spectral/Redocly)

### Fase 2 — Back-end (BMad, ≥2 agentes)
9. Architect (Winston) → arquitectura en `ia/bmad/`
10. PO (Sofia) → épicas e historias en `ia/bmad/`
11. Dev (Amelia, `bmad-build`) → implementación por historia
12. QA (Quinn, `bmad-qa-generate-e2e-tests` + `bmad-code-review`) → tests de API y revisión
13. Tests unitarios (`go test`, Vitest) dentro de cada historia

### Fase 3 — Base de datos
14. `scripts-db/firestore.indexes.json` (incluye índice compuesto `searchTokens` + `createdAt desc`), `scripts-db/firestore.rules` (deny client access)
15. Scripts: recrear estructura, seed, limpieza
16. Pruebas con emulador Firestore

### Fase 4 — Front-end (SDD)
17. Spec → `ia/sdd/spec.md`
18. Plan técnico → `ia/sdd/plan.md`
19. Tasks → `ia/sdd/tasks.md`
20. Implementación: login obligatorio, header (nombre + email), lista con scroll infinito, crear, completar (tachado), eliminar con confirmación, formatos de fecha/hora, filtros de busqueda y caching
21. Tests (Vitest + Testing Library)

### Fase 5 — Despliegue
22. Dockerfiles → Artifact Registry → Cloud Run (gateway público, servicio privado)
23. Secret Manager, CORS restringido al dominio de Hosting
24. Firebase Hosting + dominio autorizado en Auth
25. Scripts reproducibles en `sources/infra/`

### Fase 6 — GraphQL y cierre
26. GraphQL en el gateway reutilizando el cliente del servicio
27. README (arquitectura, ejecución local/nube, evidencias de metodologías)
28. Tabla de patrones de diseño con ubicación en el código
