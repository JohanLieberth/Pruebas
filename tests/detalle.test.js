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

// ---------------------------------------------------------------
// Tarea 2: etiquetas
// ---------------------------------------------------------------
/** Plan de Operador A (propietario) con una tarea de RH visible para A y la Jefatura. */
function planConTarea() {
  const ctx = sistemaConUsuarios();
  const { sim, tokens } = ctx;
  const { idPlan } = sim.llamar('crearPlan', [{ nombre: 'RH' }], tokens.operadorA);
  const col = sim.llamar('obtenerPlan', [idPlan], tokens.operadorA).columnas[0].ID_Columna;
  const id = sim.llamar('crearTareaEnColumna', [col, { titulo: 'Nómina' }], tokens.operadorA).idAcuerdo;
  sim.llamar('actualizarAsignados', [id, ['op.a@ejemplo.com', 'jef@ejemplo.com']], tokens.operadorA);
  return Object.assign(ctx, { idPlan, col, id });
}
const etiquetasTarea = (sim, token, id) => Array.from(sim.llamar('obtenerAcuerdo', [id], token).etiquetas, e => e.Nombre);

test('el propietario crea, edita y elimina etiquetas; se aplican a tareas', () => {
  const { sim, tokens, idPlan, id } = planConTarea();
  const urg = sim.llamar('crearEtiqueta', [idPlan, { nombre: 'Urgente', color: '#d63384' }], tokens.operadorA).idEtiqueta;
  const leg = sim.llamar('crearEtiqueta', [idPlan, { nombre: 'Legal', color: '#0d6efd' }], tokens.operadorA).idEtiqueta;
  sim.llamar('asignarEtiquetas', [id, [urg, leg]], tokens.operadorA);
  assert.deepEqual(etiquetasTarea(sim, tokens.operadorA, id).sort(), ['Legal', 'Urgente']);
  sim.llamar('actualizarEtiqueta', [urg, { nombre: 'Muy urgente', color: '#fd7e14' }], tokens.operadorA);
  const e = sim.llamar('obtenerAcuerdo', [id], tokens.operadorA).etiquetas.find(x => x.ID_Etiqueta === urg);
  assert.equal(e.Nombre, 'Muy urgente');
  assert.equal(e.Color, '#fd7e14');
  sim.llamar('eliminarEtiqueta', [leg], tokens.operadorA);
  assert.deepEqual(etiquetasTarea(sim, tokens.operadorA, id), ['Muy urgente']);
  assert.equal(sim.hoja('Etiquetas_Tarea').datos.slice(1).filter(f => f[1] === leg).length, 0);
  sim.llamar('asignarEtiquetas', [id, []], tokens.operadorA);
  assert.deepEqual(etiquetasTarea(sim, tokens.operadorA, id), []);
});

test('quien no administra el plan no gestiona etiquetas; Jefatura no las aplica', () => {
  const { sim, tokens, idPlan, id } = planConTarea();
  const urg = sim.llamar('crearEtiqueta', [idPlan, { nombre: 'Urgente', color: '#d63384' }], tokens.operadorA).idEtiqueta;
  assert.throws(() => sim.llamar('crearEtiqueta', [idPlan, { nombre: 'X', color: '#d63384' }], tokens.jefatura), /sin acceso/);
  assert.throws(() => sim.llamar('actualizarEtiqueta', [urg, { nombre: 'X' }], tokens.operadorB), /sin acceso/);
  assert.throws(() => sim.llamar('eliminarEtiqueta', [urg], tokens.jefatura), /sin acceso/);
  assert.throws(() => sim.llamar('asignarEtiquetas', [id, [urg]], tokens.jefatura), /permisos/);
});

test('etiquetas: nombre duplicado, vacío o > 40, color inválido y máximo 20', () => {
  const { sim, tokens, idPlan } = planConTarea();
  sim.llamar('crearEtiqueta', [idPlan, { nombre: 'Urgente', color: '#d63384' }], tokens.operadorA);
  assert.throws(() => sim.llamar('crearEtiqueta', [idPlan, { nombre: 'URGENTE', color: '#d63384' }], tokens.operadorA), /Ya existe/);
  assert.throws(() => sim.llamar('crearEtiqueta', [idPlan, { nombre: ' ', color: '#d63384' }], tokens.operadorA), /obligatorio/);
  assert.throws(() => sim.llamar('crearEtiqueta', [idPlan, { nombre: 'x'.repeat(41), color: '#d63384' }], tokens.operadorA), /40/);
  assert.throws(() => sim.llamar('crearEtiqueta', [idPlan, { nombre: 'Y', color: 'red' }], tokens.operadorA), /Color no válido/);
  for (let i = 0; i < 19; i++) sim.llamar('crearEtiqueta', [idPlan, { nombre: 'E' + i, color: '#198754' }], tokens.operadorA);
  assert.throws(() => sim.llamar('crearEtiqueta', [idPlan, { nombre: 'E20', color: '#198754' }], tokens.operadorA), /20/);
});

