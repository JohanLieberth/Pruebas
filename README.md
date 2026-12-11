# Sistema de Acuerdos de Dirección - Google Apps Script

Aplicación Web desarrollada en Google Apps Script (V8 runtime + HTMLService) con base de datos en Google Sheets para la digitalización y seguimiento de Proyectos, Minutas, Asistencia, Orden del Día, Acuerdos, Comentarios de Seguimiento y Usuarios.

## 🚀 Características principales
- **Autenticación y Roles:** Inicio de sesión con correo y contraseña, contraseñas almacenadas con hash salado, sesiones aisladas por token y control de acceso por roles (`Administrador`, `Operador`, `Jefatura`, `Lector`).
- **Control de Visibilidad:** Filtrado en el backend según rol, subdirección, jefatura y responsables. Toda modificación valida que el usuario tenga acceso a ese acuerdo en particular.
- **Gestión de Proyectos y Minutas:** Creación y seguimiento con folios secuenciales anuales (`MIN-YYYY-NNN`).
- **Gestión de Acuerdos:** Acuerdos derivados de minutas e individuales (`ACU-` / `ACU-IND-`), semáforo de vencimiento, prioridades, **% de avance**, **fecha de inicio**, **prórrogas con historial** y **reglas de cambio de estatus**.
- **Notificaciones:** Correo al cumplirse un acuerdo, recordatorio manual (con espera mínima de 10 min por acuerdo) y **recordatorios automáticos diarios opcionales** para acuerdos vencidos o por vencer (≤ 3 días).
- **Seguimiento:** Línea de tiempo por acuerdo con comentarios y eventos del sistema (cambios de estatus, prórrogas, recordatorios) diferenciados por la columna `Tipo`.
- **Catálogos Dinámicos:** Dependencias, Subdirecciones, Jefaturas (con subdirección padre), Etapas, Prioridades y Estatus.

---

## 🛠️ Instrucciones de Despliegue

1. **Crear Proyecto en Google Apps Script** y copiar `Code.gs`, `appsscript.json` y todos los `.html` (no se necesitan `tests/`, `package.json` ni `qr_generator.py`; con `clasp` ya están excluidos en `.claspignore`).
2. **Vincular la base de datos:** ejecute el script dentro del libro de Sheets o defina la propiedad del script `ACUERDOS_SPREADSHEET_ID` con el ID del libro.
3. **(Opcional) Administrador principal:** defina la propiedad del script `ADMIN_INICIAL_CORREO` (y opcionalmente `ADMIN_INICIAL_NOMBRE`). Si no existe, se usa la cuenta propietaria del script.
4. **Inicialización:** ejecute `setup()` desde el editor. Crea las hojas y columnas, carga catálogos y usuarios iniciales con contraseñas aleatorias que aparecen **sólo en el registro de ejecución**.
5. **Acceso inicial / recuperación:** ejecute `ingresoInicialAdministrador()` desde el editor. Asigna al Administrador principal una contraseña **aleatoria nueva** (se muestra en el registro de ejecución) y genera las contraseñas pendientes del resto de usuarios.
6. **Planner (Fase 1):** ejecute `migrarAPlanner()` desde el editor. Crea un plan por proyecto (más "Acuerdos sin proyecto"), ubica cada acuerdo en la columna "Acuerdos de minuta" o "Acuerdos individuales", convierte los responsables en asignaciones y agrega las subdirecciones como miembros. Puede ejecutarse varias veces sin duplicar nada. Revise en el registro de ejecución la lista `sinResolver`: son responsables registrados sólo con nombre que no se pudieron convertir a correo; corríjalos en el acuerdo.
7. **(Opcional) Recordatorios automáticos:** ejecute `activarRecordatoriosAutomaticos()` (diario a las 8:00 h). Para apagarlos: `desactivarRecordatoriosAutomaticos()`.
8. **Publicación como Web App:** *Desplegar → Nuevo despliegue → Aplicación web*, **Ejecutar como:** `Yo`. Para **Quién tiene acceso** se recomienda `Cualquier usuario del dominio` si la institución usa Google Workspace; `Cualquier usuario` sólo si es indispensable.

