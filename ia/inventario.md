# Inventario de IA usada en el examen

Agentes, skills, MCP, herramientas y prompts que se usaron para construir el proyecto. Los datos salen de los registros de las sesiones de Claude Code y del historial de git.

## Asistente base

| Herramienta | Uso |
|---|---|
| Claude Code (CLI) con el modelo Claude Opus 5.5 | Asistente principal en todas las sesiones |
| Subagentes de Claude Code (modelos Sonnet 5.5, Haiku 5.5 y Opus 5.5) | Implementación y revisión en paralelo, cada uno con su propio contexto |

## Sesiones de trabajo

Se trabajó en sesiones de Claude Code separadas, una por rol, para que cada agente tuviera un contexto limpio.

| Sesión | Rol | Qué hizo |
|---|---|---|
| `archithect` | BMad Agent, Winston (arquitecto) y Sofia (PO) | Plan, contrato OpenAPI (VibeCoding), arquitectura y épica con 4 historias |
| Dev | Amelia (`bmad-build`) | Implementó las historias 1 a 4 del back-end, con push y PR por historia |
| `QA tester` | Revisión de código BMad (`bmad-code-review`) | Revisó la historia 1 con 4 revisores en paralelo, aplicó 12 correcciones y añadió el CI de GitHub Actions |
| Front-end | SDD con skills de Superpowers | Escribió spec, plan y tasks en `ia/sdd/` y los implementó con subagentes (Tasks 1–17) |

## Agentes

### Back-end: BMad Method 7.2.1

La salida de cada agente está en [`bmad/`](bmad/).

| Agente | Skill | Qué produjo |
|---|---|---|
| BMad Agent | `bmad` | Instalación y configuración de BMad (`_bmad/config.toml`, salida en `ia/bmad/`) |
| Winston, arquitecto | `bmad-agent-architect` + `bmad-facilitate` | [`arch-spine-task-manager.md`](bmad/arch-spine-task-manager/arch-spine-task-manager.md): decisiones AD-1…AD-11, patrones, seguridad con doble verificación del token, límites de uso y latencia |
| Sofia, Product Owner | `bmad-agent-po` | [`epic-backend-tasks-api.md`](bmad/epic-backend-tasks-api/epic-backend-tasks-api.md) con REQ-01…REQ-39 y 4 historias en [`tickets/`](bmad/epic-backend-tasks-api/tickets/) |
| Amelia, desarrolladora | `bmad-build` | Un plan por historia (`*-plan.md`) con implementación, triaje de la revisión y verificación; código en `sources/gateway/` y `sources/services/tasks/` |
| QA tester | `bmad-code-review` | Revisión por capas con los subagentes Blind Hunter, Edge Case Hunter, Verification Gap e Intent Alignment |

`bmad-build` también lanzó, en cada historia, un subagente para implementar el plan y otro para revisarlo.

### Front-end: SDD

| Agente o skill | Qué produjo |
|---|---|
| `superpowers:brainstorming` | Diseño del front y decisiones previas a la spec |
| `superpowers:writing-plans` | [`sdd/plan.md`](sdd/plan.md) y [`sdd/tasks.md`](sdd/tasks.md) a partir de [`sdd/spec.md`](sdd/spec.md) |
| `superpowers:subagent-driven-development` | Un subagente implementador y otro revisor por task, más una revisión final de toda la rama |
| `superpowers:finishing-a-development-branch` | Cierre de la rama `feat/frontend` y PR contra `master` |

Los cambios de alcance (integración con el back-end desplegado, UI/UX, búsqueda en el navegador, animaciones y diseño fijo) entraron como enmiendas a la spec antes de tocar código.

### Contrato OpenAPI: VibeCoding

El contrato se generó con prompts iterativos y el linter de Redocly como juez. Las 4 iteraciones (v0.1.0 → v0.4.0) están en [`vibecoding/openapi-log.md`](vibecoding/openapi-log.md), con prompt, resultado y salida del linter.

## Skills

Instaladas en `.claude/skills/` desde `bmad-code-org/BMAD-METHOD`, con versión fijada en `skills-lock.json` (26 skills). Las de Superpowers vienen de un plugin de Claude Code.

| Skill | Origen | Usada para |
|---|---|---|
| `bmad` | BMad | Instalación y configuración |
| `bmad-agent-architect` | BMad | Winston |
| `bmad-facilitate` | BMad | Motor que redacta la arquitectura con Winston |
| `bmad-agent-po` | BMad | Sofia |
| `bmad-build` | BMad | Amelia, historias 1–4 |
| `bmad-code-review` | BMad | QA de la historia 1 |
| `superpowers:brainstorming` | Superpowers | Diseño del front |
| `superpowers:writing-plans` | Superpowers | Plan y tasks del front |
| `superpowers:subagent-driven-development` | Superpowers | Implementación del front |
| `superpowers:finishing-a-development-branch` | Superpowers | Cierre de la rama del front |

## MCP

| Servidor MCP | Uso |
|---|---|
| Context7 (`resolve-library-id`, `query-docs`) | Consultar la documentación vigente de las librerías del front antes de usarlas |

