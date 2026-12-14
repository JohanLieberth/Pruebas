/**
 * Control Machete - Submissions, Review, Risk Calculation & Drive Attachments
 */

/**
 * Calculates residual risk level automatically based on answer response value.
 */
function calcularNivelRiesgo(respuesta) {
  if (!respuesta) return 'No Aplica';
  var val = String(respuesta).trim().toLowerCase();
  if (val === 'sí' || val === 'si') return 'Bajo';
  if (val === 'parcial') return 'Medio';
  if (val === 'no') return 'Alto';
  if (val === 'no aplica') return 'No Aplica';
  return 'No Aplica';
}

var RESPUESTAS_VALIDAS_ = ['Sí', 'Parcial', 'No', 'No Aplica'];
var ESTADOS_REVISION_ADMIN_ = ['Aceptada', 'Observada'];
var MAX_ARCHIVO_BYTES_ = 10 * 1024 * 1024; // 10 MB
var MIME_PERMITIDOS_ = [
  'application/pdf', 'image/png', 'image/jpeg',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/msword', 'application/vnd.ms-excel', 'text/plain', 'text/csv', 'application/zip'
];

/** True si la pregunta está asignada (activa) a la subdirección. */
function estaAsignada_(questionID, subID) {
  if (!questionID || !subID) return false;
  return getSheetObjects_('Asignaciones').some(function(a) {
    return a.QuestionID === questionID && a.SubdireccionID === subID && esActivo_(a.Activa);
  }) && getSheetObjects_('Preguntas').some(function(p) {
    return p.QuestionID === questionID && esActivo_(p.Activa);
  });
}

/**
 * Retrieves questions assigned to current user's subdirectorate.
 */
function obtenerPreguntasOperativo(token) {
  try {
    var session = requireAuth_(token, 'operativo');
    var userSubID = String(session.subdireccionID || '');
    if (!userSubID) return { success: true, data: [] };

    var preguntas = getSheetObjects_('Preguntas');
    var asignaciones = getSheetObjects_('Asignaciones');
    var respuestas = getSheetObjects_('Respuestas');

    var asignadas = {};
    asignaciones.forEach(function(a) {
      if (esActivo_(a.Activa) && a.SubdireccionID === userSubID) asignadas[a.QuestionID] = true;
    });

    var respMap = {};
    respuestas.forEach(function(r) {
      if (r.SubdireccionID === userSubID) respMap[r.QuestionID] = r;
    });

    var result = preguntas.filter(function(p) {
      return esActivo_(p.Activa) && asignadas[p.QuestionID];
    }).map(function(p) {
      var resp = respMap[p.QuestionID] || {};
      return {
        QuestionID: p.QuestionID,
        LoteID: p.LoteID,
        No: p.No,
        Categoria: p.Categoria,
        Subcategoria: p.Subcategoria,
        Pregunta: p.Pregunta,
        FundamentoLegal: p.FundamentoLegal,
        SubdireccionID: userSubID,
        RespuestaID: resp.RespuestaID || '',
        Respuesta: resp.Respuesta || '',
        EvidenciaTextual: resp.EvidenciaTextual || '',
        EvidenciaDocumental: resp.EvidenciaDocumental || '',
        Observaciones: resp.Observaciones || '',
        NivelRiesgo: resp.NivelRiesgo || '',
        EstadoRevision: resp.EstadoRevision || 'Pendiente',
        ObservacionAdmin: resp.ObservacionAdmin || '',
        FechaUltimaModificacion: resp.FechaUltimaModificacion || ''
      };
    });

    return { success: true, data: result };
  } catch (e) {
    return { success: false, message: e.message };
  }
}

