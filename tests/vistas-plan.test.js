/**
 * Pruebas de la Fase 4: pestañas del plan (Lista, Calendario, Gráficos) e indicadores.
 */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { XSS, cargarApp, ADMIN, OPERADOR, sinInyeccion } = require('./app-dom');

const HOY = (() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; })();
function plan(extra) {
  return Object.assign({
    plan: { ID_Plan: 'PLN-1', Nombre: 'Obra', Descripción: '', Color: '#198754', Origen: 'Libre' },
    rol: 'Propietario', puedeAdministrar: true,
    columnas: [{ ID_Columna: 'COL-A', Nombre: 'Por hacer', Orden: 1000 }, { ID_Columna: 'COL-B', Nombre: 'Hecho', Orden: 2000 }],
    etiquetas: [{ ID_Etiqueta: 'E1', Nombre: 'Urgente', Color: '#d63384' }],
    tareas: [
      { ID_Acuerdo: 'T1', Título: 'Vencida', ID_Columna: 'COL-A', Orden_Columna: 1000, Estatus: 'Pendiente', Avance: 0, Fecha_Límite: '2000-01-01', Asignados: ['a@x.com'], Etiquetas: [{ ID_Etiqueta: 'E1', Nombre: 'Urgente', Color: '#d63384' }], Prioridad: 'Alta', Descripción: 'Revisar planos' },
      { ID_Acuerdo: 'T2', Título: 'Futura', ID_Columna: 'COL-B', Orden_Columna: 1000, Estatus: 'Cumplido', Avance: 100, Fecha_Límite: '2099-01-01', Asignados: [], Etiquetas: [], Prioridad: 'Baja' }
    ]
  }, extra || {});
}
function conPlan(usuario, datos, respuestas) {
  const w = cargarApp(usuario, Object.assign({ obtenerPlan: datos }, respuestas || {}));
  w.navegarA('plan', datos.plan.ID_Plan);
  return w;
}

// ---------------------------------------------------------------
// Tarea 1: pestañas
// ---------------------------------------------------------------
test('el plan tiene 4 pestañas accesibles y cambiar de pestaña no llama al servidor', () => {
  const w = conPlan(OPERADOR, plan());
  const doc = w.document;
  const tabs = Array.from(doc.querySelectorAll('#plan-pestanas [role="tab"]'));
  assert.deepEqual(tabs.map(t => t.dataset.vista), ['tablero', 'lista', 'calendario', 'graficos']);
  assert.equal(doc.querySelector('#plan-pestanas [aria-selected="true"]').dataset.vista, 'tablero');
  const llamadas = w.__llamadas.length;
  doc.querySelector('#plan-pestanas [data-vista="lista"]').click();
  assert.equal(w.__llamadas.length, llamadas, 'sin llamadas al servidor');
  assert.ok(!doc.getElementById('plan-vista-lista').classList.contains('d-none'));
  assert.ok(doc.getElementById('plan-vista-tablero').classList.contains('d-none'));
  assert.equal(doc.querySelector('#plan-pestanas [aria-selected="true"]').dataset.vista, 'lista');
});

test('recargar el plan conserva la pestaña elegida', () => {
  const w = conPlan(OPERADOR, plan());
  w.cambiarVistaPlan('calendario');
  w.cargarPlan('PLN-1');
  assert.ok(!w.document.getElementById('plan-vista-calendario').classList.contains('d-none'));
  assert.equal(w.document.querySelector('#plan-pestanas [aria-selected="true"]').dataset.vista, 'calendario');
});

test('abrir otro plan vuelve a la pestaña Tablero', () => {
  const w = conPlan(OPERADOR, plan());
  w.cambiarVistaPlan('lista');
  w.__respuestas.obtenerPlan = plan({ plan: { ID_Plan: 'PLN-2', Nombre: 'Otro', Descripción: '', Color: '#198754' } });
  w.navegarA('plan', 'PLN-2');
  assert.equal(w.document.querySelector('#plan-pestanas [aria-selected="true"]').dataset.vista, 'tablero');
});

// ---------------------------------------------------------------
// Tarea 2: Lista
// ---------------------------------------------------------------
function sumarDias(iso, n) {
  const [a, m, d] = iso.split('-').map(Number);
  const f = new Date(a, m - 1, d + n);
  return `${f.getFullYear()}-${String(f.getMonth() + 1).padStart(2, '0')}-${String(f.getDate()).padStart(2, '0')}`;
}
function tareasFiltro() {
  const hoy = '2026-03-10';
  return {
    hoy,
    tareas: [
      { ID_Acuerdo: 'A', Título: 'Ayer', Estatus: 'Pendiente', Fecha_Límite: '2026-03-09', Asignados: ['a@x.com'], Etiquetas: [{ ID_Etiqueta: 'E1', Nombre: 'U', Color: '#d63384' }], Descripción: '' },
      { ID_Acuerdo: 'B', Título: 'Hoy con hora', Estatus: 'En Proceso', Fecha_Límite: '2026-03-10 18:30:00', Asignados: ['b@x.com'], Etiquetas: [], Descripción: 'contrato marco' },
      { ID_Acuerdo: 'C', Título: 'En siete', Estatus: 'Pendiente', Fecha_Límite: '2026-03-17', Asignados: [], Etiquetas: [], Descripción: '' },
      { ID_Acuerdo: 'D', Título: 'En ocho', Estatus: 'Pendiente', Fecha_Límite: '2026-03-18', Asignados: ['a@x.com'], Etiquetas: [], Descripción: '' },
      { ID_Acuerdo: 'E', Título: 'Sin fecha', Estatus: 'Pendiente', Fecha_Límite: '', Asignados: [], Etiquetas: [{ ID_Etiqueta: 'E1', Nombre: 'U', Color: '#d63384' }], Descripción: '' },
      { ID_Acuerdo: 'F', Título: 'Cerrada vieja', Estatus: 'Cumplido', Fecha_Límite: '2026-01-01', Asignados: ['a@x.com'], Etiquetas: [], Descripción: '' }
    ]
  };
}
const ids = arr => Array.from(arr).map(t => t.ID_Acuerdo);

