# Spec — Front-end del Task Manager

> SDD, paso 1 de 3 (spec → [plan](plan.md) → [tasks](tasks.md)). Este documento dice **qué** hace el front y cómo se comprueba; el **cómo** va en `plan.md`.
> Fuentes: [PLAN](../PLAN.md) (Fase 4 y decisiones), [CLAUDE.md](../../CLAUDE.md) (reglas de dominio), [contrato OpenAPI](../../oas/openapi.yaml) v0.3.0 y la [épica del back-end](../bmad/epic-backend-tasks-api/epic-backend-tasks-api.md).

## 1. Propósito

Una SPA donde una persona entra con su cuenta de Google y gestiona **solo sus** tareas: verlas, crearlas, completarlas, eliminarlas y buscarlas. El front habla únicamente con el API Gateway; nunca con Firestore ni con el servicio Go.

## 2. Usuarios y alcance

- **Usuario:** cualquier persona con cuenta de Google. Sin roles: cada uno ve solo lo suyo.
- **Dentro:** login obligatorio, header con nombre y correo, lista con scroll infinito, crear, completar/descompletar, eliminar con confirmación, búsqueda por palabra, caché de páginas por filtro, formatos de fecha y hora.
- **Fuera:** editar título o descripción (el contrato no lo permite), compartir tareas, modo offline, GraphQL (Fase 6), internacionalización (la UI queda en español; solo los meses van en inglés).

## 3. Requisitos funcionales

Cada requisito tiene un ID `FE-NN` que `plan.md` y `tasks.md` deben citar.

### Sesión
- **FE-01 — Login obligatorio:** WHILE no hay sesión, la app shall mostrar solo la pantalla de inicio de sesión con el botón «Continuar con Google».
- **FE-02 — Inicio de sesión:** WHEN el usuario completa el login con Google, la app shall mostrar la pantalla de tareas sin recargar la página.
- **FE-03 — Sesión persistente:** WHEN el usuario recarga la página con una sesión válida, la app shall entrar directo a sus tareas.
- **FE-04 — Header:** WHILE hay sesión, el header shall mostrar un menú de usuario (FE-34) con el nombre y el correo que devuelve `GET /me` (y la foto si viene `picture`).
- **FE-05 — Cerrar sesión:** WHEN el usuario elige «Cerrar sesión» en el menú de usuario, la app shall volver a la pantalla de login y vaciar la caché de tareas.
- **FE-06 — Sesión vencida:** IF el gateway responde `401` aunque se renovó el token, THEN la app shall cerrar la sesión y mostrar el login con el aviso «Tu sesión expiró».

### Lista
- **FE-07 — Orden:** la lista shall mostrar las tareas de la más nueva a la más antigua, tal como llegan del gateway.
- **FE-08 — Scroll infinito:** WHEN el usuario llega al final de la lista y `nextCursor` no es `null`, la app shall cargar la página siguiente (20 tareas) y añadirla debajo, sin duplicados.
- **FE-09 — Fin de la lista:** WHEN `nextCursor` es `null`, la app shall dejar de pedir páginas.
- **FE-10 — Lista vacía:** IF el usuario no tiene tareas, THEN la app shall mostrar un estado vacío que invita a crear la primera.
- **FE-11 — Cada tarea muestra:** título, descripción (si no está vacía), estado y fecha de creación como `dd-MMM-yy HH:mm` (`16-Dec-26 15:04`), con mes en inglés y en la zona horaria del navegador.
- **FE-12 — Completadas:** WHILE una tarea está completada, su título shall verse tachado. Al marcarla la línea se dibuja de izquierda a derecha (también en títulos de varias líneas) y al desmarcarla se retira (FE-36).

