# VibeCoding: contrato OpenAPI

**Metodología:** el contrato `api/openapi.yaml` se genera de forma conversacional con IA (Claude Code). Cada iteración parte de una instrucción en lenguaje natural y del resultado de la anterior; no se escribe YAML a mano. La validación se hace con el linter (`npx @redocly/cli lint api/openapi.yaml`, configurado en `redocly.yaml`), y sus avisos alimentan el siguiente prompt.

**Contexto inicial:** los requisitos funcionales del enunciado y las decisiones de `docs/PLAN.md`: tareas por usuario, ID de Firestore, 20 por página con cursor, búsqueda por texto, fecha en la zona del navegador.

---

## Iteración 1: borrador desde los requisitos (v0.1.0)

**Prompt**
> Genera una especificación OpenAPI 3.1 para el API Gateway del task manager: un endpoint para obtener el usuario autenticado (nombre y correo para el header), y listar, crear, marcar como completada y eliminar tareas. Cada tarea tiene id, título, descripción y fecha de creación. Autenticación con Bearer JWT (Google SSO).

**Resultado**
- `GET /me`, `GET/POST /tasks`, `PATCH/DELETE /tasks/{taskId}`, esquemas `User`, `Task` y `TaskCreate`, `bearerAuth`.
- Linter: válido, con **12 avisos**: faltan `operationId` y respuestas 4XX en las 5 operaciones, falta la licencia y el servidor apunta a localhost.

**Observaciones para la siguiente vuelta:** el listado devuelve un array sin paginar, no hay búsqueda, no hay límites de longitud ni formato de error, y el PATCH acepta cualquier campo.

---

## Iteración 2: paginado, búsqueda, validación y errores (v0.2.0)

**Prompt**
> Mejora el contrato: el listado debe paginar por cursor (20 por defecto, máximo 50), ordenado por fecha de creación descendente, devolviendo `items` y `nextCursor` (null en la última página). Agrega un filtro `q` de una palabra que busque en título y descripción. Título obligatorio de 1–120 caracteres, que no sea solo espacios; descripción opcional de hasta 1000. El id y la fecha los asigna el sistema. El PATCH solo acepta `completed`, para marcar y desmarcar. Errores en formato Problem Details (RFC 9457) con detalle por campo. Si la tarea es de otro usuario, responde 404. Agrega operationId, tags y las respuestas 400/401/404/500 que correspondan, y un header Location al crear.

**Resultado**
- Parámetros reutilizables: `Limit` (1–50, por defecto 20), `Cursor` (opaco) y `Query` (`^\S+$`, máximo 50).
- `TaskPage { items, nextCursor: string|null }`, `TaskUpdate { completed }` con `additionalProperties: false`.
- `Problem` (`application/problem+json`) con `errors[{field, message}]`; respuestas compartidas `BadRequest`, `Unauthorized`, `NotFound` e `InternalError`.
- `Task` con todos los campos obligatorios y `id` y `createdAt` de solo lectura; `createdAt` va en UTC (RFC 3339) y el front lo formatea a `dd-MMM-yy` / `HH:mm`.
- Linter: válido, con **2 avisos** (licencia y servidor localhost).

**Decisiones de diseño**
- `q` acepta **una sola palabra**: Firestore solo permite un `array-contains` por consulta. Así el filtro es compatible con el paginado por cursor sin filtrar en memoria.
- Responder 404 (y no 403) a tareas ajenas evita revelar que el ID existe.

---

## Iteración 3: ejemplos y linter limpio (v0.3.0)

**Prompt**
> Los dos avisos que quedan son decisiones de proyecto: no hay licencia definida y la URL de Cloud Run no existe hasta desplegar. Desactívalos en una configuración de Redocly con su justificación. Agrega ejemplos realistas a User, Task, TaskPage y Problem para que sirvan de mocks al front.

**Resultado**
- `redocly.yaml`: extiende `recommended` y apaga `info-license` y `no-server-example.com`, con un comentario que justifica cada uno.
- Ejemplos en `User`, `Task`, `TaskPage` (con un cursor de ejemplo) y `Problem` (error de validación).
- Linter: **válido, sin avisos**.

---

## Iteración 4: límites, timeout y búsqueda estricta (v0.4.0)

**Prompt**
> Agrega al contrato las respuestas que exige la protección del gateway: `429 Too Many Requests` en todas las operaciones de `/tasks` (por IP y por usuario), con los headers `RateLimit` y `Retry-After`, y `504 Gateway Timeout` cuando el servicio interno no responde en 5 s, ambas en Problem Details. Ajusta el `pattern` de `q` para que acepte solo letras y dígitos (Unicode), sin espacios ni símbolos. Declara `400` en `DELETE /tasks/{taskId}` para un `taskId` inválido. Sube la versión a 0.4.0 y deja el linter sin avisos.

**Resultado**
- Respuestas reutilizables `TooManyRequests` (headers `RateLimit` y `Retry-After` en `components/headers`) y `GatewayTimeout`, ambas `application/problem+json` con ejemplo.
- `429` y `504` en `GET/POST /tasks`, `PATCH` y `DELETE /tasks/{taskId}`. `GET /me` declara `429` (el límite por IP cubre todas las rutas) pero no `504`, porque no llama al servicio de tareas.
- `q`: `pattern` `^[\p{L}\p{M}\p{N}]+$`. Incluye `\p{M}` para aceptar acentos escritos como marca combinada (`reunio\u0301n`), que el servicio Go normaliza igual. Comprobado en el gateway: `reunion`, `REUNIÓN`, `año2026` → 200; `pan-dulce`, `hola!`, `dos+palabras`, `a_b` → 400.
- `DELETE /tasks/{taskId}` declara `400`.
- La descripción de `info` explica los límites y el timeout. Versión `0.4.0`.
- Linter: **válido, sin avisos**.

---

## Pendiente para próximas iteraciones
- **Fase 2 (Architect, BMad):** definir el contrato *interno* gateway → servicio Go; por ejemplo, cómo se propaga el `uid` verificado. Este documento cubre solo la API pública.
- **Fase 5:** agregar a `servers` la URL real del gateway en Cloud Run.
- **Fase 6:** esquema GraphQL equivalente.
