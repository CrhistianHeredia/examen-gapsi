---
title: 'Buscar mis tareas por palabra'
type: feature
ticket: '3'
created: '2026-12-16'
status: built
baseline_revision: 'f32b478b68a4282435328f5bf090ec47d451b408'
route: full
route_source: auto
risk: medium
review: quick
review_source: pinned
lenses_ran: [quick]
review_loop_iteration: 0
context: [_bmad-output/arch-spine-task-manager/arch-spine-task-manager.md, api/openapi.yaml]
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Traces:** REQ-14, REQ-15, REQ-21, REQ-22, REQ-23, REQ-24, REQ-38, REQ-39, INV-1, INV-4, INV-5

**Problem:** `GET /tasks?q=` devuelve hoy todas las tareas porque el servicio Go ignora `q`, las tareas no guardan `searchTokens`, y no hay índice compuesto ni scripts de `db/` para recrear la estructura, sembrar y limpiar.

**Approach:** El servicio Go calcula `searchTokens` al crear (AD-6) y filtra con `array-contains` sobre la palabra normalizada, con el mismo orden y cursor que sin `q`. `db/` gana `firestore.indexes.json` y scripts de estructura, semilla y limpieza; la semilla y la limpieza reutilizan el dominio Go para que los tokens sean idénticos.

## Boundaries & Constraints

**Always:** INV-1 (la búsqueda solo consulta `users/{uid}/tasks` del uid verificado), INV-4 (con `q`: mismo cursor opaco, orden `createdAt desc, __name__ desc`, `limit+1`), INV-5 (palabra completa, sin distinguir mayúsculas ni acentos; no subcadena). Sin `q`, `GET /tasks` responde igual que en la historia 1. Errores en Problem Details con `errors[{field:"q"}]`. `searchTokens` nunca aparece en las respuestas de la API. Los scripts usan por defecto el emulador con el proyecto `demo-task-manager`; tocar el proyecto real exige pasar `--project` explícito.

**Never:** No cambiar `api/openapi.yaml` (el `pattern` de `q` lo ajusta la iteración 4 de VibeCoding). No ejecutar los scripts contra `gipsatest-cb903` en esta historia. Rate limit, 504, IAM y despliegue → historia 4 (`Uso protegido y desplegado`). Sin búsqueda por subcadena ni varias palabras. Sin reescritura de tareas antiguas sin tokens (no hay datos reales).

## I/O & Edge-Case Matrix

| ID | Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----|----------|--------------|---------------------------|----------------|
| REQ-21 | Tokens al crear | `{title:"Reunión con Equipo", description:"revisar la demo de la reunión"}` | `searchTokens` = `[reunion, con, equipo, revisar, la, demo, de]`, sin repetidos | — |
| REQ-22, INV-5 | Buscar | "Reunión con equipo" y "Comprar pan"; `?q=REUNION` y `?q=REUNIÓN` | solo "Reunión con equipo", en ambos casos | — |
| INV-5 | Subcadena | `?q=reun` | `items: []` | — |
| REQ-22, INV-1 | Otro usuario | otro uid tiene "Reunión semanal" | no aparece en los resultados del primero | — |
| REQ-23, INV-4 | Paginar con `q` | 25 tareas con "demo" + otras sin ella; `?q=demo` y `?q=demo&cursor=<next>` | 20 + 5, `nextCursor:null` al final, sin repetidas ni tareas sin "demo" | — |
| REQ-24 | `q` inválido en el gateway | `q=dos palabras` / `q` de 51 caracteres | `400` | validador OpenAPI |
| REQ-38 | `q` con símbolos | `q=pan-dulce` / `q=hola!` directo al Go | `400` con `errors[{field:"q"}]` | Problem Details |
| — | Regresión | sin `q` | mismas tareas y cursor que en la historia 1 | — |
| REQ-14 | Estructura | emulador vacío; script de estructura | reglas cargadas en el emulador; índices y reglas desplegables al proyecto con `--project` | sale con error si falla |
| REQ-15 | Semilla | script de semilla con un uid | tareas de ejemplo de ese uid con `searchTokens`; aparecen en `GET /tasks` y con `?q=` de una de sus palabras | uid vacío → error |
| REQ-39 | Limpieza | script de limpieza con el uid sembrado | `GET /tasks` de ese uid → `items: []`; otros uid sin cambios | uid vacío → error |