/** Carpeta de evidencias: usa EVIDENCIAS_FOLDER_ID si existe; si no, la crea y guarda su ID. */
function obtenerCarpetaEvidencias_() {
  var sp = PropertiesService.getScriptProperties();
  var id = sp.getProperty('EVIDENCIAS_FOLDER_ID');
  if (id) {
    try { return DriveApp.getFolderById(id); } catch (e) {}
  }
  var folder = DriveApp.createFolder('Evidencias Auditorias - Control Machete');
  sp.setProperty('EVIDENCIAS_FOLDER_ID', folder.getId());
  return folder;
}

function obtenerSubcarpeta_(padre, nombre) {
  var it = padre.getFoldersByName(nombre);
  return it.hasNext() ? it.next() : padre.createFolder(nombre);
}

/**
 * Sube un archivo de evidencia para una pregunta asignada a la subdirección del usuario.
 * El archivo queda PRIVADO (ya no "cualquiera con el enlace"); se comparte como lector solo con
 * quien lo sube y con los administradores activos.
 */
function guardarArchivoDrive(token, questionID, base64Data, fileName, mimeType) {
  try {
    var session = requireAuth_(token, 'operativo');
    var subID = String(session.subdireccionID || '');
    if (!estaAsignada_(questionID, subID)) {
      return { success: false, message: 'La pregunta no está asignada a su subdirección.' };
    }
    if (typeof base64Data !== 'string' || !base64Data) {
      return { success: false, message: 'Archivo vacío.' };
    }
    if (base64Data.length > Math.ceil(MAX_ARCHIVO_BYTES_ * 4 / 3) + 4) {
      return { success: false, message: 'El archivo excede el máximo de 10 MB.' };
    }
    if (MIME_PERMITIDOS_.indexOf(String(mimeType)) === -1) {
      return { success: false, message: 'Tipo de archivo no permitido. Use PDF, imagen, Office, texto o ZIP.' };
    }
    var nombre = String(fileName || 'evidencia').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').slice(0, 150);

    var decoded = Utilities.base64Decode(base64Data);
    if (decoded.length > MAX_ARCHIVO_BYTES_) {
      return { success: false, message: 'El archivo excede el máximo de 10 MB.' };
    }

    var carpeta = obtenerSubcarpeta_(obtenerCarpetaEvidencias_(), subID);
    var file = carpeta.createFile(Utilities.newBlob(decoded, mimeType, questionID + ' - ' + nombre));
    file.setSharing(DriveApp.Access.PRIVATE, DriveApp.Permission.NONE);
    compartirConLectores_(file, session.email);

    logAccion_(session.email, 'Subir Evidencia', questionID + ' / ' + subID + ': ' + nombre);
    return { success: true, fileId: file.getId(), name: file.getName() };
  } catch (e) {
    console.error('Error al guardar archivo en Drive: ' + e.message);
    return { success: false, message: 'Error al subir archivo a Drive.' };
  }
}

function compartirConLectores_(file, emailUsuario) {
  var correos = [emailUsuario];
  getSheetObjects_('Usuarios').forEach(function(u) {
    if (u.Rol === 'administrador' && esActivo_(u.Activo)) correos.push(String(u.Email).trim());
  });
  var propietario = String(Session.getEffectiveUser().getEmail()).toLowerCase();
  correos.filter(function(c, i) { return c && correos.indexOf(c) === i && c.toLowerCase() !== propietario; })
    .forEach(function(c) {
      try { file.addViewer(c); } catch (e) { console.warn('No se pudo compartir evidencia con ' + c + ': ' + e.message); }
    });
}

/** Valida que el archivo pertenezca a la carpeta de evidencias de la subdirección. */
function validarArchivoEvidencia_(fileId, subID) {
  if (!fileId) return null;
  if (!/^[A-Za-z0-9_-]{10,200}$/.test(String(fileId))) throw new Error('Identificador de archivo no válido.');
  var file = DriveApp.getFileById(fileId);
  var carpeta = obtenerSubcarpeta_(obtenerCarpetaEvidencias_(), subID);
  var parents = file.getParents();
  while (parents.hasNext()) {
    if (parents.next().getId() === carpeta.getId()) return file;
  }
  throw new Error('El archivo de evidencia no pertenece a su subdirección.');
}