### Actualizar una instalación existente (Fase 1 del Planner)
1. Haga una **copia del libro de Sheets** y pruebe primero ahí `migrarAPlanner()` (revise el tiempo de ejecución y la lista `sinResolver`).
2. Copie el código nuevo al proyecto de Apps Script.
3. Ejecute `migrarAPlanner()` desde el editor, de preferencia fuera del horario laboral (mientras corre, otros usuarios pueden recibir "intente de nuevo").
4. Cree la nueva versión del despliegue de la Web App.

Si el código nuevo queda publicado antes de migrar, la app sigue funcionando: las hojas nuevas se crean solas al primer uso y los acuerdos existentes se ubican en planes cuando se ejecute la migración.

> `setup()`, `ingresoInicialAdministrador()`, `migrarAPlanner()`, `activarRecordatoriosAutomaticos()`, `desactivarRecordatoriosAutomaticos()` y `procesarRecordatorios()` son públicas para que el editor y los activadores puedan ejecutarlas, pero verifican que las ejecute la **cuenta propietaria** (o un activador real del proyecto). Desde la Web App fallan.

---

## 📊 Estructura de la Base de Datos
1. **Hoja 1:** Reservada.
2. **Proyectos:** `ID_Proyecto`, `Nombre_Proyecto`, `Descripción`, `Estatus`, `Fecha_Creación`, `Creado_Por`, `Etapa`.
3. **Minutas:** `Folio`, `ID_Proyecto`, `Etapa`, `Nombre_Reunión`, `Fecha`, `Lugar`, `Objetivos`, `Creado_Por`, `Fecha_Creación`.
4. **Asistencia:** `ID_Asistencia`, `Folio_Minuta`, `Nombre`, `Dependencia_Area`, `Cargo`, `Correo Electrónico`, `Asistencia`.
5. **OrdenDelDia:** `ID_Punto`, `Folio_Minuta`, `Número_Punto`, `Descripción_Punto`.
6. **Acuerdos:** `ID_Acuerdo`, `Folio_Minuta`, `Tipo`, `Descripción_Acuerdo`, `Prioridad`, `Solicitantes`, `Responsables`, `Fecha_Límite`, `Subdirección_Asignada`, `Estatus`, `Origen`, `Creado_Por`, `Fecha_Creación`, `Fecha_Modificación`, `ID_Proyecto`, `Jefaturas_Asignadas`, `Fecha_Inicio`, `Avance`, `Fecha_Límite_Original`, `Fecha_Cierre`, `Cerrado_Por`, `Último_Recordatorio`, `ID_Plan`, `ID_Columna`, `Orden_Columna`, `Título`.
7. **Catálogos:** `Tipo`, `Valor`, `Padre`.
8. **Log_Notificaciones:** `ID_Log`, `ID_Acuerdo`, `Correo_Destino`, `Asunto`, `Fecha_Envío`, `Estatus_Envío`.
9. **Comentarios_Seguimiento:** `ID_Comentario`, `ID_Acuerdo`, `Usuario`, `Fecha_Hora`, `Comentario`, `Tipo` (`Comentario`, `Evento_Estatus`, `Evento_Prorroga`, `Evento_Recordatorio`).
10. **Usuarios:** `Correo`, `Nombre`, `Rol`, `Subdirección`, `Activo`, `Jefatura_Departamento`, `Contrasena_Hash`, `Contrasena_Actualizada`.

**Planner** (la hoja `Acuerdos` es la hoja de tareas):

11. **Planes:** `ID_Plan`, `Nombre`, `Descripción`, `Color`, `Origen` (`Proyecto`/`Libre`), `ID_Proyecto`, `Estatus` (`Activo`/`Archivado`), `Creado_Por`, `Fecha_Creación`.
12. **Columnas:** `ID_Columna`, `ID_Plan`, `Nombre`, `Orden`.
13. **Miembros_Plan:** `ID_Plan`, `Tipo` (`Usuario`/`Subdirección`), `Valor`, `Rol_Plan` (`Propietario`/`Miembro`/`Lector`).
14. **Asignaciones:** `ID_Acuerdo`, `Correo`, `Fecha_Asignación`, `Asignado_Por` — fuente de verdad de los responsables.
15. **Checklist** (`ID_Item`, `ID_Acuerdo`, `Texto`, `Completado`, `Orden`, `Completado_Por`, `Fecha_Completado`), **Etiquetas** (`ID_Etiqueta`, `ID_Plan`, `Nombre`, `Color`), **Etiquetas_Tarea** (`ID_Acuerdo`, `ID_Etiqueta`) y **Adjuntos** (`ID_Adjunto`, `ID_Acuerdo`, `Nombre`, `ID_Archivo_Drive`, `Tamaño`, `Subido_Por`, `Fecha`).

