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

// ==========================================
// PLANES Y COLUMNAS: utilidades internas
// ==========================================

function crearColumnaInterna_(idPlan, nombre, orden) {
  const id = generarIDUnico_(HOJAS.COLUMNAS, 'COL');
  tabla_(HOJAS.COLUMNAS).agregar({ 'ID_Columna': id, 'ID_Plan': idPlan, 'Nombre': nombre, 'Orden': orden });
  return id;
}

function crearPlanInterno_(datos) {
  const id = generarIDUnico_(HOJAS.PLANES, 'PLN');
  const plan = {
    'ID_Plan': id,
    'Nombre': datos.nombre,
    'Descripción': datos.descripcion || '',
    'Color': datos.color || PALETA_COLORES[0],
    'Origen': datos.origen,
    'ID_Proyecto': datos.idProyecto || '',
    'Estatus': 'Activo',
    'Creado_Por': datos.creadoPor || '',
    'Fecha_Creación': formatDate_(new Date())
  };
  tabla_(HOJAS.PLANES).agregar(plan);
  (datos.columnas || []).forEach(function (nombre, i) {
    crearColumnaInterna_(id, nombre, (i + 1) * ORDEN_PASO);
  });
  (datos.miembros || []).forEach(function (m) {
    tabla_(HOJAS.MIEMBROS_PLAN).agregar({ 'ID_Plan': id, 'Tipo': m.tipo, 'Valor': m.valor, 'Rol_Plan': m.rolPlan });
  });
  return tabla_(HOJAS.PLANES).buscarPor('ID_Plan', id);
}

/** Plan de un proyecto (lo crea con sus dos columnas y propietario si no existe). */
function asegurarPlanParaProyecto_(idProyecto, creadoPor) {
  const id = String(idProyecto || '').trim();
  const existente = tabla_(HOJAS.PLANES).filtrarPor('ID_Proyecto', id)
    .find(function (p) { return String(p.Origen).trim() === 'Proyecto'; });
  if (existente) return existente;

  const proyecto = tabla_(HOJAS.PROYECTOS).buscarPor('ID_Proyecto', id);
  if (!proyecto) throw new Error('Proyecto no encontrado: ' + id);
  const propietario = normalizarCorreo_(creadoPor || proyecto.Creado_Por);
  return crearPlanInterno_({
    nombre: String(proyecto.Nombre_Proyecto || id).trim(),
    descripcion: proyecto.Descripción || '',
    origen: 'Proyecto',
    idProyecto: id,
    creadoPor: propietario,
    columnas: [COLUMNA_MINUTA, COLUMNA_INDIVIDUAL],
    miembros: propietario ? [{ tipo: 'Usuario', valor: propietario, rolPlan: ROLES_PLAN.PROPIETARIO }] : []
  });
}

/** Plan "Acuerdos sin proyecto" (lo crea si no existe). */
function asegurarPlanSinProyecto_() {
  const existente = tabla_(HOJAS.PLANES).filtrarPor('Nombre', PLAN_SIN_PROYECTO)
    .find(function (p) { return String(p.Origen).trim() === 'Libre'; });
  if (existente) return existente;
  return crearPlanInterno_({
    nombre: PLAN_SIN_PROYECTO,
    origen: 'Libre',
    creadoPor: '',
    columnas: [COLUMNA_MINUTA, COLUMNA_INDIVIDUAL],
    miembros: []
  });
}

function columnasDelPlan_(idPlan) {
  return tabla_(HOJAS.COLUMNAS).filtrarPor('ID_Plan', idPlan)
    .slice().sort(function (a, b) { return Number(a.Orden) - Number(b.Orden); });
}

/** Columna por defecto según el origen del acuerdo; si no existe, la primera del plan. */
function columnaPorDefecto_(idPlan, origen) {
  const columnas = columnasDelPlan_(idPlan);
  const buscada = origen === 'Minuta' ? COLUMNA_MINUTA : COLUMNA_INDIVIDUAL;
  return columnas.find(function (c) { return String(c.Nombre).trim() === buscada; }) || columnas[0] || null;
}

function siguienteOrdenEnColumna_(idColumna) {
  let max = 0;
  tabla_(HOJAS.ACUERDOS).filtrarPor('ID_Columna', idColumna).forEach(function (a) {
    const n = Number(a.Orden_Columna) || 0;
    if (n > max) max = n;
  });
  return max + ORDEN_PASO;
}

/** Título corto (≤ 80) tomado de la descripción, cortado en palabra completa. */
function derivarTitulo_(descripcion) {
  const texto = String(descripcion || '').replace(/\s+/g, ' ').trim();
  if (texto.length <= 80) return texto;
  const corte = texto.lastIndexOf(' ', 80);
  return corte > 0 ? texto.substring(0, corte) : texto.substring(0, 80);
}

function validarTitulo_(titulo) {
  const t = String(titulo || '').trim();
  if (t.length > TITULO_MAX) throw new Error('El título excede ' + TITULO_MAX + ' caracteres.');
  return t;
}

/** Plan y columna que corresponden a un acuerdo según su proyecto y origen. */
function ubicacionPorDefecto_(idProyecto, origen, creadoPor) {
  const id = String(idProyecto || '').trim();
  const proyecto = id ? tabla_(HOJAS.PROYECTOS).buscarPor('ID_Proyecto', id) : null;
  const plan = proyecto ? asegurarPlanParaProyecto_(id, proyecto.Creado_Por || creadoPor) : asegurarPlanSinProyecto_();
  const columna = columnaPorDefecto_(plan.ID_Plan, origen);
  return {
    idPlan: plan.ID_Plan,
    idColumna: columna ? columna.ID_Columna : '',
    orden: columna ? siguienteOrdenEnColumna_(columna.ID_Columna) : ORDEN_PASO
  };
}

/** Sincroniza nombre y descripción del plan de un proyecto. */
function sincronizarPlanDeProyecto_(idProyecto, nombre, descripcion) {
  const plan = tabla_(HOJAS.PLANES).filtrarPor('ID_Proyecto', String(idProyecto).trim())
    .find(function (p) { return String(p.Origen).trim() === 'Proyecto'; });
  if (!plan) return;
  const cambios = {};
  if (nombre !== undefined) cambios['Nombre'] = nombre;
  if (descripcion !== undefined) cambios['Descripción'] = descripcion;
  if (Object.keys(cambios).length) tabla_(HOJAS.PLANES).actualizar(plan._fila, cambios);
}
