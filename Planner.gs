/**
 * SISTEMA DE ACUERDOS DE DIRECCIÓN - PLANNER (Planner.gs)
 *
 * Planes, columnas, miembros, asignaciones y migración. Usa la capa
 * Repositorio.gs (tabla_) para leer y escribir.
 */

// ==========================================
// ASIGNACIONES (personas por tarea)
// ==========================================

/** Correos asignados a una tarea, en orden de asignación. */
function asignadosDe_(idAcuerdo) {
  const id = String(idAcuerdo || '').trim();
  if (!id) return [];
  const salida = [];
  tabla_(HOJAS.ASIGNACIONES).filtrarPor('ID_Acuerdo', id).forEach(function (f) {
    const c = normalizarCorreo_(f.Correo);
    if (c && salida.indexOf(c) === -1) salida.push(c);
  });
  return salida;
}

/** Deja exactamente `correos` como asignados de la tarea. */
function sincronizarAsignaciones_(idAcuerdo, correos, asignadoPor) {
  const id = String(idAcuerdo || '').trim();
  const t = tabla_(HOJAS.ASIGNACIONES);
  const deseados = [];
  (correos || []).forEach(function (c) {
    const n = normalizarCorreo_(c);
    if (n && n.indexOf('@') > 0 && deseados.indexOf(n) === -1) deseados.push(n);
  });

  const actuales = t.filtrarPor('ID_Acuerdo', id);
  const sobrantes = actuales.filter(function (f) { return deseados.indexOf(normalizarCorreo_(f.Correo)) === -1; });
  if (sobrantes.length) t.eliminarFilas(sobrantes.map(function (f) { return f._fila; }));

  const presentes = actuales.map(function (f) { return normalizarCorreo_(f.Correo); });
  const ahora = formatDate_(new Date());
  deseados.forEach(function (c) {
    if (presentes.indexOf(c) === -1) {
      t.agregar({ 'ID_Acuerdo': id, 'Correo': c, 'Fecha_Asignación': ahora, 'Asignado_Por': asignadoPor || '' });
    }
  });
}