</frozen-after-approval>

## Code Map

- `services/tasks/internal/task/task.go` -- `Task` (añadir `SearchTokens []string` con `json:"-"`); `TaskRepository.List(ctx, uid, limit, after)` gana el parámetro de palabra. `invalid(field,msg)` ya construye el 400 con `errors[]`.
- `services/tasks/internal/task/service.go` -- `Create` (asignar tokens), `ListInput` (añadir `Query string`), `List` (validar y normalizar `q`). Reutilizar `validDocID`/`DecodeCursor` sin cambios.
- `services/tasks/internal/store/firestore.go` -- `taskDoc` (añadir `searchTokens`), `List` (añadir `Where("searchTokens","array-contains",word)` antes de los `OrderBy`). `toTask`, `Update` y `Delete` no cambian.
- `services/tasks/internal/store/memory.go` -- `List` filtra por token con el mismo orden.
- `services/tasks/internal/http/handlers.go:44` `list` -- pasar `q.Get("q")` a `ListInput.Query`.
- Tests existentes a extender: `task/service_test.go`, `http/handlers_test.go`, `store/firestore_test.go` (`newEmulatorService` da un uid único por prueba).
- `gateway/` -- no cambia código: el contrato ya valida `q` (`maxLength 50`, `pattern ^\S+$`) y `tasksClient` reenvía `req.originalUrl`. Solo tests en `gateway/test/tasks.test.js`.
- `firebase.json` -- añadir `"indexes": "db/firestore.indexes.json"` en `firestore`.
- `db/scripts/.gitkeep` -- carpeta vacía donde van los scripts; `db/package.json` ya tiene `firebase`/vitest (no añadir firebase-admin).
- `golang.org/x/text v0.45.0` ya está en `go.mod` como indirecta y en la caché de módulos: pasa a directa.
- `CLAUDE.md` -- "Comandos" (scripts de `db/`) y "Estado actual".

## Tasks & Acceptance

**Execution:**
- [x] `services/tasks/internal/task/search.go` (+ `search_test.go`) -- `Tokens(title, description) []string` y `NormalizeQuery(q) (string, error)` según AD-6; tests de la fila REQ-21, mayúsculas, acentos, ñ, dígitos, vacío, repetidos y símbolos -- una sola normalización compartida por escritura y consulta.
- [x] `services/tasks/internal/task/{task.go,service.go}` -- `SearchTokens` en `Task`; `Create` los asigna; `ListInput.Query`; `List` valida `q` (≤50 runas, solo letras y dígitos → si no, 400 `q`) y pasa la palabra normalizada al repositorio -- REQ-21/22/38.
- [x] `services/tasks/internal/store/{memory.go,firestore.go}` -- guardar y filtrar por `searchTokens` con el mismo orden, cursor y `limit+1` -- REQ-22/23.
- [x] `services/tasks/internal/http/handlers.go` -- reenviar `q` al servicio -- cierra el defer de la historia 1.
- [x] Tests Go: `handlers_test.go` (con `q` filtra — falla si `q` se ignora otra vez; `pan-dulce`/`hola!` → 400 `q`; la respuesta no incluye `searchTokens`), `service_test.go`, `firestore_test.go` (filas REQ-22, INV-5 subcadena, INV-1, REQ-23 en el emulador).
- [x] `db/firestore.indexes.json` + `firebase.json` -- índice `tasks` (COLLECTION): `searchTokens CONTAINS, createdAt DESC, __name__ DESC` -- AD-6.
- [x] `services/tasks/cmd/dbtool/main.go` + `services/tasks/internal/dbtool/{dbtool.go,dbtool_test.go}` -- `seed -uid` (≈25 tareas en español con acentos, creadas con `task.Service` para generar tokens y `createdAt` distintos) y `cleanup -uid` (borra todos los documentos de `users/{uid}/tasks` en lotes); test con emulador: sembrar dos uid, limpiar uno, el otro intacto -- REQ-15/39.
- [x] `db/scripts/{structure.sh,seed.sh,cleanup.sh}` -- `structure.sh` sin `--project`: carga `db/firestore.rules` en el emulador (`PUT /emulator/v1/projects/demo-task-manager:securityRules`) y avisa que el emulador no usa índices; con `--project <id>`: `firebase deploy --only firestore:rules,firestore:indexes`. `seed.sh`/`cleanup.sh <uid> [--project <id>]` ejecutan `dbtool`; sin `--project` fijan `FIRESTORE_EMULATOR_HOST=127.0.0.1:8085` y `demo-task-manager` -- REQ-14/15/39.
- [x] `gateway/test/tasks.test.js` -- `q` con espacio y de 51 caracteres → 400 sin llamar a `TasksClient`; `q=reunion` se reenvía tal cual -- REQ-24.
- [x] `CLAUDE.md` -- comandos de los scripts y estado.

