/**
 * Pruebas de la interfaz del Planner (JavaScriptPlanner.html) sobre el
 * Index.html completo, en un DOM simulado (jsdom).
 */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

const RAIZ = path.join(__dirname, '..');
const XSS = '<img src=x onerror="window.__pwned=1">';

/** Expande Index.html como lo haría HtmlService (include y año), sin cargar recursos externos. */
function htmlApp() {
  let html = fs.readFileSync(path.join(RAIZ, 'Index.html'), 'utf8');
  html = html.replace(/<\?!=\s*include\('([^']+)'\);?\s*\?>/g, (_, f) => f === 'Styles' ? '' : fs.readFileSync(path.join(RAIZ, f + '.html'), 'utf8'));
  return html.replace(/<\?!=[^?]*\?>/g, '2026');
}

/**
 * Carga la app con un usuario. `respuestas` simula el backend:
 * { accion: valor | (args) => valor | Error }.
 */
function cargarApp(usuario, respuestas) {
  const llamadas = [];
  const dom = new JSDOM(htmlApp(), {
    runScripts: 'dangerously',
    beforeParse(w) {
      const runner = (exito, fallo) => new Proxy({}, {
        get(_, prop) {
          if (prop === 'withSuccessHandler') return fn => runner(fn, fallo);
          if (prop === 'withFailureHandler') return fn => runner(exito, fn);
          if (prop === 'withUserObject') return () => runner(exito, fallo);
          return (accion, args) => {
            llamadas.push({ accion, args });
            const r = (respuestas || {})[accion];
            const valor = typeof r === 'function' ? r(args) : r;
            if (valor instanceof Error) { if (fallo) fallo(valor); return; }
            if (exito) exito(valor === undefined ? { success: true } : valor);
          };
        }
      });
      w.google = { script: { run: runner() } };
      w.bootstrap = { Modal: function () { this.show = () => {}; this.hide = () => {}; }, Toast: function () { this.show = () => {}; }, Tab: function () { this.show = () => {}; }, Collapse: function () { this.hide = () => {}; } };
      w.bootstrap.Modal.getInstance = () => ({ hide() {} });
      w.confirm = () => true;
    }
  });
  const w = dom.window;
  w.__llamadas = llamadas;
  if (usuario) {
    w.eval(`CURRENT_USER = ${JSON.stringify(usuario)}; aplicarPermisosRolUI();`);
  }
  return w;
}

const ADMIN = { rol: 'Administrador', email: 'admin@ejemplo.com', nombre: 'Admin', subdireccion: 'Dirección de Administración' };
const OPERADOR = { rol: 'Operador', email: 'op.a@ejemplo.com', nombre: 'Operador A', subdireccion: 'Subdirección de Recursos Humanos' };
const JEFATURA = { rol: 'Jefatura', email: 'jef@ejemplo.com', nombre: 'Jefa', subdireccion: 'Subdirección de Recursos Humanos', jefaturaDepartamento: 'Jefa de Prestaciones' };
const LECTOR = { rol: 'Lector', email: 'lector@ejemplo.com', nombre: 'Lector', subdireccion: 'X' };

function sinInyeccion(w) {
  assert.equal(w.document.querySelectorAll('img[src="x"]').length, 0, 'se creó un elemento inyectado');
  assert.equal(w.__pwned, undefined, 'se ejecutó código inyectado');
}

// ---------------------------------------------------------------
// Tarea 4: navegación y vista Planes
// ---------------------------------------------------------------
test('vistaInicioPorRol', () => {
  const w = cargarApp(null, {});
  assert.equal(w.vistaInicioPorRol('Operador'), 'mis-tareas');
  assert.equal(w.vistaInicioPorRol('Jefatura'), 'mis-tareas');
  assert.equal(w.vistaInicioPorRol('Administrador'), 'planes');
  assert.equal(w.vistaInicioPorRol('Lector'), 'planes');
});

test('la navegación nueva: Mis tareas, Planes, Minutas, Gráficos; Usuarios/Catálogos sólo Administrador', () => {
  const w = cargarApp(OPERADOR, {});
  const doc = w.document;
  for (const id of ['nav-mis-tareas', 'nav-planes', 'nav-dashboard']) assert.ok(doc.getElementById(id), id);
  assert.match(doc.getElementById('nav-dashboard').textContent, /Gráficos/);
  assert.equal(doc.getElementById('nav-proyectos'), null, 'Proyectos ya no está en la barra');
  assert.equal(doc.getElementById('nav-acuerdos'), null, 'Acuerdos ya no está en la barra');
  assert.ok(doc.getElementById('nav-item-usuarios').classList.contains('d-none'));
  assert.ok(doc.getElementById('nav-item-minutas').classList.contains('d-none'));
  const wa = cargarApp(ADMIN, {});
  assert.ok(!wa.document.getElementById('nav-item-usuarios').classList.contains('d-none'));
});