test('no se aplica a una tarea una etiqueta de otro plan', () => {
  const { sim, tokens, id } = planConTarea();
  const otro = sim.llamar('crearPlan', [{ nombre: 'Otro' }], tokens.operadorA).idPlan;
  const ajena = sim.llamar('crearEtiqueta', [otro, { nombre: 'Ajena', color: '#198754' }], tokens.operadorA).idEtiqueta;
  assert.throws(() => sim.llamar('asignarEtiquetas', [id, [ajena]], tokens.operadorA), /otro plan/);
  assert.throws(() => sim.llamar('asignarEtiquetas', [id, ['ETQ-NO-EXISTE']], tokens.operadorA), /otro plan/);
});

// ---------------------------------------------------------------
// Tarea 4: datos del panel y de las tarjetas
// ---------------------------------------------------------------
test('obtenerAcuerdo trae plan, columnas, etiquetas del plan, asignados y permisos por rol', () => {
  const { sim, tokens, idPlan, id } = planConTarea();
  sim.llamar('crearEtiqueta', [idPlan, { nombre: 'Urgente', color: '#d63384' }], tokens.operadorA);
  const a = sim.llamar('obtenerAcuerdo', [id], tokens.operadorA);
  assert.deepEqual(JSON.parse(JSON.stringify(a.plan)), { ID_Plan: idPlan, Nombre: 'RH', Color: '#2b4c7e' });
  assert.deepEqual(Array.from(a.columnas, c => c.Nombre), ['Tareas pendientes']);
  assert.deepEqual(Array.from(a.etiquetasPlan, e => e.Nombre), ['Urgente']);
  assert.deepEqual(Array.from(a.asignados), ['op.a@ejemplo.com', 'jef@ejemplo.com']);
  assert.deepEqual(JSON.parse(JSON.stringify(a.permisos)), { editar: true, gestionar: true, mover: true, adminPlan: true });
  assert.deepEqual(JSON.parse(JSON.stringify(sim.llamar('obtenerAcuerdo', [id], tokens.jefatura).permisos)), { editar: true, gestionar: false, mover: false, adminPlan: false });
  sim.llamar('archivarPlan', [idPlan, true], tokens.operadorA);
  assert.equal(sim.llamar('obtenerAcuerdo', [id], tokens.operadorA).permisos.mover, false);
});

test('las tarjetas traen etiquetas, avance del checklist y número de adjuntos', () => {
  const { sim, tokens, idPlan, id } = planConTarea();
  const e = sim.llamar('crearEtiqueta', [idPlan, { nombre: 'Urgente', color: '#d63384' }], tokens.operadorA).idEtiqueta;
  sim.llamar('asignarEtiquetas', [id, [e]], tokens.operadorA);
  const i1 = sim.llamar('agregarItemChecklist', [id, 'a'], tokens.operadorA).idItem;
  sim.llamar('agregarItemChecklist', [id, 'b'], tokens.operadorA);
  sim.llamar('marcarItemChecklist', [i1, true], tokens.operadorA);
  sim.llamar('subirAdjunto', [id, { nombre: 'x.txt', tipoMime: 'text/plain', base64: Buffer.from('x').toString('base64') }], tokens.operadorA);
  const t = sim.llamar('obtenerPlan', [idPlan], tokens.operadorA).tareas.find(x => x.ID_Acuerdo === id);
  assert.deepEqual(JSON.parse(JSON.stringify(t.Etiquetas)), [{ ID_Etiqueta: e, Nombre: 'Urgente', Color: '#d63384' }]);
  assert.equal(t.ChecklistHechos, 1);
  assert.equal(t.ChecklistTotal, 2);
  assert.equal(t.NumAdjuntos, 1);
  const m = sim.llamar('listarMisTareas', [], tokens.jefatura).asignadas.find(x => x.ID_Acuerdo === id);
  assert.equal(m.ChecklistTotal, 2);
  assert.equal(m.Etiquetas.length, 1);
});