### Crear
- **FE-13 — Formulario:** la app shall ofrecer, dentro del diálogo «Nueva tarea» (FE-33), un formulario con título (obligatorio, 1–120 caracteres, no solo espacios) y descripción (opcional, ≤1000 caracteres), con contador de caracteres.
- **FE-14 — Validación local:** IF el título queda vacío al recortar espacios o un campo supera su máximo, THEN la app shall mostrar el error junto al campo y no enviar la petición.
- **FE-15 — Alta:** WHEN el gateway responde `201`, la app shall poner la tarea al inicio de la lista y cerrar el diálogo (el formulario queda vacío para la próxima vez).
- **FE-16 — Errores por campo:** IF el gateway responde `400` con `errors[{field,message}]`, THEN la app shall mostrar cada mensaje junto a su campo.

### Completar y eliminar
- **FE-17 — Toggle:** WHEN el usuario marca o desmarca una tarea, la app shall reflejar el cambio al instante y enviar `PATCH /tasks/{id}` con `completed`.
- **FE-18 — Reversión:** IF el `PATCH` falla, THEN la app shall devolver la tarea a su estado anterior y avisar del error.
- **FE-19 — Confirmación:** WHEN el usuario pide eliminar, la app shall pedir confirmación mostrando el título de la tarea; cancelar no cambia nada.
- **FE-20 — Eliminar:** WHEN el usuario confirma y el gateway responde `204`, la app shall quitar la tarea de la lista.
- **FE-21 — Tarea ya inexistente:** IF el `PATCH` o el `DELETE` responden `404`, THEN la app shall quitar la tarea de la lista y avisar «La tarea ya no existe».

### Búsqueda
- **FE-22 — Buscar (en el navegador):** WHEN el usuario escribe en el buscador, la app shall mostrar al momento solo las tareas cuyo título o descripción contienen el texto, sin distinguir mayúsculas ni acentos y también como parte de una palabra («nu» encuentra «Nueva»). Si hay varias palabras, la tarea debe contenerlas todas. El filtro se aplica en el navegador sobre la lista completa; no se llama a `GET /tasks?q=`.
- **FE-23 — Búsqueda completa:** WHILE hay un filtro activo y quedan páginas sin cargar, la app shall cargarlas una tras otra (indicando «Buscando en todas tus tareas…») para que el resultado no dependa de cuánto se había desplazado el usuario.
- **FE-24 — Limpiar:** WHEN el buscador queda vacío, la app shall volver a la lista completa con su scroll infinito.
- **FE-25 — Sin resultados:** IF ninguna tarea coincide (con todas las páginas cargadas), THEN la app shall decirlo mostrando el texto buscado: «No hay tareas que coincidan con «texto».».

### Caché
- **FE-26 — Páginas cacheadas:** la lista completa se cachea por páginas; buscar o limpiar el buscador no vuelve a pedir las páginas ya cargadas.
- **FE-27 — Coherencia tras escribir:** WHEN una tarea se crea, cambia o se elimina, la app shall actualizar o quitar esa tarea en las páginas cacheadas; el filtro activo se recalcula solo.
- **FE-28 — Alcance de la caché:** la caché shall vivir solo en memoria durante la sesión (se pierde al recargar o al cerrar sesión).

### Errores y estados
- **FE-29 — Cargando:** WHILE se carga la primera página o la siguiente, la app shall mostrar un indicador de carga, y los botones de una acción en curso quedan desactivados.
- **FE-30 — Errores del gateway:** IF el gateway responde un error en Problem Details, THEN la app shall mostrar un aviso con su `title`/`detail`, con estos casos:
  - `429`: «Demasiadas peticiones, prueba en N s» (N de `Retry-After`, si viene).
  - `500`, `504` o fallo de red: «No se pudo conectar con el servidor», con opción de reintentar.
- **FE-31 — Fallo al paginar:** IF falla la carga de una página siguiente, THEN la app shall conservar lo ya cargado y ofrecer «Reintentar» al final de la lista.

