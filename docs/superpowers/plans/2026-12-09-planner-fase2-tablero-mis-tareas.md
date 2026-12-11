# Planner de Dirección — Fase 2: Tablero y Mis tareas — Plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Las vistas Planes, Tablero (arrastrar y soltar, crear tarjeta, administrar columnas) y Mis tareas; la asignación de personas reales desde la interfaz; y la nueva navegación.

**Architecture:** El backend de planes y columnas de la Fase 1 (`Planner.gs`) se amplía con mover tarea, crear tarea en columna, asignar personas, listar personas asignables y Mis tareas. El cliente nuevo va en `JavaScriptPlanner.html`, con las vistas `Planes.html`, `Tablero.html` y `MisTareas.html`. Todo el HTML se construye con `html\`\``/`js()`. SortableJS se carga por CDN con SRI y la app funciona aunque no cargue (sin arrastrar).

**Tech Stack:** Google Apps Script V8, Bootstrap 5.3.2, SortableJS 1.15.6 y Node 22 con jsdom para las pruebas.

**Spec:** `docs/superpowers/specs/2026-12-09-planner-acuerdos-design.md` (secciones 6, 7, 7.1 y 8.2).

## Global Constraints

- Las mismas de la Fase 1: superficie pública fija, cada acción en `obtenerAccionesCliente_()` con `validarSesion_()` y acceso al objeto, `sanearCelda_`/`construirFila_` y `conBloqueo_`.
- **Mover tarjetas:** Administrador y Operador con acceso a la tarea. Jefatura y Lector no. Solo dentro del mismo plan.
- **Crear tareas desde el tablero:** Administrador y Operador.
- **Ser miembro no amplía la visibilidad** (sin cambios).
- No se envía correo al asignar.
- Navegación: **Mis tareas · Planes · Minutas · Gráficos** (+ Usuarios y Catálogos para el Administrador). Inicio: Mis tareas para Operador y Jefatura; Planes para Administrador y Lector.
- SortableJS: `https://cdn.jsdelivr.net/npm/sortablejs@1.15.6/Sortable.min.js`, `integrity="sha384-HZZ/fukV+9G8gwTNjN7zQDG0Sp7MsZy5DDN6VfY3Be7V9dvQpEpR2jF2HlyFUUjU"`, `crossorigin="anonymous"`.
- Grupos de Mis tareas: `Vencidas`, `Hoy`, `Esta semana` (hasta 7 días), `Después`, `Sin fecha`. Solo tareas abiertas (ni Cumplido ni Cancelado). Para Jefatura, además, un grupo `De mi área`.

## Review Focus

1. **Mover entre vecinos sin hueco de orden** (por ejemplo 1000 y 1001): se renumera la columna completa conservando el orden relativo, incluidas las tareas que el usuario no ve. → Tarea 1.
2. **Mover con vecinos de otra columna, de otro plan o inexistentes:** se rechaza sin cambiar nada. → Tarea 1.
3. **Una tarjeta se suelta en el tablero, pero la acción falla en el servidor** (sin permiso o con cambio concurrente): el tablero se recarga y muestra el error, no queda una posición falsa. → Tarea 5.
4. **Asignar a alguien inactivo o inexistente,** o vaciar la lista de asignados: lo primero se rechaza, lo segundo se permite. → Tarea 2.
5. **Títulos, nombres y correos maliciosos** en tarjetas, planes y Mis tareas: se muestran como texto. → Tareas 4 a 6.

## Correcciones pendientes de la Fase 1 que esta fase necesita

- `Título` solo se guarda si el usuario lo escribió; si no, se deriva al presentar la tarea (menor 4).
- Las asignaciones solo se resincronizan desde `Responsables` cuando ese texto cambia (menor 8).
- `obtenerPlan_` calcula las tareas visibles una sola vez (menor 6).
- `invalidarTabla_` limpia también las filas de los objetos ya entregados (menor 7).

---

### Task 1: Mover tareas (backend)

**Files:** Modify `Planner.gs`, `Code.gs` (acción). Test: `tests/tablero.test.js` (nuevo).

**Interfaces:**
- Produces: acción `moverTarea(idAcuerdo, {idColumna, idAnterior?, idSiguiente?, versionEsperada?}) -> {success, orden, version}`.
  - La tarea debe ser visible (`obtenerAcuerdoAutorizado_`); rol Administrador u Operador; la columna destino en el mismo `ID_Plan` que la tarea; si vienen `idAnterior`/`idSiguiente`, deben estar en la columna destino.
  - Orden: entre los vecinos, `floor((a+b)/2)`. Sin anterior: `siguiente − ORDEN_PASO/2` (o `ORDEN_PASO` si la columna está vacía). Sin siguiente: `anterior + ORDEN_PASO`. Si no hay hueco (`b − a < 2`), se renumera la columna completa (`(i+1)·ORDEN_PASO`, en el orden actual) y se recalcula.
  - Actualiza `Fecha_Modificación` (cambia la versión) y valida `versionEsperada` igual que `actualizarAcuerdo`.