**Acceptance Criteria:**
- REQ-21: WHEN se lee en el emulador una tarea creada por la API, the document shall tener `searchTokens` normalizados.
- REQ-14, REQ-15: WHEN con emuladores vacíos se ejecutan `structure.sh` y `seed.sh <uid>`, the system shall listar las tareas semilla en `GET /tasks` y en `GET /tasks?q=<palabra semilla>` vía gateway.
- INV-5: WHEN se busca `?q=reunion` y `?q=REUNIÓN` con los datos semilla, the gateway shall devolver las mismas tareas, y una palabra inexistente shall devolver `items: []`.
- REQ-39: WHEN se ejecuta `cleanup.sh <uid>`, the system shall devolver `items: []` para ese uid y dejar intactas las tareas de otro uid.

## Implementation Notes

- Verificación manual (REQ-14/15/39, INV-5): con emuladores Firestore + Auth, servicio Go y gateway, `structure.sh` cargó reglas, `seed.sh` sembró dos uid, `?q=reunion` y `?q=REUNIÓN` dieron las mismas 4 tareas, `reun` y palabra inexistente → `items: []`, `pan-dulce` → 400 `q` del Go, `q` con espacio → 400 del gateway, `searchTokens` no aparece en respuestas, `cleanup.sh` dejó al primero en `items: []` y al segundo con sus 25. Repetido en revisión: `structure.sh`, `seed.sh audit-u1` (25), `cleanup.sh audit-u1` (25), `cleanup.sh ''` → exit 2.

- `fold` aplica `strings.ToLower` antes de NFD (no después) para que mayúsculas con marca combinada (p. ej. `İ`) también pierdan la marca; el resultado para español es idéntico al de Design Notes.
- `Task` deja de ser comparable con `==` (tiene `[]string`): `service_test.go` compara con `reflect.DeepEqual`.
- `toTask` copia `searchTokens` a `Task.SearchTokens` para que Firestore y Memory devuelvan lo mismo; sigue sin salir en la API (`json:"-"`).
- `db/scripts/lib.sh` concentra el parseo de argumentos de `seed.sh`/`cleanup.sh`. `cmd/dbtool` exige `-project` explícito si no hay `FIRESTORE_EMULATOR_HOST` (segunda barrera además de los `.sh`). Se quitó `db/scripts/.gitkeep`.
- Semilla: `dbtool.StrictClock` garantiza `createdAt` distintos por tarea.

## Plan Change Log

## Review Triage Log

Iteración 0 — lente `quick`. Veredictos: 0 high, 1 medium, 3 low, 1 false.

