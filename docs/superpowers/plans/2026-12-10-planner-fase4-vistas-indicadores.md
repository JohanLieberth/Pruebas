# Planner de Dirección — Fase 4: Lista, Calendario, Gráficos e indicadores — Plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Agregar al plan las pestañas **Tablero | Lista | Calendario | Gráficos** y ajustar los indicadores generales (vista *Gráficos*) al modelo de planes.

**Architecture:** Las tres vistas nuevas se calculan en el cliente a partir de `PLAN_ACTUAL` (lo que ya devuelve `obtenerPlan`: solo tareas visibles, con asignados, etiquetas, estatus, columna y fecha), sin llamadas nuevas al servidor. La lógica va en funciones puras (filtrar, armar el mes, estadísticas), probadas por separado, y el dibujo usa `html\`\``. Los indicadores generales se calculan en el servidor (`obtenerKPIsDashboard_`).

**Tech Stack:** Apps Script V8, Bootstrap 5, Chart.js 4.4.1 (ya cargado con SRI) y Node 22 con jsdom.

**Spec:** `docs/superpowers/specs/2026-12-09-planner-acuerdos-design.md` (secciones 7 —Plan → pestañas— y 8.4).

## Global Constraints

- Las mismas de las fases anteriores: superficie pública fija, acciones validadas en el servidor, todo el HTML con `html\`\``/`js()` y sin `innerHTML` con datos sin escapar.
- Las vistas Lista, Calendario y Gráficos usan **solo las tareas visibles** de `obtenerPlan` (ser miembro no amplía la visibilidad).
- **Filtros de Lista:** etiqueta, asignado, progreso (estatus) y vencimiento (`Todas`, `Vencidas`, `Hoy`, `Esta semana` = hasta 7 días, `Sin fecha`), más una búsqueda de texto en título y descripción. Orden por defecto: fecha límite ascendente, con las tareas sin fecha al final.
- **Calendario:** cuadrícula mensual de lunes a domingo, con navegación al mes anterior, al siguiente y a hoy. Las tareas aparecen en su fecha límite: vencidas en rojo, cerradas atenuadas. Cada tarea es un `<button>` que abre su detalle.
- **Gráficos por plan:** por progreso (dona), por columna (barras), abiertas por asignado (barras horizontales) y una lista de vencidas. Sin Chart.js la vista no falla y muestra las cifras en tabla. Cada gráfica anterior se destruye antes de dibujar otra.
- **Indicadores generales:** la tarjeta "Proyectos" pasa a **"Planes activos"**; se agrega la tarjeta **"Vencidas"**; se agrega la gráfica **"Tareas por plan"** (abiertas, vencidas y cumplidas por plan, sobre tareas visibles y planes activos, máximo 10 planes ordenados por abiertas).
- La pestaña elegida se conserva al recargar el plan (por ejemplo, después de mover una tarjeta).

## Review Focus

1. **Plan sin tareas, sin columnas o sin etiquetas:** cada vista muestra un mensaje vacío claro, sin errores. → Tareas 2 a 4.
2. **Fechas en los límites:** tarea con vencimiento hoy, fin de mes, 29 de febrero y fechas con hora (`yyyy-MM-dd HH:mm:ss`): aparecen en el día correcto y en el grupo correcto. → Tareas 2 y 3.
3. **Nombres, etiquetas y correos maliciosos** en Lista, Calendario y Gráficos (incluidas las etiquetas de Chart.js y la tabla de respaldo): se muestran como texto. → Tareas 2 a 4.
4. **Cambiar de pestaña muchas veces:** no se acumulan gráficas ni instancias de arrastre. → Tareas 1 y 4.
5. **Indicadores de un Operador:** solo cuentan sus tareas visibles; los planes archivados no aparecen en "Tareas por plan". → Tarea 5.

---

### Task 1: Pestañas del plan

**Files:** `Tablero.html` (pestañas y contenedores `#plan-vista-tablero`, `#plan-vista-lista`, `#plan-vista-calendario`, `#plan-vista-graficos`), `JavaScriptPlanner.html`. Test: `tests/vistas-plan.test.js` (nuevo; reutiliza `cargarApp` movido a `tests/app-dom.js`).

**Interfaces:**
- `VISTA_PLAN` ∈ `'tablero'|'lista'|'calendario'|'graficos'` (por defecto `'tablero'`); `cambiarVistaPlan(vista)` muestra el contenedor y dibuja esa vista desde `PLAN_ACTUAL`; `cargarPlan` → `renderizarTablero(datos)` y luego `renderizarVistaPlanActual()`.
- Las pestañas son `<button role="tab" aria-selected>` dentro de `role="tablist"`.