/**
 * Guarda la respuesta como borrador o la envía. Solo usuarios operativos, solo sobre preguntas
 * asignadas a su subdirección, y nunca sobre respuestas ya aceptadas.
 */
function guardarRespuestaOperativo(token, respuestaData) {
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(15000);
    var session = requireAuth_(token, 'operativo');
    respuestaData = respuestaData || {};
    var subID = String(session.subdireccionID || '');
    var questionID = String(respuestaData.questionID || '');

    if (!subID) return { success: false, message: 'Su usuario no tiene subdirección asignada.' };
    if (!estaAsignada_(questionID, subID)) {
      return { success: false, message: 'La pregunta no está asignada a su subdirección.' };
    }

    var esBorrador = respuestaData.esBorrador === true;
    var respuesta = String(respuestaData.respuesta || '');
    if (respuesta && RESPUESTAS_VALIDAS_.indexOf(respuesta) === -1) {
      return { success: false, message: 'Respuesta no válida.' };
    }
    if (!esBorrador && !respuesta) {
      return { success: false, message: 'Debe seleccionar una respuesta antes del envío definitivo.' };
    }
    var evidenciaTextual = String(respuestaData.evidenciaTextual || '').slice(0, 20000);
    var observaciones = String(respuestaData.observaciones || '').slice(0, 5000);

    var sheet = getSheetSafe_('Respuestas');
    var respuestas = getSheetObjects_('Respuestas');
    var existingResp = respuestas.filter(function(r) {
      return r.QuestionID === questionID && r.SubdireccionID === subID;
    })[0];

    if (existingResp && existingResp.EstadoRevision === 'Aceptada') {
      return { success: false, message: 'Esta respuesta ya fue aceptada y no puede modificarse.' };
    }

    // Evidencia documental: solo archivos subidos por la app a la carpeta de la subdirección.
    var evidenciaUrl = existingResp ? existingResp.EvidenciaDocumental : '';
    var evidenciaId = existingResp ? existingResp.EvidenciaFileID : '';
    if (respuestaData.evidenciaFileId && respuestaData.evidenciaFileId !== evidenciaId) {
      var archivo = validarArchivoEvidencia_(respuestaData.evidenciaFileId, subID);
      evidenciaId = archivo.getId();
      evidenciaUrl = archivo.getUrl();
    }

    var now = new Date().toISOString();
    var nivelRiesgo = calcularNivelRiesgo(respuesta);
    var estadoRevision = esBorrador ? 'Borrador' : 'Enviada';
    var quien = celda_(session.nombre + ' (' + session.email + ')');

    if (existingResp) {
      var rIndex = existingResp._rowIndex;
      sheet.getRange(rIndex, 4, 1, 7).setValues([[session.usuarioID, respuesta, celda_(evidenciaTextual), evidenciaUrl, celda_(observaciones), nivelRiesgo, quien]]);
      sheet.getRange(rIndex, 12, 1, 2).setValues([[now, estadoRevision]]);
      sheet.getRange(rIndex, 17).setValue(evidenciaId);
    } else {
      sheet.appendRow([
        siguienteId_(respuestas, 'RespuestaID', 'RESP-', 4),
        questionID,
        subID,
        session.usuarioID,
        respuesta,
        celda_(evidenciaTextual),
        evidenciaUrl,
        celda_(observaciones),
        nivelRiesgo,
        quien,
        now,
        now,
        estadoRevision,
        '',
        '',
        '',
        evidenciaId
      ]);
    }

    logAccion_(session.email, 'Guardar Respuesta', questionID + ' / ' + subID + ' (Estado: ' + estadoRevision + ')');
    return { success: true, message: esBorrador ? 'Borrador guardado con éxito.' : 'Respuesta enviada exitosamente.' };
  } catch (e) {
    return { success: false, message: e.message };
  } finally {
    lock.releaseLock();
  }
}