test('renderizarPlanes escapa nombres y calcula porcentaje y vencidas', () => {
  const w = cargarApp(OPERADOR, {});
  w.renderizarPlanes([
    { ID_Plan: 'PLN-1', Nombre: XSS, Descripción: XSS, Color: '#198754', rol: 'Propietario', totalTareas: 4, cumplidas: 1, vencidas: 2, Estatus: 'Activo' },
    { ID_Plan: 'PLN-2', Nombre: 'Vacío', Color: '#2b4c7e', rol: 'Miembro', totalTareas: 0, cumplidas: 0, vencidas: 0, Estatus: 'Activo' }
  ]);
  const cont = w.document.getElementById('contenedor-planes');
  sinInyeccion(w);
  const tarjetas = cont.querySelectorAll('.tarjeta-plan');
  assert.equal(tarjetas.length, 2);
  assert.ok(tarjetas[0].textContent.includes(XSS));
  assert.match(tarjetas[0].textContent, /25%/);
  assert.match(tarjetas[0].textContent, /2 vencidas/);
  assert.match(tarjetas[1].textContent, /0%/);
  assert.ok(tarjetas[0].querySelector('.btn-editar-plan'), 'el propietario puede editar');
  assert.equal(tarjetas[1].querySelector('.btn-editar-plan'), null, 'un miembro no edita');
});

test('abrir un plan navega al tablero; Lector no ve "Nuevo plan"', () => {
  const w = cargarApp(LECTOR, { obtenerPlan: { plan: { ID_Plan: 'PLN-1', Nombre: 'P', Color: '#2b4c7e' }, columnas: [], tareas: [], rol: null, puedeAdministrar: false } });
  w.renderizarPlanes([{ ID_Plan: 'PLN-1', Nombre: 'P', Color: '#2b4c7e', rol: null, totalTareas: 0, cumplidas: 0, vencidas: 0, Estatus: 'Activo' }]);
  assert.ok(w.document.getElementById('btn-nuevo-plan').classList.contains('d-none'));
  w.document.querySelector('.tarjeta-plan .btn-abrir-plan').click();
  assert.ok(!w.document.getElementById('view-plan').classList.contains('d-none'));
  assert.ok(w.__llamadas.some(l => l.accion === 'obtenerPlan' && l.args[0] === 'PLN-1'));
});

test('guardar plan nuevo llama a crearPlan con nombre, descripción y color', () => {
  const w = cargarApp(OPERADOR, { crearPlan: { success: true, idPlan: 'PLN-9' }, listarPlanes: [] });
  w.abrirModalPlan();
  w.document.getElementById('plan-nombre').value = 'Trabajo diario';
  w.document.getElementById('plan-descripcion').value = 'RH';
  w.document.querySelector('input[name="plan-color"][value="#6f42c1"]').checked = true;
  w.guardarPlanModal();
  const ll = w.__llamadas.find(l => l.accion === 'crearPlan');
  assert.deepEqual(JSON.parse(JSON.stringify(ll.args[0])), { nombre: 'Trabajo diario', descripcion: 'RH', color: '#6f42c1' });
});

test('Index incluye SortableJS con SRI y las vistas nuevas', () => {
  const index = fs.readFileSync(path.join(RAIZ, 'Index.html'), 'utf8');
  assert.match(index, /sortablejs@1\.15\.6\/Sortable\.min\.js" integrity="sha384-HZZ\/fukV\+9G8gwTNjN7zQDG0Sp7MsZy5DDN6VfY3Be7V9dvQpEpR2jF2HlyFUUjU" crossorigin="anonymous"/);
  for (const v of ['Planes', 'JavaScriptPlanner']) assert.match(index, new RegExp(`include\\('${v}'\\)`));
});

// ---------------------------------------------------------------
// Tarea 5: tablero
// ---------------------------------------------------------------
const HOY = (() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; })();
function datosPlan(extra) {
  return Object.assign({
    plan: { ID_Plan: 'PLN-1', Nombre: 'Obra', Descripción: 'd', Color: '#198754', Origen: 'Libre' },
    rol: 'Propietario', puedeAdministrar: true,
    columnas: [{ ID_Columna: 'COL-A', Nombre: 'Por hacer', Orden: 1000 }, { ID_Columna: 'COL-B', Nombre: XSS, Orden: 2000 }],
    tareas: [
      { ID_Acuerdo: 'T2', Título: 'Segunda', ID_Columna: 'COL-A', Orden_Columna: 2000, Estatus: 'Pendiente', Avance: 10, Fecha_Límite: '2099-01-01', Asignados: ['op.a@ejemplo.com'], Version: 'v2' },
      { ID_Acuerdo: 'T1', Título: XSS, ID_Columna: 'COL-A', Orden_Columna: 1000, Estatus: 'En Proceso', Avance: 50, Fecha_Límite: '2000-01-01', Asignados: [XSS, 'b@x.com', 'c@x.com', 'd@x.com'], Version: 'v1' },
      { ID_Acuerdo: 'T3', Título: 'Cerrada', ID_Columna: 'COL-B', Orden_Columna: 1000, Estatus: 'Cumplido', Avance: 100, Fecha_Límite: '2000-01-01', Asignados: [], Version: 'v3' }
    ]
  }, extra || {});
}