### Archivos del backend
- `Code.gs`: núcleo, autenticación, acuerdos, minutas, usuarios, catálogos y KPIs.
- `Repositorio.gs`: acceso a hojas con caché por ejecución (`tabla_`).
- `Planner.gs`: planes, columnas, miembros, asignaciones, tablero, Mis tareas, checklist, etiquetas, destino de minutas y migración.
- `Adjuntos.gs`: adjuntos en Drive (servicio avanzado Drive v3, permiso `drive.file`).
- `JavaScriptPlanner.html` + `Planes.html`, `Tablero.html`, `MisTareas.html`: interfaz del Planner (SortableJS con SRI para arrastrar y soltar).

Las columnas nuevas se agregan automáticamente al final de las hojas existentes (al ejecutar `setup()` o al primer uso); no se pierden datos.

---

## 📋 Reglas de gestión de acuerdos

| Desde \ Hacia | Pendiente | En Proceso | Cumplido | Cancelado |
|---|---|---|---|---|
| **Pendiente** | – | ✔ | ✔ (motivo) | ✔ (motivo) |
| **En Proceso** | ✔ | – | ✔ (motivo) | ✔ (motivo) |
| **Cumplido** | ✖ | Sólo Admin (motivo) | – | ✖ |
| **Cancelado** | Sólo Admin (motivo) | ✖ | ✖ | – |

- Al cerrar se registran `Fecha_Cierre` y `Cerrado_Por`; al cumplir, el avance pasa a 100 %. Al reabrir se limpian.
- Cambiar la fecha límite conserva la fecha original en `Fecha_Límite_Original` y deja un evento de prórroga.
- **Operador:** estatus, avance y asignación de subdirecciones/jefaturas. **Jefatura:** estatus y avance. **Administrador:** todos los campos.
- **Control de versión:** si otra persona modificó el acuerdo mientras se editaba, el guardado se rechaza y se pide recargar.
- Los responsables pueden registrarse por correo o por nombre; los nombres se resuelven a correo con Usuarios, asistentes predeterminados y listas de asistencia.
- Editar una minuta ya no reinicia el estatus de sus acuerdos.

### Navegación, búsqueda y tema (Fase 5)
- **Menú:** Mis tareas · Planes · **Acuerdos** · **Proyectos** · Minutas · Gráficos (+ Usuarios y Catálogos para el Administrador). *Proyectos* lo ven Administrador, Jefatura y Lector (solo el Administrador edita); cada proyecto tiene **Abrir plan**.
- **Buscador** en la barra superior: escriba 2 o más caracteres (ID, folio de minuta, título o descripción de un acuerdo, nombre de un plan o proyecto). Los resultados salen agrupados en Planes, Proyectos y Acuerdos; se navega con flechas, Enter y Escape. *Ver todos los acuerdos* abre la vista Acuerdos con ese texto como filtro. Solo aparece lo que usted ya puede ver.
- **Ruta (migas de pan)** arriba del tablero (*Planes › Proyecto › Plan*) y del detalle (*Acuerdos/Planes/Mis tareas › Plan › ID*); cada parte es un enlace.
- **Planes** separados en *Planes de proyectos* y *Otros planes*, con cuadro para filtrar y la insignia del proyecto en cada tarjeta.
- **Acuerdos y tareas:** todas las tareas visibles de todos los planes, con su plan (enlace al tablero), columna y asignados. Filtros por texto, plan, proyecto (o *Sin proyecto*), persona (o *Sin asignar*), vencimiento, estatus, prioridad, subdirección y jefatura; muestra "N de M acuerdos".
- **Mover a otro plan** (detalle de la tarea, Administrador y Operador): solo a planes activos donde usted puede crear tareas. Se quitan las etiquetas del plan anterior; si el destino es el plan de un proyecto, la tarea pasa a ese proyecto; queda en el historial. Una tarea cerrada solo la mueve un Administrador.
- **Tema 60/30/10:** zafiro `#13285A` (fondo, barra, encabezados), perla `#ECEBE6` (tarjetas, tablas, formularios) y naranja brasa `#FF5A12` (botón principal, opción activa, foco del teclado, "hoy"). Los botones naranjas llevan texto zafiro y todos los pares de color pasan el contraste WCAG AA (lo verifica `tests/tema.test.js`).
- Nuevo archivo de servidor `Busqueda.gs` (súbalo con `clasp push`). No requiere permisos nuevos.

