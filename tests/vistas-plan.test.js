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
      { ID_Acuerdo: 'T1', Título: 'Vencida', ID_Columna: 'COL-A', Orden_Columna: 1000, Estatus: 'Pendiente', Avance: 0, Fecha_Límite: '2000-01-01', Asignados: ['a@x.com'], Etiquetas: [{ Nombre: 'Urgente', Color: '#d63384' }], Prioridad: 'Alta' },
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
