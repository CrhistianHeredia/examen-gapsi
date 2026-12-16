## Deferred from: code review of story-crear-y-listar-mis-tareas-plan (2026-12-16)

- README sin la lista de patrones `// PATTERN:` (requisito de CLAUDE.md). Se lista al cerrar el back-end, cuando estén todos los patrones de gateway y Go.
- `GET /tasks?q=<palabra>` devuelve hoy la lista sin filtrar: el contrato declara `q`, el gateway lo valida y lo reenvía, y el servicio Go lo ignora (`services/tasks/internal/http/handlers.go`, `list`). Decisión del usuario: se resuelve en la historia 3 (REQ-22), que debe añadir un test que compruebe que `q` filtra.
