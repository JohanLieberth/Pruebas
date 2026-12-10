/**
 * Pruebas del Planner (Fase 3): checklist, etiquetas, datos del panel y destino de minutas.
 */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { sistemaConUsuarios, crearAcuerdoAdmin } = require('./ayudantes');

/** Tarea de Servicios Internos visible para Operador B, la Jefatura y el Lector (asignados). */
function escenario() {
  const ctx = sistemaConUsuarios();
  const { sim, tokens } = ctx;
  const id = crearAcuerdoAdmin(sim, tokens, { responsables: 'op.b@ejemplo.com, jef@ejemplo.com, lector@ejemplo.com' });
  return Object.assign(ctx, { id });
}
const checklist = (sim, token, id) => Array.from(sim.llamar('obtenerAcuerdo', [id], token).checklist);

// ---------------------------------------------------------------
// Tarea 1: checklist
// ---------------------------------------------------------------
test('agregar, marcar, desmarcar, eliminar y reordenar el checklist', () => {
  const { sim, tokens, id } = escenario();
  const a = sim.llamar('agregarItemChecklist', [id, 'Pedir cotización'], tokens.operadorB).idItem;
  const b = sim.llamar('agregarItemChecklist', [id, 'Firmar contrato'], tokens.admin).idItem;
  const c = sim.llamar('agregarItemChecklist', [id, '=Revisar'], tokens.operadorB).idItem;
  assert.equal(sim.formulasInyectadas.length, 0);
  assert.deepEqual(checklist(sim, tokens.admin, id).map(i => i.Texto), ['Pedir cotización', 'Firmar contrato', '=Revisar']);

  sim.llamar('marcarItemChecklist', [a, true], tokens.jefatura);
  let item = checklist(sim, tokens.admin, id).find(i => i.ID_Item === a);
  assert.equal(item.Completado, true);
  assert.equal(item.Completado_Por, 'jef@ejemplo.com');
  assert.ok(item.Fecha_Completado);
  sim.llamar('marcarItemChecklist', [a, false], tokens.operadorB);
  item = checklist(sim, tokens.admin, id).find(i => i.ID_Item === a);
  assert.equal(item.Completado, false);
  assert.equal(item.Completado_Por, '');

  sim.llamar('reordenarChecklist', [id, [c, a, b]], tokens.operadorB);
  assert.deepEqual(checklist(sim, tokens.admin, id).map(i => i.ID_Item), [c, a, b]);
  sim.llamar('eliminarItemChecklist', [a], tokens.operadorB);
  assert.deepEqual(checklist(sim, tokens.admin, id).map(i => i.ID_Item), [c, b]);
});

test('Jefatura marca pero no agrega, elimina ni reordena; Lector no hace nada', () => {
  const { sim, tokens, id } = escenario();
  const a = sim.llamar('agregarItemChecklist', [id, 'X'], tokens.admin).idItem;
  assert.throws(() => sim.llamar('agregarItemChecklist', [id, 'Y'], tokens.jefatura), /permisos/);
  assert.throws(() => sim.llamar('eliminarItemChecklist', [a], tokens.jefatura), /permisos/);
  assert.throws(() => sim.llamar('reordenarChecklist', [id, [a]], tokens.jefatura), /permisos/);
  assert.throws(() => sim.llamar('marcarItemChecklist', [a, true], tokens.lector), /Lector/);
  assert.throws(() => sim.llamar('agregarItemChecklist', [id, 'Y'], tokens.lector), /Lector|permisos/);
});

test('elemento de checklist de una tarea ajena no se toca', () => {
  const { sim, tokens, id } = escenario();
  const a = sim.llamar('agregarItemChecklist', [id, 'X'], tokens.admin).idItem;
  assert.throws(() => sim.llamar('marcarItemChecklist', [a, true], tokens.operadorA), /sin acceso/);
  assert.throws(() => sim.llamar('eliminarItemChecklist', [a], tokens.operadorA), /sin acceso/);
  assert.throws(() => sim.llamar('marcarItemChecklist', ['CHK-NO-EXISTE', true], tokens.operadorA), /sin acceso/);
  assert.throws(() => sim.llamar('agregarItemChecklist', [id, 'X'], tokens.operadorA), /sin acceso/);
  assert.equal(checklist(sim, tokens.admin, id)[0].Completado, false);
});

test('checklist: texto vacío o > 500, máximo 50 elementos, reordenar incompleto', () => {
  const { sim, tokens, id } = escenario();
  assert.throws(() => sim.llamar('agregarItemChecklist', [id, '  '], tokens.admin), /obligatorio/);
  assert.throws(() => sim.llamar('agregarItemChecklist', [id, 'x'.repeat(501)], tokens.admin), /500/);
  const ids = [];
  for (let i = 0; i < 50; i++) ids.push(sim.llamar('agregarItemChecklist', [id, 'i' + i], tokens.admin).idItem);
  assert.throws(() => sim.llamar('agregarItemChecklist', [id, 'uno más'], tokens.admin), /50/);
  assert.throws(() => sim.llamar('reordenarChecklist', [id, ids.slice(1)], tokens.admin), /todos los elementos/);
});