test('tablero ordena por Orden_Columna y escapa títulos, columnas y correos', () => {
  const w = cargarApp(OPERADOR, {});
  w.renderizarTablero(datosPlan());
  sinInyeccion(w);
  const cols = w.document.querySelectorAll('#contenedor-tablero .columna-tablero');
  assert.equal(cols.length, 2);
  assert.ok(cols[1].textContent.includes(XSS));
  const ids = Array.from(cols[0].querySelectorAll('.tarjeta-tarea'), t => t.dataset.id);
  assert.deepEqual(ids, ['T1', 'T2']);
  assert.ok(cols[0].querySelector('.tarjeta-tarea').textContent.includes(XSS));
  assert.match(cols[0].querySelector('.tarjeta-tarea').textContent, /\+1/, 'máximo 3 iniciales y "+n"');
});

test('iniciales', () => {
  const w = cargarApp(OPERADOR, {});
  w.eval(`PERSONAS_CACHE = [{ correo: 'ana.hidalgo@merida.gob.mx', nombre: 'Ana Carolina Hidalgo Ortiz', subdireccion: 'X' }];`);
  assert.equal(w.iniciales('ana.hidalgo@merida.gob.mx'), 'AC');
  assert.equal(w.iniciales('juan.perez@x.com'), 'JP');
  assert.equal(w.iniciales('admin@x.com'), 'AD');
  assert.equal(w.iniciales(''), '?');
});

test('tarjeta vencida marcada sólo si está abierta', () => {
  const w = cargarApp(OPERADOR, {});
  w.renderizarTablero(datosPlan());
  const t = id => w.document.querySelector(`.tarjeta-tarea[data-id="${id}"]`);
  assert.ok(t('T1').classList.contains('vencida'));
  assert.ok(!t('T2').classList.contains('vencida'));
  assert.ok(!t('T3').classList.contains('vencida'));
});

test('sin Sortable no truena y no marca columnas como arrastrables', () => {
  const w = cargarApp(ADMIN, {});
  assert.equal(typeof w.Sortable, 'undefined');
  w.renderizarTablero(datosPlan());
  assert.equal(w.document.querySelectorAll('.encabezado-columna.arrastrable').length, 0);
  assert.equal(w.document.querySelectorAll('.columna-tablero').length, 2);
});

function conSortableFalso(w) {
  const instancias = [];
  w.Sortable = function (el, opciones) { instancias.push({ el, opciones }); };
  return instancias;
}

test('soltar una tarjeta envía la columna y los vecinos correctos', () => {
  const w = cargarApp(OPERADOR, { moverTarea: { success: true, orden: 1500, version: 'v9' } });
  const inst = conSortableFalso(w);
  w.eval(`PLAN_ACTUAL = null;`);
  w.PLAN_ACTUAL_TEST = datosPlan();
  w.eval('PLAN_ACTUAL = window.PLAN_ACTUAL_TEST; renderizarTablero(PLAN_ACTUAL);');
  const listas = inst.filter(i => i.el.classList.contains('lista-tarjetas'));
  assert.equal(listas.length, 2);
  const listaB = w.document.querySelector('.lista-tarjetas[data-id-columna="COL-B"]');
  const listaA = w.document.querySelector('.lista-tarjetas[data-id-columna="COL-A"]');
  const t2 = w.document.querySelector('.tarjeta-tarea[data-id="T2"]');
  listaB.insertBefore(t2, listaB.firstChild);   // T2 queda antes de T3 en COL-B
  listas[0].opciones.onEnd({ item: t2, from: listaA, to: listaB, oldIndex: 1, newIndex: 0 });
  const ll = w.__llamadas.find(l => l.accion === 'moverTarea');
  assert.equal(ll.args[0], 'T2');
  assert.deepEqual(JSON.parse(JSON.stringify(ll.args[1])), { idColumna: 'COL-B', idAnterior: '', idSiguiente: 'T3', versionEsperada: 'v2' });
});

