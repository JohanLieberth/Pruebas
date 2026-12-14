/**
 * Control Machete - App de Control para Responder Auditorías
 * Main entry point, UI rendering, database initialization and setup helpers.
 */

function doGet(e) {
  // Ya no se verifica la estructura ni se toca la cuenta de administrador en cada visita:
  // antes doGet restablecía la contraseña del administrador a un valor público.
  var template = HtmlService.createTemplateFromFile('Index');
  return template.evaluate()
      .setTitle('Control Machete - Gestión de Auditorías')
      .addMetaTag('viewport', 'width=device-width, initial-scale=1')
      .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.DEFAULT);
}

/** Solo permite incluir las plantillas propias de la app. */
function include_(filename) {
  var permitidos = ['Styles', 'JavaScript'];
  if (permitidos.indexOf(filename) === -1) throw new Error('Plantilla no permitida.');
  return HtmlService.createHtmlOutputFromFile(filename).getContent();
}

/**
 * Las funciones de configuración (inicializarBD, configurarAdministrador...) deben poder ejecutarse
 * desde el editor, por lo que no pueden ser privadas. Esta verificación impide que un visitante de la
 * aplicación web las invoque con google.script.run: solo el propietario del script pasa.
 */
function requerirPropietario_() {
  var activo = '';
  try { activo = Session.getActiveUser().getEmail(); } catch (e) {}
  var efectivo = Session.getEffectiveUser().getEmail();
  if (!activo || activo.toLowerCase() !== String(efectivo).toLowerCase()) {
    throw new Error('Esta operación solo puede ejecutarse desde el editor de Apps Script por el propietario.');
  }
}

/**
 * Retrieves or establishes the target Spreadsheet database.
 */
function getSpreadsheet_() {
  var sp = PropertiesService.getScriptProperties();
  var id = sp.getProperty('SPREADSHEET_ID');
  if (id) {
    try {
      return SpreadsheetApp.openById(id);
    } catch (e) {
      console.warn('No se pudo abrir la hoja configurada en SPREADSHEET_ID.');
    }
  }

  var active = SpreadsheetApp.getActiveSpreadsheet();
  if (active) {
    sp.setProperty('SPREADSHEET_ID', active.getId());
    return active;
  }

  throw new Error('No hay una hoja de cálculo vinculada. Ejecute inicializarBD() o guarde SPREADSHEET_ID en Propiedades del Script.');
}

var ESQUEMAS_BD_ = {
  'Lotes': ['LoteID', 'NombreLote', 'Descripcion', 'Activo', 'FechaCreacion', 'CreadoPor'],
  'Preguntas': ['QuestionID', 'LoteID', 'No', 'Categoria', 'Subcategoria', 'Pregunta', 'FundamentoLegal', 'Activa', 'FechaCreacion', 'FechaModificacion'],
  'Subdirecciones': ['SubdireccionID', 'Nombre', 'Activa', 'FechaCreacion'],
  'Usuarios': ['UsuarioID', 'Email', 'Nombre', 'PasswordHash', 'Salt', 'Rol', 'SubdireccionID', 'Activo', 'FechaCreacion', 'FechaModificacion', 'CreadoPor'],
  'Asignaciones': ['AsignacionID', 'QuestionID', 'LoteID', 'SubdireccionID', 'Activa', 'FechaAsignacion', 'AsignadoPor'],
  'Respuestas': ['RespuestaID', 'QuestionID', 'SubdireccionID', 'UsuarioID', 'Respuesta', 'EvidenciaTextual', 'EvidenciaDocumental', 'Observaciones', 'NivelRiesgo', 'UsuarioQueRespondio', 'FechaCreacion', 'FechaUltimaModificacion', 'EstadoRevision', 'ObservacionAdmin', 'RevisadoPor', 'FechaRevision', 'EvidenciaFileID'],
  'Catalogos': ['Tipo', 'Valor', 'Activo'],
  'Logs': ['Fecha', 'Usuario', 'Accion', 'Detalle']
};

/**
 * Verifica que existan todas las hojas y columnas esperadas (crea las que falten sin perder datos).
 * Ejecutar desde el editor.
 */
function verificarEstructuraBD() {
  requerirPropietario_();
  verificarEstructuraBD_();
}

