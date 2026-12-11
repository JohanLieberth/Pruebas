# Planner de Dirección — Fase 3: Detalle enriquecido — Plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Checklist, etiquetas, adjuntos en Drive, panel de tarea enriquecido y selección de plan/columna destino al guardar minutas.

**Architecture:** Backend en `Planner.gs` sobre `tabla_` (hojas `Checklist`, `Etiquetas`, `Etiquetas_Tarea`, `Adjuntos`, creadas en la Fase 1). Adjuntos en `Adjuntos.gs`, con el servicio avanzado Drive v3 (permiso `drive.file`) para crear carpetas y archivos y para enviarlos a la papelera; la descarga pasa por `UrlFetchApp` con `ScriptApp.getOAuthToken()` contra `files/{id}?alt=media`. El cliente amplía `JavaScriptPlanner.html` y la vista `DetalleAcuerdo.html`, que pasa a ser el panel de tarea.

**Tech Stack:** Apps Script V8, Drive API v3 (servicio avanzado), Bootstrap 5, Node 22 con jsdom.

**Spec:** `docs/superpowers/specs/2026-12-09-planner-acuerdos-design.md` (secciones 5.1, 6, 7 —panel de tarea—, 7.1 —adjuntos— y 8.3).

## Global Constraints

- Las mismas de las fases anteriores: superficie pública fija, acciones en la lista blanca, `validarSesion_`, acceso al objeto, `sanearCelda_`/`construirFila_`, `conBloqueo_` y todo el HTML con `html\`\``/`js()`.
- **Permisos (spec 6):**
  - Marcar checklist, comentar y subir adjuntos: cualquiera con acceso de edición a la tarea (Administrador, Operador y Jefatura con acceso; el Lector nunca).
  - Agregar, eliminar y reordenar elementos del checklist, y aplicar etiquetas a una tarea: Administrador y Operador con acceso.
  - Crear, editar y eliminar etiquetas del plan: quien administra el plan (`puedeAdministrarPlan_`).
  - Borrar un adjunto: quien lo subió o un Administrador.
  - Descargar un adjunto: cualquiera que vea la tarea.
- **Adjuntos (spec 7.1):** máximo 10 MB por archivo (`10 * 1024 * 1024` bytes); carpeta `Planner Acuerdos/<ID_Plan>` en el Drive de la cuenta propietaria; nunca se comparten. El ID del archivo de Drive no se envía al cliente. Borrar = mandar a la papelera.
- Etiquetas: nombre de máximo 40 caracteres, único por plan (sin distinguir mayúsculas), color de `PALETA_COLORES`, máximo 20 por plan.
- Checklist: texto de máximo 500 caracteres, máximo 50 elementos por tarea, orden con huecos de `ORDEN_PASO`.
- Manifiesto: agregar los scopes `https://www.googleapis.com/auth/drive.file` y `https://www.googleapis.com/auth/script.external_request`, y el servicio avanzado `Drive` v3.

## Review Focus

