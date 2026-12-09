/**
 * Pruebas de la capa de acceso a datos (Repositorio.gs).
 */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { crearSimulador } = require('./simulador-gas');

function simConPlanes() {
  const sim = crearSimulador();
  sim.comoEditor();
  sim.ctx.setup();
  // Hoja de prueba independiente del esquema real.
  const hoja = sim.ctx.SpreadsheetApp.getActiveSpreadsheet().insertSheet('Prueba_Repo');
  hoja.appendRow(['ID_Plan', 'Nombre']);
  return sim;
}

test('el simulador carga todos los .gs', () => {
  const sim = crearSimulador();
  assert.equal(typeof sim.ctx.tabla_, 'function');
  assert.equal(typeof sim.ctx.invalidarTabla_, 'function');
});

test('filas() lee una vez y agregar() invalida', () => {
  const sim = simConPlanes();
  const hoja = sim.hoja('Prueba_Repo');
  let lecturas = 0;
  const original = hoja.getRange.bind(hoja);
  hoja.getRange = (...a) => { lecturas++; return original(...a); };

  const t = sim.ctx.tabla_('Prueba_Repo');
  t.filas();
  const tras1 = lecturas;
  t.filas();
  assert.equal(lecturas, tras1, 'la segunda lectura sale de caché');

  t.agregar({ ID_Plan: 'PLN-1', Nombre: 'X' });
  const filas = sim.ctx.tabla_('Prueba_Repo').filas();
  assert.equal(filas.length, 1);
  assert.equal(filas[0].ID_Plan, 'PLN-1');
  assert.equal(filas[0]._fila, 2);
});

test('actualizar() sanea y se refleja', () => {
  const sim = simConPlanes();
  const t = sim.ctx.tabla_('Prueba_Repo');
  t.agregar({ ID_Plan: 'PLN-1', Nombre: 'X' });
  t.actualizar(2, { Nombre: '=1+1' });
  assert.equal(sim.formulasInyectadas.length, 0);
  assert.equal(sim.ctx.tabla_('Prueba_Repo').buscarPor('ID_Plan', 'PLN-1').Nombre, '=1+1');
});

test('filtrarPor y eliminarFilas', () => {
  const sim = simConPlanes();
  const t = sim.ctx.tabla_('Prueba_Repo');
  ['A', 'B', 'A', 'C'].forEach((n, i) => t.agregar({ ID_Plan: 'PLN-' + i, Nombre: n }));
  const filasA = t.filtrarPor('Nombre', 'A');
  assert.equal(filasA.length, 2);
  t.eliminarFilas(filasA.map(f => f._fila));
  const restantes = sim.ctx.tabla_('Prueba_Repo').filas().map(f => f.Nombre);
  assert.deepEqual(Array.from(restantes), ['B', 'C']);
  assert.equal(t.buscarPor('ID_Plan', 'PLN-9'), null);
});

test('obtenerHoja_ invalida la caché de esa hoja (escrituras del código existente)', () => {
  const sim = simConPlanes();
  const t = sim.ctx.tabla_('Prueba_Repo');
  t.filas();
  sim.hoja('Prueba_Repo').appendRow(['PLN-X', 'directo']);
  sim.ctx.invalidarTabla_('Prueba_Repo');
  assert.equal(sim.ctx.tabla_('Prueba_Repo').filas().length, 1);
});

test('invalidarTabla_ limpia también objetos de API ya entregados', () => {
  const sim = simConPlanes();
  const retenida = sim.ctx.tabla_('Prueba_Repo');
  retenida.filas();
  sim.hoja('Prueba_Repo').appendRow(['PLN-X', 'directo']);
  sim.ctx.invalidarTabla_('Prueba_Repo');
  assert.equal(retenida.filas().length, 1, 'el objeto retenido vuelve a leer la hoja');
});