### Interfaz (enmienda UI/UX)
- **FE-32 — Barra de herramientas:** la app shall mostrar en una sola línea el buscador (ocupa el espacio libre) y el botón «Agregar tarea», también a 360 px; en pantallas estrechas el botón muestra solo el icono «+» y conserva el nombre accesible «Agregar tarea». El error de búsqueda va debajo de la línea y el listado empieza justo después.
- **FE-33 — Diálogo de alta:** WHEN el usuario pulsa «Agregar tarea» (en la barra o en el estado vacío), la app shall abrir el diálogo modal «Nueva tarea» con el foco en el título. Los errores de la creación (por campo y del gateway: `429`, `5xx`, red) se muestran dentro del diálogo. «Cancelar» o Escape cierran el diálogo y descartan lo escrito; mientras la petición está en curso no se puede cerrar. Al cerrarse, el foco vuelve al botón que lo abrió.
- **FE-34 — Menú de usuario:** el header shall mostrar un único botón con la foto (o las iniciales si no hay `picture`), el nombre (oculto en pantallas estrechas) y una flecha. WHEN se activa (clic, Enter, Espacio o ↓), shall abrir un menú con el nombre y el correo, un separador y la opción «Cerrar sesión», con el foco en esa opción. Escape lo cierra y devuelve el foco al botón; un clic fuera lo cierra.

### Animaciones (enmienda)
- **FE-35 — Lista y alta animadas:** WHEN una tarjeta aparece en la lista (primera carga, página siguiente o al cumplir un filtro), shall entrar con un fundido (fade-in, ~200 ms). WHEN se crea una tarea, su tarjeta shall entrar además desplazándose desde arriba (~250 ms).
- **FE-36 — Check animado:** WHEN el usuario marca o desmarca una tarea, la casilla shall dar un pequeño «pulso» y el tachado del título se dibuja o se retira (~300 ms); el texto pasa a gris con una transición.
- **FE-37 — Menú animado:** WHEN el menú de usuario se abre o se cierra, el panel shall aparecer y desaparecer con un fundido y una ligera escala desde la esquina del botón (~150 ms), y la flecha del botón gira 180° mientras está abierto.

### Diseño fijo (enmienda)
- **FE-38 — Cabecera fija:** WHILE el usuario recorre sus tareas, el navbar (título y menú de usuario) y el bloque «Tus tareas» con el buscador y «Agregar tarea» shall quedarse fijos arriba; solo el listado de tareas se desplaza, con su propio scroll, que ocupa el alto restante de la ventana (también en móvil, con la barra del navegador visible). El scroll infinito, los avisos de carga y reintento del listado y los mensajes de carga siguen dentro del área desplazable; el aviso de una acción (completar, eliminar) queda en la parte fija. El listado conserva un alto mínimo y se puede desplazar con el teclado (región «Lista de tareas» enfocable).

## 4. Requisitos no funcionales

- **NF-01 — Stack:** React + Vite + Tailwind + FontAwesome; Firebase Auth (proveedor Google) en el cliente; despliegue en Firebase Hosting.
- **NF-02 — Solo el gateway:** cada petición lleva `Authorization: Bearer <ID token>`; la URL del gateway sale de configuración, no del código.
- **NF-03 — Contrato:** las formas de petición y respuesta son las de `oas/openapi.yaml`; el front no conoce el formato interno del cursor.
- **NF-04 — Responsive:** usable desde 360 px de ancho (móvil) hasta escritorio.
- **NF-05 — Accesibilidad:** controles alcanzables con teclado, etiquetas en los campos, checkbox y botones con nombre accesible, foco devuelto tras cerrar la confirmación.
- **NF-06 — Patrones:** ≥2 patrones marcados con `// PATTERN: <Nombre> — <por qué>` (previstos: Custom Hooks, Context/Provider, Container/Presentational, Service/Repository).
- **NF-07 — Tests:** Vitest + Testing Library cubren los criterios de la sección 6 con el gateway simulado.
- **NF-10 — Diálogos modales:** mientras un diálogo (alta o confirmación de borrado) está abierto, Tab y Shift+Tab recorren solo sus controles y el resto de la página no es alcanzable.
- **NF-11 — Movimiento reducido:** con `prefers-reduced-motion: reduce` las animaciones FE-35…37 no se ejecutan (los cambios de estado siguen siendo instantáneos y visibles).
- **NF-08 — Desarrollo local:** la app funciona contra el gateway local y el emulador de Auth (`demo-task-manager`), sin tocar el proyecto real.

