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
6. **(Opcional) Recordatorios automáticos:** ejecute `activarRecordatoriosAutomaticos()` (diario a las 8:00 h). Para apagarlos: `desactivarRecordatoriosAutomaticos()`.
7. **Publicación como Web App:** *Desplegar → Nuevo despliegue → Aplicación web*, **Ejecutar como:** `Yo`. Para **Quién tiene acceso** se recomienda `Cualquier usuario del dominio` si la institución usa Google Workspace; `Cualquier usuario` sólo si es indispensable.

> `setup()`, `ingresoInicialAdministrador()`, `activarRecordatoriosAutomaticos()`, `desactivarRecordatoriosAutomaticos()` y `procesarRecordatorios()` son públicas para que el editor y los activadores puedan ejecutarlas, pero verifican que las ejecute la **cuenta propietaria** (o un activador real del proyecto). Desde la Web App fallan.

---

## 📊 Estructura de la Base de Datos
1. **Hoja 1:** Reservada.
2. **Proyectos:** `ID_Proyecto`, `Nombre_Proyecto`, `Descripción`, `Estatus`, `Fecha_Creación`, `Creado_Por`, `Etapa`.
3. **Minutas:** `Folio`, `ID_Proyecto`, `Etapa`, `Nombre_Reunión`, `Fecha`, `Lugar`, `Objetivos`, `Creado_Por`, `Fecha_Creación`.
4. **Asistencia:** `ID_Asistencia`, `Folio_Minuta`, `Nombre`, `Dependencia_Area`, `Cargo`, `Correo Electrónico`, `Asistencia`.
5. **OrdenDelDia:** `ID_Punto`, `Folio_Minuta`, `Número_Punto`, `Descripción_Punto`.
6. **Acuerdos:** `ID_Acuerdo`, `Folio_Minuta`, `Tipo`, `Descripción_Acuerdo`, `Prioridad`, `Solicitantes`, `Responsables`, `Fecha_Límite`, `Subdirección_Asignada`, `Estatus`, `Origen`, `Creado_Por`, `Fecha_Creación`, `Fecha_Modificación`, `ID_Proyecto`, `Jefaturas_Asignadas`, `Fecha_Inicio`, `Avance`, `Fecha_Límite_Original`, `Fecha_Cierre`, `Cerrado_Por`, `Último_Recordatorio`.
7. **Catálogos:** `Tipo`, `Valor`, `Padre`.
8. **Log_Notificaciones:** `ID_Log`, `ID_Acuerdo`, `Correo_Destino`, `Asunto`, `Fecha_Envío`, `Estatus_Envío`.
9. **Comentarios_Seguimiento:** `ID_Comentario`, `ID_Acuerdo`, `Usuario`, `Fecha_Hora`, `Comentario`, `Tipo` (`Comentario`, `Evento_Estatus`, `Evento_Prorroga`, `Evento_Recordatorio`).
10. **Usuarios:** `Correo`, `Nombre`, `Rol`, `Subdirección`, `Activo`, `Jefatura_Departamento`, `Contrasena_Hash`, `Contrasena_Actualizada`.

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
