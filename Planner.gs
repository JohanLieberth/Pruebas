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

/**
 * Plan del sistema para acuerdos sin proyecto (lo crea si no existe). Se
 * identifica por Origen = 'Sistema', que ningún usuario puede crear, y no
 * por su nombre: así no se suplanta ni se duplica si se renombra.
 */
function asegurarPlanSinProyecto_() {
  const existente = tabla_(HOJAS.PLANES).filtrarPor('Origen', ORIGEN_SISTEMA)[0];
  if (existente) return existente;
  return crearPlanInterno_({
    nombre: PLAN_SIN_PROYECTO,
    origen: ORIGEN_SISTEMA,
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

// ==========================================
// PERMISOS DE PLANES
// ==========================================
// Ser miembro de un plan permite VER el plan y, si es Propietario,
// administrarlo. NO amplía las tareas visibles: dentro de un plan cada
// persona ve sólo lo que esAcuerdoVisible_ le permite (incluye asignaciones).

function limpiarFila_(obj) {
  const o = Object.assign({}, obj);
  delete o._fila;
  return o;
}

function rolEnPlan_(plan, sesion) {
  if (sesion.rol === ROLES.ADMINISTRADOR) return 'Administrador';
  const miembros = tabla_(HOJAS.MIEMBROS_PLAN).filtrarPor('ID_Plan', plan.ID_Plan);
  const email = normalizarCorreo_(sesion.email);
  const directo = miembros.find(function (m) { return String(m.Tipo).trim() === 'Usuario' && normalizarCorreo_(m.Valor) === email; });
  if (directo) return String(directo.Rol_Plan).trim();
  const porArea = miembros.find(function (m) {
    return String(m.Tipo).trim() === 'Subdirección' && sesion.subdireccion && String(m.Valor).trim() === String(sesion.subdireccion).trim();
  });
  return porArea ? String(porArea.Rol_Plan).trim() : null;
}

/** Tareas visibles del usuario agrupadas por ID_Plan (una sola pasada). */
function tareasVisiblesPorPlan_(sesion) {
  const grupos = {};
  tabla_(HOJAS.ACUERDOS).filas().forEach(function (a) {
    const idPlan = String(a.ID_Plan || '').trim();
    if (!idPlan || !String(a.ID_Acuerdo || '').trim()) return;
    if (!esAcuerdoVisible_(a, sesion)) return;
    (grupos[idPlan] = grupos[idPlan] || []).push(a);
  });
  return grupos;
}

function tareasVisiblesDelPlan_(idPlan, sesion, grupos) {
  return ((grupos || tareasVisiblesPorPlan_(sesion))[idPlan] || []).map(function (a) {
    const o = Object.assign(limpiarFila_(presentarAcuerdo_(a)), resumenTarjeta_(a.ID_Acuerdo));
    o.Asignados = asignadosDe_(a.ID_Acuerdo);
    return o;
  });
}

function puedeVerPlan_(plan, sesion, visiblesPorPlan) {
  if (rolEnPlan_(plan, sesion) !== null) return true;
  const grupos = visiblesPorPlan || tareasVisiblesPorPlan_(sesion);
  return !!(grupos[plan.ID_Plan] && grupos[plan.ID_Plan].length);
}

function puedeAdministrarPlan_(plan, sesion) {
  if (sesion.rol === ROLES.ADMINISTRADOR) return true;
  if (sesion.rol === ROLES.LECTOR) return false;
  return rolEnPlan_(plan, sesion) === ROLES_PLAN.PROPIETARIO;
}

/** Devuelve el plan si existe y el usuario puede verlo (o administrarlo). */
function obtenerPlanAutorizado_(idPlan, sesion, requiereAdministrar) {
  const plan = tabla_(HOJAS.PLANES).buscarPor('ID_Plan', idPlan);
  const permitido = plan && (requiereAdministrar ? puedeAdministrarPlan_(plan, sesion) : puedeVerPlan_(plan, sesion));
  if (!permitido) throw new Error('Plan no encontrado o sin acceso.');
  return plan;
}

function validarNombre_(nombre, etiqueta) {
  const n = String(nombre === undefined || nombre === null ? '' : nombre).trim();
  if (!n) throw new Error('El nombre ' + etiqueta + ' es obligatorio.');
  if (n.length > NOMBRE_MAX) throw new Error('El nombre ' + etiqueta + ' excede ' + NOMBRE_MAX + ' caracteres.');
  return n;
}

function validarColor_(color) {
  if (color === undefined || color === null || color === '') return PALETA_COLORES[0];
  if (PALETA_COLORES.indexOf(String(color)) === -1) throw new Error('Color no válido.');
  return String(color);
}

// ==========================================
// ACCIONES DE PLANES (invocadas vía ejecutarAccion)
// ==========================================

/** Nombre del proyecto de un plan de proyecto ('' en otros planes). */
function nombreProyectoDePlan_(plan) {
  if (String(plan.Origen).trim() !== 'Proyecto') return '';
  const pr = tabla_(HOJAS.PROYECTOS).buscarPor('ID_Proyecto', String(plan.ID_Proyecto || '').trim());
  return pr ? String(pr.Nombre_Proyecto || '') : '';
}

function listarPlanes_(filtros) {
  const sesion = validarSesion_();
  const incluirArchivados = !!(filtros && filtros.incluirArchivados);
  const grupos = tareasVisiblesPorPlan_(sesion);

  return tabla_(HOJAS.PLANES).filas()
    .filter(function (p) { return incluirArchivados || String(p.Estatus).trim() !== 'Archivado'; })
    .filter(function (p) { return puedeVerPlan_(p, sesion, grupos); })
    .map(function (p) {
      const tareas = grupos[p.ID_Plan] || [];
      const abiertas = tareas.filter(function (a) { return ESTATUS_CERRADOS.indexOf(String(a.Estatus).trim()) === -1; });
      return {
        ID_Plan: p.ID_Plan, Nombre: p.Nombre, Descripción: p.Descripción, Color: p.Color,
        Origen: p.Origen, ID_Proyecto: p.ID_Proyecto, Estatus: p.Estatus,
        NombreProyecto: nombreProyectoDePlan_(p),
        rol: rolEnPlan_(p, sesion),
        totalTareas: tareas.length,
        cumplidas: tareas.filter(function (a) { return String(a.Estatus).trim() === ESTATUS.CUMPLIDO; }).length,
        vencidas: abiertas.filter(function (a) { const d = diasHasta_(formatDateShort_(a.Fecha_Límite)); return d !== null && d < 0; }).length
      };
    })
    .sort(function (a, b) { return String(a.Nombre).localeCompare(String(b.Nombre), 'es'); });
}

function obtenerPlan_(idPlan) {
  const sesion = validarSesion_();
  const grupos = tareasVisiblesPorPlan_(sesion);   // una sola pasada de visibilidad
  const plan = tabla_(HOJAS.PLANES).buscarPor('ID_Plan', idPlan);
  if (!plan || !puedeVerPlan_(plan, sesion, grupos)) throw new Error('Plan no encontrado o sin acceso.');
  const administra = puedeAdministrarPlan_(plan, sesion);
  const resultado = {
    plan: Object.assign(limpiarFila_(plan), { NombreProyecto: nombreProyectoDePlan_(plan) }),
    rol: rolEnPlan_(plan, sesion),
    puedeAdministrar: administra,
    columnas: columnasDelPlan_(plan.ID_Plan).map(function (c) { return { ID_Columna: c.ID_Columna, Nombre: c.Nombre, Orden: Number(c.Orden) || 0 }; }),
    tareas: tareasVisiblesDelPlan_(plan.ID_Plan, sesion, grupos),
    etiquetas: etiquetasDePlan_(plan.ID_Plan)
  };
  if (administra) {
    resultado.miembros = tabla_(HOJAS.MIEMBROS_PLAN).filtrarPor('ID_Plan', plan.ID_Plan).map(limpiarFila_);
  }
  return resultado;
}

function crearPlan_(data) {
  const sesion = validarSesion_();
  if (sesion.rol !== ROLES.ADMINISTRADOR && sesion.rol !== ROLES.OPERADOR) {
    throw new Error('No tiene permisos para crear planes.');
  }
  const datos = data || {};
  const nombre = validarNombre_(datos.nombre, 'del plan');
  if (nombre.toLowerCase() === PLAN_SIN_PROYECTO.toLowerCase()) {
    throw new Error('"' + PLAN_SIN_PROYECTO + '" es un nombre reservado del sistema.');
  }
  const color = validarColor_(datos.color);
  const descripcion = String(datos.descripcion || '').trim();

  return conBloqueo_(function () {
    const miembros = [{ tipo: 'Usuario', valor: normalizarCorreo_(sesion.email), rolPlan: ROLES_PLAN.PROPIETARIO }];
    if (sesion.rol === ROLES.OPERADOR && sesion.subdireccion) {
      miembros.push({ tipo: 'Subdirección', valor: sesion.subdireccion, rolPlan: ROLES_PLAN.MIEMBRO });
    }
    const plan = crearPlanInterno_({
      nombre: nombre, descripcion: descripcion, color: color, origen: 'Libre',
      creadoPor: normalizarCorreo_(sesion.email), columnas: [COLUMNA_LIBRE], miembros: miembros
    });
    return { success: true, idPlan: plan.ID_Plan, message: 'Plan creado.' };
  }, 10000);
}

function actualizarPlan_(idPlan, data) {
  const sesion = validarSesion_();
  const datos = data || {};
  return conBloqueo_(function () {
    const plan = obtenerPlanAutorizado_(idPlan, sesion, true);
    const cambios = {};
    if (datos.nombre !== undefined) cambios['Nombre'] = validarNombre_(datos.nombre, 'del plan');
    if (datos.descripcion !== undefined) cambios['Descripción'] = String(datos.descripcion || '').trim();
    if (datos.color !== undefined) cambios['Color'] = validarColor_(datos.color);
    if (Object.keys(cambios).length) tabla_(HOJAS.PLANES).actualizar(plan._fila, cambios);

    // Un plan de proyecto ES ese proyecto: se mantienen sincronizados.
    if (String(plan.Origen).trim() === 'Proyecto' && (cambios['Nombre'] !== undefined || cambios['Descripción'] !== undefined)) {
      const proyecto = tabla_(HOJAS.PROYECTOS).buscarPor('ID_Proyecto', plan.ID_Proyecto);
      if (proyecto) {
        const cp = {};
        if (cambios['Nombre'] !== undefined) cp['Nombre_Proyecto'] = cambios['Nombre'];
        if (cambios['Descripción'] !== undefined) cp['Descripción'] = cambios['Descripción'];
        tabla_(HOJAS.PROYECTOS).actualizar(proyecto._fila, cp);
      }
    }
    return { success: true, message: 'Plan actualizado.' };
  }, 10000);
}

function archivarPlan_(idPlan, archivar) {
  const sesion = validarSesion_();
  return conBloqueo_(function () {
    const plan = obtenerPlanAutorizado_(idPlan, sesion, true);
    if (archivar && String(plan.Origen).trim() === ORIGEN_SISTEMA) {
      throw new Error('El plan del sistema no puede archivarse: ahí llegan los acuerdos sin proyecto.');
    }
    tabla_(HOJAS.PLANES).actualizar(plan._fila, { 'Estatus': archivar ? 'Archivado' : 'Activo' });
    return { success: true, message: archivar ? 'Plan archivado.' : 'Plan reactivado.' };
  }, 10000);
}

function actualizarMiembrosPlan_(idPlan, miembros) {
  const sesion = validarSesion_();
  if (!Array.isArray(miembros)) throw new Error('Lista de miembros no válida.');
  return conBloqueo_(function () {
    const plan = obtenerPlanAutorizado_(idPlan, sesion, true);
    const roles = Object.keys(ROLES_PLAN).map(function (k) { return ROLES_PLAN[k]; });
    const subdirecciones = catalogoValores_('Subdirección');
    const usuarios = getSheetData_(HOJAS.USUARIOS);
    const vistos = {};
    const filas = [];

    miembros.forEach(function (m) {
      const tipo = String((m && m.tipo) || '').trim();
      const rolPlan = String((m && m.rolPlan) || '').trim();
      let valor = String((m && m.valor) || '').trim();
      if (roles.indexOf(rolPlan) === -1) throw new Error('Rol de plan no válido: "' + rolPlan + '".');
      if (tipo === 'Usuario') {
        valor = normalizarCorreo_(valor);
        const u = usuarios.find(function (x) { return normalizarCorreo_(x.Correo) === valor; });
        if (!u || !esUsuarioActivo_(u)) throw new Error('"' + valor + '" no es un usuario activo.');
      } else if (tipo === 'Subdirección') {
        if (subdirecciones.indexOf(valor) === -1) throw new Error('Subdirección no válida: "' + valor + '".');
      } else {
        throw new Error('Tipo de miembro no válido.');
      }
      const clave = tipo + '|' + valor;
      if (vistos[clave]) return;
      vistos[clave] = true;
      filas.push({ 'ID_Plan': plan.ID_Plan, 'Tipo': tipo, 'Valor': valor, 'Rol_Plan': rolPlan });
    });

    const hayPropietario = filas.some(function (f) { return f.Tipo === 'Usuario' && f.Rol_Plan === ROLES_PLAN.PROPIETARIO; });
    if (!hayPropietario) throw new Error('El plan debe tener al menos un Propietario (usuario).');

    const t = tabla_(HOJAS.MIEMBROS_PLAN);
    t.eliminarFilas(t.filtrarPor('ID_Plan', plan.ID_Plan).map(function (f) { return f._fila; }));
    filas.forEach(function (f) { tabla_(HOJAS.MIEMBROS_PLAN).agregar(f); });
    return { success: true, message: 'Miembros actualizados.' };
  }, 10000);
}

// ==========================================
// ACCIONES DE COLUMNAS (requieren administrar el plan)
// ==========================================

function columnaAutorizada_(idColumna, sesion) {
  const col = tabla_(HOJAS.COLUMNAS).buscarPor('ID_Columna', idColumna);
  if (!col) throw new Error('Plan no encontrado o sin acceso.');
  const plan = obtenerPlanAutorizado_(col.ID_Plan, sesion, true);
  return { columna: col, plan: plan };
}

function validarNombreColumnaUnico_(idPlan, nombre, idColumnaExcluida) {
  const n = validarNombre_(nombre, 'de la columna');
  const repetida = columnasDelPlan_(idPlan).some(function (c) {
    return c.ID_Columna !== idColumnaExcluida && String(c.Nombre).trim().toLowerCase() === n.toLowerCase();
  });
  if (repetida) throw new Error('Ya existe una columna con ese nombre en el plan.');
  return n;
}

function crearColumna_(idPlan, nombre) {
  const sesion = validarSesion_();
  return conBloqueo_(function () {
    const plan = obtenerPlanAutorizado_(idPlan, sesion, true);
    const n = validarNombreColumnaUnico_(plan.ID_Plan, nombre, null);
    const columnas = columnasDelPlan_(plan.ID_Plan);
    const max = columnas.length ? Number(columnas[columnas.length - 1].Orden) || 0 : 0;
    const id = crearColumnaInterna_(plan.ID_Plan, n, max + ORDEN_PASO);
    return { success: true, idColumna: id, message: 'Columna creada.' };
  }, 10000);
}

function renombrarColumna_(idColumna, nombre) {
  const sesion = validarSesion_();
  return conBloqueo_(function () {
    const ref = columnaAutorizada_(idColumna, sesion);
    const n = validarNombreColumnaUnico_(ref.plan.ID_Plan, nombre, ref.columna.ID_Columna);
    tabla_(HOJAS.COLUMNAS).actualizar(ref.columna._fila, { 'Nombre': n });
    return { success: true, message: 'Columna renombrada.' };
  }, 10000);
}

function reordenarColumnas_(idPlan, idsEnOrden) {
  const sesion = validarSesion_();
  return conBloqueo_(function () {
    const plan = obtenerPlanAutorizado_(idPlan, sesion, true);
    const columnas = columnasDelPlan_(plan.ID_Plan);
    const ids = Array.isArray(idsEnOrden) ? idsEnOrden.map(function (x) { return String(x).trim(); }) : [];
    const actuales = columnas.map(function (c) { return String(c.ID_Columna).trim(); });
    const unicos = ids.filter(function (x, i) { return ids.indexOf(x) === i; });
    const valido = ids.length === actuales.length && unicos.length === ids.length &&
      ids.every(function (x) { return actuales.indexOf(x) !== -1; });
    if (!valido) throw new Error('El nuevo orden debe incluir todas las columnas del plan, sin repetir.');

    const t = tabla_(HOJAS.COLUMNAS);
    ids.forEach(function (id, i) {
      const col = columnas.find(function (c) { return String(c.ID_Columna).trim() === id; });
      t.actualizar(col._fila, { 'Orden': (i + 1) * ORDEN_PASO });
    });
    return { success: true, message: 'Columnas reordenadas.' };
  }, 10000);
}

function eliminarColumna_(idColumna) {
  const sesion = validarSesion_();
  return conBloqueo_(function () {
    const ref = columnaAutorizada_(idColumna, sesion);
    // "Vacía" se mide sobre TODAS las tareas de la hoja, no sólo las visibles.
    if (tabla_(HOJAS.ACUERDOS).filtrarPor('ID_Columna', ref.columna.ID_Columna).length) {
      throw new Error('La columna tiene tareas; muévalas antes de eliminarla.');
    }
    if (columnasDelPlan_(ref.plan.ID_Plan).length <= 1) {
      throw new Error('El plan debe conservar al menos una columna.');
    }
    tabla_(HOJAS.COLUMNAS).eliminarFilas([ref.columna._fila]);
    return { success: true, message: 'Columna eliminada.' };
  }, 10000);
}

// ==========================================
// TABLERO: MOVER TAREAS
// ==========================================

function exigirPlanActivo_(plan) {
  if (plan && String(plan.Estatus).trim() === 'Archivado') {
    throw new Error('El plan está archivado; reactívelo para hacer cambios.');
  }
}

function exigirRolEditorTablero_(sesion, accion) {
  if (sesion.rol !== ROLES.ADMINISTRADOR && sesion.rol !== ROLES.OPERADOR) {
    throw new Error('No tiene permisos para ' + accion + '.');
  }
}

function compararVersion_(fila, versionEsperada) {
  if (versionEsperada === undefined || versionEsperada === null || String(versionEsperada) === '') return;
  if (String(fila.Fecha_Modificación || '').trim() !== String(versionEsperada).trim()) {
    throw new Error('Otra persona modificó este acuerdo mientras usted lo editaba. Recargue e intente de nuevo.');
  }
}

/** Renumera una columna (huecos de ORDEN_PASO) conservando el orden actual. */
function renumerarColumna_(idColumna, idExcluido) {
  const t = tabla_(HOJAS.ACUERDOS);
  const filas = t.filtrarPor('ID_Columna', idColumna)
    .filter(function (a) { return String(a.ID_Acuerdo).trim() !== idExcluido; })
    .sort(function (a, b) { return (Number(a.Orden_Columna) || 0) - (Number(b.Orden_Columna) || 0); });
  filas.forEach(function (a, i) {
    t.actualizar(a._fila, { 'Orden_Columna': (i + 1) * ORDEN_PASO });
  });
}

/** Calcula el orden para quedar entre `anterior` y `siguiente` (cualquiera puede faltar). */
function ordenEntre_(idColumna, idMovido, idAnterior, idSiguiente) {
  const t = tabla_(HOJAS.ACUERDOS);
  const enColumna = function (id) {
    if (!id) return null;
    const a = t.buscarPor('ID_Acuerdo', id);
    if (!a || String(a.ID_Columna).trim() !== idColumna || String(a.ID_Acuerdo).trim() === idMovido) {
      throw new Error('El vecino indicado no está en la columna destino.');
    }
    return Number(a.Orden_Columna) || 0;
  };
  const a = enColumna(idAnterior);
  const b = enColumna(idSiguiente);
  if (a !== null && b !== null) {
    if (b - a < 2) return null;            // sin hueco: hay que renumerar
    return Math.floor((a + b) / 2);
  }
  if (a !== null) return a + ORDEN_PASO;
  if (b !== null) return b - ORDEN_PASO / 2 >= 1 ? b - ORDEN_PASO / 2 : null;
  // Sin vecinos: al final de la columna.
  let max = 0;
  t.filtrarPor('ID_Columna', idColumna).forEach(function (x) {
    if (String(x.ID_Acuerdo).trim() !== idMovido) max = Math.max(max, Number(x.Orden_Columna) || 0);
  });
  return max + ORDEN_PASO;
}

function moverTarea_(idAcuerdo, destino) {
  const sesion = validarSesion_();
  exigirRolEditorTablero_(sesion, 'mover tareas');
  const d = destino || {};
  return conBloqueo_(function () {
    const tarea = obtenerAcuerdoAutorizado_(sesion, idAcuerdo);
    const id = String(tarea.ID_Acuerdo).trim();
    const col = tabla_(HOJAS.COLUMNAS).buscarPor('ID_Columna', d.idColumna);
    if (!col) throw new Error('Columna no encontrada.');
    if (String(col.ID_Plan).trim() !== String(tarea.ID_Plan || '').trim()) {
      throw new Error('La columna destino no pertenece al mismo plan.');
    }
    exigirPlanActivo_(tabla_(HOJAS.PLANES).buscarPor('ID_Plan', col.ID_Plan));
    const fila = tabla_(HOJAS.ACUERDOS).buscarPor('ID_Acuerdo', id);
    compararVersion_(fila, d.versionEsperada);

    const idCol = String(col.ID_Columna).trim();
    let orden = ordenEntre_(idCol, id, d.idAnterior, d.idSiguiente);
    let renumerado = false;
    if (orden === null) {
      renumerarColumna_(idCol, id);
      renumerado = true;
      orden = ordenEntre_(idCol, id, d.idAnterior, d.idSiguiente);
    }
    const actual = tabla_(HOJAS.ACUERDOS).buscarPor('ID_Acuerdo', id);
    tabla_(HOJAS.ACUERDOS).actualizar(actual._fila, { 'ID_Columna': idCol, 'Orden_Columna': orden, 'Fecha_Modificación': formatDate_(new Date()) });
    // Se devuelve la versión tal como quedó guardada (leída de la hoja).
    const guardada = tabla_(HOJAS.ACUERDOS).buscarPor('ID_Acuerdo', id);
    return { success: true, orden: orden, version: String(guardada.Fecha_Modificación || ''), renumerado: renumerado };
  }, 10000);
}

// ==========================================
// TABLERO: CREAR TAREAS Y ASIGNAR PERSONAS
// ==========================================

function crearTareaEnColumna_(idColumna, datos) {
  const sesion = validarSesion_();
  exigirRolEditorTablero_(sesion, 'crear tareas');
  const d = datos || {};
  const titulo = String(d.titulo || '').trim();
  if (!titulo) throw new Error('La descripción o título de la tarea es obligatoria.');

  return conBloqueo_(function () {
    const col = tabla_(HOJAS.COLUMNAS).buscarPor('ID_Columna', idColumna);
    if (!col) throw new Error('Plan no encontrado o sin acceso.');
    const plan = obtenerPlanAutorizado_(col.ID_Plan, sesion, false);
    // Ver el plan por una tarea asignada no basta para crear tareas en él.
    const rol = rolEnPlan_(plan, sesion);
    if (rol !== 'Administrador' && rol !== ROLES_PLAN.PROPIETARIO && rol !== ROLES_PLAN.MIEMBRO) {
      throw new Error('Sólo los miembros del plan pueden crear tareas en él.');
    }
    exigirPlanActivo_(plan);
    const hoy = hoyISO_();
    const fechaLimite = d.fechaLimite ? validarFechaISO_(d.fechaLimite, 'fecha límite') : hoy;
    const ss = getSpreadsheet_();
    const r = crearAcuerdoInterno_({
      origen: 'Individual',
      titulo: titulo,
      descripcionAcuerdo: titulo,
      prioridad: d.prioridad || 'Media',
      fechaLimite: fechaLimite,
      fechaInicio: fechaLimite < hoy ? fechaLimite : hoy,
      idProyecto: String(plan.Origen).trim() === 'Proyecto' ? plan.ID_Proyecto : '',
      responsables: normalizarCorreo_(sesion.email),
      subdireccionAsignada: []
    }, sesion, ss, {
      idPlan: plan.ID_Plan,
      idColumna: col.ID_Columna,
      orden: siguienteOrdenEnColumna_(col.ID_Columna)
    });
    return { success: true, idAcuerdo: r.idAcuerdo, message: 'Tarea creada.' };
  }, 10000);
}

function usuariosActivosPorCorreo_() {
  const mapa = {};
  getSheetData_(HOJAS.USUARIOS).forEach(function (u) {
    if (esUsuarioActivo_(u)) mapa[normalizarCorreo_(u.Correo)] = u;
  });
  return mapa;
}

function actualizarAsignados_(idAcuerdo, correos) {
  const sesion = validarSesion_();
  exigirRolEditorTablero_(sesion, 'asignar personas');
  if (!Array.isArray(correos)) throw new Error('Lista de asignados no válida.');

  return conBloqueo_(function () {
    const tarea = obtenerAcuerdoAutorizado_(sesion, idAcuerdo);
    const activos = usuariosActivosPorCorreo_();
    const lista = [];
    correos.forEach(function (c) {
      const n = normalizarCorreo_(c);
      if (!n) return;
      if (!activos[n]) throw new Error('"' + n + '" no es un usuario activo.');
      if (lista.indexOf(n) === -1) lista.push(n);
    });

    const id = String(tarea.ID_Acuerdo).trim();
    sincronizarAsignaciones_(id, lista, sesion.email);
    const fila = tabla_(HOJAS.ACUERDOS).buscarPor('ID_Acuerdo', id);
    // Los nombres históricos sin correo se conservan (spec 5.3): no se pierden
    // al asignar personas desde el tablero.
    const sinCorreo = resolverLista_(fila.Responsables).sinResolver;
    tabla_(HOJAS.ACUERDOS).actualizar(fila._fila, {
      'Responsables': lista.concat(sinCorreo).join(', '),
      'Fecha_Modificación': formatDate_(new Date())
    });
    registrarComentario_(getSpreadsheet_(), id, sesion.email,
      lista.length ? 'Asignados: ' + lista.join(', ') : 'Sin asignados', TIPOS_COMENTARIO.ASIGNACION);
    return { success: true, message: 'Asignaciones actualizadas.' };
  }, 10000);
}

/** Directorio mínimo de usuarios activos para elegir asignados. */
function listarPersonasAsignables_() {
  const sesion = validarSesion_();
  exigirRolEditorTablero_(sesion, 'asignar personas');
  const activos = usuariosActivosPorCorreo_();
  return Object.keys(activos).map(function (correo) {
    const u = activos[correo];
    return { correo: correo, nombre: String(u.Nombre || '').trim(), subdireccion: String(u.Subdirección || '').trim() };
  }).sort(function (a, b) { return a.nombre.localeCompare(b.nombre, 'es'); });
}

// ==========================================
// MIS TAREAS
// ==========================================

function presentarTareaConPlan_(a, planes) {
  const o = Object.assign(limpiarFila_(presentarAcuerdo_(a)), resumenTarjeta_(a.ID_Acuerdo));
  const plan = planes[String(a.ID_Plan || '').trim()];
  o.Asignados = asignadosDe_(a.ID_Acuerdo);
  o.NombrePlan = plan ? String(plan.Nombre) : '';
  o.ColorPlan = plan ? String(plan.Color || PALETA_COLORES[0]) : PALETA_COLORES[0];
  return o;
}

/**
 * Tareas abiertas asignadas a mí y, para Jefatura, las abiertas de su
 * jefatura que no tiene asignadas personalmente.
 */
function listarMisTareas_() {
  const sesion = validarSesion_();
  const email = normalizarCorreo_(sesion.email);
  const planes = {};
  tabla_(HOJAS.PLANES).filas().forEach(function (p) { planes[String(p.ID_Plan).trim()] = p; });

  const mias = {};
  tabla_(HOJAS.ASIGNACIONES).filtrarPor('Correo', email).forEach(function (f) { mias[String(f.ID_Acuerdo).trim()] = true; });

  const abierta = function (a) {
    return String(a.ID_Acuerdo || '').trim() && ESTATUS_CERRADOS.indexOf(String(a.Estatus).trim()) === -1;
  };
  const asignadas = [];
  const deMiArea = [];
  tabla_(HOJAS.ACUERDOS).filas().forEach(function (a) {
    if (!abierta(a)) return;
    const id = String(a.ID_Acuerdo).trim();
    if (mias[id]) {
      asignadas.push(presentarTareaConPlan_(a, planes));
    } else if (sesion.rol === ROLES.JEFATURA && sesion.jefaturaDepartamento &&
               esInvolucradoMultiVal_(a.Jefaturas_Asignadas, sesion.jefaturaDepartamento)) {
      deMiArea.push(presentarTareaConPlan_(a, planes));
    }
  });
  return { asignadas: asignadas, deMiArea: deMiArea };
}

// ==========================================
// CHECKLIST DE TAREAS
// ==========================================
const CHECKLIST_TEXTO_MAX = 500;
const CHECKLIST_MAX_ITEMS = 50;

/** Rechaza al Lector: sólo consulta. */
function exigirEdicionTarea_(sesion) {
  if (sesion.rol === ROLES.LECTOR) throw new Error('El rol Lector no puede modificar tareas.');
}

function checklistDe_(idAcuerdo) {
  return tabla_(HOJAS.CHECKLIST).filtrarPor('ID_Acuerdo', String(idAcuerdo || '').trim())
    .slice()
    .sort(function (a, b) { return (Number(a.Orden) || 0) - (Number(b.Orden) || 0); })
    .map(function (i) {
      return {
        ID_Item: i.ID_Item, Texto: String(i.Texto), Completado: String(i.Completado).trim() === 'Sí',
        Orden: Number(i.Orden) || 0, Completado_Por: String(i.Completado_Por || ''), Fecha_Completado: String(i.Fecha_Completado || '')
      };
    });
}

/** Elemento + tarea dueña, verificando que la tarea sea visible para la sesión. */
function itemAutorizado_(idItem, sesion) {
  const item = tabla_(HOJAS.CHECKLIST).buscarPor('ID_Item', idItem);
  if (!item) throw new Error('Acuerdo no encontrado o sin acceso.');
  obtenerAcuerdoAutorizado_(sesion, item.ID_Acuerdo);
  return item;
}

function validarTextoChecklist_(texto) {
  const t = String(texto === undefined || texto === null ? '' : texto).trim();
  if (!t) throw new Error('El texto del elemento es obligatorio.');
  if (t.length > CHECKLIST_TEXTO_MAX) throw new Error('El elemento excede ' + CHECKLIST_TEXTO_MAX + ' caracteres.');
  return t;
}

function agregarItemChecklist_(idAcuerdo, texto) {
  const sesion = validarSesion_();
  exigirRolEditorTablero_(sesion, 'editar el checklist');
  const t = validarTextoChecklist_(texto);
  return conBloqueo_(function () {
    const tarea = obtenerAcuerdoAutorizado_(sesion, idAcuerdo);
    const id = String(tarea.ID_Acuerdo).trim();
    const actuales = checklistDe_(id);
    if (actuales.length >= CHECKLIST_MAX_ITEMS) throw new Error('El checklist admite como máximo ' + CHECKLIST_MAX_ITEMS + ' elementos.');
    const idItem = generarIDUnico_(HOJAS.CHECKLIST, 'CHK');
    const orden = actuales.length ? actuales[actuales.length - 1].Orden + ORDEN_PASO : ORDEN_PASO;
    tabla_(HOJAS.CHECKLIST).agregar({ 'ID_Item': idItem, 'ID_Acuerdo': id, 'Texto': t, 'Completado': 'No', 'Orden': orden, 'Completado_Por': '', 'Fecha_Completado': '' });
    return { success: true, idItem: idItem };
  }, 10000);
}

function marcarItemChecklist_(idItem, completado) {
  const sesion = validarSesion_();
  exigirEdicionTarea_(sesion);
  return conBloqueo_(function () {
    const item = itemAutorizado_(idItem, sesion);
    tabla_(HOJAS.CHECKLIST).actualizar(item._fila, completado
      ? { 'Completado': 'Sí', 'Completado_Por': normalizarCorreo_(sesion.email), 'Fecha_Completado': formatDate_(new Date()) }
      : { 'Completado': 'No', 'Completado_Por': '', 'Fecha_Completado': '' });
    return { success: true };
  }, 10000);
}

function eliminarItemChecklist_(idItem) {
  const sesion = validarSesion_();
  exigirRolEditorTablero_(sesion, 'editar el checklist');
  return conBloqueo_(function () {
    const item = itemAutorizado_(idItem, sesion);
    tabla_(HOJAS.CHECKLIST).eliminarFilas([item._fila]);
    return { success: true };
  }, 10000);
}

function reordenarChecklist_(idAcuerdo, idsEnOrden) {
  const sesion = validarSesion_();
  exigirRolEditorTablero_(sesion, 'editar el checklist');
  return conBloqueo_(function () {
    const tarea = obtenerAcuerdoAutorizado_(sesion, idAcuerdo);
    const filas = tabla_(HOJAS.CHECKLIST).filtrarPor('ID_Acuerdo', String(tarea.ID_Acuerdo).trim());
    const actuales = filas.map(function (f) { return String(f.ID_Item).trim(); });
    const ids = Array.isArray(idsEnOrden) ? idsEnOrden.map(function (x) { return String(x).trim(); }) : [];
    const unicos = ids.filter(function (x, i) { return ids.indexOf(x) === i; });
    if (ids.length !== actuales.length || unicos.length !== ids.length || !ids.every(function (x) { return actuales.indexOf(x) !== -1; })) {
      throw new Error('El nuevo orden debe incluir todos los elementos del checklist, sin repetir.');
    }
    ids.forEach(function (id, i) {
      const f = filas.find(function (x) { return String(x.ID_Item).trim() === id; });
      tabla_(HOJAS.CHECKLIST).actualizar(f._fila, { 'Orden': (i + 1) * ORDEN_PASO });
    });
    return { success: true };
  }, 10000);
}

// ==========================================
// ETIQUETAS
// ==========================================
const ETIQUETA_NOMBRE_MAX = 40;
const ETIQUETAS_MAX_POR_PLAN = 20;

function etiquetasDePlan_(idPlan) {
  return tabla_(HOJAS.ETIQUETAS).filtrarPor('ID_Plan', String(idPlan || '').trim())
    .map(function (e) { return { ID_Etiqueta: e.ID_Etiqueta, Nombre: String(e.Nombre), Color: colorEtiqueta_(e.Color) }; })
    .sort(function (a, b) { return a.Nombre.localeCompare(b.Nombre, 'es'); });
}

function colorEtiqueta_(color) {
  return PALETA_COLORES.indexOf(String(color)) !== -1 ? String(color) : PALETA_COLORES[0];
}

function etiquetasDeTarea_(idAcuerdo) {
  const etiquetas = tabla_(HOJAS.ETIQUETAS);
  return tabla_(HOJAS.ETIQUETAS_TAREA).filtrarPor('ID_Acuerdo', String(idAcuerdo || '').trim())
    .map(function (r) { return etiquetas.buscarPor('ID_Etiqueta', r.ID_Etiqueta); })
    .filter(Boolean)
    .map(function (e) { return { ID_Etiqueta: e.ID_Etiqueta, Nombre: String(e.Nombre), Color: colorEtiqueta_(e.Color) }; })
    .sort(function (a, b) { return a.Nombre.localeCompare(b.Nombre, 'es'); });
}

function validarNombreEtiqueta_(idPlan, nombre, idExcluido) {
  const n = String(nombre === undefined || nombre === null ? '' : nombre).trim();
  if (!n) throw new Error('El nombre de la etiqueta es obligatorio.');
  if (n.length > ETIQUETA_NOMBRE_MAX) throw new Error('El nombre de la etiqueta excede ' + ETIQUETA_NOMBRE_MAX + ' caracteres.');
  const repetida = tabla_(HOJAS.ETIQUETAS).filtrarPor('ID_Plan', idPlan).some(function (e) {
    return e.ID_Etiqueta !== idExcluido && String(e.Nombre).trim().toLowerCase() === n.toLowerCase();
  });
  if (repetida) throw new Error('Ya existe una etiqueta con ese nombre en el plan.');
  return n;
}

function etiquetaAutorizada_(idEtiqueta, sesion) {
  const e = tabla_(HOJAS.ETIQUETAS).buscarPor('ID_Etiqueta', idEtiqueta);
  if (!e) throw new Error('Plan no encontrado o sin acceso.');
  obtenerPlanAutorizado_(e.ID_Plan, sesion, true);
  return e;
}

function crearEtiqueta_(idPlan, datos) {
  const sesion = validarSesion_();
  const d = datos || {};
  return conBloqueo_(function () {
    const plan = obtenerPlanAutorizado_(idPlan, sesion, true);
    const nombre = validarNombreEtiqueta_(plan.ID_Plan, d.nombre, null);
    const color = validarColor_(d.color);
    if (tabla_(HOJAS.ETIQUETAS).filtrarPor('ID_Plan', plan.ID_Plan).length >= ETIQUETAS_MAX_POR_PLAN) {
      throw new Error('Un plan admite como máximo ' + ETIQUETAS_MAX_POR_PLAN + ' etiquetas.');
    }
    const id = generarIDUnico_(HOJAS.ETIQUETAS, 'ETQ');
    tabla_(HOJAS.ETIQUETAS).agregar({ 'ID_Etiqueta': id, 'ID_Plan': plan.ID_Plan, 'Nombre': nombre, 'Color': color });
    return { success: true, idEtiqueta: id };
  }, 10000);
}

function actualizarEtiqueta_(idEtiqueta, datos) {
  const sesion = validarSesion_();
  const d = datos || {};
  return conBloqueo_(function () {
    const e = etiquetaAutorizada_(idEtiqueta, sesion);
    const cambios = {};
    if (d.nombre !== undefined) cambios['Nombre'] = validarNombreEtiqueta_(e.ID_Plan, d.nombre, e.ID_Etiqueta);
    if (d.color !== undefined) cambios['Color'] = validarColor_(d.color);
    if (Object.keys(cambios).length) tabla_(HOJAS.ETIQUETAS).actualizar(e._fila, cambios);
    return { success: true };
  }, 10000);
}

function eliminarEtiqueta_(idEtiqueta) {
  const sesion = validarSesion_();
  return conBloqueo_(function () {
    const e = etiquetaAutorizada_(idEtiqueta, sesion);
    const usos = tabla_(HOJAS.ETIQUETAS_TAREA).filtrarPor('ID_Etiqueta', e.ID_Etiqueta).map(function (r) { return r._fila; });
    tabla_(HOJAS.ETIQUETAS_TAREA).eliminarFilas(usos);
    tabla_(HOJAS.ETIQUETAS).eliminarFilas([tabla_(HOJAS.ETIQUETAS).buscarPor('ID_Etiqueta', e.ID_Etiqueta)._fila]);
    return { success: true };
  }, 10000);
}

function asignarEtiquetas_(idAcuerdo, idsEtiqueta) {
  const sesion = validarSesion_();
  exigirRolEditorTablero_(sesion, 'aplicar etiquetas');
  if (!Array.isArray(idsEtiqueta)) throw new Error('Lista de etiquetas no válida.');
  return conBloqueo_(function () {
    const tarea = obtenerAcuerdoAutorizado_(sesion, idAcuerdo);
    const id = String(tarea.ID_Acuerdo).trim();
    const idPlan = String(tarea.ID_Plan || '').trim();
    const deseadas = [];
    idsEtiqueta.forEach(function (x) {
      const e = tabla_(HOJAS.ETIQUETAS).buscarPor('ID_Etiqueta', x);
      if (!e || String(e.ID_Plan).trim() !== idPlan) throw new Error('La etiqueta no existe o es de otro plan.');
      if (deseadas.indexOf(e.ID_Etiqueta) === -1) deseadas.push(e.ID_Etiqueta);
    });
    const t = tabla_(HOJAS.ETIQUETAS_TAREA);
    t.eliminarFilas(t.filtrarPor('ID_Acuerdo', id).map(function (r) { return r._fila; }));
    deseadas.forEach(function (idE) { tabla_(HOJAS.ETIQUETAS_TAREA).agregar({ 'ID_Acuerdo': id, 'ID_Etiqueta': idE }); });
    return { success: true };
  }, 10000);
}

// ==========================================
// DATOS ENRIQUECIDOS PARA PANEL Y TARJETAS
// ==========================================

/** Resumen para tarjetas: etiquetas, avance del checklist y número de adjuntos. */
function resumenTarjeta_(idAcuerdo) {
  const items = checklistDe_(idAcuerdo);
  return {
    Etiquetas: etiquetasDeTarea_(idAcuerdo).map(function (e) { return { ID_Etiqueta: e.ID_Etiqueta, Nombre: e.Nombre, Color: e.Color }; }),
    ChecklistHechos: items.filter(function (i) { return i.Completado; }).length,
    ChecklistTotal: items.length,
    NumAdjuntos: tabla_(HOJAS.ADJUNTOS).filtrarPor('ID_Acuerdo', String(idAcuerdo).trim()).length
  };
}

/** Datos del plan para el panel de una tarea ya autorizada. */
function datosPlannerDeTarea_(acuerdo, sesion) {
  const id = String(acuerdo.ID_Acuerdo).trim();
  const plan = tabla_(HOJAS.PLANES).buscarPor('ID_Plan', acuerdo.ID_Plan);
  const editorTablero = sesion.rol === ROLES.ADMINISTRADOR || sesion.rol === ROLES.OPERADOR;
  const archivado = !!plan && String(plan.Estatus).trim() === 'Archivado';
  return {
    asignados: asignadosDe_(id),
    etiquetasPlan: plan ? etiquetasDePlan_(plan.ID_Plan) : [],
    plan: plan ? { ID_Plan: plan.ID_Plan, Nombre: String(plan.Nombre), Color: colorEtiqueta_(plan.Color) } : null,
    columnas: plan ? columnasDelPlan_(plan.ID_Plan).map(function (c) { return { ID_Columna: c.ID_Columna, Nombre: c.Nombre }; }) : [],
    permisos: {
      editar: sesion.rol !== ROLES.LECTOR,
      gestionar: editorTablero,
      mover: editorTablero && !!plan && !archivado,
      adminPlan: !!plan && puedeAdministrarPlan_(plan, sesion)
    }
  };
}

// ==========================================
// MINUTAS: PLAN Y COLUMNA DESTINO
// ==========================================

/**
 * Valida el destino elegido para los acuerdos NUEVOS de una minuta.
 * Devuelve null si no se eligió destino (se usa el plan del proyecto).
 * Lanza error antes de cualquier escritura si el destino no es válido.
 */
function ubicacionDestinoMinuta_(idPlan, idColumna) {
  const p = String(idPlan || '').trim();
  const c = String(idColumna || '').trim();
  if (!p && !c) return null;
  let col = null;
  if (c) {
    col = tabla_(HOJAS.COLUMNAS).buscarPor('ID_Columna', c);
    if (!col) throw new Error('Columna destino no encontrada.');
    if (p && String(col.ID_Plan).trim() !== p) throw new Error('La columna destino no pertenece al plan elegido.');
  }
  const plan = tabla_(HOJAS.PLANES).buscarPor('ID_Plan', p || col.ID_Plan);
  if (!plan) throw new Error('Plan destino no encontrado.');
  exigirPlanActivo_(plan);
  if (!col) col = columnaPorDefecto_(plan.ID_Plan, 'Minuta');
  if (!col) throw new Error('El plan destino no tiene columnas.');
  return { idPlan: plan.ID_Plan, idColumna: col.ID_Columna };
}

/** Ubicación concreta (con orden al final) para un acuerdo nuevo de minuta. */
function ubicacionParaAcuerdoDeMinuta_(destino) {
  if (!destino) return undefined;
  return { idPlan: destino.idPlan, idColumna: destino.idColumna, orden: siguienteOrdenEnColumna_(destino.idColumna) };
}

// ==========================================
// MOVER UNA TAREA A OTRO PLAN
// ==========================================

/** ¿Puede la sesión crear tareas en el plan? (misma regla que crearTareaEnColumna_) */
function puedeCrearTareasEnPlan_(plan, sesion) {
  const rol = rolEnPlan_(plan, sesion);
  return rol === 'Administrador' || rol === ROLES_PLAN.PROPIETARIO || rol === ROLES_PLAN.MIEMBRO;
}

/** Tarea visible que la sesión puede mover entre planes (Administrador u Operador; cerrada solo Administrador). */
function tareaMovibleEntrePlanes_(sesion, idAcuerdo) {
  exigirRolEditorTablero_(sesion, 'mover tareas entre planes');
  const tarea = obtenerAcuerdoAutorizado_(sesion, idAcuerdo);
  if (sesion.rol !== ROLES.ADMINISTRADOR && ESTATUS_CERRADOS.indexOf(String(tarea.Estatus).trim()) !== -1) {
    throw new Error('La tarea está cerrada; sólo un Administrador puede moverla de plan.');
  }
  // Igual que moverTarea_: en un plan archivado no se mueven tareas (hay que reactivarlo).
  exigirPlanActivo_(tabla_(HOJAS.PLANES).buscarPor('ID_Plan', String(tarea.ID_Plan || '').trim()));
  return tarea;
}

/** Planes activos (distintos del actual) a los que la sesión puede mover la tarea, con sus columnas. */
function listarPlanesDestino_(idAcuerdo) {
  const sesion = validarSesion_();
  const tarea = tareaMovibleEntrePlanes_(sesion, idAcuerdo);
  const actual = String(tarea.ID_Plan || '').trim();
  return tabla_(HOJAS.PLANES).filas()
    .filter(function (p) {
      return String(p.ID_Plan).trim() !== actual && String(p.Estatus).trim() !== 'Archivado' && puedeCrearTareasEnPlan_(p, sesion);
    })
    .map(function (p) {
      return {
        ID_Plan: p.ID_Plan, Nombre: String(p.Nombre), Color: p.Color, NombreProyecto: nombreProyectoDePlan_(p),
        columnas: columnasDelPlan_(p.ID_Plan).map(function (c) { return { ID_Columna: c.ID_Columna, Nombre: String(c.Nombre) }; })
      };
    })
    .sort(function (a, b) { return String(a.Nombre).localeCompare(String(b.Nombre), 'es'); });
}

/**
 * Mueve la tarea a una columna de otro plan. Quita las etiquetas del plan anterior,
 * toma el proyecto del plan destino si es un plan de proyecto y deja registro.
 */
function moverTareaAPlan_(idAcuerdo, idPlanDestino, idColumnaDestino, versionEsperada) {
  const sesion = validarSesion_();
  return conBloqueo_(function () {
    const tarea = tareaMovibleEntrePlanes_(sesion, idAcuerdo);
    const id = String(tarea.ID_Acuerdo).trim();
    const planDestino = tabla_(HOJAS.PLANES).buscarPor('ID_Plan', String(idPlanDestino || '').trim());
    if (!planDestino || !puedeVerPlan_(planDestino, sesion)) throw new Error('Plan no encontrado o sin acceso.');
    if (String(planDestino.ID_Plan).trim() === String(tarea.ID_Plan || '').trim()) throw new Error('La tarea ya está en ese plan.');
    if (!puedeCrearTareasEnPlan_(planDestino, sesion)) throw new Error('Sólo los miembros del plan destino pueden mover tareas a él.');
    exigirPlanActivo_(planDestino);
    const col = tabla_(HOJAS.COLUMNAS).buscarPor('ID_Columna', String(idColumnaDestino || '').trim());
    if (!col || String(col.ID_Plan).trim() !== String(planDestino.ID_Plan).trim()) {
      throw new Error('La columna destino no pertenece al plan elegido.');
    }
    const fila = tabla_(HOJAS.ACUERDOS).buscarPor('ID_Acuerdo', id);
    compararVersion_(fila, versionEsperada);

    const planOrigen = tabla_(HOJAS.PLANES).buscarPor('ID_Plan', String(tarea.ID_Plan || '').trim());
    const cambios = {
      'ID_Plan': planDestino.ID_Plan,
      'ID_Columna': col.ID_Columna,
      'Orden_Columna': siguienteOrdenEnColumna_(col.ID_Columna),
      'Fecha_Modificación': formatDate_(new Date())
    };
    if (String(planDestino.Origen).trim() === 'Proyecto' && String(planDestino.ID_Proyecto || '').trim()) {
      cambios['ID_Proyecto'] = planDestino.ID_Proyecto;
    }
    tabla_(HOJAS.ACUERDOS).actualizar(fila._fila, cambios);
    // Las etiquetas pertenecen al plan anterior.
    const usos = tabla_(HOJAS.ETIQUETAS_TAREA).filtrarPor('ID_Acuerdo', id).map(function (r) { return r._fila; });
    if (usos.length) tabla_(HOJAS.ETIQUETAS_TAREA).eliminarFilas(usos);
    registrarComentario_(getSpreadsheet_(), id, sesion.email,
      'Movida del plan "' + (planOrigen ? planOrigen.Nombre : 'sin plan') + '" al plan "' + planDestino.Nombre + '" (columna "' + col.Nombre + '").',
      TIPOS_COMENTARIO.MOVIMIENTO);
    const guardada = tabla_(HOJAS.ACUERDOS).buscarPor('ID_Acuerdo', id);
    return { success: true, version: String(guardada.Fecha_Modificación || ''), message: 'Tarea movida al plan "' + planDestino.Nombre + '".' };
  }, 10000);
}