## 5. Pantallas (boceto)

```
┌──────────────────────────────────────────────┐
│ Task Manager                  [foto] Ana ▾   │
│                    ┌───────────────────────┐ │
│                    │ Ana Pérez             │ │
│                    │ ana.perez@gmail.com   │ │
│                    ├───────────────────────┤ │
│                    │ ⎋ Cerrar sesión       │ │
│                    └───────────────────────┘ │
├──────────────────────────────────────────────┤
│ Tus tareas                                   │
│ [🔍 Buscar tareas…           ] [+ Agregar tarea]│
│ (error de búsqueda, si lo hay)               │
│ ┌ [ ] Preparar demo        16-Dec-26 15:04 [🗑]┐│
│ └     Revisar el flujo de login              ┘│
│ ┌ [x] ~~Comprar café~~     15-Dec-26 09:12 [🗑]┐│
│ …                                            │
│            (cargando más… / Reintentar)      │
└──────────────────────────────────────────────┘
Diálogo «Nueva tarea»:
┌────────────────────────────────────────┐
│ Nueva tarea                            │
│ Título*      [__________________] 0/120│
│ Descripción  [__________________] 0/1000│
│ (error del gateway, si lo hay)         │
│                   [Cancelar] [Agregar] │
└────────────────────────────────────────┘
Login: logo + «Continuar con Google» (+ aviso si la sesión expiró).
Confirmación: «¿Eliminar "Preparar demo"?  [Cancelar] [Eliminar]».
```

## 6. Criterios de aceptación (verificación)

| Caso | Condición | Resultado esperado | FE |
|---|---|---|---|
| A1 | Sin sesión | Solo se ve el login | 01 |
| A2 | Login OK, `GET /me` devuelve Ana | Header con nombre y correo | 02, 04 |
| A3 | Recarga con sesión | Entra directo a la lista | 03 |
| A4 | Gateway `401` tras renovar token | Vuelve al login con «Tu sesión expiró» | 06 |
| A5 | 25 tareas | Primero 20; al hacer scroll, 5 más; no pide una tercera | 07–09 |
| A6 | `createdAt: 2026-12-16T15:04:05Z` en zona UTC | Muestra `16-Dec-26 15:04` | 11 |
| A7 | Tarea completada | Título tachado | 12 |
| A8 | Título `"   "` | Error en el campo; no hay petición | 14 |
| A9 | Gateway `400` con `errors:[{field:"title"}]` | Mensaje bajo el título | 16 |
| A10 | Crear OK | Aparece primera y el formulario se vacía | 15 |
| A11 | `PATCH` falla | El checkbox vuelve a su estado y aparece un aviso | 17, 18 |
| A12 | Eliminar → Cancelar | La tarea sigue | 19 |
| A13 | Eliminar → Confirmar → `204` | La tarea desaparece | 20 |
| A14 | `DELETE` `404` | La tarea desaparece y aparece «La tarea ya no existe» | 21 |
| A15 | Buscar `demo` | `GET /tasks?q=demo` una vez tras 300 ms | 22 |
| A16 | Buscar `pan dulce` o `pan-dulce` | Aviso y ninguna petición | 23 |
| A17 | Buscar `demo`, limpiar, volver a `demo` | La segunda vez no hay petición nueva | 24, 26 |
| A18 | Completar una tarea con `demo` cacheado | La tarea sale completada en ambas listas | 27 |
| A19 | Gateway `429` con `Retry-After: 30` | «Demasiadas peticiones, prueba en 30 s» | 30 |
| A20 | Falla la página 2 | Se conserva la página 1 y aparece «Reintentar» | 31 |
| A21 | Pantalla de tareas | Buscador y «Agregar tarea» en la misma fila; sin formulario visible | 32 |
| A22 | Pulsar «Agregar tarea» | Se abre «Nueva tarea» con el foco en el título | 33 |
| A23 | Alta `201` desde el diálogo | El diálogo se cierra, la tarea sale primera y el foco vuelve al botón | 15, 33 |
| A24 | Alta con `429` o `500` | El aviso sale dentro del diálogo, que sigue abierto con lo escrito | 33 |
| A25 | Escape o «Cancelar» en el diálogo | Se cierra sin crear; al reabrir, los campos están vacíos | 33 |
| A26 | Abrir el menú de usuario | Muestra nombre, correo y «Cerrar sesión»; Escape lo cierra y el foco vuelve al botón | 04, 05, 34 |
| A27 | Tab dentro de un diálogo abierto | El foco no sale del diálogo | NF-10 |
| A28 | Cargar la lista, paginar o filtrar; crear una tarea | Las tarjetas aparecen con fade-in; la recién creada además se desliza desde arriba | 35 |
| A29 | Marcar y desmarcar | El tachado se dibuja y se retira; el estado completado se refleja igual que antes | 12, 36 |
| A30 | Abrir y cerrar el menú de usuario | Fundido y escala; la flecha gira; con movimiento reducido no hay animación | 37, NF-11 |
| A31 | Desplazar una lista de 25 tareas | El navbar, el buscador y «Agregar tarea» no se mueven; al final del listado se cargan las 5 restantes | 38, 08 |

