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

// ==========================================
// MIGRACIÓN DE ACUERDOS EXISTENTES A PLANES
// ==========================================

/**
 * Ubica en planes y columnas los acuerdos que aún no tienen plan, crea sus
 * asignaciones y los miembros por subdirección. Ejecutar desde el editor.
 * Es idempotente: sólo completa lo que falta y nunca borra datos.
 */
function migrarAPlanner() {
  exigirEjecucionDesdeEditor_();
  return conBloqueo_(migrarAPlannerInterno_, 30000);
}

function migrarAPlannerInterno_() {
  reiniciarCachesEjecucion_();
  const ss = getSpreadsheet_();
  asegurarEsquema_(ss);

  const conteoInicial = {
    planes: tabla_(HOJAS.PLANES).filas().length,
    columnas: tabla_(HOJAS.COLUMNAS).filas().length
  };

  // 1. Un plan por proyecto.
  tabla_(HOJAS.PROYECTOS).filas().forEach(function (p) {
    if (String(p.ID_Proyecto || '').trim()) asegurarPlanParaProyecto_(p.ID_Proyecto, p.Creado_Por);
  });

  // 2. Ubicar tareas sin plan (lectura y escritura por lotes).
  const hoja = obtenerHoja_(ss, HOJAS.ACUERDOS);
  const headers = hoja.headers;
  const ix = function (n) { return headers.indexOf(n); };
  const n = hoja.sheet.getLastRow() - 1;
  const datos = n > 0 ? hoja.sheet.getRange(2, 1, n, headers.length).getValues() : [];
  const texto = function (fila, col) { const v = fila[ix(col)]; return v instanceof Date ? formatDate_(v) : String(v === undefined || v === null ? '' : v).trim(); };

  const pendientes = [];
  datos.forEach(function (fila, i) {
    if (texto(fila, 'ID_Acuerdo') && !texto(fila, 'ID_Plan')) pendientes.push(i);
  });

  const porColumna = {};
  pendientes.forEach(function (i) {
    const fila = datos[i];
    const idProyecto = texto(fila, 'ID_Proyecto');
    const proyecto = idProyecto ? tabla_(HOJAS.PROYECTOS).buscarPor('ID_Proyecto', idProyecto) : null;
    const plan = proyecto ? asegurarPlanParaProyecto_(idProyecto, proyecto.Creado_Por) : asegurarPlanSinProyecto_();
    const col = columnaPorDefecto_(plan.ID_Plan, texto(fila, 'Origen'));
    fila[ix('ID_Plan')] = plan.ID_Plan;
    fila[ix('ID_Columna')] = col ? col.ID_Columna : '';
    if (!texto(fila, 'Título')) fila[ix('Título')] = derivarTitulo_(texto(fila, 'Descripción_Acuerdo'));
    const clave = col ? col.ID_Columna : '';
    (porColumna[clave] = porColumna[clave] || []).push(i);
  });

  // Orden por fecha límite dentro de cada columna, a continuación de lo existente.
  Object.keys(porColumna).forEach(function (idCol) {
    let orden = idCol ? siguienteOrdenEnColumna_(idCol) - ORDEN_PASO : 0;
    porColumna[idCol]
      .sort(function (a, b) {
        const fa = formatDateShort_(datos[a][ix('Fecha_Límite')]) || '9999-99-99';
        const fb = formatDateShort_(datos[b][ix('Fecha_Límite')]) || '9999-99-99';
        return fa < fb ? -1 : (fa > fb ? 1 : a - b);
      })
      .forEach(function (i) { orden += ORDEN_PASO; datos[i][ix('Orden_Columna')] = orden; });
  });

  if (pendientes.length) {
    ['ID_Plan', 'ID_Columna', 'Orden_Columna', 'Título'].forEach(function (nombre) {
      const c = ix(nombre);
      hoja.sheet.getRange(2, c + 1, n, 1).setValues(datos.map(function (f) { return [sanearCelda_(f[c] === undefined ? '' : f[c])]; }));
    });
  }
  invalidarTabla_(HOJAS.ACUERDOS);

  // 3. Asignaciones desde Responsables (sólo tareas que aún no tienen ninguna).
  const tAsig = tabla_(HOJAS.ASIGNACIONES);
  const conAsignacion = {};
  tAsig.filas().forEach(function (f) { conAsignacion[String(f.ID_Acuerdo).trim()] = true; });
  const nuevasAsig = [];
  const sinResolver = [];
  const ahora = formatDate_(new Date());
  datos.forEach(function (fila) {
    const id = texto(fila, 'ID_Acuerdo');
    const responsables = texto(fila, 'Responsables');
    if (!id || !responsables || conAsignacion[id]) return;
    const r = resolverLista_(responsables);
    r.correos.forEach(function (c) {
      nuevasAsig.push(construirFila_(tAsig.headers, { 'ID_Acuerdo': id, 'Correo': c, 'Fecha_Asignación': ahora, 'Asignado_Por': 'Migración' }));
    });
    r.sinResolver.forEach(function (t) { if (sinResolver.indexOf(t) === -1) sinResolver.push(t); });
  });
  agregarFilasEnLote_(ss, HOJAS.ASIGNACIONES, nuevasAsig);

  // 4. Miembros por subdirección presentes en las tareas de cada plan.
  const tMiembros = tabla_(HOJAS.MIEMBROS_PLAN);
  const existentes = {};
  tMiembros.filas().forEach(function (m) { existentes[m.ID_Plan + '|' + m.Tipo + '|' + m.Valor] = true; });
  const nuevosMiembros = [];
  datos.forEach(function (fila) {
    const idPlan = texto(fila, 'ID_Plan');
    if (!idPlan) return;
    listaDesdeEntrada_(texto(fila, 'Subdirección_Asignada')).forEach(function (sub) {
      const clave = idPlan + '|Subdirección|' + sub;
      if (existentes[clave]) return;
      existentes[clave] = true;
      nuevosMiembros.push(construirFila_(tMiembros.headers, { 'ID_Plan': idPlan, 'Tipo': 'Subdirección', 'Valor': sub, 'Rol_Plan': ROLES_PLAN.MIEMBRO }));
    });
  });
  agregarFilasEnLote_(ss, HOJAS.MIEMBROS_PLAN, nuevosMiembros);

  const resumen = {
    planes: tabla_(HOJAS.PLANES).filas().length - conteoInicial.planes,
    columnas: tabla_(HOJAS.COLUMNAS).filas().length - conteoInicial.columnas,
    tareas: pendientes.length,
    asignaciones: nuevasAsig.length,
    sinResolver: sinResolver
  };
  console.log('=== MIGRACIÓN A PLANNER ===');
  console.log(JSON.stringify(resumen));
  if (sinResolver.length) {
    console.log('Responsables sin correo (corríjalos a mano): ' + sinResolver.join(' | '));
  }
  return resumen;
}

/** Agrega varias filas ya construidas de una sola vez. */
function agregarFilasEnLote_(ss, nombreHoja, filas) {
  if (!filas.length) return;
  const sheet = obtenerHoja_(ss, nombreHoja).sheet;
  sheet.getRange(sheet.getLastRow() + 1, 1, filas.length, filas[0].length).setValues(filas);
  invalidarTabla_(nombreHoja);
}
