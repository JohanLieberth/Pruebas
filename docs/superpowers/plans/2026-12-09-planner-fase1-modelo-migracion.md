# Planner de Dirección — Fase 1: Modelo de datos y migración — Plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Agregar al backend los planes, columnas, miembros y asignaciones; migrar los acuerdos existentes a planes y columnas; y exponer las acciones de planes y columnas. La interfaz actual sigue funcionando sin cambios.

**Architecture:** Apps Script con varios archivos `.gs` que comparten el ámbito global. `Code.gs` conserva el núcleo y los esquemas (`HOJAS`, `ENCABEZADOS`). `Repositorio.gs` es una capa de lectura y escritura por hoja con caché por ejecución. `Planner.gs` contiene planes, columnas, miembros, asignaciones y la migración. La hoja `Acuerdos` sigue siendo la hoja de tareas.

**Tech Stack:** Google Apps Script V8, Google Sheets y Node 22 (`node --test`) con el simulador `tests/simulador-gas.js`.

**Spec:** `docs/superpowers/specs/2026-12-09-planner-acuerdos-design.md` (secciones 5, 6, 7.1, 8.1 y 10).

## Global Constraints

- Solo `doGet`, `include` y `ejecutarAccion` son invocables desde el navegador. Toda función nueva termina en `_`, salvo `migrarAPlanner`, que es pública y llama a `exigirEjecucionDesdeEditor_()`.
- Toda acción nueva se agrega a `obtenerAccionesCliente_()` y valida sesión (`validarSesion_()`), rol y acceso al plan o tarea en el servidor.
- Todo texto escrito en Sheets pasa por `sanearCelda_` o `construirFila_`; toda escritura se ejecuta dentro de `conBloqueo_`.
- No se borran tareas ni planes: las tareas se cancelan y los planes se archivan (`Estatus` = `Archivado`).
- **Ser miembro del plan NO amplía la visibilidad de tareas**: dentro de un plan cada quien ve `esAcuerdoVisible_` ∪ tareas donde está en `Asignaciones`.
- Crear planes: Administrador y Operador. El Operador queda como `Propietario` y su subdirección como `Miembro`.
- No se envía correo al asignar.
- Columnas por defecto de planes migrados o de proyecto: `"Acuerdos de minuta"`, `"Acuerdos individuales"`. Plan para acuerdos sin proyecto: `"Acuerdos sin proyecto"`. Columna por defecto de un plan libre: `"Tareas pendientes"`.
- `Título` tiene máximo 120 caracteres. En la migración se deriva de los primeros ~80 caracteres de la descripción, cortando en palabra completa.
- `Orden_Columna` usa huecos de 1000 (una tarjeta nueva queda al final: máx + 1000).
- Paleta fija de 8 colores: `['#2b4c7e','#198754','#0d6efd','#6f42c1','#d63384','#fd7e14','#ffc107','#20c997']`.
- `npm test` debe pasar completo al cierre de cada tarea.

## Review Focus

1. **Nombres con coma** (p. ej. "Licda. María Cecilia Ruiz del Hoyo Cervera, Mtra."): al convertir `Responsables` a correos se debe reconocer el nombre completo, no cortarlo en la coma. → Prueba en la Tarea 3.
2. **Acuerdo con `ID_Proyecto` que ya no existe en `Proyectos`:** la migración lo coloca en "Acuerdos sin proyecto", sin error. → Prueba en la Tarea 5.
3. **Eliminar una columna que tiene tareas que el propietario no ve** (de otra subdirección): debe rechazarse; "vacía" significa sin ninguna tarea en la hoja. → Prueba en la Tarea 7.
4. **Reordenar columnas con una lista incompleta o con ID de otro plan:** se rechaza y no cambia nada. → Prueba en la Tarea 7.
5. **Nombres de plan o columna vacíos, de más de 100 caracteres o que empiezan con `=`:** vacío y largo se rechazan; `=` se guarda como texto. → Pruebas en las Tareas 6 y 7.