function verificarEstructuraBD_() {
  var ss = getSpreadsheet_();
  for (var sheetName in ESQUEMAS_BD_) {
    var expectedHeaders = ESQUEMAS_BD_[sheetName];
    var sheet = ss.getSheetByName(sheetName);
    if (!sheet) sheet = ss.insertSheet(sheetName);

    if (sheet.getLastRow() === 0) {
      sheet.appendRow(expectedHeaders);
      sheet.getRange(1, 1, 1, expectedHeaders.length)
           .setFontWeight('bold').setBackground('#2B3A42').setFontColor('#FFFFFF');
      continue;
    }

    var lastCol = sheet.getLastColumn();
    var currentHeaders = lastCol > 0 ? sheet.getRange(1, 1, 1, lastCol).getValues()[0] : [];
    for (var i = 0; i < expectedHeaders.length; i++) {
      // Las escrituras del sistema usan la posición de columna: el orden debe coincidir.
      if (currentHeaders[i] !== undefined && currentHeaders[i] !== '' && currentHeaders[i] !== expectedHeaders[i]) {
        throw new Error('La hoja "' + sheetName + '" tiene la columna ' + (i + 1) + ' = "' + currentHeaders[i] +
                        '" pero se esperaba "' + expectedHeaders[i] + '". Corrija el orden de columnas antes de continuar.');
      }
      if (currentHeaders[i] === undefined || currentHeaders[i] === '') {
        sheet.getRange(1, i + 1).setValue(expectedHeaders[i])
             .setFontWeight('bold').setBackground('#2B3A42').setFontColor('#FFFFFF');
      }
    }
  }
}

/**
 * Gets or creates a sheet by name defensively.
 */
function getSheetSafe_(sheetName) {
  var ss = getSpreadsheet_();
  var sheet = ss.getSheetByName(sheetName);
  if (!sheet) {
    sheet = ss.insertSheet(sheetName);
  }
  return sheet;
}

/**
 * Crea la cuenta de administrador inicial SOLO si no existe ningún administrador activo.
 * Nunca restablece contraseñas existentes. Ejecutar desde el editor.
 *
 * Antes de ejecutarla, defina en Propiedades del script:
 *   ADMIN_EMAIL               correo del administrador (opcional: por defecto, el propietario del script)
 *   ADMIN_INITIAL_PASSWORD    contraseña inicial (mín. 8 caracteres, letras y números)
 * La propiedad ADMIN_INITIAL_PASSWORD se borra automáticamente al terminar.
 */
function configurarAdministrador() {
  requerirPropietario_();
  var sp = PropertiesService.getScriptProperties();
  var email = (sp.getProperty('ADMIN_EMAIL') || Session.getEffectiveUser().getEmail()).toLowerCase().trim();
  var password = sp.getProperty('ADMIN_INITIAL_PASSWORD');

  var users = getSheetObjects_('Usuarios');
  var hayAdmin = users.some(function(u) { return u.Rol === 'administrador' && esActivo_(u.Activo); });
  if (hayAdmin) {
    sp.deleteProperty('ADMIN_INITIAL_PASSWORD');
    return { success: true, message: 'Ya existe un administrador activo. No se hizo ningún cambio.' };
  }
  if (!password) {
    throw new Error('Defina la propiedad del script ADMIN_INITIAL_PASSWORD antes de ejecutar esta función.');
  }
  validarPasswordNueva_(password);

  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var sheet = getSheetSafe_('Usuarios');
    var salt = Utilities.getUuid();
    var now = new Date().toISOString();
    var existente = users.filter(function(u) { return String(u.Email).toLowerCase().trim() === email; })[0];
    if (existente) {
      sheet.getRange(existente._rowIndex, 4, 1, 5).setValues([[hashPassword_(password, salt), salt, 'administrador', existente.SubdireccionID || '', true]]);
      sheet.getRange(existente._rowIndex, 10).setValue(now);
      invalidarSesionesUsuario_(existente.UsuarioID);
    } else {
      sheet.appendRow([siguienteId_(users, 'UsuarioID', 'USR-'), celda_(email), 'Administrador del Sistema',
                       hashPassword_(password, salt), salt, 'administrador', '', true, now, now, 'Sistema']);
    }
    logAccion_('Sistema', 'Configurar Administrador', 'Administrador inicial configurado: ' + email);
  } finally {
    lock.releaseLock();
    sp.deleteProperty('ADMIN_INITIAL_PASSWORD');
  }
  return { success: true, message: 'Administrador ' + email + ' configurado.' };
}