- Interna: `renumerarColumna_(idColumna) -> void`.

- [ ] Pruebas que fallan: `Operador mueve su tarea a otra columna del plan (queda al final)`; `mover entre dos vecinos queda en medio`; `sin hueco renumera y conserva el orden de tareas no visibles`; `vecino de otra columna, columna de otro plan o tarea ajena se rechaza sin cambios`; `Jefatura y Lector no mueven`; `versión desactualizada se rechaza`.
- [ ] RED → implementar → `npm test` verde → commit `feat(tablero): mover tareas entre columnas`.

### Task 2: Crear tarea en columna, asignados y personas asignables (backend)

**Files:** Modify `Planner.gs`, `Code.gs`. Test: `tests/tablero.test.js`.

**Interfaces:**
- `crearTareaEnColumna(idColumna, {titulo, fechaLimite?, prioridad?}) -> {success, idAcuerdo}`. Rol Administrador u Operador; el plan de la columna visible para el usuario. Crea un acuerdo `Individual` con `descripcionAcuerdo = titulo`, `titulo`, `ID_Proyecto` del plan si es de proyecto, en esa columna al final y asignado a quien lo crea. Si es Operador, con su subdirección.
- `actualizarAsignados(idAcuerdo, correos: string[]) -> {success}`. Administrador u Operador con acceso. Cada correo debe ser un usuario activo (si no, error `"<correo>" no es un usuario activo.`). Reemplaza las `Asignaciones` y deja `Responsables` = correos unidos por `, `. Registra el evento `Evento_Asignacion` "Asignados: a, b". Agregar `ASIGNACION: 'Evento_Asignacion'` a `TIPOS_COMENTARIO`.
- `listarPersonasAsignables() -> [{correo, nombre, subdireccion}]`: usuarios activos, para Administrador y Operador (otros roles: error de permisos). Sin hashes.
- Correcciones Fase 1: `Título` se guarda solo si es explícito (`crearAcuerdoInterno_` y migración); se resincroniza solo si `Responsables` cambió de valor.

- [ ] Pruebas que fallan: `crear tarea en columna queda al final, asignada al creador y en el proyecto del plan`; `Jefatura no crea tareas`; `actualizarAsignados reemplaza, actualiza Responsables y registra evento`; `asignar a inactivo o inexistente se rechaza; vaciar se permite`; `listarPersonasAsignables sólo activos, sin hash, prohibido a Jefatura/Lector`; `título derivado no se guarda y sigue la descripción`; `editar minuta sin cambiar responsables conserva asignaciones hechas en el tablero`.
- [ ] RED → implementar → verde → commit `feat(tablero): crear tareas, asignar personas`.

### Task 3: Mis tareas (backend) y correcciones de caché

**Files:** Modify `Planner.gs`, `Repositorio.gs`, `Code.gs`. Test: `tests/tablero.test.js`, `tests/repositorio.test.js`.

**Interfaces:**
- `listarMisTareas() -> {asignadas: Tarea[], deMiArea: Tarea[]}`. `asignadas` son las tareas abiertas donde estoy en `Asignaciones`. `deMiArea` solo para Jefatura: abiertas con su jefatura en `Jefaturas_Asignadas` y sin repetir las asignadas. Cada tarea va presentada con `Asignados`, `NombrePlan` y `ColorPlan`.
- `obtenerPlan_` usa una sola pasada de visibilidad.
- `invalidarTabla_` pone `filas = null` en la entrada antes de borrarla.

- [ ] Pruebas que fallan: `Mis tareas sólo abiertas y asignadas, con nombre de plan`; `Jefatura ve "De mi área" sin duplicados`; `invalidarTabla_ limpia objetos retenidos`.
- [ ] RED → implementar → verde → commit `feat(planner): mis tareas`.

### Task 4: Navegación, vista Planes y cliente base del Planner

**Files:** Create `JavaScriptPlanner.html`, `Planes.html`. Modify `Index.html` (nav, includes, SortableJS), `Code.gs` (`ARCHIVOS_HTML_PERMITIDOS`), `JavaScript.html` (`navegarA`, inicio por rol), `Styles.html`. Test: `tests/cliente-planner.test.js` (nuevo; carga `JavaScript.html` + `JavaScriptPlanner.html` en jsdom).