| # | Ubicación | Hallazgo | Veredicto | Evidencia | Ruta |
|---|-----------|----------|-----------|-----------|------|
| 1 | `CLAUDE.md` (Scripts de datos) | Dice que todos los scripts requieren el emulador y Go; `--project` no usa el emulador y `structure.sh` usa Firebase CLI/Node/curl, no Go | medium | Real: `structure.sh --project` sale antes de la rama del emulador; `lib.sh` hace `env -u FIRESTORE_EMULATOR_HOST`. La sección "Comandos" queda con prerrequisitos erróneos | defer (edita un archivo de contexto de agentes) |
| 2 | `services/tasks/internal/store/firestore.go` `toTask` | Firestore devuelve `SearchTokens` nil y Memory lleno: dos implementaciones de `TaskRepository` discrepan | low | Real: `toTask` no copia `d.SearchTokens`; los `reflect.DeepEqual` de `service_test.go` fallarían contra Firestore. Corrección directa de una línea | patch |
| 3 | Criterios de aceptación REQ-14/15/39, INV-5 | Sin evidencia de punta a punta de scripts + gateway | low | Los criterios son comprobaciones manuales del plan; el implementador las ejecutó (emuladores + ambos servicios + curl) y la orquestación repitió `structure.sh`/`seed.sh`/`cleanup.sh` en el emulador (25 sembradas, 25 borradas, uid vacío → exit 2). Evidencia registrada en Implementation Notes | rechazado (low; la evidencia existe) |
| 4 | `db/scripts/structure.sh` `curl -o /dev/stderr` | Donde `/dev/stderr` no se puede abrir, el error dice "no se pudo conectar" | low | Posible solo con stderr cerrado o entornos raros; el script lo usa un operador en local. Arreglarlo añade manejo de archivo temporal | rechazado (low, improbable, fix no directo) |
| 5 | `gateway/test/tasks.test.js` | `q=dos+palabras` (`+` como espacio) sin cubrir | false | Comprobado: `GET /tasks?q=dos+palabras` → `400` y 0 llamadas a `TasksClient` | rechazado |

## Design Notes

- Normalización (AD-6): NFD de `golang.org/x/text/unicode/norm`, quitar marcas `unicode.Mn`, `strings.ToLower`, separar con `strings.FieldsFunc(!IsLetter && !IsDigit)`, deduplicar conservando el orden. `ñ` queda `n` en ambos lados, así que es coherente.
  ```go
  Tokens("Reunión con Equipo", "revisar la demo de la reunión")
  // [reunion con equipo revisar la demo de]
  NormalizeQuery("REUNIÓN")   // "reunion", nil
  NormalizeQuery("pan-dulce") // "", *ValidationError{q}
  ```
- `q` vacío equivale a no filtrar (el gateway ya rechaza `q=` con `minLength 1`).
- La consulta con `q` es la misma que sin `q` más un `Where` de igualdad de arreglo: el cursor `{createdAt,id}` y `StartAfter` siguen valiendo, así que no hace falta otro formato de cursor.
- El emulador de Firestore **no exige** índices compuestos: la integración prueba la consulta, no el índice. El índice se valida al desplegarlo con `structure.sh --project` (historia 4 o el operador).
- Semilla y limpieza en Go (`dbtool`) en lugar de Node: reutilizan `task.Service` y `store.Firestore`, así los tokens de la semilla nunca se desvían de los del servicio. Los `.sh` de `db/scripts/` son la entrada del operador.

## Verification

**Commands:**
- `cd services/tasks && gofmt -l . && go vet ./... && go test ./...` -- expected: sin archivos listados; todo pasa.
- `firebase emulators:exec --only firestore --project demo-task-manager "cd services/tasks && go test ./..."` -- expected: pasan también la búsqueda y `dbtool` en el emulador.
- `cd gateway && npx vitest run` -- expected: todo pasa.
- `cd db && npm test` -- expected: las reglas siguen negando acceso.
- `npx @redocly/cli lint api/openapi.yaml` -- expected: sin avisos (contrato sin cambios).

**Manual checks (if no CLI):**
- Emuladores Firestore + Auth, ambos servicios, `structure.sh`, `seed.sh <uid del emulador de Auth>`: `GET /tasks?q=reunion` y `?q=REUNIÓN` iguales, palabra inexistente → `items: []`; `cleanup.sh <uid>` → `items: []`.
