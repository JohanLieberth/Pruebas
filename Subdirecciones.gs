/**
 * Control Machete - CRUD and Management for Subdirecciones
 */

function obtenerSubdirecciones(token) {
  try {
    var session = requireAuth_(token);
    var list = getSheetObjects_('Subdirecciones');

    var data = list.map(function(s) {
      return {
        SubdireccionID: s.SubdireccionID,
        Nombre: s.Nombre,
        Activa: String(s.Activa).toUpperCase() === 'TRUE' || s.Activa === true,
        FechaCreacion: s.FechaCreacion
      };
    });

    return { success: true, data: data };
  } catch (e) {
    return { success: false, message: e.message };
  }
}

function guardarSubdireccion(token, subdireccionData) {
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(10000);
    var session = requireAuth_(token, 'administrador');

    subdireccionData = subdireccionData || {};
    var nombre = textoReq_(subdireccionData.nombre, 'Nombre', 200);

    var sheet = getSheetSafe_('Subdirecciones');
    var list = getSheetObjects_('Subdirecciones');
    var isEdit = !!subdireccionData.subdireccionID;

    // Check duplicate name
    for (var i = 0; i < list.length; i++) {
      if (String(list[i].Nombre).toLowerCase().trim() === nombre.toLowerCase()) {
        if (!isEdit || list[i].SubdireccionID !== subdireccionData.subdireccionID) {
          return { success: false, message: 'Ya existe una subdirección con ese nombre.' };
        }
      }
    }

    if (isEdit) {
      var target = null;
      for (var j = 0; j < list.length; j++) {
        if (list[j].SubdireccionID === subdireccionData.subdireccionID) {
          target = list[j];
          break;
        }
      }

      if (!target) {
        return { success: false, message: 'Subdirección no encontrada.' };
      }

      sheet.getRange(target._rowIndex, 2).setValue(celda_(nombre));
      sheet.getRange(target._rowIndex, 3).setValue(subdireccionData.activa !== false);

      logAccion_(session.email, 'Editar Subdirección', 'Subdirección editada: ' + subdireccionData.nombre);
      return { success: true, message: 'Subdirección actualizada exitosamente.' };
    } else {
      var newID = siguienteId_(list, 'SubdireccionID', 'SUB-');
      sheet.appendRow([
        newID,
        celda_(nombre),
        subdireccionData.activa !== false,
        new Date().toISOString()
      ]);

      logAccion_(session.email, 'Crear Subdirección', 'Nueva subdirección agregada: ' + subdireccionData.nombre);
      return { success: true, message: 'Subdirección creada exitosamente.' };
    }
  } catch (e) {
    return { success: false, message: e.message };
  } finally {
    lock.releaseLock();
  }
}

function cambiarEstadoSubdireccion(token, subdireccionID, activa) {
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(10000);
    var session = requireAuth_(token, 'administrador');

    var list = getSheetObjects_('Subdirecciones');
    var target = null;
    for (var i = 0; i < list.length; i++) {
      if (list[i].SubdireccionID === subdireccionID) {
        target = list[i];
        break;
      }
    }

    if (!target) {
      return { success: false, message: 'Subdirección no encontrada.' };
    }

    var sheet = getSheetSafe_('Subdirecciones');
    sheet.getRange(target._rowIndex, 3).setValue(activa === true);

    logAccion_(session.email, 'Cambiar Estado Subdirección', 'Subdirección ' + subdireccionID + ' activa: ' + activa);
    return { success: true, message: 'Estado de subdirección modificado.' };
  } catch (e) {
    return { success: false, message: e.message };
  } finally {
    lock.releaseLock();
  }
}