test('si moverTarea falla se muestra el error y se recarga el plan', () => {
  const w = cargarApp(OPERADOR, { moverTarea: new Error('Otra persona modificó este acuerdo'), obtenerPlan: datosPlan() });
  const inst = conSortableFalso(w);
  w.PLAN_ACTUAL_TEST = datosPlan();
  w.eval('PLAN_ACTUAL = window.PLAN_ACTUAL_TEST; renderizarTablero(PLAN_ACTUAL);');
  const listaA = w.document.querySelector('.lista-tarjetas[data-id-columna="COL-A"]');
  const t1 = w.document.querySelector('.tarjeta-tarea[data-id="T1"]');
  listaA.appendChild(t1);
  inst[0].opciones.onEnd({ item: t1, from: listaA, to: listaA, oldIndex: 0, newIndex: 1 });
  assert.match(w.document.getElementById('toast-message').innerText || w.document.getElementById('toast-message').textContent, /Otra persona/);
  assert.ok(w.__llamadas.some(l => l.accion === 'obtenerPlan' && l.args[0] === 'PLN-1'));
});

test('Jefatura no ve agregar, asignar ni administración de columnas; Operador sí agrega y asigna', () => {
  const wj = cargarApp(JEFATURA, {});
  conSortableFalso(wj);
  wj.renderizarTablero(datosPlan({ puedeAdministrar: false, rol: 'Miembro' }));
  assert.equal(wj.document.querySelectorAll('.btn-agregar-tarea, .btn-asignar, .menu-columna').length, 0);
  const wo = cargarApp(OPERADOR, {});
  wo.renderizarTablero(datosPlan({ puedeAdministrar: false, rol: 'Miembro' }));
  assert.equal(wo.document.querySelectorAll('.btn-agregar-tarea').length, 2);
  assert.ok(wo.document.querySelectorAll('.btn-asignar').length >= 1);
  assert.equal(wo.document.querySelectorAll('.menu-columna').length, 0, 'sin administrar no hay menú de columna');
});

test('agregar tarea en columna llama a crearTareaEnColumna y recarga', () => {
  const w = cargarApp(OPERADOR, { crearTareaEnColumna: { success: true, idAcuerdo: 'T9' }, obtenerPlan: datosPlan() });
  w.PLAN_ACTUAL_TEST = datosPlan();
  w.eval('PLAN_ACTUAL = window.PLAN_ACTUAL_TEST; renderizarTablero(PLAN_ACTUAL);');
  w.mostrarFormAgregar('COL-A');
  const form = w.document.querySelector('.form-agregar[data-id-columna="COL-A"]');
  form.querySelector('input').value = 'Nueva tarea';
  w.enviarNuevaTarea('COL-A');
  const ll = w.__llamadas.find(l => l.accion === 'crearTareaEnColumna');
  assert.equal(ll.args[0], 'COL-A');
  assert.equal(ll.args[1].titulo, 'Nueva tarea');
  assert.ok(w.__llamadas.some(l => l.accion === 'obtenerPlan'));
});

test('asignar personas desde el tablero', () => {
  const personas = [{ correo: 'op.a@ejemplo.com', nombre: 'Operador A', subdireccion: 'RH' }, { correo: 'b@x.com', nombre: XSS, subdireccion: 'SI' }];
  const w = cargarApp(OPERADOR, { listarPersonasAsignables: personas, actualizarAsignados: { success: true }, obtenerPlan: datosPlan() });
  w.PLAN_ACTUAL_TEST = datosPlan();
  w.eval('PLAN_ACTUAL = window.PLAN_ACTUAL_TEST; renderizarTablero(PLAN_ACTUAL);');
  w.abrirModalAsignar('T2');
  sinInyeccion(w);
  const casillas = w.document.querySelectorAll('#lista-asignables input[type=checkbox]');
  assert.equal(casillas.length, 2);
  assert.ok(casillas[0].checked, 'op.a ya estaba asignada');
  casillas[1].checked = true;
  w.guardarAsignados();
  const ll = w.__llamadas.find(l => l.accion === 'actualizarAsignados');
  assert.deepEqual(Array.from(ll.args[1]), ['op.a@ejemplo.com', 'b@x.com']);
});

test('volver desde el detalle regresa al tablero de origen', () => {
  const w = cargarApp(OPERADOR, { obtenerPlan: datosPlan(), obtenerAcuerdo: null, listarAcuerdos: [] });
  w.navegarA('plan', 'PLN-1');
  w.navegarA('detalle-acuerdo', 'T1');
  w.volverDesdeDetalle();
  assert.ok(!w.document.getElementById('view-plan').classList.contains('d-none'));
  assert.equal(w.__llamadas.filter(l => l.accion === 'obtenerPlan').length, 2);
});