---

### Task 1: Simulador multi-archivo y capa `Repositorio.gs`

**Files:**
- Modify: `tests/simulador-gas.js` (carga `Code.gs` y después los demás `*.gs` en orden alfabético, en el mismo contexto)
- Create: `Repositorio.gs`
- Modify: `Code.gs` (`obtenerHoja_` llama a `invalidarTabla_(nombreHoja)`)
- Modify: `.claspignore` (sin cambios de contenido, verificar que `*.gs` nuevos NO estén excluidos)
- Test: `tests/repositorio.test.js`
- Modify: `package.json` (script `test`: `node --test tests/*.test.js`)

**Interfaces:**
- Produces:
  - `tabla_(nombreHoja: string) -> { headers: string[], filas(): Object[], buscarPor(campo: string, valor: string): Object|null, filtrarPor(campo: string, valor: string): Object[], agregar(obj: Object): Object, actualizar(numFila: number, cambios: Object): void, eliminarFilas(numsFila: number[]): void }`. `eliminarFilas` borra de mayor a menor. Cada objeto de `filas()` incluye `_fila` (número de fila en la hoja). Los valores `Date` se devuelven formateados como en `getSheetData_`.
  - `invalidarTabla_(nombreHoja: string): void` y `invalidarTodasLasTablas_(): void`.
  - Caché: `filas()` lee la hoja una sola vez por ejecución; `agregar`, `actualizar` y `eliminarFilas` escriben con `construirFila_` / `sanearCelda_` e invalidan la caché de esa hoja. `tabla_` asegura las columnas con `obtenerHoja_`.

- [ ] **Step 1: Escribir las pruebas que fallan** en `tests/repositorio.test.js`:
  - `filas() lee una vez y agregar() invalida`: espiar `getRange` del simulador; dos llamadas a `filas()` producen una sola lectura; después de `agregar({ID_Plan:'PLN-1', Nombre:'X'})` la siguiente `filas()` incluye `PLN-1` con `_fila === 2`.
  - `actualizar() sanea y se refleja`: `actualizar(2, {Nombre:'=1+1'})` deja `sim.formulasInyectadas.length === 0` y `buscarPor('ID_Plan','PLN-1').Nombre === '=1+1'`.
  - `el simulador carga todos los .gs`: `typeof sim.ctx.tabla_ === 'function'`.
- [ ] **Step 2:** Ejecutar `node --test tests/repositorio.test.js`. Esperado: FALLA (`tabla_` no existe).
- [ ] **Step 3:** Implementar la carga multi-archivo en el simulador (`fs.readdirSync(raíz).filter(f => f.endsWith('.gs'))`, `Code.gs` primero). Implementar `Repositorio.gs` con las firmas de arriba; caché en `let CACHE_TABLAS = {}`.
- [ ] **Step 4:** Ejecutar `npm test`. Esperado: todas pasan (36 anteriores + nuevas).
- [ ] **Step 5: Commit** `feat(datos): capa Repositorio con caché por ejecución y simulador multi-archivo`.

### Task 2: Esquema de hojas nuevas

**Files:**
- Modify: `Code.gs` (`HOJAS`, `ENCABEZADOS`, constantes)
- Test: `tests/planner.test.js` (archivo nuevo, compartido por las Tareas 2 a 7)

