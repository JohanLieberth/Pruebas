/**
 * Control Machete - Dashboard Metrics and Statistics
 */

function obtenerMetricasDashboard(token, loteID) {
  try {
    var session = requireAuth_(token);

    var lotes = getSheetObjects_('Lotes');
    var preguntas = getSheetObjects_('Preguntas');
    var asignaciones = getSheetObjects_('Asignaciones');
    var respuestas = getSheetObjects_('Respuestas');
    var subdirecciones = getSheetObjects_('Subdirecciones');

    var subMap = {};
    subdirecciones.forEach(function(s) { subMap[s.SubdireccionID] = s.Nombre; });

    // Filter by active lot if selected
    var filteredPreguntas = preguntas.filter(function(p) {
      var isAct = String(p.Activa).toUpperCase() === 'TRUE' || p.Activa === true;
      return isAct && (!loteID || p.LoteID === loteID);
    });

    var filteredAsig = asignaciones.filter(function(a) {
      var isAct = esActivo_(a.Activa);
      // Un operativo solo ve el avance de su propia subdirección.
      if (session.rol !== 'administrador' && a.SubdireccionID !== session.subdireccionID) return false;
      return isAct && (!loteID || a.LoteID === loteID);
    });

    var preguntasVisibles = {};
    filteredAsig.forEach(function(a) { preguntasVisibles[a.QuestionID] = true; });
    var totalPreguntas = session.rol === 'administrador' ? filteredPreguntas.length
      : filteredPreguntas.filter(function(p) { return preguntasVisibles[p.QuestionID]; }).length;
    var totalAsignaciones = filteredAsig.length;

    // Response maps
    var respMap = {};
    respuestas.forEach(function(r) {
      respMap[r.QuestionID + '_' + r.SubdireccionID] = r;
    });

    var countPendientes = 0;
    var countEnviadas = 0;
    var countObservadas = 0;
    var countAceptadas = 0;

    var riesgoCounts = {
      'Alto': 0,
      'Medio': 0,
      'Bajo': 0,
      'No Aplica': 0
    };

    var subAvance = {};

    filteredAsig.forEach(function(a) {
      var r = respMap[a.QuestionID + '_' + a.SubdireccionID] || {};
      var estado = r.EstadoRevision || 'Pendiente';
      // El riesgo solo cuenta cuando la respuesta ya fue enviada.
      var riesgo = (estado === 'Pendiente' || estado === 'Borrador') ? 'No Aplica' : (r.NivelRiesgo || 'No Aplica');

      if (estado === 'Pendiente' || estado === 'Borrador') countPendientes++;
      else if (estado === 'Enviada' || estado === 'En revisión') countEnviadas++;
      else if (estado === 'Observada') countObservadas++;
      else if (estado === 'Aceptada') countAceptadas++;

      if (riesgoCounts.hasOwnProperty(riesgo)) {
        riesgoCounts[riesgo]++;
      } else {
        riesgoCounts['No Aplica']++;
      }

      var subNombre = subMap[a.SubdireccionID] || 'N/A';
      if (!subAvance[subNombre]) {
        subAvance[subNombre] = { total: 0, respondidas: 0, aceptadas: 0 };
      }
      subAvance[subNombre].total++;
      if (estado !== 'Pendiente' && estado !== 'Borrador') subAvance[subNombre].respondidas++;
      if (estado === 'Aceptada') subAvance[subNombre].aceptadas++;
    });

    // Subdirectorate progress percentages
    var avanceSubdirecciones = [];
    for (var sName in subAvance) {
      var item = subAvance[sName];
      var pct = item.total > 0 ? Math.round((item.respondidas / item.total) * 100) : 0;
      avanceSubdirecciones.push({
        nombre: sName,
        total: item.total,
        respondidas: item.respondidas,
        aceptadas: item.aceptadas,
        porcentaje: pct
      });
    }

    var totalRespondidas = countEnviadas + countObservadas + countAceptadas;
    var porcentajeGeneral = totalAsignaciones > 0 ? Math.round((totalRespondidas / totalAsignaciones) * 100) : 0;

    return {
      success: true,
      data: {
        totalLotes: lotes.length,
        totalPreguntas: totalPreguntas,
        totalAsignaciones: totalAsignaciones,
        respondidas: totalRespondidas,
        pendientes: countPendientes,
        enviadas: countEnviadas,
        observadas: countObservadas,
        aceptadas: countAceptadas,
        porcentajeGeneral: porcentajeGeneral,
        distribucionRiesgo: riesgoCounts,
        avanceSubdirecciones: avanceSubdirecciones
      }
    };
  } catch (e) {
    return { success: false, message: e.message };
  }
}
