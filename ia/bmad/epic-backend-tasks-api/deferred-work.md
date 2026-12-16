## Deferred from: code review of story-crear-y-listar-mis-tareas-plan (2026-12-16)

- README sin la lista de patrones `// PATTERN:` (requisito de CLAUDE.md). Se lista al cerrar el back-end, cuando estén todos los patrones de gateway y Go.
- `GET /tasks?q=<palabra>` devuelve hoy la lista sin filtrar: el contrato declara `q`, el gateway lo valida y lo reenvía, y el servicio Go lo ignora (`sources/services/tasks/internal/http/handlers.go`, `list`). Decisión del usuario: se resuelve en la historia 3 (REQ-22), que debe añadir un test que compruebe que `q` filtra.

- source_plan: `ia/bmad/epic-backend-tasks-api/tickets/story-buscar-mis-tareas-por-palabra-plan.md`
  summary: En `CLAUDE.md` ("Comandos" → Scripts de datos) se dice que todos los scripts requieren el emulador y Go; con `--project` no usan el emulador y `structure.sh` necesita Firebase CLI, Node y curl, no Go.
  evidence: `scripts-db/structure.sh` sale tras `firebase deploy` con `--project`; `scripts-db/lib.sh` ejecuta `env -u FIRESTORE_EMULATOR_HOST` con `--project`. Se difiere porque la corrección edita un archivo de contexto de agentes.