/**
 * Restablece la contraseña de un administrador existente. Ejecutar desde el editor después de
 * definir ADMIN_EMAIL y ADMIN_INITIAL_PASSWORD en Propiedades del script.
 */
function restablecerPasswordAdministrador() {
  requerirPropietario_();
  var sp = PropertiesService.getScriptProperties();
  var email = (sp.getProperty('ADMIN_EMAIL') || '').toLowerCase().trim();
  var password = sp.getProperty('ADMIN_INITIAL_PASSWORD');
  try {
    if (!email || !password) throw new Error('Defina ADMIN_EMAIL y ADMIN_INITIAL_PASSWORD en Propiedades del script.');
    validarPasswordNueva_(password);
    var u = getSheetObjects_('Usuarios').filter(function(x) { return String(x.Email).toLowerCase().trim() === email; })[0];
    if (!u) throw new Error('No existe un usuario con el correo ' + email);
    var salt = Utilities.getUuid();
    var sheet = getSheetSafe_('Usuarios');
    sheet.getRange(u._rowIndex, 4, 1, 2).setValues([[hashPassword_(password, salt), salt]]);
    sheet.getRange(u._rowIndex, 10).setValue(new Date().toISOString());
    invalidarSesionesUsuario_(u.UsuarioID);
    logAccion_('Sistema', 'Restablecer contraseña', 'Contraseña restablecida para ' + email);
    return { success: true, message: 'Contraseña restablecida para ' + email };
  } finally {
    sp.deleteProperty('ADMIN_INITIAL_PASSWORD');
  }
}

/**
 * Initializes database sheets and seeds default initial data.
 */
function inicializarBD() {
  requerirPropietario_();
  verificarEstructuraBD_();
  var ss = getSpreadsheet_();
  var creador = Session.getEffectiveUser().getEmail();

  // Seed Catalogos
  var catSheet = ss.getSheetByName('Catalogos');
  if (catSheet.getLastRow() <= 1) {
    var catalogosData = [
      ['Respuesta', 'Sí', true],
      ['Respuesta', 'Parcial', true],
      ['Respuesta', 'No', true],
      ['Respuesta', 'No Aplica', true],
      ['NivelRiesgo', 'Alto', true],
      ['NivelRiesgo', 'Medio', true],
      ['NivelRiesgo', 'Bajo', true],
      ['NivelRiesgo', 'No Aplica', true],
      ['EstadoRevision', 'Pendiente', true],
      ['EstadoRevision', 'Borrador', true],
      ['EstadoRevision', 'Enviada', true],
      ['EstadoRevision', 'En revisión', true],
      ['EstadoRevision', 'Observada', true],
      ['EstadoRevision', 'Aceptada', true]
    ];
    catalogosData.forEach(function(row) {
      catSheet.appendRow(row);
    });
  }

  // Seed Subdirecciones
  var subSheet = ss.getSheetByName('Subdirecciones');
  if (subSheet.getLastRow() <= 1) {
    var subdireccionesData = [
      ['SUB-001', 'Subdirección de Administración y de Proveeduría', true, new Date().toISOString()],
      ['SUB-002', 'Subdirección de Servicios Internos', true, new Date().toISOString()],
      ['SUB-003', 'Subdirección de Recursos Humanos', true, new Date().toISOString()],
      ['SUB-004', 'Subdirección de Mejora Regulatoria', true, new Date().toISOString()],
      ['SUB-005', 'Subdirección de Patrimonio Municipal', true, new Date().toISOString()],
      ['SUB-006', 'Subdirección de Ventanilla Única', true, new Date().toISOString()],
      ['SUB-007', 'Subdirección de Servicios Internos // Comité de Ética', true, new Date().toISOString()],
      ['SUB-008', 'Subdirección de Mejora Regulatoria // Calidad y Mejora Continua', true, new Date().toISOString()]
    ];
    subdireccionesData.forEach(function(row) {
      subSheet.appendRow(row);
    });
  }

  // Seed Default Lote & Sample Preguntas if empty
  var loteSheet = ss.getSheetByName('Lotes');
  if (loteSheet.getLastRow() <= 1) {
    var loteID = 'LOTE-001';
    loteSheet.appendRow([
      loteID,
      'Auditoría Control Interno 2025',
      'Lote inicial de preguntas de auditoría interna basadas en Excel Control Machete',
      true,
      new Date().toISOString(),
      creador
    ]);

    var pregSheet = ss.getSheetByName('Preguntas');
    var sampleQuestions = [
      ['LOTE-001-001', loteID, 1, 'Ambiente de Control', 'Normas de Conducta', '¿La dependencia cuenta con un Código de Ética formalmente difundido y firmado por el personal?', 'Ley de Responsabilidades Administrativas Art. 7', true, new Date().toISOString(), new Date().toISOString()],
      ['LOTE-001-002', loteID, 2, 'Administración de Riesgos', 'Evaluación de Riesgos', '¿Se cuenta con una matriz de riesgos actualizada para el ejercicio fiscal vigente?', 'Lineamientos de Control Interno Art. 12', true, new Date().toISOString(), new Date().toISOString()],
      ['LOTE-001-003', loteID, 3, 'Actividades de Control', 'Políticas y Procedimientos', '¿Los manuales de organización y procedimientos se encuentran actualizados y autorizados?', 'Reglamento de la Administración Pública Municipal Art. 25', true, new Date().toISOString(), new Date().toISOString()]
    ];
    sampleQuestions.forEach(function(q) {
      pregSheet.appendRow(q);
    });

    var asigSheet = ss.getSheetByName('Asignaciones');
    asigSheet.appendRow(['ASIG-001', 'LOTE-001-001', loteID, 'SUB-001', true, new Date().toISOString(), creador]);
    asigSheet.appendRow(['ASIG-002', 'LOTE-001-002', loteID, 'SUB-002', true, new Date().toISOString(), creador]);
    asigSheet.appendRow(['ASIG-003', 'LOTE-001-003', loteID, 'SUB-003', true, new Date().toISOString(), creador]);
  }

  logAccion_('Sistema', 'Inicialización', 'Base de datos inicializada correctamente');
  return { success: true, message: 'Base de datos inicializada. Ahora ejecute configurarAdministrador() si aún no hay administrador.' };
}