**Interfaces (cliente):**
- Nav: `nav-mis-tareas`, `nav-planes`, `nav-minutas`, `nav-graficos` (la vista `dashboard` actual, con el título "Gráficos"), `nav-usuarios`, `nav-catalogos`. La vista de Acuerdos queda accesible desde Planes ("Todos los acuerdos") y Proyectos desde Planes (Administrador) hasta la Fase 4.
- `navegarA('planes'|'plan'|'mis-tareas', param)`; `vistaInicioPorRol(rol) -> 'mis-tareas'|'planes'`.
- `renderizarPlanes(planes)` → tarjetas con nombre, color (franja), % cumplidas (`cumplidas/totalTareas`), vencidas y botón "Abrir". Administrador y Operador: "Nuevo plan" (modal: nombre, descripción, color de la paleta; Administrador: casilla "Vincular a un proyecto nuevo (para minutas)" que crea el proyecto con `crearProyecto`). Archivados: interruptor "Mostrar archivados".

- [ ] Pruebas que fallan: `vistaInicioPorRol`; `renderizarPlanes escapa nombres y calcula porcentaje`; `la nav muestra Usuarios/Catálogos sólo a Administrador`; `Index incluye SortableJS con SRI`.
- [ ] RED → implementar → verde → commit `feat(ui): navegación del planner y vista de planes`.

### Task 5: Vista Tablero

**Files:** Create `Tablero.html`. Modify `JavaScriptPlanner.html`, `Styles.html`. Test: `tests/cliente-planner.test.js`.

**Interfaces (cliente):**
- `cargarPlan(idPlan)` → `obtenerPlan` → `renderizarTablero(datos)`.
- `renderizarTablero({plan, columnas, tareas, puedeAdministrar})`: una columna por elemento de `columnas` y tarjetas ordenadas por `Orden_Columna`. Tarjeta: `Título`, iniciales de `Asignados` (máximo 3 y "+n"), barra de avance, fecha (`vencida` en rojo si está abierta y antes de hoy) e insignia de estatus. Clic en la tarjeta → `navegarA('detalle-acuerdo', id)`.
- `iniciales(correoONombre) -> string` (2 letras en mayúsculas: del nombre si se conoce en `PERSONAS_CACHE`, si no, del correo antes de la `@`).
- Arrastrar: si existe `window.Sortable` y el rol es Administrador u Operador, se crea un `Sortable` por columna (`group: 'tablero'`). Su `onEnd` llama a `moverTarea` con `idAnterior`/`idSiguiente` de los hermanos visibles. Si falla, `mostrarToast(error)` y `cargarPlan(idPlan)`.
- "+ Agregar tarea" por columna (Administrador y Operador): campo de título en línea → `crearTareaEnColumna`.
- Si puede administrar: "+ Columna", renombrar y eliminar (menú de la columna), y reordenar columnas arrastrando el encabezado → `reordenarColumnas`.
- Asignar: botón en la tarjeta (Administrador y Operador) → modal con casillas de `listarPersonasAsignables` → `actualizarAsignados`.

- [ ] Pruebas que fallan: `tablero ordena por Orden_Columna y escapa títulos y correos`; `iniciales`; `tarjeta vencida marcada`; `sin Sortable no truena y no muestra arrastre`; `onEnd envía vecinos correctos` (simulando `Sortable` con un doble); `si moverTarea falla recarga el plan`; `Jefatura no ve +Agregar ni Asignar`.
- [ ] RED → implementar → verde → commit `feat(ui): tablero con arrastrar y soltar`.

### Task 6: Vista Mis tareas

**Files:** Create `MisTareas.html`. Modify `JavaScriptPlanner.html`. Test: `tests/cliente-planner.test.js`.

**Interfaces (cliente):**
- `agruparMisTareas(tareas, hoyISO) -> {Vencidas:[], Hoy:[], 'Esta semana':[], 'Después':[], 'Sin fecha':[]}`, cada grupo ordenado por fecha.
- `renderizarMisTareas({asignadas, deMiArea})`: secciones con conteo; cada fila con título, plan (con su color), fecha y avance; clic → detalle. "De mi área" solo si viene con elementos.

- [ ] Pruebas que fallan: `agruparMisTareas` (límites: hoy, +7 días, +8 días, sin fecha); `renderizarMisTareas escapa y omite secciones vacías`.
- [ ] RED → implementar → verde → commit `feat(ui): vista mis tareas`.

### Task 7: Documentación, revisión final y actualización de la rama

- [ ] README: navegación nueva, Tablero, Mis tareas y permisos de mover, crear y asignar.
- [ ] `npm test` verde; superficie pública sin cambios.
- [ ] Revisión final de la rama con un revisor independiente; correcciones con RED→GREEN.
- [ ] Integrar a `feature/sistema-acuerdos-direccion-11160899700148516015` (PR #32) y hacer push.
