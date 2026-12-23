# Inventario Físico SMR

Levantamiento de bienes con Google Apps Script y Google Sheets.

- **Personal de campo:** entra a la app web con puesto (LEV-01), PIN y nombre. No necesita cuenta de Google. Solo ve los bienes de sus áreas, sin importes.
- **Administración:** se abre desde la hoja, en el menú **Inventario SMR > Administrar**. Entra quien pueda editar la hoja.

## Instalar o actualizar

1. Haga una copia de la hoja y trabaje primero en la copia.
2. Deje la hoja compartida **solo con administradores**. El personal de campo no la necesita.
3. En la hoja, abra **Extensiones > Apps Script**.
4. En **Configuración del proyecto**, active «Mostrar el archivo de manifiesto appsscript.json».
5. Reemplace el contenido del proyecto con estos archivos:
   - `appsscript.json`
   - Secuencias de comandos: `Code`, `Datos`, `Puestos`, `Levantamiento`, `Fotos`, `Admin`
   - HTML: `Index`, `JavaScript`, `Comun`, `Styles`, `Panel`, `PanelJs`
6. Recargue la hoja. Abra **Inventario SMR > Administrar** y autorice los permisos. Esto crea las pestañas y columnas que falten, sin mover ni borrar las existentes.
7. En Apps Script elija **Implementar > Nueva implementación > Aplicación web**:
   - **Ejecutar como:** Yo.
   - **Quién tiene acceso:** Cualquier persona.

   Si «Cualquier persona» no aparece, su organización lo bloquea; pida a su administrador de Google Workspace que lo habilite.
8. Archive las implementaciones anteriores en **Gestionar implementaciones**: siguen funcionando con el código viejo hasta que lo haga.

## Preparar un levantamiento

1. **Carga de Excel:** suba el inventario. La columna `UBICACION` define las áreas.
2. **Puestos > Crear puesto:** indique usuario, áreas y fecha de cierre. Copie el PIN; se muestra una sola vez.
3. Entregue en persona la dirección de la app, el puesto y el PIN.

## Cambiar de persona

1. En **Puestos**, elija **Relevar**. La persona anterior pierde el acceso de inmediato.
2. Entregue el PIN nuevo a quien sigue. Entra con el mismo puesto y su propio nombre.

El avance continúa donde se quedó. Cada bien y cada línea de la bitácora conservan el nombre de quien los registró. El nombre lo declara la persona, así que entregue el PIN solo a quien corresponda.

## Reglas

- Un bien cuenta como levantado cuando tiene `ESTADO_REAL`. «No localizado» también cuenta.
- El área sale de `UBICACION` (patrimonio), no de la ubicación real, para que un bien no cambie de puesto al registrarlo.
- Cinco intentos fallidos bloquean el puesto 15 minutos; un relevo lo desbloquea y la bitácora lo registra. Si alguien externo bloquea puestos a propósito, use nombres difíciles de adivinar, como `LEV-01-K7Q`.
- La carga de Excel corrige datos de patrimonio, pero no cambia lo levantado en campo.
- Las sesiones duran 8 horas y solo hay una por puesto.
- Los bienes sin registro o de otra área llegan a **Hallazgos** para que la administración decida.

## Fotos

Se guardan en la carpeta privada «Inventario SMR - Fotos (privada)» del propietario. Para que otros administradores las vean desde el panel, comparta la carpeta con ellos.

Si usó la versión anterior, abra **Fotos antiguas > Hacer privadas las fotos** con la cuenta que las subió.

## Pruebas

```bash
npm install
npm test
```

Las pruebas ejecutan los archivos reales contra un Google Sheets simulado.
