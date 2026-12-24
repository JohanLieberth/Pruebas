# Guía de instalación - Sistema de Gestión de Contratos

## 1. Copiar los archivos
En el Google Sheet abra **Extensiones > Apps Script** y copie estos archivos con el mismo nombre:

- `Código.gs`
- `Comun.html`
- `Estilos.html`
- `Login.html`
- `listaRegistros.html`
- `panelContrato.html`
- `dashboardKPI.html`
- `Bitacora.html`
- `Usuarios_Admin.html`
- `Configuracion.html`

**Si actualiza una versión anterior:** haga primero una copia del Google Sheet, reemplace los archivos, agregue `Comun.html` y `Estilos.html` (son nuevos) y elimine `gestionDocumental.html`. Los contratos se conservan.

## 2. Preparar antes de publicar (obligatorio)
1. Recargue el Google Sheet. Aparecerá el menú **Gestión de Contratos**.
2. Elija **Preparar para publicar** y autorice los permisos. Esta opción:
   - crea las hojas y columnas que falten, sin borrar datos;
   - cifra las contraseñas que estaban en texto plano;
   - bloquea las cuentas que usen las contraseñas de prueba;
   - crea o restablece un Administrador y muestra su contraseña temporal una sola vez.
3. En la hoja `DIAS_INHABILES` capture los días festivos, uno por fila en la columna FECHA.
4. En **Archivo > Configuración** del Google Sheet confirme que la zona horaria sea la de Mérida.

Si sus usuarios estaban en otro archivo llamado "Jurídico", copie su hoja `Usuarios_Admin` a este Google Sheet **antes** del paso 2. La app ya no busca usuarios en otros archivos de Drive.

## 3. Publicar
1. En Apps Script elija **Implementar > Nueva implementación > Aplicación web**. Si ya tenía una, use **Administrar implementaciones > Editar > Nueva versión** para conservar el mismo enlace.
2. **Ejecutar como:** Yo.
3. **Quién tiene acceso:** la opción más cerrada que le funcione. Si todos tienen cuenta de su organización, elija su organización en lugar de "Cualquier persona".
4. No comparta el Google Sheet con los usuarios de la app: quien pueda editarlo se salta los permisos.

## 4. Comprobar
1. Entre con el Administrador y cambie su contraseña temporal en **Usuarios** (tendrá que volver a entrar).
2. Cree un contrato de prueba, edítelo y elimínelo.
3. Entre con un Auditor y confirme que solo puede consultar.

## Roles
| Acción | Administrador | Supervisor | Auditor |
|---|---|---|---|
| Consultar contratos y dashboard | Sí | Sí | Sí |
| Crear y editar contratos | Sí | Sí | No |
| Eliminar contratos | Sí | No | No |
| Usuarios, Bitácora y Configuración | Sí | No | No |

## Regla de días hábiles
Se cuentan de lunes a viernes, incluidos el día inicial y el final, sin los de `DIAS_INHABILES`. Una etapa iniciada y sin terminar se mide contra la fecha de hoy.

- **Estándar:** verde hasta 3, amarillo hasta 5, rojo desde 6.
- **Secretaría Municipal:** verde hasta 5, amarillo hasta 9, rojo desde 10.

Los límites se cambian en la pantalla **Configuración**.

## Cambiar los colores
Todos los colores están al inicio de `Estilos.html`, en `:root`. Verde, ámbar y rojo se reservan para el semáforo de tiempos.

## Recuperar el acceso
- Cinco intentos fallidos bloquean la cuenta 15 minutos.
- Si ningún Administrador puede entrar, use de nuevo **Preparar para publicar**.
- Si hace una copia del Google Sheet, las contraseñas no funcionarán en la copia; use también esa opción.