**Interfaces:**
- Produces:
  - `HOJAS.PLANES='Planes'`, `HOJAS.COLUMNAS='Columnas'`, `HOJAS.MIEMBROS_PLAN='Miembros_Plan'`, `HOJAS.ASIGNACIONES='Asignaciones'`, `HOJAS.CHECKLIST='Checklist'`, `HOJAS.ETIQUETAS='Etiquetas'`, `HOJAS.ETIQUETAS_TAREA='Etiquetas_Tarea'`, `HOJAS.ADJUNTOS='Adjuntos'`, con los encabezados exactos de la sección 5.1 del spec.
  - Nuevas columnas en `ENCABEZADOS[HOJAS.ACUERDOS]` (al final): `'ID_Plan','ID_Columna','Orden_Columna','Título'`.
  - Constantes: `PALETA_COLORES` (los 8 de Global Constraints), `COLUMNA_MINUTA='Acuerdos de minuta'`, `COLUMNA_INDIVIDUAL='Acuerdos individuales'`, `COLUMNA_LIBRE='Tareas pendientes'`, `PLAN_SIN_PROYECTO='Acuerdos sin proyecto'`, `ROLES_PLAN={PROPIETARIO:'Propietario',MIEMBRO:'Miembro',LECTOR:'Lector'}`, `ORDEN_PASO=1000`, `TITULO_MAX=120`, `NOMBRE_MAX=100`.

- [ ] **Step 1: Prueba que falla** `setup crea las hojas del planner con sus encabezados`: tras `setup()` (como editor), cada hoja nueva existe y su fila 1 es exactamente la del spec 5.1; `Acuerdos` termina con `ID_Plan, ID_Columna, Orden_Columna, Título`. Incluye `setup sobre una base existente agrega columnas sin perder datos`: una fila previa de `Acuerdos` conserva su `ID_Acuerdo`.
- [ ] **Step 2:** `node --test tests/planner.test.js` → FALLA.
- [ ] **Step 3:** Agregar las constantes y los esquemas. `setup()` ya recorre `ENCABEZADOS`, no necesita cambios.
- [ ] **Step 4:** `npm test` → PASA.
- [ ] **Step 5: Commit** `feat(planner): esquema de hojas de planes, columnas, miembros y asignaciones`.

### Task 3: Asignaciones como fuente de verdad de responsables

**Files:**
- Create: `Planner.gs` (sección Asignaciones)
- Modify: `Code.gs`: `correosDeLista_` (nombres con coma), `esAcuerdoVisible_`, `destinatariosAcuerdo_`, `crearAcuerdoInterno_`, `actualizarAcuerdoInterno_`
- Test: `tests/planner.test.js`

**Interfaces:**
- Consumes: `tabla_(HOJAS.ASIGNACIONES)`.
- Produces:
  - `asignadosDe_(idAcuerdo: string) -> string[]` (correos normalizados, en orden de asignación).
  - `sincronizarAsignaciones_(idAcuerdo: string, correos: string[], asignadoPor: string) -> void`: deja exactamente esos correos (agrega los faltantes con `Fecha_Asignación` = ahora; elimina las sobrantes con `tabla_(...).eliminarFilas`).
  - `correosDeLista_(cadena) -> string[]`: si un token no se resuelve, prueba unirlo con el siguiente (`token + ', ' + siguiente`) antes de descartarlo.

- [ ] **Step 1: Pruebas que fallan:**
  - `nombre con coma se resuelve`: `correosDeLista_('Licda. María Cecilia Ruiz del Hoyo Cervera, Mtra., Lic. Joaquín Gustavo Chan Espinosa')` → `['maria.ruizdelhoyo@merida.gob.mx','joaquin.chane@merida.gob.mx']`.
  - `crear acuerdo crea asignaciones`: Admin crea un acuerdo con `responsables:'op.a@ejemplo.com, Mtra. Ana Carolina Hidalgo Ortiz'` → `asignadosDe_(id)` es `['op.a@ejemplo.com','ana.hidalgo@merida.gob.mx']`.
  - `asignación da visibilidad`: un Operador de otra subdirección asignado por fila directa en `Asignaciones` (sin estar en `Responsables`) ve el acuerdo en `listarAcuerdos` y puede comentar.
  - `editar responsables resincroniza`: el Admin cambia `responsables` a `'op.b@ejemplo.com'` → `asignadosDe_` es `['op.b@ejemplo.com']`.
  - `recordatorio incluye asignados`: el correo de `enviarRecordatorioManualAcuerdo` incluye al asignado directo.
