# Fase 5: navegación, búsqueda, acuerdos globales y tema. Plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Que cualquier persona encuentre proyectos, planes y acuerdos en uno o dos clics (menú, buscador, migas de pan, vista *Acuerdos* global, "Mover a otro plan"), con el tema zafiro/perla/brasa 60/30/10.

**Architecture:**
- Los colores se definen como variables CSS en `Styles.html` y sobrescriben las clases de Bootstrap que ya usa la app, sin tocar cada vista.
- El buscador es una acción nueva del servidor, `buscarGlobal`, que reutiliza las reglas de visibilidad existentes.
- La vista *Acuerdos* conserva `listarAcuerdos` (enriquecido con datos del planner) y su tabla se vuelve a escribir con filtros puros probados.
- "Mover a otro plan" es una acción nueva, `moverTareaAPlan`.

**Tech Stack:** Apps Script V8, Bootstrap 5.3.2, Chart.js 4.4.1, Node 22 con jsdom.

**Spec:** `docs/superpowers/specs/2026-12-10-navegacion-y-tema-design.md`

## Global Constraints

- **Colores** (copiados del spec):
  - zafiro `#13285A` (60 %), perla `#ECEBE6` (30 %), brasa `#FF5A12` (10 %);
  - estados: éxito `#2E7D5B`, peligro `#C0392B`, advertencia `#E0A100`, información `#3D6FD1`.
- **Contraste WCAG AA:** 4.5:1 para texto normal y 3:1 para texto grande y bordes de controles. Los botones brasa llevan texto zafiro.
- **Superficie pública sin cambios** (9 funciones).
- Toda acción nueva va en `obtenerAccionesCliente_()` con `validarSesion_`, rol y validación por objeto.
- Todo el HTML se arma con `html\`\``.
- **El buscador y *Acuerdos* no revelan nada que el usuario no vea hoy:**
  - tareas: `esAcuerdoVisible_`;
  - planes: `puedeVerPlan_`;
  - proyectos: `listarProyectos_`.
- **En *Acuerdos* no se pierde ninguna acción:**
  - crear *Acuerdo individual*;
  - ver el detalle;
  - editar (Administrador);
  - cambiar estatus o asignar (Operador y Jefatura);
  - filtrar por subdirección y jefatura.

## Review Focus

1. **Fugas en la búsqueda:** un texto que coincide con una tarea o un plan no visible no devuelve nada, ni siquiera un conteo. El Operador no recibe proyectos. → Tarea 4.
2. **Búsqueda con acentos, mayúsculas y caracteres especiales** (`nómina` = `NOMINA`; `(`, `*`, `?` y `<script>`): no falla y la coincidencia es literal. → Tarea 4.
3. **Mover a otro plan:**
   - versión desactualizada;
   - tarea cerrada (cuando no es Administrador);
   - plan destino archivado, ajeno o igual al actual;
   - columna de otro plan;
   - las etiquetas viejas se quitan y el proyecto se ajusta.

   → Tarea 6.
4. **Contraste:** todo par de colores de texto y fondo declarado en el tema pasa AA, y el texto `text-muted` o `text-dark` sobre zafiro no queda ilegible. → Tarea 1.
5. **Acciones por rol en *Acuerdos* después del rediseño:** Operador y Jefatura cambian el estatus, el Administrador edita, el Lector solo ve. → Tarea 5.

---

### Task 1: Tema de colores

**Files:** `Styles.html`, `Index.html` (logo y barra), `JavaScript.html` y `JavaScriptPlanner.html` (colores de gráficas y paleta). Test: `tests/tema.test.js` (nuevo).