// ---------------------------------------------------------------
// Tarea 6: Mis tareas
// ---------------------------------------------------------------
test('agruparMisTareas: vencidas, hoy, esta semana (hasta 7 días), después y sin fecha', () => {
  const w = cargarApp(OPERADOR, {});
  const t = (id, f) => ({ ID_Acuerdo: id, Fecha_Límite: f });
  const g = w.agruparMisTareas([t('d8', '2026-12-18'), t('sf', ''), t('d7', '2026-12-17'), t('ayer', '2026-12-09'), t('hoy', '2026-12-10'), t('d1', '2026-12-11'), t('viejo', '2026-01-01')], '2026-12-10');
  const ids = k => Array.from(g[k], x => x.ID_Acuerdo);
  assert.deepEqual(ids('Vencidas'), ['viejo', 'ayer']);
  assert.deepEqual(ids('Hoy'), ['hoy']);
  assert.deepEqual(ids('Esta semana'), ['d1', 'd7']);
  assert.deepEqual(ids('Después'), ['d8']);
  assert.deepEqual(ids('Sin fecha'), ['sf']);
});

test('renderizarMisTareas escapa, muestra el plan y omite secciones vacías', () => {
  const w = cargarApp(JEFATURA, {});
  w.renderizarMisTareas({
    asignadas: [{ ID_Acuerdo: 'A1', Título: XSS, NombrePlan: XSS, ColorPlan: 'red;x', Fecha_Límite: '2000-01-01', Avance: 30, Estatus: 'Pendiente' }],
    deMiArea: [{ ID_Acuerdo: 'A2', Título: 'Del área', NombrePlan: 'Plan B', ColorPlan: '#198754', Fecha_Límite: '', Avance: 0, Estatus: 'Pendiente' }]
  });
  sinInyeccion(w);
  const cont = w.document.getElementById('contenedor-mis-tareas');
  const titulos = Array.from(cont.querySelectorAll('.grupo-mis-tareas h6'), h => h.textContent.trim().replace(/\s+/g, ' '));
  assert.deepEqual(titulos, ['Vencidas 1', 'De mi área 1']);
  assert.ok(cont.textContent.includes(XSS));
  let destino = null;
  w.navegarA = (v, p) => { destino = [v, p]; };
  cont.querySelector('[data-id="A1"]').click();
  assert.deepEqual(destino, ['detalle-acuerdo', 'A1']);
});

test('Mis tareas vacía muestra un mensaje', () => {
  const w = cargarApp(OPERADOR, {});
  w.renderizarMisTareas({ asignadas: [], deMiArea: [] });
  assert.match(w.document.getElementById('contenedor-mis-tareas').textContent, /No tiene tareas abiertas/);
});

// ---------------------------------------------------------------
// Revisión final de la Fase 2
// ---------------------------------------------------------------
test('si el servidor renumeró la columna, el tablero se recarga', () => {
  const w = cargarApp(OPERADOR, { moverTarea: { success: true, orden: 1500, version: 'v9', renumerado: true }, obtenerPlan: datosPlan() });
  const inst = conSortableFalso(w);
  w.PLAN_ACTUAL_TEST = datosPlan();
  w.eval('PLAN_ACTUAL = window.PLAN_ACTUAL_TEST; renderizarTablero(PLAN_ACTUAL);');
  const antes = w.__llamadas.filter(l => l.accion === 'obtenerPlan').length;
  const listaA = w.document.querySelector('.lista-tarjetas[data-id-columna="COL-A"]');
  const t1 = w.document.querySelector('.tarjeta-tarea[data-id="T1"]');
  listaA.appendChild(t1);
  inst[0].opciones.onEnd({ item: t1, from: listaA, to: listaA, oldIndex: 0, newIndex: 1 });
  assert.equal(w.__llamadas.filter(l => l.accion === 'obtenerPlan').length, antes + 1);
});

test('volver a dibujar el tablero no acumula instancias de arrastre', () => {
  const w = cargarApp(ADMIN, {});
  const creadas = [];
  w.Sortable = function (el, op) { this.el = el; this.destroy = () => { creadas.splice(creadas.indexOf(this), 1); el.__sortable = null; }; el.__sortable = this; creadas.push(this); };
  w.Sortable.get = el => el.__sortable || null;
  w.renderizarTablero(datosPlan());
  w.renderizarTablero(datosPlan());
  w.renderizarTablero(datosPlan());
  const cont = w.document.getElementById('contenedor-tablero');
  assert.equal(creadas.filter(s => s.el === cont).length, 1);
});

test('las tarjetas se abren con el teclado y el buscador tiene etiqueta', () => {
  const w = cargarApp(OPERADOR, {});
  w.renderizarTablero(datosPlan());
  const t = w.document.querySelector('.tarjeta-tarea[data-id="T2"]');
  assert.equal(t.getAttribute('tabindex'), '0');
  assert.equal(t.getAttribute('role'), 'button');
  let destino = null;
  w.navegarA = (v, p) => { destino = [v, p]; };
  t.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  assert.deepEqual(destino, ['detalle-acuerdo', 'T2']);
  assert.ok(w.document.getElementById('asignar-filtro').getAttribute('aria-label'));
});