/**
 * Reads full sheet rows as arrays of objects using headers as keys.
 */
function getSheetObjects_(sheetName) {
  var sheet = getSheetSafe_(sheetName);
  var data = sheet.getDataRange().getValues();
  if (data.length <= 1) return [];

  var headers = data[0];
  var result = [];

  for (var i = 1; i < data.length; i++) {
    var row = data[i];
    // Skip completely empty rows
    if (row.join('').trim() === '') continue;
    var obj = {};
    for (var j = 0; j < headers.length; j++) {
      obj[headers[j]] = row[j];
    }
    obj._rowIndex = i + 1; // 1-based index in sheet
    result.push(obj);
  }
  return result;
}

/**
 * Appends a log entry to Logs sheet.
 */
function logAccion_(usuario, accion, detalle) {
  try {
    var sheet = getSheetSafe_('Logs');
    sheet.appendRow([new Date().toISOString(), celda_(usuario || 'Anonimo'), celda_(accion), celda_(String(detalle || '').slice(0, 2000))]);
  } catch (e) {
    console.error('Error al registrar log: ' + e.message);
  }
}

/**
 * Neutraliza la inyección de fórmulas en Google Sheets / Excel: un texto que empieza con
 * = + - @ se guardaría como fórmula (p. ej. =IMPORTXML(...) podría filtrar datos).
 */
function celda_(valor, maxLen) {
  if (valor === null || valor === undefined) return '';
  if (typeof valor === 'number' || typeof valor === 'boolean') return valor;
  var s = String(valor);
  if (maxLen && s.length > maxLen) s = s.slice(0, maxLen);
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return s;
}

/** Texto obligatorio con longitud máxima. */
function textoReq_(valor, nombre, maxLen) {
  var s = String(valor === undefined || valor === null ? '' : valor).trim();
  if (!s) throw new Error('El campo "' + nombre + '" es obligatorio.');
  if (s.length > maxLen) throw new Error('El campo "' + nombre + '" excede ' + maxLen + ' caracteres.');
  return s;
}

/** Siguiente ID secuencial basado en el máximo existente (no en el número de filas). */
function siguienteId_(lista, campo, prefijo, digitos) {
  digitos = digitos || 3;
  var max = 0;
  lista.forEach(function(x) {
    var v = String(x[campo] || '');
    if (v.indexOf(prefijo) === 0) {
      var n = parseInt(v.slice(prefijo.length), 10);
      if (!isNaN(n) && n > max) max = n;
    }
  });
  var num = String(max + 1);
  while (num.length < digitos) num = '0' + num;
  return prefijo + num;
}
