/**
 * Control Machete - CRUD, CSV/JSON Bulk Import and Status Toggle for Preguntas
 */

function obtenerPreguntasPorLote(token, loteID) {
  try {
    var session = requireAuth_(token, 'administrador');
    var preguntas = getSheetObjects_('Preguntas');

    var filtered = preguntas;
    if (loteID) {
      filtered = preguntas.filter(function(p) {
        return p.LoteID === loteID;
      });
    }

    var data = filtered.map(function(p) {
      return {
        QuestionID: p.QuestionID,
        LoteID: p.LoteID,
        No: p.No,
        Categoria: p.Categoria,
        Subcategoria: p.Subcategoria,
        Pregunta: p.Pregunta,
        FundamentoLegal: p.FundamentoLegal,
        Activa: esActivo_(p.Activa),
        FechaCreacion: p.FechaCreacion,
        FechaModificacion: p.FechaModificacion
      };
    });

    return { success: true, data: data };
  } catch (e) {
    return { success: false, message: e.message };
  }
}

function guardarPregunta(token, preguntaData) {
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(10000);
    var session = requireAuth_(token, 'administrador');

    preguntaData = preguntaData || {};
    if (!preguntaData.loteID || !existeLote_(preguntaData.loteID)) {
      return { success: false, message: 'Debe indicar un lote válido.' };
    }
    var textoPregunta = textoReq_(preguntaData.pregunta, 'Pregunta', 5000);

    var sheet = getSheetSafe_('Preguntas');
    var preguntas = getSheetObjects_('Preguntas');
    var isEdit = !!preguntaData.questionID;
    var now = new Date().toISOString();

    if (isEdit) {
      var target = null;
      for (var i = 0; i < preguntas.length; i++) {
        if (preguntas[i].QuestionID === preguntaData.questionID) {
          target = preguntas[i];
          break;
        }
      }

      if (!target) {
        return { success: false, message: 'Pregunta no encontrada.' };
      }

      sheet.getRange(target._rowIndex, 3, 1, 6).setValues([[
        celda_(preguntaData.no || target.No, 20),
        celda_(preguntaData.categoria || '', 300),
        celda_(preguntaData.subcategoria || '', 300),
        celda_(textoPregunta),
        celda_(preguntaData.fundamentoLegal || '', 2000),
        preguntaData.activa !== false
      ]]);
      sheet.getRange(target._rowIndex, 10).setValue(now);

      logAccion_(session.email, 'Editar Pregunta', 'Pregunta ' + preguntaData.questionID + ' actualizada.');
      return { success: true, message: 'Pregunta actualizada exitosamente.' };
    } else {
      // Find count of questions in this lot to construct ID e.g. LOTE-001-001
      var lotePreguntas = preguntas.filter(function(p) { return p.LoteID === preguntaData.loteID; });
      var newID = siguienteId_(lotePreguntas, 'QuestionID', preguntaData.loteID + '-');
      var seq = parseInt(newID.slice(preguntaData.loteID.length + 1), 10);
      var numero = preguntaData.no || seq;

      sheet.appendRow([
        newID,
        preguntaData.loteID,
        celda_(numero, 20),
        celda_(preguntaData.categoria || '', 300),
        celda_(preguntaData.subcategoria || '', 300),
        celda_(textoPregunta),
        celda_(preguntaData.fundamentoLegal || '', 2000),
        preguntaData.activa !== false,
        now,
        now
      ]);

      logAccion_(session.email, 'Crear Pregunta', 'Nueva pregunta creada: ' + newID);
      return { success: true, message: 'Pregunta agregada exitosamente.', questionID: newID };
    }
  } catch (e) {
    return { success: false, message: e.message };
  } finally {
    lock.releaseLock();
  }
}

function importarPreguntas(token, loteID, preguntasList) {
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(15000);
    var session = requireAuth_(token, 'administrador');

    if (!loteID || !existeLote_(loteID)) {
      return { success: false, message: 'Debe especificar un lote válido para la importación.' };
    }
    if (Array.isArray(preguntasList) && preguntasList.length > 1000) {
      return { success: false, message: 'Máximo 1000 preguntas por importación.' };
    }

    if (!Array.isArray(preguntasList) || preguntasList.length === 0) {
      return { success: false, message: 'No se encontraron preguntas válidas para importar.' };
    }

    var sheet = getSheetSafe_('Preguntas');
    var existingPreguntas = getSheetObjects_('Preguntas');
    var lotePreguntas = existingPreguntas.filter(function(p) { return p.LoteID === loteID; });
    var startSeq = parseInt(siguienteId_(lotePreguntas, 'QuestionID', loteID + '-').slice(loteID.length + 1), 10);
    var filas = [];
    var now = new Date().toISOString();
    var insertedCount = 0;

    preguntasList.forEach(function(p, index) {
      if (!p || !p.pregunta || String(p.pregunta).trim() === '') return;

      var seq = startSeq + insertedCount;
      var newID = loteID + '-' + (seq < 1000 ? ('000' + seq).slice(-3) : String(seq));
      var num = p.no || seq;

      filas.push([
        newID,
        loteID,
        celda_(num, 20),
        celda_(p.categoria || p.Componente || '', 300),
        celda_(p.subcategoria || p.Principio || '', 300),
        celda_(String(p.pregunta).trim(), 5000),
        celda_(p.fundamentoLegal || p.FundamentoLegal || '', 2000),
        true,
        now,
        now
      ]);

      insertedCount++;
    });

    if (filas.length > 0) {
      sheet.getRange(sheet.getLastRow() + 1, 1, filas.length, filas[0].length).setValues(filas);
    }

    logAccion_(session.email, 'Importar Preguntas', 'Se importaron ' + insertedCount + ' preguntas al lote ' + loteID);
    return { success: true, message: 'Se importaron con éxito ' + insertedCount + ' preguntas.' };
  } catch (e) {
    return { success: false, message: 'Error en importación: ' + e.message };
  } finally {
    lock.releaseLock();
  }
}

function cambiarEstadoPregunta(token, questionID, activa) {
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(10000);
    var session = requireAuth_(token, 'administrador');

    var preguntas = getSheetObjects_('Preguntas');
    var target = null;
    for (var i = 0; i < preguntas.length; i++) {
      if (preguntas[i].QuestionID === questionID) {
        target = preguntas[i];
        break;
      }
    }

    if (!target) {
      return { success: false, message: 'Pregunta no encontrada.' };
    }

    var sheet = getSheetSafe_('Preguntas');
    sheet.getRange(target._rowIndex, 8).setValue(activa === true);
    sheet.getRange(target._rowIndex, 10).setValue(new Date().toISOString());

    logAccion_(session.email, 'Cambiar Estado Pregunta', 'Pregunta ' + questionID + ' activa: ' + activa);
    return { success: true, message: 'Estado de pregunta modificado.' };
  } catch (e) {
    return { success: false, message: e.message };
  } finally {
    lock.releaseLock();
  }
}

function existeLote_(loteID) {
  return getSheetObjects_('Lotes').some(function(l) { return l.LoteID === loteID; });
}