// ---------------------------------------------------------------
// Fase 3: panel de tarea
// ---------------------------------------------------------------
function respuestaDetalle(permisos, extra) {
  return Object.assign({
    acuerdo: { ID_Acuerdo: 'T1', Título: 'Tarea', Descripción_Acuerdo: 'Desc', Estatus: 'Pendiente', Prioridad: 'Media', Avance: 0, Fecha_Límite: '2099-01-01', Version: 'v1', ID_Plan: 'PLN-1', ID_Columna: 'COL-A', Subdirección_Asignada: 'RH', Responsables: 'op.a@ejemplo.com', Origen: 'Individual', Creado_Por: 'admin@ejemplo.com', Tipo: 'Acuerdo' },
    comentarios: [], notificaciones: [], transicionesPermitidas: ['En Proceso'],
    checklist: [
      { ID_Item: 'C1', Texto: XSS, Completado: false, Orden: 1000 },
      { ID_Item: 'C2', Texto: 'Segundo', Completado: true, Orden: 2000, Completado_Por: 'jef@ejemplo.com' }
    ],
    etiquetas: [{ ID_Etiqueta: 'E1', Nombre: XSS, Color: '#d63384' }],
    etiquetasPlan: [{ ID_Etiqueta: 'E1', Nombre: XSS, Color: '#d63384' }, { ID_Etiqueta: 'E2', Nombre: 'Legal', Color: '#0d6efd' }],
    adjuntos: [{ ID_Adjunto: 'A1', Nombre: XSS + '.pdf', Tamaño: 2048, Subido_Por: 'op.a@ejemplo.com', Fecha: '2026-12-10 10:00:00' }],
    asignados: ['op.a@ejemplo.com'],
    plan: { ID_Plan: 'PLN-1', Nombre: XSS, Color: '#198754' },
    columnas: [{ ID_Columna: 'COL-A', Nombre: 'Por hacer' }, { ID_Columna: 'COL-B', Nombre: 'Hecho' }],
    permisos: permisos
  }, extra || {});
}
const TODO = { editar: true, gestionar: true, mover: true, adminPlan: true };
const SOLO_EDITAR = { editar: true, gestionar: false, mover: false, adminPlan: false };
const LECTURA = { editar: false, gestionar: false, mover: false, adminPlan: false };

test('el panel escapa todo y muestra controles según permisos', () => {
  const w = cargarApp(OPERADOR, {});
  w.renderizarPanelPlanner(respuestaDetalle(TODO));
  sinInyeccion(w);
  const p = w.document.getElementById('det-planner');
  assert.ok(p.textContent.includes(XSS));
  assert.ok(p.querySelector('#det-columna-select'));
  assert.equal(p.querySelectorAll('.btn-checklist-eliminar').length, 2);
  assert.ok(p.querySelector('#det-checklist-nuevo'));
  assert.ok(p.querySelector('.btn-asignar-panel'));
  assert.equal(p.querySelectorAll('.casilla-etiqueta').length, 2);
  assert.ok(p.querySelector('#det-adjunto-input'));
  assert.ok(p.querySelector('.btn-adjunto-eliminar'), 'el autor puede borrar su adjunto');

  const wj = cargarApp(JEFATURA, {});
  wj.renderizarPanelPlanner(respuestaDetalle(SOLO_EDITAR));
  const pj = wj.document.getElementById('det-planner');
  assert.equal(pj.querySelector('#det-columna-select'), null);
  assert.equal(pj.querySelectorAll('.btn-checklist-eliminar, .btn-checklist-subir, .casilla-etiqueta, .btn-asignar-panel').length, 0);
  assert.equal(pj.querySelector('#det-checklist-nuevo'), null);
  assert.ok(!pj.querySelector('.casilla-checklist').disabled, 'la Jefatura sí marca');
  assert.ok(pj.querySelector('#det-adjunto-input'), 'la Jefatura sí sube');
  assert.equal(pj.querySelector('.btn-adjunto-eliminar'), null, 'no es autora ni Administradora');

  const wl = cargarApp(LECTOR, {});
  wl.renderizarPanelPlanner(respuestaDetalle(LECTURA));
  const pl = wl.document.getElementById('det-planner');
  assert.ok(pl.querySelector('.casilla-checklist').disabled);
  assert.equal(pl.querySelector('#det-adjunto-input'), null);
  assert.ok(pl.querySelector('.btn-adjunto-descargar'), 'el Lector sí descarga');
});