- [ ] **Step 2:** `node --test tests/planner.test.js` → FALLA.
- [ ] **Step 3:** Implementar. `esAcuerdoVisible_` agrega `asignadosDe_(a.ID_Acuerdo).indexOf(email) !== -1`. `destinatariosAcuerdo_` agrega `asignadosDe_`. `crearAcuerdoInterno_` y `actualizarAcuerdoInterno_` (solo cuando cambia `Responsables`) llaman a `sincronizarAsignaciones_(id, correosDeLista_(responsables), sesion.email)`.
- [ ] **Step 4:** `npm test` → PASA (incluye las 36 previas).
- [ ] **Step 5: Commit** `feat(planner): asignaciones de personas por tarea`.

### Task 4: Plan y columna automáticos para proyectos y acuerdos nuevos

**Files:**
- Modify: `Planner.gs` (sección Planes: utilidades internas)
- Modify: `Code.gs`: `crearProyecto_`, `actualizarProyecto_`, `crearAcuerdoInterno_`, `actualizarAcuerdoInterno_`, `presentarAcuerdo_`
- Test: `tests/planner.test.js`

**Interfaces:**
- Consumes: `tabla_`, `HOJAS.*`, constantes de la Tarea 2.
- Produces:
  - `asegurarPlanParaProyecto_(idProyecto: string, creadoPor: string) -> Object` (fila de plan; idempotente: busca por `ID_Proyecto` con `Origen='Proyecto'`). Si lo crea: `Nombre`/`Descripción` del proyecto, columnas `COLUMNA_MINUTA` (orden 1000) y `COLUMNA_INDIVIDUAL` (orden 2000), y miembro `Usuario`=`creadoPor` con `Propietario`.
  - `asegurarPlanSinProyecto_() -> Object` (plan `Origen='Libre'`, `Nombre=PLAN_SIN_PROYECTO`, mismas dos columnas, sin miembros).
  - `columnaPorDefecto_(idPlan: string, origen: 'Minuta'|'Individual') -> Object` (busca por nombre; si no existe, la primera columna por `Orden`).
  - `siguienteOrdenEnColumna_(idColumna: string) -> number` (máximo + `ORDEN_PASO`, o `ORDEN_PASO` si está vacía).
  - `derivarTitulo_(descripcion: string) -> string` (≤ 80 caracteres cortando en palabra completa; si la primera palabra es más larga, corta en 80).
  - `presentarAcuerdo_` agrega `Título` (si está vacío, `derivarTitulo_(Descripción_Acuerdo)`), `ID_Plan`, `ID_Columna`, `Orden_Columna` (número).
  - `crearAcuerdoInterno_` acepta `data.titulo` (≤ `TITULO_MAX`) y llena `ID_Plan`/`ID_Columna`/`Orden_Columna`.
- Plan de un acuerdo nuevo: el de su `ID_Proyecto` si existe en `Proyectos`; si no, `asegurarPlanSinProyecto_()`. Columna: `columnaPorDefecto_(plan, origen)`.
- `actualizarAcuerdoInterno_` (Admin): si cambia `ID_Proyecto`, mueve la tarea al plan de ese proyecto y a la columna por defecto. Acepta `data.titulo`.
- `crearProyecto_` llama a `asegurarPlanParaProyecto_`. `actualizarProyecto_` sincroniza `Nombre`/`Descripción` en su plan.