### Vistas del plan e indicadores (Fase 4)
Cada plan tiene las pestañas **Tablero · Lista · Calendario · Gráficos** (todas muestran sólo las tareas que usted puede ver; cambiar de pestaña no recarga datos y la pestaña se conserva al recargar el plan):
- **Lista:** tabla con título, columna, asignados, etiquetas, prioridad, progreso, avance y fecha límite, ordenada por fecha (las tareas sin fecha al final). Filtros por texto, etiqueta, persona (o *Sin asignar*), progreso y vencimiento (*Vencidas*, *Vencen hoy*, *Próximos 7 días*, *Sin fecha*). Clic o Enter en una fila abre la tarea.
- **Calendario:** mes de lunes a domingo con las tareas en su fecha límite (vencidas en rojo, cerradas atenuadas); botones para mes anterior, siguiente y hoy. Indica cuántas tareas no tienen fecha.
- **Gráficos:** progreso (dona), tareas por columna, tareas abiertas por persona y la lista de vencidas. Si Chart.js no carga, las mismas cifras se muestran en tablas.

En **Gráficos** (indicadores generales) la tarjeta *Proyectos* se sustituyó por **Planes activos**, se agregó **Vencidas** y una gráfica **Tareas por plan** (abiertas a tiempo, vencidas y cumplidas de los 10 planes activos con más tareas abiertas). Todos los indicadores respetan la visibilidad de cada usuario.

### Panel de tarea (Fase 3)
El detalle de cada tarea concentra todo lo del Planner:
- **Plan y columna**: se puede mover la tarea a otra columna del plan sin arrastrar (Administrador y Operador).
- **Asignados**, **etiquetas** del plan (Administrador y Operador las aplican; quien administra el plan las crea, edita y elimina desde el tablero, botón *Etiquetas*: máximo 20 por plan, nombre de hasta 40 caracteres).
- **Checklist**: cualquiera con acceso de edición (incluida la Jefatura) marca elementos; Administrador y Operador agregan, eliminan y reordenan (máximo 50 elementos de 500 caracteres).
- **Adjuntos**: subir (máx. 10 MB por archivo; Administrador, Operador y Jefatura), descargar (cualquiera que vea la tarea) y eliminar (quien lo subió o un Administrador; el archivo va a la papelera de Drive). Se guardan en la carpeta `Planner Acuerdos/<ID_Plan>` del Drive de la cuenta propietaria y **nunca se comparten**: la descarga pasa por la app, que valida el acceso.
- Las tarjetas del tablero muestran etiquetas, avance del checklist (☑ n/m) y un clip si hay adjuntos.
- En un plan **archivado** no se crean ni mueven tareas, pero sí se puede seguir trabajando dentro de cada tarea (estatus, checklist, etiquetas, adjuntos, comentarios) hasta cerrarla.
- **Minutas**: al guardar se puede elegir el *plan* y la *columna destino* de los acuerdos nuevos (por defecto, el plan del proyecto y la columna "Acuerdos de minuta"). Editar una minuta no mueve los acuerdos ya existentes.

**Activar adjuntos al actualizar:** en el editor de Apps Script, *Servicios* → agregar **Drive API (v3)** con el identificador `Drive` (el `appsscript.json` ya lo declara), guardar y ejecutar cualquier función desde el editor para **autorizar los nuevos permisos**: `drive.file` (sólo los archivos que crea la app; no da acceso al resto de su Drive) y `script.external_request` (para descargar esos archivos). Después cree una nueva versión del despliegue.