test('marcar, reordenar, agregar y mover desde el panel llaman al servidor', async () => {
  const esperar = () => new Promise(r => setTimeout(r, 0));
  const w = cargarApp(OPERADOR, { obtenerAcuerdo: respuestaDetalle(TODO) });
  w.eval('ACUERDO_ACTUAL_DETALLE_ID = "T1";');
  w.renderizarPanelPlanner(respuestaDetalle(TODO));
  const doc = w.document;
  const casilla = doc.querySelector('.casilla-checklist[data-id="C1"]');
  casilla.checked = true;
  casilla.dispatchEvent(new w.Event('change', { bubbles: true }));
  assert.deepEqual(Array.from(w.__llamadas.find(l => l.accion === 'marcarItemChecklist').args), ['C1', true]);

  await esperar();
  doc.querySelector('.btn-checklist-subir[data-id="C2"]').click();
  assert.deepEqual(Array.from(w.__llamadas.find(l => l.accion === 'reordenarChecklist').args[1]), ['C2', 'C1']);

  await esperar();
  doc.getElementById('det-checklist-nuevo').value = 'Nuevo paso';
  w.agregarItemChecklistUI();
  assert.deepEqual(Array.from(w.__llamadas.find(l => l.accion === 'agregarItemChecklist').args), ['T1', 'Nuevo paso']);

  await esperar();
  w.document.getElementById('det-columna-select').value = 'COL-B';
  w.document.querySelector('.btn-mover-columna').click();
  const mv = w.__llamadas.find(l => l.accion === 'moverTarea');
  assert.equal(mv.args[0], 'T1');
  assert.deepEqual(JSON.parse(JSON.stringify(mv.args[1])), { idColumna: 'COL-B', versionEsperada: 'v1' });

  await esperar();
  const e2 = w.document.querySelector('.casilla-etiqueta[value="E2"]');
  e2.checked = true;
  e2.dispatchEvent(new w.Event('change', { bubbles: true }));
  assert.deepEqual(Array.from(w.__llamadas.find(l => l.accion === 'asignarEtiquetas').args[1]).sort(), ['E1', 'E2']);
});

test('subir y descargar adjuntos desde el panel', async () => {
  const w = cargarApp(OPERADOR, { obtenerAcuerdo: respuestaDetalle(TODO), descargarAdjunto: { nombre: 'a.txt', tipoMime: 'text/plain', base64: 'aG9sYQ==' } });
  w.eval('ACUERDO_ACTUAL_DETALLE_ID = "T1";');
  w.renderizarPanelPlanner(respuestaDetalle(TODO));
  await w.subirArchivosPanel([new w.File(['hola'], 'a.txt', { type: 'text/plain' })]);
  const sub = w.__llamadas.find(l => l.accion === 'subirAdjunto');
  assert.equal(sub.args[0], 'T1');
  assert.deepEqual(JSON.parse(JSON.stringify(sub.args[1])), { nombre: 'a.txt', tipoMime: 'text/plain', base64: 'aG9sYQ==' });
  const grande = new w.File([new Uint8Array(10 * 1024 * 1024 + 1)], 'g.bin');
  await w.subirArchivosPanel([grande]);
  assert.equal(w.__llamadas.filter(l => l.accion === 'subirAdjunto').length, 1, 'el archivo de más de 10 MB no se envía');
  const enlace = w.descargarBase64('a.txt', 'text/plain', 'aG9sYQ==');
  assert.equal(enlace.getAttribute('download'), 'a.txt');
  assert.ok(enlace.href.startsWith('data:text/plain;base64,') || enlace.href.startsWith('blob:'));
});

test('tarjeta del tablero muestra etiquetas, checklist y clip; evento de asignación con estilo', () => {
  const w = cargarApp(OPERADOR, {});
  const d = datosPlan();
  Object.assign(d.tareas[0], { Etiquetas: [{ Nombre: XSS, Color: '#d63384' }], ChecklistHechos: 1, ChecklistTotal: 3, NumAdjuntos: 2 });
  w.renderizarTablero(d);
  sinInyeccion(w);
  const t = w.document.querySelector('.tarjeta-tarea[data-id="T2"]');
  assert.ok(t.querySelector('.chip-etiqueta').textContent.includes(XSS));
  assert.match(t.textContent, /1\/3/);
  assert.ok(t.querySelector('.bi-paperclip'));
  const t1 = w.document.querySelector('.tarjeta-tarea[data-id="T1"]');
  assert.equal(t1.querySelector('.bi-paperclip'), null);
  w.renderizarTimelineComentarios([{ Usuario: 'a@x.com', Fecha_Hora: '', Comentario: 'Asignados: a@x.com', Tipo: 'Evento_Asignacion' }]);
  assert.match(w.document.getElementById('contenedor-timeline-comentarios').textContent, /Asignación/);
});