**Interfaces:**
- **Variables `:root`:**
  - `--zafiro: #13285A`, `--zafiro-claro: #1E3A7B`, `--zafiro-oscuro: #0C1A3D`;
  - `--perla: #ECEBE6`, `--perla-oscuro: #D9D7CF`;
  - `--brasa: #FF5A12`, `--brasa-oscuro: #D94A0C`;
  - `--texto-sobre-perla: #1B2433`, `--texto-sobre-zafiro: #ECEBE6`, `--texto-suave-sobre-zafiro: #B9C3DA`;
  - `--exito: #2E7D5B`, `--peligro: #C0392B`, `--advertencia: #E0A100`, `--info: #3D6FD1`.
  - `--primary-color` apunta a `var(--zafiro)`.
- **Dónde va cada color:**
  - `body` y la barra superior: zafiro.
  - Encabezados de cada vista (`.app-view > .d-flex:first-child`): texto perla, con `.text-muted` en `--texto-suave-sobre-zafiro`.
  - Tarjetas, tablas, formularios, modales, `.columna-tablero` y `.list-group-item`: perla.
  - `.btn-primary-custom`: brasa con texto zafiro.
  - Opción activa del menú: subrayado brasa.
  - `:focus-visible`: contorno brasa.
- **Paleta de gráficas `PALETA_GRAFICAS_UI`:** `['#13285A','#FF5A12','#3D6FD1','#2E7D5B','#E0A100','#C0392B','#6B7A99','#9C6ADE']`.
- **`PALETA_COLORES_UI`** de planes y etiquetas: no cambia (son colores elegidos por el usuario y ya están guardados).

- [ ] **Pruebas:**
  - Un analizador lee las variables de `Styles.html` y comprueba que el contraste sea ≥ 4.5 en estos pares: texto sobre perla, texto sobre zafiro, texto suave sobre zafiro, zafiro sobre brasa, blanco sobre éxito, blanco sobre peligro, blanco sobre información, y texto sobre advertencia (zafiro sobre advertencia).
  - Los valores de las tres variables principales coinciden con el spec.
  - `Index.html` ya no usa `#2b4c7e` en ningún lado.
- [ ] RED → implementar → verde → commit.

### Task 2: Menú, Proyectos y Planes

**Files:** `Index.html`, `Planes.html`, `Proyectos.html`, `JavaScript.html` (`aplicarPermisosRolUI`, `renderizarTablaProyectos`), `JavaScriptPlanner.html` (`cargarPlanes`), `Code.gs` (`listarProyectos_` agrega `ID_Plan`), `Planner.gs` (`listarPlanes_` agrega `NombreProyecto`). Tests: `tests/navegacion.test.js` (nuevo).

**Interfaces:**
- **Menú:** `#nav-item-acuerdos` (todos los roles) y `#nav-item-proyectos` (oculto para el Operador), en el orden Mis tareas · Planes · Acuerdos · Proyectos · Minutas · Gráficos.
- **Proyectos:** botón "Abrir plan" (`navegarA('plan', ID_Plan)`) cuando existe `ID_Plan`. Editar, cambiar de etapa y "Nuevo proyecto" quedan solo para el Administrador.
- **Planes:**
  - `#planes-filtro` (texto);
  - secciones `#planes-de-proyecto` y `#planes-otros`, con encabezado y conteo;
  - cada tarjeta de proyecto lleva la insignia "Proyecto · {NombreProyecto}";
  - se quitan los botones "Todos los acuerdos" y "Proyectos";
  - función pura `agruparPlanes(planes, texto) -> {deProyecto, otros}` (sin acentos, sin distinguir mayúsculas).

- [ ] **Pruebas (backend):**
  - `listarProyectos` incluye `ID_Plan` del plan del proyecto.
  - `listarPlanes` incluye `NombreProyecto`.
- [ ] **Pruebas (cliente):**
  - El menú tiene los ítems en orden; el Operador no ve *Proyectos*.
  - "Abrir plan" navega al plan.
  - `agruparPlanes` filtra "nomina" con "Nómina".
  - Las secciones muestran sus conteos y el texto escapado.
- [ ] RED → implementar → verde → commit.

### Task 3: Migas de pan

**Files:** `Tablero.html`, `DetalleAcuerdo.html`, `JavaScriptPlanner.html`, `JavaScript.html`. Tests: `tests/navegacion.test.js`.