test('obtenerPlan incluye las etiquetas del plan', () => {
  const { sim, tokens, idPlan } = planConTarea();
  sim.llamar('crearEtiqueta', [idPlan, { nombre: 'Urgente', color: '#d63384' }], tokens.operadorA);
  assert.deepEqual(Array.from(sim.llamar('obtenerPlan', [idPlan], tokens.operadorA).etiquetas, e => e.Nombre), ['Urgente']);
});

// ---------------------------------------------------------------
// Tarea 6: minutas con plan y columna destino
// ---------------------------------------------------------------
function minuta(extra) {
  return Object.assign({ nombreReunion: 'Comité', asistencia: [], ordenDelDia: [],
    acuerdos: [{ descripcionAcuerdo: 'A1', prioridad: 'Media' }, { descripcionAcuerdo: 'A2', prioridad: 'Media' }] }, extra || {});
}

test('los acuerdos nuevos de la minuta caen en el plan y columna elegidos', () => {
  const { sim, tokens } = sistemaConUsuarios();
  const { idPlan } = sim.llamar('crearPlan', [{ nombre: 'Seguimiento Dirección' }], tokens.admin);
  const col = sim.llamar('crearColumna', [idPlan, 'Por revisar'], tokens.admin).idColumna;
  const m = sim.llamar('crearMinuta', [minuta({ idPlanDestino: idPlan, idColumnaDestino: col })], tokens.admin);
  const acus = sim.llamar('listarAcuerdos', [{ folioMinuta: m.folio }], tokens.admin);
  assert.equal(acus.length, 2);
  assert.ok(acus.every(a => a.ID_Plan === idPlan && a.ID_Columna === col));
  assert.deepEqual(acus.map(a => a.Orden_Columna).sort(), [1000, 2000]);
  // Sólo plan: va a la columna por defecto de ese plan.
  const m2 = sim.llamar('crearMinuta', [minuta({ idPlanDestino: idPlan })], tokens.admin);
  const a2 = sim.llamar('listarAcuerdos', [{ folioMinuta: m2.folio }], tokens.admin);
  assert.ok(a2.every(a => a.ID_Plan === idPlan));
});

test('columna de otro plan o plan archivado se rechaza antes de crear la minuta', () => {
  const { sim, tokens } = sistemaConUsuarios();
  const p1 = sim.llamar('crearPlan', [{ nombre: 'P1' }], tokens.admin).idPlan;
  const p2 = sim.llamar('crearPlan', [{ nombre: 'P2' }], tokens.admin).idPlan;
  const colP2 = sim.llamar('obtenerPlan', [p2], tokens.admin).columnas[0].ID_Columna;
  const minutasAntes = sim.hoja('Minutas').datos.length;
  assert.throws(() => sim.llamar('crearMinuta', [minuta({ idPlanDestino: p1, idColumnaDestino: colP2 })], tokens.admin), /no pertenece/);
  assert.throws(() => sim.llamar('crearMinuta', [minuta({ idColumnaDestino: 'COL-NO-EXISTE' })], tokens.admin), /Columna destino no encontrada/);
  sim.llamar('archivarPlan', [p1, true], tokens.admin);
  assert.throws(() => sim.llamar('crearMinuta', [minuta({ idPlanDestino: p1 })], tokens.admin), /archivado/);
  assert.equal(sim.hoja('Minutas').datos.length, minutasAntes, 'no se creó ninguna minuta');
});

test('editar la minuta no mueve los acuerdos existentes; los nuevos van al destino', () => {
  const { sim, tokens } = sistemaConUsuarios();
  const m = sim.llamar('crearMinuta', [minuta()], tokens.admin);
  const [a1] = sim.llamar('listarAcuerdos', [{ folioMinuta: m.folio }], tokens.admin);
  const { idPlan } = sim.llamar('crearPlan', [{ nombre: 'Nuevo destino' }], tokens.admin);
  sim.llamar('actualizarMinuta', [m.folio, { idPlanDestino: idPlan, acuerdos: [
    { idAcuerdo: a1.ID_Acuerdo, descripcionAcuerdo: 'A1', prioridad: 'Media' },
    { descripcionAcuerdo: 'A3 nuevo', prioridad: 'Media' }] }], tokens.admin);
  const despues = sim.llamar('listarAcuerdos', [{ folioMinuta: m.folio }], tokens.admin);
  assert.equal(despues.find(a => a.ID_Acuerdo === a1.ID_Acuerdo).ID_Plan, a1.ID_Plan);
  assert.equal(despues.find(a => a.Descripción_Acuerdo === 'A3 nuevo').ID_Plan, idPlan);
});