- [ ] Pruebas: hay 4 pestañas con `aria-selected` correcto; cambiar de pestaña muestra su contenedor y no llama al servidor; recargar conserva la pestaña.
- [ ] RED → implementar → verde → commit.

### Task 2: Vista Lista

**Interfaces:**
- `filtrarTareasPlan(tareas, filtros, hoyISO) -> Tarea[]`, con `filtros = {texto, idEtiqueta, asignado, estatus, vencimiento}` y vencimiento ∈ `''|'vencidas'|'hoy'|'semana'|'sinfecha'` (vencidas, hoy y semana solo cuentan tareas abiertas). Ordena por fecha ascendente, con las sin fecha al final.
- `renderizarListaPlan()`: controles de filtro (selects armados desde las tareas y las etiquetas del plan) y una tabla con Título, Columna, Asignados (iniciales), Etiquetas, Prioridad, Estatus, Avance y Fecha. Clic o Enter en una fila abre el detalle. Al cambiar un filtro solo se vuelve a dibujar el cuerpo de la tabla.

- [ ] Pruebas: cada filtro por separado y combinados; límites de fecha (hoy, +7, +8, con hora); orden; mensaje vacío; escapado.
- [ ] RED → implementar → verde → commit.

### Task 3: Vista Calendario

**Interfaces:**
- `construirMes(anio, mes1a12) -> string[][]`: semanas de lunes a domingo con fechas ISO; los días fuera del mes se incluyen para completar las semanas.
- `tareasPorFecha(tareas) -> {iso: Tarea[]}` usando `formatearSoloFecha`.
- `renderizarCalendarioPlan()` y `moverMesCalendario(delta|'hoy')`; el mes visible se guarda en `MES_CALENDARIO = {anio, mes}` (inicia en el mes actual).

- [ ] Pruebas: `construirMes` para febrero de 2028 (bisiesto), un mes que empieza en domingo y diciembre → enero; tareas en su día (incluidas fechas con hora); vencidas en rojo y cerradas atenuadas; navegación entre meses; escapado.
- [ ] RED → implementar → verde → commit.

### Task 4: Vista Gráficos del plan

**Interfaces:**
- `estadisticasPlan(tareas, columnas, hoyISO) -> {porEstatus: {estatus: n}, porColumna: [{nombre, n}], porAsignado: [{correo, abiertas}], vencidas: Tarea[]}`. `porColumna` sigue el orden de las columnas e incluye las que tienen 0. `porAsignado` cuenta solo tareas abiertas, de mayor a menor (máximo 10). `vencidas` va ordenada por fecha.
- `renderizarGraficosPlan()`: si existe `window.Chart`, dibuja 3 gráficas en `canvas` (antes destruye las anteriores, guardadas en `GRAFICAS_PLAN`); si no, muestra tablas. La lista de vencidas es siempre HTML.

- [ ] Pruebas: estadísticas exactas; columnas con 0; sin `Chart` se muestran tablas sin errores; con un `Chart` falso, cambiar de pestaña 3 veces deja como máximo 3 gráficas vivas; las etiquetas de Chart reciben el texto original (Chart lo dibuja en canvas, no como HTML); escapado de tablas y vencidas.
- [ ] RED → implementar → verde → commit.

### Task 5: Indicadores generales

**Files:** `Code.gs` (`obtenerKPIsDashboard_`), `Dashboard.html`, `JavaScript.html` (`cargarDashboard`). Tests: `tests/vistas-plan.test.js` (backend y cliente).

**Interfaces:**
- `obtenerKPIsDashboard_` agrega `planesActivos` (planes activos visibles para el usuario) y `porPlan: [{ID_Plan, Nombre, Color, abiertas, vencidas, cumplidas}]` (tareas visibles, solo planes activos, máximo 10, ordenado por abiertas de mayor a menor). Se conservan todos los campos actuales.
- Dashboard: la tarjeta `kpi-planes` ("Planes activos") reemplaza a `kpi-proyectos`; nueva tarjeta `kpi-vencidas`; nueva gráfica `chart-por-plan` (barras apiladas; sin Chart, una tabla).

- [ ] Pruebas (backend): un Operador solo cuenta sus tareas visibles; un plan archivado no aparece; los conteos coinciden y los campos existentes se conservan. Pruebas (cliente): las tarjetas muestran `planesActivos` y `vencidos`; la gráfica o la tabla escapan los nombres.
- [ ] RED → implementar → verde → commit.

### Task 6: Documentación, revisión final y actualización de la rama

- [ ] README: pestañas del plan e indicadores.
- [ ] `npm test` verde; superficie pública sin cambios.
- [ ] Revisión independiente; correcciones con RED→GREEN.
- [ ] Integrar a `feature/sistema-acuerdos-direccion-11160899700148516015` (PR #32) y hacer push.