**Interfaces:**
- `renderizarMigas(contenedorId, migas)`, donde `migas = [{texto, vista?, parametro?}]`. Es un `<nav aria-label="Ruta">` con `<ol class="breadcrumb">`; el último elemento lleva `aria-current="page"` y no es enlace.
- **Tablero:** *Planes › {Proyecto si aplica} › Plan*.
- **Detalle:** la raíz depende de `ORIGEN_DETALLE.vista`:
  - `'acuerdos'` → *Acuerdos*;
  - `'mis-tareas'` → *Mis tareas*;
  - en otro caso → *Planes*.

  Después siguen *› Plan* (si se conoce) *› {ID_Acuerdo}*.
- El botón "Volver" se conserva.

- [ ] **Pruebas:** el tablero muestra la ruta con enlaces que funcionan; el detalle abierto desde *Acuerdos* empieza en "Acuerdos"; el texto va escapado.
- [ ] RED → implementar → verde → commit.

### Task 4: Buscador general

**Files:** `Code.gs` (acción `buscarGlobal`), `Planner.gs` o un archivo nuevo `Busqueda.gs` (`buscarGlobal_(texto)`), `Index.html`, `JavaScript.html`. Tests: `tests/busqueda.test.js`.

**Interfaces:**
- **Servidor:** `buscarGlobal_(texto) -> {planes:[{ID_Plan,Nombre,Color,NombreProyecto}], proyectos:[{ID_Proyecto,Nombre_Proyecto,ID_Plan}], acuerdos:[{ID_Acuerdo,Título,Folio_Minuta,NombrePlan,ColorPlan,Estatus}], hayMasAcuerdos:boolean}`.
  - Máximo 6 por grupo.
  - Un texto de menos de 2 caracteres (sin espacios) devuelve listas vacías; uno de más de 100 se recorta.
  - La comparación es por subcadena, sin acentos y sin distinguir mayúsculas.
  - Campos que se buscan:
    - acuerdos: ID, folio, título, descripción;
    - planes: nombre y nombre del proyecto;
    - proyectos: ID y nombre.
- **Cliente:** `#buscador-global` (`role="combobox"`, `aria-expanded`, `aria-controls="buscador-resultados"`) y `#buscador-resultados` (`role="listbox"`, opciones con `role="option"`).
  - Espera 300 ms después de la última tecla antes de buscar.
  - Flechas arriba y abajo para moverse, Enter para abrir, Escape para cerrar.
  - "Ver todos los acuerdos" abre `navegarA('acuerdos')` con `FILTRO_TEXTO_ACUERDOS = texto`.
  - Las respuestas viejas se descartan (`SEQ_BUSQUEDA`).

- [ ] **Pruebas (backend):**
  - Encuentra por ID, folio y título, sin importar acentos.
  - Un Operador no encuentra tareas de otra subdirección ni planes que no ve, y su lista de proyectos queda vacía.
  - Con 1 carácter devuelve vacío.
  - Caracteres especiales no fallan.
  - Tope de 6 y `hayMasAcuerdos`.
- [ ] **Pruebas (cliente):**
  - Resultados agrupados.
  - Navegación con teclado.
  - Enter abre la tarea o el plan.
  - "Ver todos" lleva el texto al filtro de *Acuerdos*.
  - Escapado.
  - Una respuesta vieja no pisa la nueva.
- [ ] RED → implementar → verde → commit.

### Task 5: Acuerdos global

**Files:** `Code.gs` (`listarAcuerdos_` agrega `Asignados`, `NombrePlan`, `ColorPlan`, `NombreColumna`, `NombreProyecto`), `Acuerdos.html`, `JavaScript.html` (`renderizarTablaAcuerdos`, `filtrarAcuerdos`, `limpiarFiltrosAcuerdo`). Tests: `tests/acuerdos-global.test.js`.