### Navegación (Fase 2)
**Mis tareas · Planes · Minutas · Gráficos** (+ Usuarios y Catálogos para el Administrador). Operador y Jefatura inician en *Mis tareas*; Administrador y Lector, en *Planes*. Desde *Planes* se accede a "Todos los acuerdos" y (Administrador) a "Proyectos".

- **Planes:** tarjetas con % de tareas cumplidas y vencidas. Administrador y Operador crean planes (el Administrador puede vincular el plan a un proyecto nuevo para registrar minutas); el Propietario edita y archiva.
- **Tablero:** columnas con tarjetas (título, avance, fecha —en rojo si está vencida—, iniciales de asignados y estatus). Administrador y Operador **arrastran tarjetas** entre columnas, **agregan tareas** en una columna y **asignan personas**; el Propietario agrega, renombra, reordena (arrastrando el encabezado) y elimina columnas. La Jefatura y el Lector sólo consultan (la Jefatura cambia estatus y avance desde el detalle). Si otra persona movió la tarjeta mientras tanto, se avisa y el tablero se recarga.
- **Mis tareas:** tareas abiertas asignadas a usted agrupadas en Vencidas, Hoy, Esta semana, Después y Sin fecha; la Jefatura ve además "De mi área".
- Asignar personas no envía correo; queda registrado en el historial de la tarea.

### Planes (Fase 1)
- Cada proyecto tiene su plan; los acuerdos nuevos se ubican solos en el plan de su proyecto (o en "Acuerdos sin proyecto", un plan del sistema que no se puede archivar y cuyo nombre está reservado) y en la columna según su origen.
- Pueden crear planes el **Administrador** y el **Operador** (queda como Propietario y su subdirección como Miembro). El Propietario administra el plan, sus columnas y sus miembros.
- **Pertenecer a un plan no da acceso a más tareas**: dentro de un plan cada persona ve sólo las tareas que ya podía ver o en las que está asignada.
- Una columna sólo se elimina si no tiene ninguna tarea (aunque sean tareas que su dueño no ve) y un plan conserva al menos una columna. Los planes se archivan, no se borran.

---

## 🔐 Seguridad y autenticación

- **Superficie mínima:** sólo `doGet`, `include` (con lista blanca de vistas) y `ejecutarAccion` son invocables desde el navegador; el resto de funciones termina en `_` y es privada. `ejecutarAccion` sólo despacha acciones de una lista explícita y cada una valida sesión, rol y acceso al acuerdo.
- **Sin credenciales en el código:** no hay correos ni hashes fijos; las contraseñas iniciales son aleatorias y sólo se muestran en el registro de ejecución.
- Contraseñas guardadas como `sha256$<iteraciones>$<salt>$<hash>` (10 000 rondas). Sesión con token aleatorio guardado en `sessionStorage`; el servidor revalida usuario, rol y estado en cada llamada. La caché de usuarios no guarda hashes.
- El inicio de sesión responde igual para usuario inexistente, sin contraseña o contraseña incorrecta, y bloquea 5 min tras 5 intentos.
- **XSS:** la interfaz construye todo el HTML con la plantilla `html\`...\`` que escapa cada valor; los argumentos de `onclick` usan `js(...)`. El PDF de minutas también escapa los datos.
- **Inyección de fórmulas:** todo texto escrito en Sheets que empiece con `= + - @` se guarda como texto.
- La app no puede incrustarse en sitios de terceros (sin `ALLOWALL`). Bootstrap, Bootstrap Icons y Chart.js se cargan con **SRI** (`integrity`).

---

## 🧪 Pruebas

Las pruebas corren en Node.js sobre un simulador de Apps Script (hojas en memoria, propiedades, caché, bloqueo, correo y activadores) y un DOM simulado para la interfaz:

```bash
npm install
npm test
```

Cubren: superficie pública, protección de funciones de mantenimiento, login, autorización por acuerdo, inyección de fórmulas y HTML, reglas de estatus, prórrogas, control de versión, edición de minutas, recordatorios y KPIs.
