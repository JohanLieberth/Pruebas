# Diseño: Sistema de Acuerdos → Planner de Dirección

**Fecha:** 2026-12-09 · **Estado:** borrador para aprobación · **Rama:** `feature/planner-acuerdos` (parte de `feature/sistema-acuerdos-direccion-…`, PR #32)

## 1. Intención

El Sistema de Acuerdos de Dirección se creó pensando en crecerlo hasta una herramienta parecida a Microsoft Planner. Hoy organiza el trabajo como **Proyecto → Minuta → Acuerdo**, con una tabla de acuerdos y un detalle por acuerdo. La meta es organizarlo como Planner: **planes con columnas (buckets) y tareas en tarjetas**, con varias vistas. Debe seguir siendo el lugar oficial donde se registran y siguen los acuerdos de Dirección.

## 2. Metas, no-metas y anti-metas

**Metas**
- Cada acuerdo pasa a ser una **tarea** dentro de un **plan** y una **columna**, visible en un tablero tipo Planner.
- Las tareas ganan **checklist, etiquetas de color, varios asignados reales y adjuntos**.
- Se conservan todas las capacidades actuales: minutas, folios, reglas de estatus, motivo al cerrar o reabrir, avance, prórrogas, control de versión, historial, recordatorios, KPIs, roles y la seguridad ya corregida.
- Vistas: **Mis tareas, Tablero, Lista, Calendario y Gráficos**.
- Se migran los datos existentes sin perder ID, historial ni enlaces.

**No-metas (en esta fase)**
- No hay integración con Google Calendar, Google Tasks, Google Chat ni Gemini (el prototipo de la rama `feature/planner-web-app` sí las tenía).
- No hay vista Gantt/cronograma (queda para una fase futura).
- No se cambia de plataforma (sigue en Apps Script + Sheets).
- No hay edición en tiempo real entre usuarios: cada uno ve los cambios al recargar o al volver a la vista.

**Anti-metas (sería un fracaso aunque "funcione")**
- Perder o duplicar acuerdos al migrar, o romper sus ID (aparecen en correos, minutas y PDFs ya enviados).
- Reabrir alguno de los huecos de seguridad corregidos: funciones públicas, XSS, acceso a tareas ajenas o inyección de fórmulas.
- Que una persona vea tareas o planes que hoy no podría ver.
- Que la app quede inutilizable a mitad del camino: cada fase debe poder desplegarse por sí sola.

## 3. Restricciones

- Google Apps Script V8 + HtmlService. Base de datos en Google Sheets. La Web App se ejecuta como la cuenta propietaria.
- Solo `doGet`, `include` y `ejecutarAccion` son invocables desde el navegador. Toda acción nueva se agrega a la lista blanca de `ejecutarAccion` y valida sesión, rol y acceso al objeto.
- El HTML se construye con `html\`...\``/`js()`. Lo escrito en Sheets pasa por `sanearCelda_`/`construirFila_`. Las escrituras usan `conBloqueo_`.
- Cuotas de Apps Script: unos 6 min por ejecución, MailApp ~100 correos/día en cuentas personales y ~1,500 en Workspace. Sheets se vuelve lento con lecturas completas de hojas grandes, así que se diseña para unas 5,000 tareas activas.
- Las librerías de CDN se cargan con SRI.
- Las pruebas (`npm test`) deben seguir pasando y crecer con cada fase.

## 4. Enfoques considerados

| Enfoque | A favor | En contra |
|---|---|---|
| **A. Evolucionar la app actual por fases** (elegido) | Conserva seguridad, pruebas, minutas y datos. Cada fase es desplegable. | Sheets limita la escala; se mitiga con una capa de acceso a datos. |
| B. Partir del prototipo `feature/planner-web-app` | El tablero y el Gantt ya existen. | Su seguridad hay que rehacerla completa, no tiene pruebas, pide permisos amplios y mezcla dos estilos de código. |
| C. Rehacer en otra plataforma (Firebase, etc.) | Escala sin límites. | Requiere hosting y otra autenticación, y es varias veces más trabajo. |

**Elegido: A** (lo decidió el usuario el 2026-12-09). Del prototipo B solo se toman ideas visuales (diseño de tarjetas, columnas y uso de SortableJS).

## 5. Modelo de datos

Las hojas existentes se conservan y se agregan hojas nuevas. **La hoja `Acuerdos` sigue siendo la hoja de tareas**, así se conservan sus ID y no se rompen las referencias. A partir de ahora "tarea" y "acuerdo" son lo mismo.

### 5.1 Hojas nuevas

- **Planes**: `ID_Plan`, `Nombre`, `Descripción`, `Color`, `Origen` (`Proyecto` | `Libre`), `ID_Proyecto`, `Estatus` (`Activo` | `Archivado`), `Creado_Por`, `Fecha_Creación`.
- **Columnas**: `ID_Columna`, `ID_Plan`, `Nombre`, `Orden`.
- **Miembros_Plan**: `ID_Plan`, `Tipo` (`Usuario` | `Subdirección`), `Valor` (correo o nombre de subdirección), `Rol_Plan` (`Propietario` | `Miembro` | `Lector`).
- **Asignaciones**: `ID_Acuerdo`, `Correo`, `Fecha_Asignación`, `Asignado_Por`. Una fila por persona asignada.
- **Checklist**: `ID_Item`, `ID_Acuerdo`, `Texto`, `Completado` (`Sí`/`No`), `Orden`, `Completado_Por`, `Fecha_Completado`.
- **Etiquetas**: `ID_Etiqueta`, `ID_Plan`, `Nombre`, `Color` (paleta fija de 8 colores).
- **Etiquetas_Tarea**: `ID_Acuerdo`, `ID_Etiqueta`.
- **Adjuntos**: `ID_Adjunto`, `ID_Acuerdo`, `Nombre`, `ID_Archivo_Drive`, `Tamaño`, `Subido_Por`, `Fecha`.

### 5.2 Columnas nuevas en `Acuerdos`

`ID_Plan`, `ID_Columna`, `Orden_Columna` (número para ordenar las tarjetas dentro de la columna), `Título` (texto corto para la tarjeta, máx. 120 caracteres; *decisión de diseño:* Planner separa título y descripción, y hoy solo existe la descripción).

Se conservan sin cambios: `Responsables` (texto histórico; deja de editarse, la fuente de verdad pasa a ser `Asignaciones`), `Subdirección_Asignada` y `Jefaturas_Asignadas` (siguen siendo la asignación por área), `Estatus` (= progreso), `Avance`, fechas, cierre, etc.

### 5.3 Migración (idempotente, desde el editor)

Función `migrarAPlanner()`, pública con `exigirEjecucionDesdeEditor_()`. Puede ejecutarse varias veces sin duplicar nada.

1. Crea las hojas y columnas nuevas (`setup()` lo hace también).
2. Por cada **Proyecto** crea un **Plan** (`Origen=Proyecto`, mismo nombre y descripción) y, si no existe, un plan **"Acuerdos sin proyecto"** para los acuerdos sin `ID_Proyecto`.
3. Cada plan recibe las columnas **"Acuerdos de minuta"** e **"Acuerdos individuales"**.
4. Cada acuerdo recibe `ID_Plan` según su proyecto y `ID_Columna` según su `Origen`. `Orden_Columna` sigue el orden por fecha límite.
5. `Título` = las primeras ~80 letras de la descripción (cortado en palabra completa).
6. `Responsables` se convierte en filas de **Asignaciones** usando `correosDeLista_`. Los nombres que no se resuelven a un correo se quedan solo en `Responsables` y la migración los lista en el registro de ejecución para corregirlos a mano.
7. **Miembros del plan:** las subdirecciones presentes en los acuerdos del plan, como `Miembro`; el creador del proyecto, como `Propietario`.
8. Al final escribe un resumen (planes, columnas, tareas migradas, nombres sin resolver) y no borra nada.

## 6. Permisos

Reglas de visibilidad y edición (decididas por el usuario en 10.1 y 10.2):

- **Administrador:** ve y edita todo; crea, edita y archiva cualquier plan.
- **Crear planes:** Administrador y **Operador**. El Operador queda como `Propietario` del plan, y su subdirección se agrega como `Miembro`. El propietario puede editar el plan, administrar sus columnas y etiquetas, y archivarlo.
- **Ver un plan:** el usuario es miembro directo, pertenece a una subdirección miembro, o tiene al menos una tarea visible en él.
- **Ver una tarea:** **ser miembro del plan NO amplía la visibilidad.** Dentro de cualquier plan, cada persona ve solo las tareas que hoy podría ver (`esAcuerdoVisible_`) más las tareas donde está en `Asignaciones`. Un plan puede verse "incompleto" para un miembro; es intencional.
- **Editar en un plan:** se mantienen los permisos por rol que ya existen (Operador: estatus, avance y asignación de áreas; Jefatura: estatus y avance) y se agrega: **marcar elementos del checklist, comentar y subir adjuntos** para cualquiera con acceso de edición a la tarea.
- **Mover tarjetas entre columnas y reordenarlas:** Administrador y Operador con acceso a la tarea.
- **Crear tareas desde el tablero:** Administrador y Operador (como hoy con los acuerdos individuales).
- **Lector:** solo lectura en todo.

Toda acción nueva valida el acceso al plan o a la tarea en el servidor, no solo en la interfaz.

## 7. Interfaz

Navegación: **Mis tareas · Planes · Minutas · Gráficos** (+ Usuarios y Catálogos para Administrador). "Acuerdos" y "Dashboard" se integran en estas vistas.

- **Mis tareas:** tareas donde estoy asignado, agrupadas en Vencidas / Hoy / Esta semana / Después / Sin fecha. Es la página de inicio para Operador y Jefatura.
- **Planes:** tarjetas de planes (nombre, color, % de tareas cumplidas, número de vencidas). El Administrador puede crear, editar y archivar.
- **Plan → pestañas Tablero | Lista | Calendario | Gráficos:**
  - **Tablero:** columnas con tarjetas. Cada tarjeta muestra título (inicio de la descripción), etiquetas de color, iniciales de asignados, barra de avance, fecha (roja si está vencida), checklist "2/4" y clip si tiene adjuntos. Arrastrar y soltar con **SortableJS** (CDN + SRI). Botón "+ Agregar tarea" en cada columna. Administrador: agregar, renombrar, reordenar y eliminar columnas (solo si están vacías).
  - **Lista:** la tabla de acuerdos actual, filtrada al plan, con filtros por etiqueta, asignado, progreso y vencimiento.
  - **Calendario:** cuadrícula mensual con las tareas en su fecha límite; al hacer clic se abre la tarea.
  - **Gráficos:** por progreso, por columna, por asignado y vencidas (Chart.js, como el dashboard actual).
- **Panel de tarea (modal grande, reemplaza "Detalle de acuerdo"):** encabezado con progreso, prioridad y fechas; asignados (selector de usuarios activos); áreas; etiquetas; descripción; checklist con casilla para marcar, agregar y reordenar; adjuntos; historial y comentarios (los actuales). Se mantiene el control de versión al guardar.
- **Minutas:** sin cambios de flujo. Al guardar una minuta, el formulario pide **plan y columna destino** para sus acuerdos (por defecto, el plan del proyecto y la columna "Acuerdos de minuta").

## 8. Fases de entrega

Cada fase queda desplegable, probada (`npm test`) y en su propio commit.

1. **Modelo y migración:** hojas nuevas, capa de acceso a datos (`repo` por hoja con lectura cacheada por ejecución), `migrarAPlanner()`, permisos de planes y backend de planes y columnas. La interfaz actual sigue funcionando.
2. **Tablero y Mis tareas:** vistas Planes, Tablero (arrastrar y soltar, crear tarjeta, columnas) y Mis tareas; asignados reales; nueva navegación.
3. **Detalle enriquecido:** checklist, etiquetas, adjuntos en Drive, panel de tarea y selección de plan/columna en Minutas.
4. **Lista, Calendario y Gráficos por plan**, y ajuste de los KPIs globales.

### 7.1 Decisiones de diseño tomadas (revisables)

- **Proyectos y Planes:** un plan de origen Proyecto *es* ese proyecto. Crear un proyecto crea su plan, y editar el plan edita nombre, descripción y etapa del proyecto. La vista "Proyectos" desaparece de la navegación y queda dentro de "Planes". La hoja `Proyectos` se conserva porque las minutas la referencian.
- **No se borran tareas:** se cancelan (estatus "Cancelado"), igual que hoy. Los planes se archivan, no se borran.
- **Mis tareas para Jefatura:** además de las tareas asignadas personalmente, un grupo "De mi área" con las tareas de su jefatura.
- **Jefatura no mueve tarjetas** entre columnas (coherente con sus permisos actuales); sí marca checklist, comenta y sube adjuntos.
- **Adjuntos:** se guardan en una carpeta de Drive de la cuenta propietaria (`Planner Acuerdos/<ID_Plan>`), con scope `drive.file` y máximo 10 MB por archivo. Puede borrarlos quien los subió o un Administrador. La descarga se hace a través de la app: se valida el acceso a la tarea y nunca se comparte el archivo públicamente.
- **Correos:** se mantienen los tres casos actuales (acuerdo cumplido, recordatorio manual, minuta en PDF) más los recordatorios automáticos opcionales. **No** hay correo al asignar (10.3). Los recordatorios y el aviso de cumplido se envían también a las personas en `Asignaciones`.

## 9. Lo que se deja a quien construye

- Nombres internos de funciones y estructura de archivos, siguiendo las convenciones actuales (sufijo `_`, `ejecutarAccion`, `html\`\``).
- Detalles visuales dentro del estilo actual (Bootstrap 5 + colores institucionales).
- Estrategia de reordenamiento (`Orden_Columna` con huecos de 1000 y renumeración cuando sea necesario).
- Cómo se cachean las lecturas dentro de una ejecución.

## 10. Decisiones del usuario (2026-12-09)

1. **Visibilidad dentro de un plan:** cada persona ve solo las tareas que hoy podría ver; pertenecer al plan no da acceso adicional.
2. **Crear planes:** Administrador y Operador (el Operador como propietario de sus planes).
3. **Aviso al asignar:** no se envía correo; se mantienen solo los casos actuales.