- [ ] **Step 1: Pruebas que fallan:**
  - `crear proyecto crea su plan con dos columnas y propietario`.
  - `acuerdo individual sin proyecto cae en "Acuerdos sin proyecto" / "Acuerdos individuales"` con `Orden_Columna === 1000`; un segundo acuerdo igual queda con `2000`.
  - `acuerdo de minuta con proyecto cae en el plan del proyecto / "Acuerdos de minuta"`.
  - `asegurarPlanParaProyecto_ es idempotente`: dos llamadas, un solo plan y dos columnas.
  - `derivarTitulo_`: `'Revisar los contratos de mantenimiento vehicular...'` (> 80) → termina en palabra completa y tiene longitud ≤ 80; descripción corta → igual a sí misma.
  - `título mayor a 120 se rechaza` con el mensaje `/120 caracteres/`.
  - `cambiar ID_Proyecto mueve la tarea al plan del nuevo proyecto`.
- [ ] **Step 2:** `node --test tests/planner.test.js` → FALLA.
- [ ] **Step 3:** Implementar en `Planner.gs` y conectar en `Code.gs`.
- [ ] **Step 4:** `npm test` → PASA.
- [ ] **Step 5: Commit** `feat(planner): plan y columna automáticos para proyectos y acuerdos`.

### Task 5: Migración `migrarAPlanner()`

**Files:**
- Modify: `Planner.gs` (sección Migración)
- Test: `tests/migracion.test.js`

**Interfaces:**
- Consumes: `asegurarPlanParaProyecto_`, `asegurarPlanSinProyecto_`, `columnaPorDefecto_`, `derivarTitulo_`, `sincronizarAsignaciones_`, `correosDeLista_`, `tabla_`.
- Produces: `migrarAPlanner() -> { planes: number, columnas: number, tareas: number, asignaciones: number, sinResolver: string[] }` (pública, con `exigirEjecucionDesdeEditor_()`, dentro de `conBloqueo_(…, 30000)`; también escribe ese resumen con `console.log`).
- Reglas (spec 5.3): solo completa lo que falta. No cambia el `ID_Plan`/`ID_Columna` de tareas que ya los tienen. Asigna el orden por fecha límite ascendente dentro de cada columna (huecos de 1000). Agrega como `Miembro` (tipo `Subdirección`) cada subdirección presente en `Subdirección_Asignada` de las tareas del plan, sin duplicar. `sinResolver` lista los tokens de `Responsables` que no se convirtieron a correo, sin repetir.

- [ ] **Step 1: Pruebas que fallan** (cargar datos "de antes" escribiendo filas directo en las hojas del simulador, sin `ID_Plan`):
  - `migra proyectos, sin proyecto y proyecto inexistente`: 2 proyectos + acuerdos sin proyecto + 1 acuerdo con `ID_Proyecto:'PRY-BORRADO'` → 3 planes; el acuerdo huérfano queda en "Acuerdos sin proyecto".
  - `cada tarea queda en la columna de su origen con título y orden por fecha`.
  - `responsables a asignaciones y sinResolver`: `'op.a@ejemplo.com, Fulano Desconocido'` → asignación `op.a@ejemplo.com`; `sinResolver` contiene `'Fulano Desconocido'`.
  - `miembros por subdirección y propietario del proyecto`.
  - `idempotente`: ejecutar dos veces da los mismos conteos de filas en `Planes`, `Columnas`, `Miembros_Plan` y `Asignaciones`; la segunda ejecución reporta `tareas: 0`.
  - `respeta tareas ya ubicadas`: una tarea movida a mano a otra columna conserva esa columna tras migrar de nuevo.
  - `visitante anónimo no puede migrar`: lanza `/editor/`.
  - `la interfaz actual sigue funcionando tras migrar`: `listarAcuerdos`, `obtenerAcuerdo`, `actualizarAcuerdo` y `crearMinuta` responden sin error como Admin y Operador.
- [ ] **Step 2:** `node --test tests/migracion.test.js` → FALLA.
- [ ] **Step 3:** Implementar `migrarAPlanner`.
- [ ] **Step 4:** `npm test` → PASA.
- [ ] **Step 5: Commit** `feat(planner): migración idempotente de acuerdos a planes`.