1. **Adjunto de un plan o tarea que el usuario no ve:** ni descarga ni borrado deben confirmar que existe (mismo mensaje de "no encontrado o sin acceso"). → Tarea 3.
2. **Archivo de 0 bytes, de más de 10 MB, nombre vacío o con rutas (`../`, `/`, `\`), o base64 inválido:** se rechaza con un mensaje claro. → Tarea 3.
3. **Aplicar a una tarea una etiqueta de otro plan:** se rechaza. → Tarea 2.
4. **Elemento del checklist de una tarea ajena (ID adivinado):** no se marca ni se borra. → Tarea 1.
5. **Minuta con plan o columna destino que no coinciden (columna de otro plan, plan archivado):** se rechaza antes de crear nada. → Tarea 6.

---

### Task 1: Checklist (backend)

**Files:** `Planner.gs`, `Code.gs` (acciones). Test: `tests/detalle.test.js` (nuevo).

**Interfaces:**
- Acciones:
  - `agregarItemChecklist(idAcuerdo, texto) -> {success, idItem}`
  - `marcarItemChecklist(idItem, completado: boolean) -> {success}`: registra `Completado_Por`/`Fecha_Completado`; al desmarcar, los limpia.
  - `eliminarItemChecklist(idItem) -> {success}`
  - `reordenarChecklist(idAcuerdo, idsEnOrden) -> {success}`: debe incluir exactamente todos los elementos.
- Internas: `checklistDe_(idAcuerdo) -> [{ID_Item, Texto, Completado: boolean, Orden, Completado_Por, Fecha_Completado}]` ordenada; `itemAutorizado_(idItem, sesion)` resuelve la tarea dueña y aplica `obtenerAcuerdoAutorizado_`.
- `exigirEdicionTarea_(sesion)`: rechaza al Lector.

- [ ] Pruebas: agregar/marcar/desmarcar/eliminar/reordenar; Jefatura marca pero no agrega; Lector nada; elemento de tarea ajena → `/sin acceso/`; texto vacío o > 500 y límite de 50; "=" se guarda como texto.
- [ ] RED → implementar → verde → commit.

### Task 2: Etiquetas (backend)

**Files:** `Planner.gs`, `Code.gs`. Test: `tests/detalle.test.js`.

**Interfaces:**
- `crearEtiqueta(idPlan, {nombre, color}) -> {success, idEtiqueta}`; `actualizarEtiqueta(idEtiqueta, {nombre?, color?})`; `eliminarEtiqueta(idEtiqueta)` (también borra sus filas de `Etiquetas_Tarea`). Requieren `puedeAdministrarPlan_`.
- `asignarEtiquetas(idAcuerdo, idsEtiqueta[]) -> {success}`: reemplaza el conjunto; cada etiqueta debe ser del plan de la tarea. Administrador y Operador con acceso.
- Internas: `etiquetasDePlan_(idPlan)`, `etiquetasDeTarea_(idAcuerdo) -> [{ID_Etiqueta, Nombre, Color}]` usando los índices de `tabla_`.

- [ ] Pruebas: CRUD por el propietario; un no-administrador no gestiona etiquetas; nombre duplicado, vacío o > 40, color inválido y más de 20; etiqueta de otro plan → `/otro plan/`; eliminar la etiqueta la quita de las tareas; Jefatura no aplica etiquetas.
- [ ] RED → implementar → verde → commit.

### Task 3: Adjuntos en Drive (backend)

**Files:** Create `Adjuntos.gs`. Modify `Code.gs` (acciones), `appsscript.json`, `tests/simulador-gas.js` (simulación de `Drive.Files.create/update` y de `UrlFetchApp.fetch` para `alt=media`, `ScriptApp.getOAuthToken`, `Utilities.base64Decode/base64Encode`). Test: `tests/adjuntos.test.js` (nuevo).

**Interfaces:**
- `subirAdjunto(idAcuerdo, {nombre, tipoMime, base64}) -> {success, idAdjunto}`
- `descargarAdjunto(idAdjunto) -> {nombre, tipoMime, base64}`
- `eliminarAdjunto(idAdjunto) -> {success}`: manda el archivo a la papelera (`Drive.Files.update({trashed: true}, id)`) y borra la fila.
- Internas: `carpetaDePlan_(idPlan) -> idCarpeta` (propiedades `ADJ_CARPETA_RAIZ` y `ADJ_CARPETA_<ID_Plan>`; las crea si faltan); `adjuntosDe_(idAcuerdo) -> [{ID_Adjunto, Nombre, Tamaño, Subido_Por, Fecha}]` (sin el ID de Drive); `limpiarNombreArchivo_(n)` (solo el último segmento de la ruta, sin caracteres de control, ≤ 200 caracteres y no vacío).

- [ ] Pruebas: subir, listar y descargar (ida y vuelta del contenido); límites de tamaño, nombre y base64; Lector no sube pero sí descarga; tarea ajena → `/no encontrado o sin acceso/` tanto en descarga como en borrado; borrar solo el autor o el Administrador, y el archivo queda en la papelera; el ID de Drive nunca sale al cliente; los scopes del manifiesto.
- [ ] RED → implementar → verde → commit.

### Task 4: Datos del panel y de las tarjetas (backend)

**Files:** `Code.gs` (`obtenerAcuerdo_`), `Planner.gs` (`tareasVisiblesDelPlan_`, `presentarTareaConPlan_`). Test: `tests/detalle.test.js`.

**Interfaces:**
- `obtenerAcuerdo` agrega: `checklist`, `etiquetas` (de la tarea), `etiquetasPlan`, `adjuntos`, `asignados`, `plan: {ID_Plan, Nombre, Color}|null`, `columnas` (del plan) y `permisos: {editar, gestionar, mover, adminPlan}`.
- Las tarjetas de `obtenerPlan` y de `listarMisTareas` agregan `Etiquetas: [{Nombre, Color}]`, `ChecklistHechos`, `ChecklistTotal` y `NumAdjuntos`.

- [ ] Pruebas: los campos están y los permisos coinciden por rol; la tarjeta trae los conteos.
- [ ] RED → implementar → verde → commit.

### Task 5: Panel de tarea y tarjetas (cliente)

**Files:** `DetalleAcuerdo.html`, `JavaScript.html` (`cargarDetalleAcuerdo`, estilo de `Evento_Asignacion`), `JavaScriptPlanner.html`, `Tablero.html` (modal de etiquetas del plan). Test: `tests/cliente-planner.test.js`.

**Interfaces (cliente):**
- Secciones del detalle: **Plan y columna** (selector "Mover a…" que llama a `moverTarea`), **Asignados** (iniciales + botón Asignar, que reutiliza el modal de la Fase 2), **Etiquetas** (chips + selector), **Checklist** (casillas, agregar, eliminar, subir/bajar con botones accesibles), **Adjuntos** (lista con descargar/eliminar y un input de archivo para subir), además del historial y los comentarios actuales.
- `renderizarPanelPlanner(res)`, `renderizarChecklist(items, permisos)`, `renderizarEtiquetasTarea(etiquetas, etiquetasPlan, permisos)`, `renderizarAdjuntos(adjuntos, permisos)`, `descargarBase64(nombre, tipoMime, base64)`, `leerArchivoComoBase64(file) -> Promise<string>`.
- Tarjeta del tablero: chips de etiquetas, "☑ n/m" e icono de clip.
- Tablero: botón "Etiquetas" para quien administra → modal para crear, editar y eliminar.
- Línea de tiempo: estilo propio para `Evento_Asignacion`.

- [ ] Pruebas: el panel escapa todo y muestra u oculta controles por permisos; marcar una casilla llama a `marcarItemChecklist`; subir/bajar llama a `reordenarChecklist` con el orden correcto; "Mover a…" llama a `moverTarea`; descargar arma un enlace con `download`; la tarjeta muestra etiquetas, conteo y clip; asignación con su estilo de evento.
- [ ] RED → implementar → verde → commit.

### Task 6: Minutas con plan y columna destino

**Files:** `Code.gs` (`crearMinuta_`, `actualizarMinuta_`), `Planner.gs` (`ubicacionDestinoMinuta_`), `Minutas.html`, `JavaScript.html`. Tests: `tests/detalle.test.js`, `tests/cliente-planner.test.js`.

**Interfaces:**
- `crearMinuta`/`actualizarMinuta` aceptan `data.idPlanDestino` y `data.idColumnaDestino` (opcionales) que solo se aplican a los acuerdos **nuevos**. La columna debe pertenecer al plan y el plan no debe estar archivado. Si no se indican, se usa el plan del proyecto y la columna "Acuerdos de minuta" (comportamiento actual).
- `ubicacionDestinoMinuta_(idPlan, idColumna) -> {idPlan, idColumna}`: valida y lanza un error antes de escribir.
- UI: selectores "Plan destino" y "Columna destino" en el modal de minuta (`listarPlanes` + `obtenerPlan`); por defecto, el plan del proyecto seleccionado.

- [ ] Pruebas: los acuerdos nuevos caen en el destino elegido; columna de otro plan o plan archivado → error y no se crea la minuta; editar una minuta no mueve los acuerdos existentes; la UI envía los ID elegidos.
- [ ] RED → implementar → verde → commit.

### Task 7: Documentación, revisión final y actualización de la rama

- [ ] README: checklist, etiquetas, adjuntos (pasos para activar el servicio avanzado Drive y autorizar los nuevos permisos), panel de tarea y destino de minutas.
- [ ] `npm test` verde; superficie pública sin cambios.
- [ ] Revisión independiente de la rama; corregir los hallazgos con RED→GREEN.
- [ ] Integrar a `feature/sistema-acuerdos-direccion-11160899700148516015` (PR #32) y hacer push.
