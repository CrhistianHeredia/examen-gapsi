# Evidencia de IA

Cómo se usó la IA en cada parte del proyecto, con una metodología distinta por parte.

| Carpeta | Metodología | Qué contiene |
|---|---|---|
| [`vibecoding/`](vibecoding/) | VibeCoding | [`openapi-log.md`](vibecoding/openapi-log.md): cada iteración del contrato `oas/openapi.yaml` (prompt, resultado y linter) |
| [`bmad/`](bmad/) | BMad | Salida de BMad para el back-end: la arquitectura ([`arch-spine-task-manager/`](bmad/arch-spine-task-manager/)) y la épica con sus historias, planes de implementación y registros de revisión ([`epic-backend-tasks-api/`](bmad/epic-backend-tasks-api/)) |
| [`sdd/`](sdd/) | SDD | `spec.md`, `plan.md` y `tasks.md` del front-end |
| [`PLAN.md`](PLAN.md) | — | Plan general: decisiones, arquitectura, fases y tareas |
| [`inventario.md`](inventario.md) | — | Agentes, skills, MCP, herramientas y prompts usados durante el examen |

La configuración de BMad está en `_bmad/` (en la raíz), con la salida apuntando a `ia/bmad/`.

**Nota sobre rutas:** los planes e historias de BMad escritos antes de reorganizar el repo en carpetas de entregables citan las rutas de entonces. Su equivalencia actual:

| Ruta antigua | Ruta actual |
|---|---|
| `gateway/` | `sources/gateway/` |
| `services/tasks/` | `sources/services/tasks/` |
| `infra/` | `sources/infra/` |
| `api/openapi.yaml` | `oas/openapi.yaml` |
| `db/`, `db/scripts/` | `scripts-db/` |
| `docs/vibecoding/`, `docs/PLAN.md`, `docs/frontend/` | `ia/vibecoding/`, `ia/PLAN.md`, `ia/sdd/` |
| `_bmad-output/` | `ia/bmad/` |