### Task 6: Permisos y acciones de planes

**Files:**
- Modify: `Planner.gs` (sección Permisos y acciones de Planes)
- Modify: `Code.gs` (`obtenerAccionesCliente_`: nuevas acciones)
- Test: `tests/planner.test.js`

**Interfaces:**
- Produces (internas):
  - `rolEnPlan_(plan: Object, sesion) -> 'Administrador'|'Propietario'|'Miembro'|'Lector'|null`: Administrador global, luego miembro directo `Usuario` (su `Rol_Plan`), luego `Subdirección` = `sesion.subdireccion` (su `Rol_Plan`).
  - `tareasVisiblesDelPlan_(idPlan: string, sesion) -> Object[]` (presentadas): `esAcuerdoVisible_` ∪ asignado.
  - `puedeVerPlan_(plan, sesion) -> boolean`: `rolEnPlan_ !== null` o al menos una tarea visible.
  - `puedeAdministrarPlan_(plan, sesion) -> boolean`: Administrador, o `Propietario` con rol global distinto de `Lector`.
  - `obtenerPlanAutorizado_(idPlan, sesion, requiereAdministrar: boolean) -> Object` (lanza `'Plan no encontrado o sin acceso.'` en ambos casos, sin revelar si existe).
- Produces (acciones en `ejecutarAccion`):
  - `listarPlanes({incluirArchivados?: boolean}) -> [{ID_Plan, Nombre, Descripción, Color, Origen, ID_Proyecto, Estatus, rol, totalTareas, cumplidas, vencidas}]` (conteos solo sobre tareas visibles; ordenado por `Nombre`).
  - `obtenerPlan(idPlan) -> {plan, rol, puedeAdministrar, columnas:[{ID_Columna, Nombre, Orden}], tareas:[…presentarAcuerdo_ + Asignados: string[]], miembros?: [...]}` (`miembros` solo si `puedeAdministrar`).
  - `crearPlan({nombre, descripcion?, color?}) -> {success, idPlan}`: Administrador y Operador; `Origen='Libre'`; columna `COLUMNA_LIBRE`; creador como `Propietario`; si es Operador, su subdirección como `Miembro`. Valida nombre no vacío y ≤ `NOMBRE_MAX`, y color en `PALETA_COLORES` (por defecto el primero).
  - `actualizarPlan(idPlan, {nombre?, descripcion?, color?}) -> {success}`: requiere `puedeAdministrarPlan_`; si `Origen='Proyecto'`, actualiza también `Proyectos`.
  - `archivarPlan(idPlan, archivar: boolean) -> {success}`: requiere `puedeAdministrarPlan_`.
  - `actualizarMiembrosPlan(idPlan, miembros: [{tipo:'Usuario'|'Subdirección', valor, rolPlan}]) -> {success}`: requiere `puedeAdministrarPlan_`; usuario debe existir y estar activo; subdirección debe existir en el catálogo; debe quedar al menos un `Propietario` tipo `Usuario`; reemplaza el conjunto completo.

- [ ] **Step 1: Pruebas que fallan:**
  - `Operador crea plan y queda propietario con su subdirección como miembro`; `Jefatura y Lector no pueden crear planes` (`/permisos/`).
  - `nombre de plan vacío o > 100 se rechaza; "=SUMA(1)" se guarda como texto` (`sim.formulasInyectadas.length === 0`).
  - `color fuera de la paleta se rechaza`.
  - `ser miembro no amplía visibilidad`: plan con la subdirección del Operador A como miembro y una tarea asignada solo a la subdirección B → Operador A ve el plan en `listarPlanes` pero `obtenerPlan(...).tareas` no incluye esa tarea.
  - `plan ajeno sin tareas visibles no aparece` y `obtenerPlan` lanza `/sin acceso/`.
  - `Operador no administra un plan del que no es propietario` (`actualizarPlan`, `archivarPlan`, `actualizarMiembrosPlan` lanzan `/sin acceso/`).
  - `actualizarMiembrosPlan valida usuario activo, subdirección existente y al menos un propietario`.
  - `archivados no se listan salvo incluirArchivados`.
  - `actualizarPlan de origen Proyecto actualiza el nombre del proyecto`.
  - `las acciones nuevas no se pueden llamar sin sesión` (`/Sesión no válida/`).
