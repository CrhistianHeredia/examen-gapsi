# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Proyecto

Task manager evaluado contra una lista de requisitos con pesos (ver `docs/PLAN.md`: decisiones, arquitectura, fases y tareas). Responder al usuario en español.

Estado actual: Fase 0 (base). Aún no hay código ni comandos de build/test; **actualizar la sección "Comandos" cuando se creen**.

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

## Metodologías obligatorias (son requisitos evaluados — respetarlas)

| Parte | Metodología | Evidencia |
|---|---|---|
| Contrato OpenAPI | VibeCoding (prompts iterativos) | log de prompts en `docs/vibecoding/` |
| Back-end (gateway + servicio Go) | BMad, ≥2 agentes (skills en `.claude/skills/bmad-*`: analyst/pm → architect → po → dev) | `docs/prd.md`, `docs/architecture.md`, `docs/stories/` |
| Front-end | SDD: spec → plan → tasks → implementación | `docs/frontend/spec.md`, `plan.md`, `tasks.md` |

No implementar back-end fuera del flujo BMad ni front-end sin spec/plan/tasks previos en `docs/frontend/`.

## Patrones de diseño

Requisito: ≥2 patrones en front y ≥2 en back, señalados en el código con un comentario `// PATTERN: <Nombre> — <por qué>` justo donde se aplican, y listados en el README.
Previstos: front → Custom Hooks, Context/Provider, Container/Presentational, Service/Repository; gateway → Facade/Proxy, Chain of Responsibility (middlewares), Adapter; Go → Repository, Dependency Injection/Factory.

## Stack y entorno

- Front: React + Vite + Tailwind + FontAwesome. Gateway: Node.js. Servicio: Go. GraphQL y tests deseables (GraphQL al final).
- Herramientas locales: Node 26 (nvm), Go en `~/.local/go`, JDK 21 en `~/.local/jdk` (para el emulador de Firestore), Firebase CLI, gcloud, Docker. Go y Java se añaden al PATH vía `~/.bashrc`.
- GCP: Cloud Run, Artifact Registry, Firestore Native, Firebase Hosting/Auth, Secret Manager. Project ID: _pendiente de confirmar_.
- Nunca commitear claves de service account (ya cubierto en `.gitignore`).

## Comandos

_Pendiente: se completa al crear cada paquete (frontend, gateway, services/tasks, db)._
