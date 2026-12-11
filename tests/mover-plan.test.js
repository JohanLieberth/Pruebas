/**
 * Pruebas de "Mover a otro plan" (Fase 5, Tarea 6).
 */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { sistemaConUsuarios } = require('./ayudantes');
const { cargarApp, OPERADOR, XSS, sinInyeccion } = require('./app-dom');

function escenario() {
  const ctx = sistemaConUsuarios();
  const { sim, tokens } = ctx;
  const origen = sim.llamar('crearPlan', [{ nombre: 'Origen' }], tokens.operadorA).idPlan;
  const colOrigen = sim.llamar('obtenerPlan', [origen], tokens.operadorA).columnas[0].ID_Columna;
  const id = sim.llamar('crearTareaEnColumna', [colOrigen, { titulo: 'Tarea viajera' }], tokens.operadorA).idAcuerdo;
  const e = sim.llamar('crearEtiqueta', [origen, { nombre: 'Urgente', color: '#d63384' }], tokens.operadorA).idEtiqueta;
  sim.llamar('asignarEtiquetas', [id, [e]], tokens.operadorA);
  const destino = sim.llamar('crearPlan', [{ nombre: 'Destino' }], tokens.operadorA).idPlan;
  const colDestino = sim.llamar('obtenerPlan', [destino], tokens.operadorA).columnas[0].ID_Columna;
  const { idProyecto } = sim.llamar('crearProyecto', [{ nombreProyecto: 'Proyecto X' }], tokens.admin);
  const planProyecto = sim.llamar('listarPlanes', [], tokens.admin).find(p => p.ID_Proyecto === idProyecto).ID_Plan;
  const colProyecto = sim.llamar('obtenerPlan', [planProyecto], tokens.admin).columnas[0].ID_Columna;
  const ajeno = sim.llamar('crearPlan', [{ nombre: 'Ajeno' }], tokens.operadorB).idPlan;
  const colAjeno = sim.llamar('obtenerPlan', [ajeno], tokens.operadorB).columnas[0].ID_Columna;
  return Object.assign(ctx, { origen, colOrigen, id, destino, colDestino, idProyecto, planProyecto, colProyecto, ajeno, colAjeno });
}
const version = (sim, token, id) => sim.llamar('obtenerAcuerdo', [id], token).acuerdo.Version;

test('mover a otro plan cambia plan y columna, quita las etiquetas viejas y deja registro', () => {
  const { sim, tokens, id, destino, colDestino } = escenario();
  const r = sim.llamar('moverTareaAPlan', [id, destino, colDestino, version(sim, tokens.operadorA, id)], tokens.operadorA);
  assert.equal(r.success, true);
  assert.ok(r.version);
  const det = sim.llamar('obtenerAcuerdo', [id], tokens.operadorA);
  assert.equal(det.acuerdo.ID_Plan, destino);
  assert.equal(det.acuerdo.ID_Columna, colDestino);
  assert.equal(det.etiquetas.length, 0);
  assert.ok(det.comentarios.some(c => /Origen/.test(c.Comentario) && /Destino/.test(c.Comentario)));
  assert.ok(sim.llamar('obtenerPlan', [destino], tokens.operadorA).tareas.some(t => t.ID_Acuerdo === id));
});

test('al mover al plan de un proyecto la tarea toma ese proyecto; a un plan libre conserva el suyo', () => {
  const { sim, tokens, id, idProyecto, planProyecto, colProyecto, destino, colDestino } = escenario();
  sim.llamar('moverTareaAPlan', [id, planProyecto, colProyecto, ''], tokens.admin);
  assert.equal(sim.llamar('obtenerAcuerdo', [id], tokens.admin).acuerdo.ID_Proyecto, idProyecto);
  sim.llamar('moverTareaAPlan', [id, destino, colDestino, ''], tokens.admin);
  const a = sim.llamar('obtenerAcuerdo', [id], tokens.admin).acuerdo;
  assert.equal(a.ID_Plan, destino);
  assert.equal(a.ID_Proyecto, idProyecto);
});

test('rechaza roles sin permiso, mismo plan, plan archivado, columna ajena, plan donde no es miembro y versión vieja', () => {
  const { sim, tokens, id, origen, colOrigen, destino, colDestino, ajeno, colAjeno } = escenario();
  sim.llamar('actualizarAsignados', [id, ['jef@ejemplo.com', 'lector@ejemplo.com', 'op.a@ejemplo.com']], tokens.operadorA);
  assert.throws(() => sim.llamar('moverTareaAPlan', [id, destino, colDestino, ''], tokens.jefatura), /permisos/);
  assert.throws(() => sim.llamar('moverTareaAPlan', [id, destino, colDestino, ''], tokens.lector), /permisos/);
  assert.throws(() => sim.llamar('moverTareaAPlan', [id, origen, colOrigen, ''], tokens.operadorA), /ya está en ese plan/);
  assert.throws(() => sim.llamar('moverTareaAPlan', [id, destino, colAjeno, ''], tokens.operadorA), /no pertenece/);
  assert.throws(() => sim.llamar('moverTareaAPlan', [id, ajeno, colAjeno, ''], tokens.operadorA), /miembros|acceso/);
  assert.throws(() => sim.llamar('moverTareaAPlan', [id, destino, colDestino, '2000-01-01 00:00:00'], tokens.operadorA), /Otra persona/);
  sim.llamar('archivarPlan', [destino, true], tokens.operadorA);
  assert.throws(() => sim.llamar('moverTareaAPlan', [id, destino, colDestino, ''], tokens.operadorA), /archivado/);
  assert.equal(sim.llamar('obtenerAcuerdo', [id], tokens.operadorA).acuerdo.ID_Plan, origen, 'no se movió');
});