- [ ] **Step 2:** `node --test tests/planner.test.js` → FALLA.
- [ ] **Step 3:** Implementar y registrar las acciones.
- [ ] **Step 4:** `npm test` → PASA. Actualizar `PUBLICAS_ESPERADAS` en `tests/backend.test.js` agregando `migrarAPlanner`.
- [ ] **Step 5: Commit** `feat(planner): permisos y acciones de planes`.

### Task 7: Acciones de columnas

**Files:**
- Modify: `Planner.gs` (sección Columnas)
- Modify: `Code.gs` (`obtenerAccionesCliente_`)
- Test: `tests/planner.test.js`

**Interfaces:**
- Consumes: `obtenerPlanAutorizado_(…, true)`.
- Produces (acciones; todas requieren `puedeAdministrarPlan_` del plan de la columna):
  - `crearColumna(idPlan, nombre) -> {success, idColumna}` (al final: máx `Orden` + `ORDEN_PASO`; nombre no vacío, ≤ `NOMBRE_MAX` y único dentro del plan, sin distinguir mayúsculas).
  - `renombrarColumna(idColumna, nombre) -> {success}` (mismas validaciones).
  - `reordenarColumnas(idPlan, idsEnOrden: string[]) -> {success}` (debe contener exactamente todas las columnas del plan, sin repetir; asigna `Orden` = (i+1)·`ORDEN_PASO`).
  - `eliminarColumna(idColumna) -> {success}` (solo si no hay **ninguna** fila de `Acuerdos` con ese `ID_Columna`; un plan conserva al menos una columna).

- [ ] **Step 1: Pruebas que fallan:**
  - `propietario crea, renombra y reordena columnas` (el orden se refleja en `obtenerPlan`).
  - `nombre duplicado (ignorando mayúsculas), vacío o > 100 se rechaza`.
  - `reordenar con lista incompleta, repetida o con columna de otro plan se rechaza y no cambia el orden`.
  - `no se elimina una columna con tareas, aunque el propietario no las vea`: la tarea pertenece a otra subdirección y el propietario es Operador → `/tiene tareas/`.
  - `no se elimina la última columna` (`/al menos una columna/`).
  - `Operador no propietario no administra columnas` (`/sin acceso/`).
- [ ] **Step 2:** `node --test tests/planner.test.js` → FALLA.
- [ ] **Step 3:** Implementar y registrar las acciones.
- [ ] **Step 4:** `npm test` → PASA.
- [ ] **Step 5: Commit** `feat(planner): administración de columnas`.

### Task 8: Documentación y cierre de fase

**Files:**
- Modify: `README.md` (despliegue: paso nuevo "Ejecutar `migrarAPlanner()` desde el editor y revisar `sinResolver` en el registro"; estructura de BD con las 8 hojas nuevas y las 4 columnas nuevas de `Acuerdos`; archivos `Repositorio.gs` y `Planner.gs`)

- [ ] **Step 1:** Actualizar el README.
- [ ] **Step 2:** Ejecutar `npm test`. Esperado: todo pasa, 0 fallos.
- [ ] **Step 3:** Verificar la superficie pública: `node -e` con el simulador → `sim.funcionesPublicas()` es exactamente las 8 anteriores + `migrarAPlanner`.
- [ ] **Step 4: Commit y push** `docs: fase 1 del planner (modelo y migración)`; `git push origin feature/planner-acuerdos`.