**Interfaces:**
- **Filtros:**
  - `filtrarAcuerdosGlobal(acuerdos, filtros, hoyISO)`;
  - `filtros = {texto, idPlan, idProyecto, asignado, estatus, prioridad, subdireccion, jefatura, vencimiento}`;
  - `vencimiento` funciona igual que en la Lista del plan;
  - el orden se conserva: el servidor manda y el cliente solo filtra.
- **Columnas de la tabla:** ID/Folio, Título (y descripción corta), Plan (punto de color y enlace), Columna, Asignados, Prioridad, Estatus, Avance, Fecha límite, Acciones (se conservan las de hoy por rol).
- **Contador:** `#acuerdos-conteo` muestra "N de M acuerdos".
- **Filtros viejos:** se descartan si ya no tienen opción, igual que en la Fase 4.
- Al entrar, `FILTRO_TEXTO_ACUERDOS` se aplica y se limpia.

- [ ] **Pruebas (backend):** `listarAcuerdos` trae `NombrePlan` y `Asignados`, y sigue respetando la visibilidad.
- [ ] **Pruebas (cliente):**
  - Cada filtro funciona por separado y combinado con otros.
  - Se ve el conteo.
  - Enlace al plan.
  - Acciones por rol: Operador y Jefatura tienen cambiar estatus, el Administrador tiene editar, el Lector ninguna.
  - "Limpiar".
  - Escapado.
- [ ] RED → implementar → verde → commit.

### Task 6: Mover a otro plan

**Files:** `Planner.gs` (`moverTareaAPlan_(idAcuerdo, idPlanDestino, idColumnaDestino, version)`, `planesDestinoParaMover_(idAcuerdo)`), `Code.gs` (acciones `moverTareaAPlan` y `listarPlanesDestino`), `JavaScriptPlanner.html` (botón y modal en el panel), `DetalleAcuerdo.html` (modal `#modalMoverPlan`). Tests: `tests/mover-plan.test.js`.

**Interfaces:**
- **Permisos:**
  - Solo Administrador y Operador.
  - La tarea debe ser visible y estar autorizada para editar.
  - Si quien mueve no es Administrador, la tarea no puede estar cerrada.
- **Destino:**
  - El plan debe estar activo, ser distinto del actual y la persona debe poder crear tareas en él: Administrador, Propietario o Miembro (la misma regla que `crearTareaEnColumna_`).
  - La columna debe pertenecer al plan destino.
- **Concurrencia:** la versión debe coincidir con `Fecha_Modificación`.
- **Al mover:**
  - Se escriben `ID_Plan`, `ID_Columna`, `Orden_Columna` (al final de la columna) y `Fecha_Modificación`.
  - Si el destino es un plan de proyecto, también `ID_Proyecto`.
  - Se borran sus filas en `Etiquetas_Tarea`.
  - Se agrega un comentario de evento ("Movida del plan X al plan Y").
- **Respuesta:** `{success, version}`.
- `listarPlanesDestino(idAcuerdo) -> [{ID_Plan, Nombre, Color, columnas:[{ID_Columna,Nombre}]}]`.

- [ ] **Pruebas:**
  - El camino feliz entre plan libre y plan de proyecto ajusta el proyecto y quita las etiquetas.
  - Rechaza a la Jefatura y al Lector, un plan archivado, el mismo plan, una columna ajena y una versión vieja.
  - Rechaza una tarea cerrada si quien mueve es Operador.
  - Rechaza un plan destino donde el Operador no es miembro.
  - `listarPlanesDestino` solo devuelve planes válidos.
  - Cliente: el botón aparece solo con el permiso `mover`; el modal envía la acción y recarga el detalle.
- [ ] RED → implementar → verde → commit.

### Task 7: Documentación, revisión y actualización de la rama

- [ ] README: menú, buscador, migas, *Acuerdos* global, mover entre planes y tema.
- [ ] `npm test` en verde y superficie pública sin cambios.
- [ ] Revisión independiente; correcciones con RED→GREEN.
- [ ] Integrar en `feature/sistema-acuerdos-direccion-11160899700148516015` (PR #32) y hacer push.
