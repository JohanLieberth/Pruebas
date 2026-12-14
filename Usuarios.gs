/**
 * Control Machete - CRUD and Management for Usuarios
 */

function obtenerUsuarios(token) {
  try {
    requireAuth_(token, 'administrador');
    var users = getSheetObjects_('Usuarios');
    var subdirecciones = getSheetObjects_('Subdirecciones');
    var subMap = {};
    subdirecciones.forEach(function(s) {
      subMap[s.SubdireccionID] = s.Nombre;
    });

    var safeUsers = users.map(function(u) {
      return {
        UsuarioID: u.UsuarioID,
        Email: u.Email,
        Nombre: u.Nombre,
        Rol: u.Rol,
        SubdireccionID: u.SubdireccionID,
        NombreSubdireccion: subMap[u.SubdireccionID] || 'N/A',
        Activo: esActivo_(u.Activo),
        FechaCreacion: u.FechaCreacion,
        FechaModificacion: u.FechaModificacion,
        CreadoPor: u.CreadoPor
      };
    });

    return { success: true, data: safeUsers };
  } catch (e) {
    return { success: false, message: e.message };
  }
}

var ROLES_VALIDOS_ = ['administrador', 'operativo'];

function guardarUsuario(token, usuarioData) {
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(10000);
    var session = requireAuth_(token, 'administrador');
    usuarioData = usuarioData || {};

    var email = textoReq_(usuarioData.email, 'Correo', 254).toLowerCase();
    var nombre = textoReq_(usuarioData.nombre, 'Nombre', 150);
    var rol = String(usuarioData.rol || '');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return { success: false, message: 'El correo electrónico no es válido.' };
    }
    if (ROLES_VALIDOS_.indexOf(rol) === -1) {
      return { success: false, message: 'Rol no válido.' };
    }
    var subID = String(usuarioData.subdireccionID || '');
    if (rol === 'operativo') {
      var subOk = getSheetObjects_('Subdirecciones').some(function(sd) { return sd.SubdireccionID === subID && esActivo_(sd.Activa); });
      if (!subOk) return { success: false, message: 'Un usuario operativo debe tener una subdirección activa asignada.' };
    }
    var activo = usuarioData.activo !== false;
    var password = usuarioData.password ? String(usuarioData.password) : '';
    if (password) validarPasswordNueva_(password);

    var sheet = getSheetSafe_('Usuarios');
    var users = getSheetObjects_('Usuarios');
    var isEdit = !!usuarioData.usuarioID;

    for (var i = 0; i < users.length; i++) {
      if (String(users[i].Email).toLowerCase().trim() === email) {
        if (!isEdit || users[i].UsuarioID !== usuarioData.usuarioID) {
          return { success: false, message: 'Ya existe un usuario registrado con este correo electrónico.' };
        }
      }
    }

    var now = new Date().toISOString();

    if (isEdit) {
      var targetUser = users.filter(function(u) { return u.UsuarioID === usuarioData.usuarioID; })[0];
      if (!targetUser) {
        return { success: false, message: 'El usuario especificado no fue encontrado.' };
      }

      // No permitir quedarse sin administradores activos.
      var pierdeAdmin = targetUser.Rol === 'administrador' && esActivo_(targetUser.Activo) && (rol !== 'administrador' || !activo);
      if (pierdeAdmin && contarAdminsActivos_(users) <= 1) {
        return { success: false, message: 'No puede quitar el rol o desactivar al último administrador activo.' };
      }

      var passwordHash = targetUser.PasswordHash;
      var salt = targetUser.Salt;
      if (password) {
        salt = Utilities.getUuid();
        passwordHash = hashPassword_(password, salt);
      }

      sheet.getRange(targetUser._rowIndex, 2, 1, 7).setValues([[celda_(email), celda_(nombre), passwordHash, salt, rol, subID, activo]]);
      sheet.getRange(targetUser._rowIndex, 10).setValue(now);

      var cambioSensible = password || rol !== targetUser.Rol || subID !== String(targetUser.SubdireccionID || '') ||
                           !activo || email !== String(targetUser.Email).toLowerCase().trim();
      if (cambioSensible) invalidarSesionesUsuario_(targetUser.UsuarioID);

      logAccion_(session.email, 'Editar Usuario', 'Usuario modificado: ' + email + (password ? ' (contraseña cambiada)' : ''));
      return { success: true, message: 'Usuario actualizado correctamente.' };
    } else {
      if (!password) {
        return { success: false, message: 'La contraseña es requerida para nuevos usuarios.' };
      }
      var newSalt = Utilities.getUuid();
      sheet.appendRow([
        siguienteId_(users, 'UsuarioID', 'USR-'),
        celda_(email),
        celda_(nombre),
        hashPassword_(password, newSalt),
        newSalt,
        rol,
        subID,
        activo,
        now,
        now,
        session.email
      ]);

      logAccion_(session.email, 'Crear Usuario', 'Nuevo usuario creado: ' + email);
      return { success: true, message: 'Usuario registrado exitosamente.' };
    }
  } catch (e) {
    return { success: false, message: 'Error al guardar usuario: ' + e.message };
  } finally {
    lock.releaseLock();
  }
}

function contarAdminsActivos_(users) {
  return users.filter(function(u) { return u.Rol === 'administrador' && esActivo_(u.Activo); }).length;
}

function cambiarEstadoUsuario(token, usuarioID, activo) {
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(10000);
    var session = requireAuth_(token, 'administrador');
    activo = activo === true;

    var users = getSheetObjects_('Usuarios');
    var targetUser = users.filter(function(u) { return u.UsuarioID === usuarioID; })[0];
    if (!targetUser) {
      return { success: false, message: 'Usuario no encontrado.' };
    }
    if (!activo && targetUser.UsuarioID === session.usuarioID) {
      return { success: false, message: 'No puede desactivar su propia cuenta.' };
    }
    if (!activo && targetUser.Rol === 'administrador' && contarAdminsActivos_(users) <= 1) {
      return { success: false, message: 'No puede desactivar al último administrador activo.' };
    }

    var sheet = getSheetSafe_('Usuarios');
    sheet.getRange(targetUser._rowIndex, 8).setValue(activo);
    sheet.getRange(targetUser._rowIndex, 10).setValue(new Date().toISOString());
    if (!activo) invalidarSesionesUsuario_(targetUser.UsuarioID);

    logAccion_(session.email, 'Cambiar Estado Usuario', 'Usuario ' + usuarioID + ' cambio estado a: ' + activo);
    return { success: true, message: 'Estado del usuario actualizado.' };
  } catch (e) {
    return { success: false, message: e.message };
  } finally {
    lock.releaseLock();
  }
}