test('filtrarTareasPlan: sin filtros ordena por fecha con las sin fecha al final', () => {
  const w = cargarApp(OPERADOR, {});
  const { hoy, tareas } = tareasFiltro();
  assert.deepEqual(ids(w.filtrarTareasPlan(tareas, {}, hoy)), ['F', 'A', 'B', 'C', 'D', 'E']);
});

test('filtrarTareasPlan: vencimiento (vencidas, hoy, semana, sin fecha) solo cuenta abiertas', () => {
  const w = cargarApp(OPERADOR, {});
  const { hoy, tareas } = tareasFiltro();
  assert.deepEqual(ids(w.filtrarTareasPlan(tareas, { vencimiento: 'vencidas' }, hoy)), ['A']);
  assert.deepEqual(ids(w.filtrarTareasPlan(tareas, { vencimiento: 'hoy' }, hoy)), ['B']);
  assert.deepEqual(ids(w.filtrarTareasPlan(tareas, { vencimiento: 'semana' }, hoy)), ['B', 'C']);
  assert.deepEqual(ids(w.filtrarTareasPlan(tareas, { vencimiento: 'sinfecha' }, hoy)), ['E']);
});

test('filtrarTareasPlan: etiqueta, asignado, estatus y texto, también combinados', () => {
  const w = cargarApp(OPERADOR, {});
  const { hoy, tareas } = tareasFiltro();
  assert.deepEqual(ids(w.filtrarTareasPlan(tareas, { idEtiqueta: 'E1' }, hoy)), ['A', 'E']);
  assert.deepEqual(ids(w.filtrarTareasPlan(tareas, { asignado: 'a@x.com' }, hoy)), ['F', 'A', 'D']);
  assert.deepEqual(ids(w.filtrarTareasPlan(tareas, { asignado: '__sin__' }, hoy)), ['C', 'E']);
  assert.deepEqual(ids(w.filtrarTareasPlan(tareas, { estatus: 'Pendiente' }, hoy)), ['A', 'C', 'D', 'E']);
  assert.deepEqual(ids(w.filtrarTareasPlan(tareas, { texto: 'CONTRATO' }, hoy)), ['B']);
  assert.deepEqual(ids(w.filtrarTareasPlan(tareas, { texto: 'en', asignado: 'a@x.com', estatus: 'Pendiente' }, hoy)), ['D']);
});

test('la vista Lista dibuja una fila por tarea, filtra y abre el detalle', () => {
  const w = conPlan(OPERADOR, plan());
  w.cambiarVistaPlan('lista');
  const doc = w.document;
  const filas = () => Array.from(doc.querySelectorAll('#plan-vista-lista tbody tr[data-id]'));
  assert.deepEqual(filas().map(f => f.dataset.id), ['T1', 'T2']);
  assert.match(filas()[0].textContent, /Por hacer/);
  assert.match(filas()[0].textContent, /Urgente/);
  const sel = doc.getElementById('lista-filtro-vencimiento');
  sel.value = 'vencidas';
  sel.dispatchEvent(new w.Event('change'));
  assert.deepEqual(filas().map(f => f.dataset.id), ['T1']);
  assert.equal(sel.value, 'vencidas', 'los controles no se redibujan al filtrar');
  filas()[0].dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  assert.ok(w.__llamadas.some(l => l.accion === 'obtenerAcuerdo' && l.args[0] === 'T1'), 'abre el detalle de T1');
});

test('la vista Lista muestra un mensaje cuando no hay tareas o el filtro no coincide', () => {
  const w = conPlan(OPERADOR, plan({ tareas: [] }));
  w.cambiarVistaPlan('lista');
  assert.match(w.document.getElementById('plan-vista-lista').textContent, /No hay tareas/);
});

test('la vista Lista escapa títulos, etiquetas, asignados y columnas', () => {
  const datos = plan({
    columnas: [{ ID_Columna: 'COL-A', Nombre: XSS, Orden: 1000 }],
    etiquetas: [{ ID_Etiqueta: 'E1', Nombre: XSS, Color: '#d63384' }],
    tareas: [{ ID_Acuerdo: 'T1', Título: XSS, ID_Columna: 'COL-A', Estatus: 'Pendiente', Avance: 0, Fecha_Límite: '', Asignados: [XSS], Etiquetas: [{ ID_Etiqueta: 'E1', Nombre: XSS, Color: XSS }], Prioridad: XSS }]
  });
  const w = conPlan(OPERADOR, datos);
  w.cambiarVistaPlan('lista');
  sinInyeccion(w);
  assert.match(w.document.getElementById('plan-vista-lista').textContent, /onerror/);
});