test('un Operador no mueve una tarea cerrada; el Administrador sí', () => {
  const { sim, tokens, id, destino, colDestino } = escenario();
  sim.llamar('actualizarAcuerdo', [id, { estatus: 'Cumplido', avance: 100, comentarioCambio: 'Listo' }], tokens.admin);
  assert.throws(() => sim.llamar('moverTareaAPlan', [id, destino, colDestino, ''], tokens.operadorA), /cerrada/);
  assert.equal(sim.llamar('moverTareaAPlan', [id, destino, colDestino, ''], tokens.admin).success, true);
});

test('listarPlanesDestino devuelve solo planes activos donde puede crear tareas, sin el actual, con sus columnas', () => {
  const { sim, tokens, id, origen, destino, ajeno, planProyecto } = escenario();
  const ids = Array.from(sim.llamar('listarPlanesDestino', [id], tokens.operadorA), p => p.ID_Plan);
  assert.ok(ids.includes(destino));
  assert.ok(!ids.includes(origen), 'sin el plan actual');
  assert.ok(!ids.includes(ajeno), 'sin planes donde no es miembro');
  assert.ok(!ids.includes(planProyecto), 'sin planes de proyecto ajenos');
  const d = sim.llamar('listarPlanesDestino', [id], tokens.operadorA).find(p => p.ID_Plan === destino);
  assert.ok(d.columnas.length >= 1 && d.columnas[0].ID_Columna && d.columnas[0].Nombre);
  assert.ok(Array.from(sim.llamar('listarPlanesDestino', [id], tokens.admin), p => p.ID_Plan).includes(ajeno), 'el Administrador ve todos');
  assert.throws(() => sim.llamar('listarPlanesDestino', [id], tokens.lector), /permisos/);
});

// ---------------------------------------------------------------
// Cliente
// ---------------------------------------------------------------
function detalle(mover) {
  return { acuerdo: { ID_Acuerdo: 'T1', Título: 'Tarea', Descripción_Acuerdo: 'd', Estatus: 'Pendiente', Avance: 0, Version: 'v1', ID_Plan: 'P1', ID_Columna: 'C1' },
    plan: { ID_Plan: 'P1', Nombre: 'Origen', Color: '#198754' }, columnas: [{ ID_Columna: 'C1', Nombre: 'Por hacer' }],
    asignados: [], etiquetas: [], etiquetasPlan: [], checklist: [], adjuntos: [], comentarios: [], notificaciones: [], transicionesPermitidas: [],
    permisos: { editar: true, gestionar: mover, mover: mover, adminPlan: false } };
}

test('el botón "Mover a otro plan" solo aparece con permiso; el modal lista destinos y envía la acción', () => {
  const destinos = [{ ID_Plan: 'P2', Nombre: XSS, Color: '#0d6efd', columnas: [{ ID_Columna: 'C2', Nombre: 'Entrada' }, { ID_Columna: 'C3', Nombre: XSS }] }];
  const sin = cargarApp(OPERADOR, { obtenerAcuerdo: detalle(false) });
  sin.navegarA('detalle-acuerdo', 'T1');
  assert.equal(sin.document.querySelector('.btn-mover-plan'), null);

  const w = cargarApp(OPERADOR, { obtenerAcuerdo: detalle(true), listarPlanesDestino: destinos, moverTareaAPlan: { success: true, version: 'v2' } });
  w.navegarA('detalle-acuerdo', 'T1');
  const doc = w.document;
  doc.querySelector('.btn-mover-plan').click();
  const selPlan = doc.getElementById('mover-plan-destino');
  assert.equal(selPlan.options.length, 2, 'placeholder + 1 plan');
  selPlan.value = 'P2';
  selPlan.dispatchEvent(new w.Event('change'));
  const selCol = doc.getElementById('mover-plan-columna');
  assert.deepEqual(Array.from(selCol.options, o => o.value), ['C2', 'C3']);
  selCol.value = 'C3';
  const antes = w.__llamadas.filter(l => l.accion === 'obtenerAcuerdo').length;
  doc.getElementById('btn-confirmar-mover-plan').click();
  const ll = w.__llamadas.find(l => l.accion === 'moverTareaAPlan');
  assert.deepEqual(Array.from(ll.args), ['T1', 'P2', 'C3', 'v1']);
  assert.ok(w.__llamadas.filter(l => l.accion === 'obtenerAcuerdo').length > antes, 'recarga el detalle');
  sinInyeccion(w);
});

test('no se puede sacar una tarea de un plan archivado (hay que reactivarlo)', () => {
  const { sim, tokens, id, origen, destino, colDestino } = escenario();
  sim.llamar('archivarPlan', [origen, true], tokens.operadorA);
  assert.throws(() => sim.llamar('moverTareaAPlan', [id, destino, colDestino, ''], tokens.operadorA), /archivado/);
  assert.throws(() => sim.llamar('moverTareaAPlan', [id, destino, colDestino, ''], tokens.admin), /archivado/);
  assert.equal(sim.llamar('obtenerAcuerdo', [id], tokens.admin).acuerdo.ID_Plan, origen);
  assert.equal(sim.llamar('obtenerAcuerdo', [id], tokens.admin).etiquetas.length, 1, 'no se borraron las etiquetas');
});