/**
 * Retrieves full responses tracking table for Administrator showing one row per QuestionID + SubdireccionID pair.
 */
function obtenerSeguimientoRespuestas(token, loteID) {
  try {
    var session = requireAuth_(token, 'administrador');
    var preguntas = getSheetObjects_('Preguntas');
    var subdirecciones = getSheetObjects_('Subdirecciones');
    var respuestas = getSheetObjects_('Respuestas');
    var asignaciones = getSheetObjects_('Asignaciones');

    var subMap = {};
    subdirecciones.forEach(function(s) { subMap[s.SubdireccionID] = s.Nombre; });

    var pregMap = {};
    preguntas.forEach(function(p) { pregMap[p.QuestionID] = p; });

    var respMap = {};
    respuestas.forEach(function(r) {
      var key = r.QuestionID + '_' + r.SubdireccionID;
      respMap[key] = r;
    });

    var activeAsig = asignaciones.filter(function(a) {
      return (String(a.Activa).toUpperCase() === 'TRUE' || a.Activa === true) && (!loteID || a.LoteID === loteID);
    });

    var result = activeAsig.map(function(a) {
      var p = pregMap[a.QuestionID] || {};
      var key = a.QuestionID + '_' + a.SubdireccionID;
      var r = respMap[key] || {};

      return {
        QuestionID: a.QuestionID,
        LoteID: a.LoteID,
        SubdireccionID: a.SubdireccionID,
        NombreSubdireccion: subMap[a.SubdireccionID] || 'N/A',
        No: p.No || '',
        Categoria: p.Categoria || '',
        Subcategoria: p.Subcategoria || '',
        Pregunta: p.Pregunta || 'Pregunta sin texto',
        FundamentoLegal: p.FundamentoLegal || '',
        RespuestaID: r.RespuestaID || '',
        Respuesta: r.Respuesta || 'Sin responder',
        EvidenciaTextual: r.EvidenciaTextual || '',
        EvidenciaDocumental: r.EvidenciaDocumental || '',
        Observaciones: r.Observaciones || '',
        NivelRiesgo: r.NivelRiesgo || 'No Aplica',
        UsuarioQueRespondio: r.UsuarioQueRespondio || 'N/A',
        FechaCreacion: r.FechaCreacion || '',
        FechaUltimaModificacion: r.FechaUltimaModificacion || '',
        EstadoRevision: r.EstadoRevision || 'Pendiente',
        ObservacionAdmin: r.ObservacionAdmin || '',
        RevisadoPor: r.RevisadoPor || '',
        FechaRevision: r.FechaRevision || ''
      };
    });

    return { success: true, data: result };
  } catch (e) {
    return { success: false, message: e.message };
  }
}

/**
 * Generates an Excel (.xlsx) file using a temporary Google Spreadsheet from the exact tracking data.
 */
