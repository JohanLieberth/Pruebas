// ==========================================
// BUSCADOR GENERAL (barra superior)
// Reutiliza las reglas de visibilidad existentes: esAcuerdoVisible_,
// puedeVerPlan_ y listarProyectos_. Nunca devuelve algo que el usuario
// no vería en las demás vistas.
// ==========================================

const BUSQUEDA_MAX_POR_GRUPO = 6;
const BUSQUEDA_MIN_CARACTERES = 2;
const BUSQUEDA_MAX_CARACTERES = 100;

/** Texto sin acentos y en minúsculas para comparar (coincidencia literal por subcadena). */
function normalizarBusqueda_(valor) {
  return String(valor === undefined || valor === null ? '' : valor)
    .normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
}

function buscarGlobal_(texto) {
  const sesion = validarSesion_();
  const vacio = { planes: [], proyectos: [], acuerdos: [], hayMasAcuerdos: false };
  const q = normalizarBusqueda_(String(texto || '').slice(0, BUSQUEDA_MAX_CARACTERES));
  if (q.length < BUSQUEDA_MIN_CARACTERES) return vacio;
  const coincide = function () {
    for (let i = 0; i < arguments.length; i++) {
      if (normalizarBusqueda_(arguments[i]).indexOf(q) !== -1) return true;
    }
    return false;
  };

  // Planes visibles
  const grupos = tareasVisiblesPorPlan_(sesion);
  const todosPlanes = tabla_(HOJAS.PLANES).filas();
  const planesPorId = {};
  todosPlanes.forEach(function (p) { planesPorId[String(p.ID_Plan).trim()] = p; });
  const planesVisibles = todosPlanes.filter(function (p) { return puedeVerPlan_(p, sesion, grupos); });
  const planes = planesVisibles
    .map(function (p) { return { plan: p, nombreProyecto: nombreProyectoDePlan_(p) }; })
    .filter(function (x) { return coincide(x.plan.Nombre, x.nombreProyecto); })
    .slice(0, BUSQUEDA_MAX_POR_GRUPO)
    .map(function (x) {
      return { ID_Plan: x.plan.ID_Plan, Nombre: String(x.plan.Nombre), Color: x.plan.Color, NombreProyecto: x.nombreProyecto, Estatus: x.plan.Estatus };
    });

  // Proyectos (mismas reglas que la vista Proyectos; el Operador no recibe ninguno)
  const proyectos = listarProyectos_()
    .filter(function (p) { return coincide(p.ID_Proyecto, p.Nombre_Proyecto); })
    .slice(0, BUSQUEDA_MAX_POR_GRUPO)
    .map(function (p) { return { ID_Proyecto: p.ID_Proyecto, Nombre_Proyecto: String(p.Nombre_Proyecto || ''), ID_Plan: p.ID_Plan || '' }; });

  // Acuerdos / tareas visibles: primero coincidencias exactas de ID o folio, luego las más recientes.
  const exactos = [];
  const otros = [];
  tabla_(HOJAS.ACUERDOS).filas().forEach(function (a) {
    if (!String(a.ID_Acuerdo || '').trim() || !esAcuerdoVisible_(a, sesion)) return;
    const titulo = String(a.Título || '').trim() || derivarTitulo_(a.Descripción_Acuerdo);
    if (!coincide(a.ID_Acuerdo, a.Folio_Minuta, titulo, a.Descripción_Acuerdo)) return;
    const exacto = normalizarBusqueda_(a.ID_Acuerdo) === q || normalizarBusqueda_(a.Folio_Minuta) === q;
    (exacto ? exactos : otros).push({ a: a, titulo: titulo });
  });
  const ordenados = exactos.concat(otros.reverse());
  const acuerdos = ordenados.slice(0, BUSQUEDA_MAX_POR_GRUPO).map(function (x) {
    const plan = planesPorId[String(x.a.ID_Plan || '').trim()];
    return {
      ID_Acuerdo: x.a.ID_Acuerdo, Título: x.titulo, Folio_Minuta: String(x.a.Folio_Minuta || ''),
      Estatus: String(x.a.Estatus || ''),
      NombrePlan: plan ? String(plan.Nombre) : '', ColorPlan: plan ? plan.Color : ''
    };
  });

  return { planes: planes, proyectos: proyectos, acuerdos: acuerdos, hayMasAcuerdos: ordenados.length > BUSQUEDA_MAX_POR_GRUPO };
}