## Herramientas de línea de comandos

| Herramienta | Uso |
|---|---|
| `git` y `gh` (GitHub CLI) | Commits por fase o historia, ramas `feat/backend` y `feat/frontend`, PRs |
| `npx bmad-method` y `uv` | Instalar BMad y ejecutar sus scripts |
| `@redocly/cli` | Lint del contrato en cada iteración de VibeCoding |
| Node 26, npm, Vite y Vitest | Gateway y front-end, con sus tests |
| Go 1.27 | Servicio de tareas y `dbtool` (semilla y limpieza) |
| Firebase CLI y JDK 21 | Emuladores de Firestore y Auth, reglas, índices y Firebase Hosting |
| `gcloud` | Proyecto `gipsatest-cb903`: APIs, service accounts, IAM y Cloud Run |
| Docker | Imágenes del gateway y del servicio Go para Artifact Registry |
| GitHub Actions | CI: contrato, gateway, servicio Go con emulador, reglas y front |

## Prompts del usuario

Prompts que guiaron a los agentes, en orden y tal como se escribieron (sin las confirmaciones cortas). Los prompts del contrato están en [`vibecoding/openapi-log.md`](vibecoding/openapi-log.md).

### Plan, arquitectura y épica (sesión `archithect`)

1. "Vamos a crear una aplicacion tipo task-manager vamos a desglozar los requisitos en tareas […] primero creamos un plan sin codificacion y evalua los requisitos del sistema que nos hacen falta para construir el sistema"
2. "para el punto 1 cada usuario solo ve las suyas, usaremos id de firestore, vamos a confirmar anstes de eliminar una tarea, para el punto 3 en ingles y zona horario por navegar, para el paginado usararemos 20 y usaremos Go y al final implementamos GraphQL"
3. "ya inicialice git y configure el gitgnore crea la estrucura de las carpetas del monorepo"
4. "si usaremos el proyecto gpsatest y escrie el claude.md para manejar el contexto del proyecto"
5. "si filtros de texto y titulo usamos us-central"
6. "empezamos con la fase 1"
7. "vamos a configurar bmad setup definiamos 3 agentes Architect, Dev y QA tester"
8. "si agregamos PO Sofia e unstalamos uv"
9. "mantenemos _bmad-output y arrancamos con Winston"
10. "si agrega ratelimit y latencia para mejorar el rendimiento"
11. "y camos con la opcion de doble verificacion para garantizar la seguridad de la aplicacion"
12. "márcalo como final y seguimos con Sofia"
13. "ok apruebo las tareas"
14. "acepta tus propuestas, usa 400 y /me no cuenta"
15. "haz commits separados por fase en master"
16. "comprobar las tareas que nos piden en el requerimiento […] respecto al desarrollo realizado en este repositorio"
17. "generemos un listado en ia"

### Back-end (sesión Dev, Amelia)

1. "bmad-build historia 1 "Crear y listar mis tareas" de la épica epic-backend-tasks-api"
2. "vamos a hacer push y abrimos pr"
3. "haz push y continuamos con la historia 3"
4. "haz push y corrige la nota de CLAUDE.md"
5. "continuamos con el siguiente step 4"
6. "si aplica al contrato el prompt"
7. "sí, despliega"
8. "Si dame el rol roles/iam.serviceAccountTokenCreator solo sobre sa-gateway, vuelve a correr infra/verify.sh y si pasan las 7 haz push"
9. "vamos a comprobar la estructura de las carpetas para ls entregables sources/, oas/, scripts-db/, ia/, video/. readme"

### QA (sesión `QA tester`)

1. "terminamos la tarea 1 bmad-code-review"
2. "si correlo por subagentes"
3. "añadir CI con Github Actions"
4. "aplica todas las correcciones"

### Front-end (sesión SDD)

1. "con base al desarrollo cuantas tareas nos faltan para completar"
2. "ya tenemos el plan para el front end podemos trabajar en el en lo que terminamos el backend"
3. "si vamos a esribir el spec del frontned"
4. "si podemos dejar el front preparado para minimos ajustes que ya conocemos del backend"
5. "si comitealo y escribe el taskmd"
6. "implementalo con subagentes"
7. "vamos a realizar los ajustes del back end ya esta en cloud run"
8. "si crea la web app, ya activo Google"
9. "mejoraremos el ui/ux de la aplicacion podemos meter el formulario de titulo y descripcion en un dialog mantener en una linea budqueda y el boton de agregar Tarea y subit el listado de tarjetas, usar un componente tipo dropdow para mostar agrupados el boton de cerrar sesion y el usuario"
10. "tambien agrega en firebase.json el header cross-origin-opener-policy:same-origin-allow-popus para todas las rutas de hosting y lo mismo para server.headers de vite.config.ts"
11. "el inout de busqueda no esta dando resultados"
12. "inserta 25 tareas para pobar el scroll y la busqueda se implementa a nivel del front end"
13. "vamos a mantener fija la seccion de navbar, formualrio de busqueda con el boton de agregar y solo que se desplace el listado de tareas"
14. "haz push y crea el pr contra master"