function exportarSeguimientoExcel(token, loteID) {
  try {
    var session = requireAuth_(token, 'administrador');
    var trackingRes = obtenerSeguimientoRespuestas(token, loteID);

    if (!trackingRes.success) {
      return { success: false, message: trackingRes.message };
    }

    var list = trackingRes.data;
    if (!list || list.length === 0) {
      return { success: false, message: 'No hay datos disponibles para exportar.' };
    }

    var tempSS = SpreadsheetApp.create('Seguimiento_Auditoria_' + new Date().getTime());
    try {
      DriveApp.getFileById(tempSS.getId()).moveTo(obtenerSubcarpeta_(obtenerCarpetaEvidencias_(), 'Exportaciones'));
      DriveApp.getFileById(tempSS.getId()).addViewer(session.email);
    } catch (shareErr) {
      console.warn('No se pudo mover/compartir la exportación: ' + shareErr.message);
    }
    var sheet = tempSS.getActiveSheet();
    sheet.setName('Seguimiento_Respuestas');

    var headers = [
      'No.',
      'QuestionID',
      'Categoría',
      'Subcategoría',
      'Pregunta',
      'Fundamento Legal',
      'Subdirección Responsable',
      'Respuesta',
      'Evidencia Textual',
      'Evidencia Documental (URL)',
      'Nivel de Riesgo Residual',
      'Usuario que Respondió',
      'Estado de Revisión',
      'Observación Administrador',
      'Revisado Por',
      'Fecha Revisión'
    ];

    sheet.appendRow(headers);
    sheet.getRange(1, 1, 1, headers.length)
         .setFontWeight('bold')
         .setBackground('#1A365D')
         .setFontColor('#FFFFFF');

    var filas = list.map(function(item) {
      return [
        item.No,
        item.QuestionID,
        item.Categoria,
        item.Subcategoria,
        item.Pregunta,
        item.FundamentoLegal,
        item.NombreSubdireccion,
        item.Respuesta,
        item.EvidenciaTextual,
        item.EvidenciaDocumental,
        item.NivelRiesgo,
        item.UsuarioQueRespondio,
        item.EstadoRevision,
        item.ObservacionAdmin,
        item.RevisadoPor,
        item.FechaRevision
      ].map(function(v) { return celda_(v); });
    });
    sheet.getRange(2, 1, filas.length, headers.length).setValues(filas);

    sheet.autoResizeColumns(1, headers.length);
    SpreadsheetApp.flush();

    var spreadsheetId = tempSS.getId();
    var exportUrl = 'https://docs.google.com/spreadsheets/d/' + spreadsheetId + '/export?format=xlsx';

    logAccion_(session.email, 'Exportar Excel', 'Se generó exportación a Excel de seguimiento para lote: ' + (loteID || 'Todos'));

    return {
      success: true,
      exportUrl: exportUrl,
      spreadsheetId: spreadsheetId,
      message: 'Archivo Excel generado exitosamente.'
    };
  } catch (e) {
    console.error('Error al exportar seguimiento Excel: ' + e.message);
    return { success: false, message: 'Error al generar archivo Excel: ' + e.message };
  }
}

/**
 * Revisión del administrador (Observar o Aceptar) sobre una respuesta ENVIADA de una subdirección.
 */
function revisarRespuestaAdmin(token, revisionData) {
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(10000);
    var session = requireAuth_(token, 'administrador');
    revisionData = revisionData || {};

    var questionID = String(revisionData.questionID || '');
    var subID = String(revisionData.subdireccionID || '');
    var estado = String(revisionData.estado || '');
    var observacion = String(revisionData.observacionAdmin || '').slice(0, 5000);

    if (!questionID || !subID) return { success: false, message: 'Pregunta y subdirección son requeridas.' };
    if (ESTADOS_REVISION_ADMIN_.indexOf(estado) === -1) return { success: false, message: 'Estado de revisión no válido.' };
    if (estado === 'Observada' && !observacion.trim()) {
      return { success: false, message: 'Para observar una respuesta debe escribir la observación.' };
    }

    var sheet = getSheetSafe_('Respuestas');
    var targetResp = getSheetObjects_('Respuestas').filter(function(r) {
      return r.QuestionID === questionID && r.SubdireccionID === subID;
    })[0];

    if (!targetResp || ['Enviada', 'En revisión', 'Observada', 'Aceptada'].indexOf(targetResp.EstadoRevision) === -1) {
      return { success: false, message: 'Solo se pueden revisar respuestas que la subdirección ya envió.' };
    }

    var now = new Date().toISOString();
    sheet.getRange(targetResp._rowIndex, 12, 1, 5).setValues([[now, estado, celda_(observacion), session.email, now]]);

    logAccion_(session.email, 'Revisar Respuesta', 'Pregunta ' + questionID + ' / ' + subID + ' cambiada a ' + estado);
    return { success: true, message: 'Respuesta marcada como ' + estado + ' correctamente.' };
  } catch (e) {
    return { success: false, message: e.message };
  } finally {
    lock.releaseLock();
  }
}