## 7. Dependencias del back-end (resueltas con el contrato 0.4.0)

El front se escribió contra el contrato v0.3.0 dejando previstos los cambios conocidos. Con el back-end terminado y desplegado (historias 1–4, contrato `oas/openapi.yaml` v0.4.0) quedan así:

| Cambio conocido | Estado en el back-end | Ajuste en el front |
|---|---|---|
| `429` con `RateLimit`/`Retry-After` | En el contrato; el gateway expone `Retry-After` por CORS | Ninguno: FE-30 ya lee `Retry-After` (A19) |
| `504` por timeout y `500` sin detalle | En el contrato | Ninguno: FE-30 |
| `q` solo letras y dígitos (`400`) | `pattern: '^[\p{L}\p{M}\p{N}]+$'` | Ya no se usa: desde la enmienda de búsqueda (§8) el front filtra en el navegador |
| `PATCH`/`DELETE` | Historia 2 | Ninguno; se comprueba en la verificación de punta a punta |
| CORS solo desde el dominio de Hosting | `CORS_ORIGIN` = `https://gipsatest-cb903.web.app`, `https://gipsatest-cb903.firebaseapp.com` | NF-09: el front se publica en Firebase Hosting |
| URL del gateway en Cloud Run | `task-gateway` público en `us-central1` | NF-09: `VITE_API_URL` del build de producción |

- **NF-09 — Despliegue:** el build de producción se sirve desde Firebase Hosting del proyecto `gipsatest-cb903` (los únicos orígenes que acepta el CORS del gateway), con `VITE_API_URL` apuntando al gateway de Cloud Run y la configuración de la Web App de Firebase real (sin emulador de Auth). Cualquier ruta sirve `index.html`. En local se sigue usando el gateway local y los emuladores.

## 8. Decisiones tomadas en este spec (propuestas, a confirmar)

- Sin edición de título ni descripción: el contrato solo permite cambiar `completed`.
- Toggle optimista con reversión (FE-17/18); el alta y el borrado esperan la respuesta del gateway.
- Caché solo en memoria (FE-28): simple y sin datos de un usuario en el disco de otro.
- UI en español; solo los meses van en inglés, por la regla de formato de fecha.
- Enmienda UI/UX (aprobada por el usuario): el alta pasa a un diálogo, buscador y «Agregar tarea» comparten fila para subir el listado, y el usuario y «Cerrar sesión» se agrupan en un menú desplegable.
- Enmienda de búsqueda (decidida por el usuario el 16-Dec-26): la búsqueda por palabra completa del back-end (`q`) no daba resultados al escribir parte de una palabra; se pasa a filtrar en el navegador por subcadena (FE-22…25). El endpoint `q` sigue en el contrato y en el gateway, sin uso desde el front.