test('quien administra el plan gestiona etiquetas desde el tablero', () => {
  const w = cargarApp(OPERADOR, { crearEtiqueta: { success: true, idEtiqueta: 'E9' }, obtenerPlan: datosPlan() });
  w.PLAN_ACTUAL_TEST = datosPlan({ etiquetas: [{ ID_Etiqueta: 'E1', Nombre: XSS, Color: '#d63384' }] });
  w.eval('renderizarTablero(window.PLAN_ACTUAL_TEST);');
  assert.ok(w.document.querySelector('.btn-etiquetas-plan'));
  w.abrirModalEtiquetas();
  sinInyeccion(w);
  w.document.getElementById('etiqueta-nueva-nombre').value = 'Legal';
  w.crearEtiquetaUI();
  const ll = w.__llamadas.find(l => l.accion === 'crearEtiqueta');
  assert.equal(ll.args[0], 'PLN-1');
  assert.equal(ll.args[1].nombre, 'Legal');
  const wm = cargarApp(OPERADOR, {});
  wm.renderizarTablero(datosPlan({ puedeAdministrar: false }));
  assert.equal(wm.document.querySelector('.btn-etiquetas-plan'), null);
});

test('el formulario de minuta ofrece plan y columna destino y los envía', () => {
  const planes = [
    { ID_Plan: 'PLN-1', Nombre: XSS, Estatus: 'Activo', Origen: 'Libre' },
    { ID_Plan: 'PLN-2', Nombre: 'Archivado', Estatus: 'Archivado', Origen: 'Libre' }
  ];
  const w = cargarApp(ADMIN, { listarPlanes: planes, obtenerPlan: datosPlan(), crearMinuta: { success: true, folio: 'MIN-1', message: 'ok' }, listarMinutas: [] });
  w.cargarDestinosMinuta();
  sinInyeccion(w);
  const selPlan = w.document.getElementById('minuta-plan-destino');
  assert.deepEqual(Array.from(selPlan.options, o => o.value), ['', 'PLN-1']);
  selPlan.value = 'PLN-1';
  selPlan.dispatchEvent(new w.Event('change', { bubbles: true }));
  const selCol = w.document.getElementById('minuta-columna-destino');
  assert.deepEqual(Array.from(selCol.options, o => o.value), ['', 'COL-A', 'COL-B']);
  selCol.value = 'COL-B';
  w.document.getElementById('minuta-folio').value = '';
  w.guardarMinuta();
  const ll = w.__llamadas.find(l => l.accion === 'crearMinuta');
  assert.equal(ll.args[0].idPlanDestino, 'PLN-1');
  assert.equal(ll.args[0].idColumnaDestino, 'COL-B');
});

// ---------------------------------------------------------------
// Revisión final de la Fase 3
// ---------------------------------------------------------------
test('subir archivo es un botón accesible con teclado', () => {
  const w = cargarApp(OPERADOR, {});
  w.renderizarPanelPlanner(respuestaDetalle(TODO));
  const boton = w.document.querySelector('#det-planner button.btn-subir-adjunto');
  assert.ok(boton, 'existe un <button> para subir');
  const input = w.document.getElementById('det-adjunto-input');
  assert.ok(!input.classList.contains('d-none'), 'el input no está oculto con display:none');
  let abierto = false;
  input.click = () => { abierto = true; };
  boton.click();
  assert.ok(abierto);
});

test('cambiar el selector de columna no mueve la tarea hasta pulsar "Mover"', () => {
  const w = cargarApp(OPERADOR, { obtenerAcuerdo: respuestaDetalle(TODO) });
  w.eval('ACUERDO_ACTUAL_DETALLE_ID = "T1";');
  w.renderizarPanelPlanner(respuestaDetalle(TODO));
  const sel = w.document.getElementById('det-columna-select');
  sel.value = 'COL-B';
  sel.dispatchEvent(new w.Event('change', { bubbles: true }));
  assert.equal(w.__llamadas.filter(l => l.accion === 'moverTarea').length, 0);
  w.document.querySelector('.btn-mover-columna').click();
  const mv = w.__llamadas.find(l => l.accion === 'moverTarea');
  assert.deepEqual(JSON.parse(JSON.stringify(mv.args[1])), { idColumna: 'COL-B', versionEsperada: 'v1' });
});

test('mientras una acción del panel está en curso, sus controles se deshabilitan', () => {
  let activosAlLlamar = null;
  const w = cargarApp(OPERADOR, {
    obtenerAcuerdo: respuestaDetalle(TODO),
    asignarEtiquetas: () => { activosAlLlamar = w.document.querySelectorAll('#det-planner input:not([disabled]), #det-planner button:not([disabled]), #det-planner select:not([disabled])').length; return { success: true }; }
  });
  w.eval('ACUERDO_ACTUAL_DETALLE_ID = "T1";');
  w.renderizarPanelPlanner(respuestaDetalle(TODO));
  const e2 = w.document.querySelector('.casilla-etiqueta[value="E2"]');
  e2.checked = true;
  e2.dispatchEvent(new w.Event('change', { bubbles: true }));
  assert.equal(activosAlLlamar, 0);
});
