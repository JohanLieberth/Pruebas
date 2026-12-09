/**
 * Pruebas del Planner (Fase 2): mover tareas, crear en columna, asignados y Mis tareas.
 */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { sistemaConUsuarios, crearAcuerdoAdmin } = require('./ayudantes');

/** Tres tareas de Servicios Internos en el plan del sistema, columna "Acuerdos individuales". */
function escenario() {
  const ctx = sistemaConUsuarios();
  const { sim, tokens } = ctx;
  const ids = [1, 2, 3].map(i => crearAcuerdoAdmin(sim, tokens, { descripcionAcuerdo: 'Tarea ' + i }));
  const a = sim.llamar('obtenerAcuerdo', [ids[0]], tokens.admin).acuerdo;
  const plan = sim.llamar('obtenerPlan', [a.ID_Plan], tokens.admin);
  const col = nombre => plan.columnas.find(c => c.Nombre === nombre).ID_Columna;
  return Object.assign(ctx, { ids, idPlan: a.ID_Plan, colMinuta: col('Acuerdos de minuta'), colInd: col('Acuerdos individuales') });
}
const orden = (sim, token, id) => sim.llamar('obtenerAcuerdo', [id], token).acuerdo.Orden_Columna;
const columnaDe = (sim, token, id) => sim.llamar('obtenerAcuerdo', [id], token).acuerdo.ID_Columna;
const fijarOrden = (sim, id, valor) => {
  const h = sim.hoja('Acuerdos');
  h.datos.find(f => f[0] === id)[h.datos[0].indexOf('Orden_Columna')] = valor;
};

// ---------------------------------------------------------------
// Tarea 1: mover tareas
// ---------------------------------------------------------------
test('Operador mueve su tarea a otra columna del plan (queda al final)', () => {
  const { sim, tokens, ids, colMinuta } = escenario();
  const r = sim.llamar('moverTarea', [ids[0], { idColumna: colMinuta }], tokens.operadorB);
  assert.equal(r.success, true);
  assert.equal(columnaDe(sim, tokens.admin, ids[0]), colMinuta);
  assert.equal(orden(sim, tokens.admin, ids[0]), 1000);
  sim.llamar('moverTarea', [ids[1], { idColumna: colMinuta, idAnterior: ids[0] }], tokens.operadorB);
  assert.equal(orden(sim, tokens.admin, ids[1]), 2000);
});

test('mover entre dos vecinos queda en medio; sin anterior queda antes del primero', () => {
  const { sim, tokens, ids, colInd } = escenario(); // órdenes 1000, 2000, 3000
  sim.llamar('moverTarea', [ids[2], { idColumna: colInd, idAnterior: ids[0], idSiguiente: ids[1] }], tokens.operadorB);
  assert.equal(orden(sim, tokens.admin, ids[2]), 1500);
  sim.llamar('moverTarea', [ids[1], { idColumna: colInd, idSiguiente: ids[0] }], tokens.operadorB);
  assert.equal(orden(sim, tokens.admin, ids[1]), 500);
});

test('sin hueco renumera la columna y conserva el orden de tareas no visibles', () => {
  const { sim, tokens, ids, colInd } = escenario();
  // Tarea invisible para el Operador B (de Recursos Humanos) en medio de la columna.
  const oculta = crearAcuerdoAdmin(sim, tokens, { descripcionAcuerdo: 'Oculta', subdireccionAsignada: ['Subdirección de Recursos Humanos'], responsables: 'op.a@ejemplo.com' });
  fijarOrden(sim, ids[0], 1000); fijarOrden(sim, oculta, 1001); fijarOrden(sim, ids[1], 1002); fijarOrden(sim, ids[2], 5000);
  sim.llamar('moverTarea', [ids[2], { idColumna: colInd, idAnterior: ids[0], idSiguiente: oculta }], tokens.admin);
  const ordenados = [ids[0], oculta, ids[1], ids[2]].map(id => [id, orden(sim, tokens.admin, id)]).sort((a, b) => a[1] - b[1]).map(x => x[0]);
  assert.deepEqual(ordenados, [ids[0], ids[2], oculta, ids[1]]);
});

test('vecino de otra columna, columna de otro plan o tarea ajena se rechaza sin cambios', () => {
  const { sim, tokens, ids, colMinuta, colInd } = escenario();
  sim.llamar('moverTarea', [ids[0], { idColumna: colMinuta }], tokens.admin);
  const otroPlan = sim.llamar('crearPlan', [{ nombre: 'Otro' }], tokens.operadorB).idPlan;
  const colOtro = sim.llamar('obtenerPlan', [otroPlan], tokens.operadorB).columnas[0].ID_Columna;
  const antes = [columnaDe(sim, tokens.admin, ids[1]), orden(sim, tokens.admin, ids[1])];
  assert.throws(() => sim.llamar('moverTarea', [ids[1], { idColumna: colInd, idAnterior: ids[0] }], tokens.operadorB), /vecin/i);
  assert.throws(() => sim.llamar('moverTarea', [ids[1], { idColumna: colOtro }], tokens.operadorB), /mismo plan/);
  assert.throws(() => sim.llamar('moverTarea', [ids[1], { idColumna: 'COL-NO-EXISTE' }], tokens.operadorB), /Columna no encontrada/);
  assert.throws(() => sim.llamar('moverTarea', [ids[1], { idColumna: colMinuta }], tokens.operadorA), /sin acceso/);
  assert.deepEqual([columnaDe(sim, tokens.admin, ids[1]), orden(sim, tokens.admin, ids[1])], antes);
});

test('Jefatura y Lector no mueven tarjetas', () => {
  const { sim, tokens, colMinuta } = escenario();
  const id = crearAcuerdoAdmin(sim, tokens, { subdireccionAsignada: ['Subdirección de Recursos Humanos'], responsables: 'jef@ejemplo.com, lector@ejemplo.com' });
  assert.throws(() => sim.llamar('moverTarea', [id, { idColumna: colMinuta }], tokens.jefatura), /permisos/);
  assert.throws(() => sim.llamar('moverTarea', [id, { idColumna: colMinuta }], tokens.lector), /permisos/);
});

test('mover con versión desactualizada se rechaza', () => {
  const { sim, tokens, ids, colMinuta } = escenario();
  const h = sim.hoja('Acuerdos');
  h.datos.find(f => f[0] === ids[0])[h.datos[0].indexOf('Fecha_Modificación')] = '2000-01-01 00:00:00';
  assert.throws(() => sim.llamar('moverTarea', [ids[0], { idColumna: colMinuta, versionEsperada: '2026-01-01 00:00:00' }], tokens.admin), /Otra persona/);
});
