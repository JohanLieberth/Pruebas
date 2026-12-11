/**
 * Pruebas de la migración de acuerdos existentes a planes (migrarAPlanner).
 */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { sistemaConUsuarios } = require('./ayudantes');

function filas(hoja) {
  const [enc, ...resto] = hoja.datos;
  return resto.filter(f => f.some(v => v !== '' && v !== undefined))
    .map(f => Object.fromEntries(enc.map((h, i) => [h, f[i] === undefined ? '' : f[i]])));
}

/** Escribe una fila "de antes" (sin datos de planner) por nombre de columna. */
function filaAntigua(sim, nombreHoja, valores) {
  const hoja = sim.hoja(nombreHoja);
  hoja.appendRow(hoja.datos[0].map(h => (h in valores ? valores[h] : '')));
}

/** Base con datos previos a la Fase 1: 2 proyectos y 5 acuerdos sin plan. */
function baseAntigua() {
  const ctx = sistemaConUsuarios();
  const { sim } = ctx;
  filaAntigua(sim, 'Proyectos', { ID_Proyecto: 'PRY-A', Nombre_Proyecto: 'Proyecto A', Estatus: 'Activo', Creado_Por: 'op.a@ejemplo.com' });
  filaAntigua(sim, 'Proyectos', { ID_Proyecto: 'PRY-B', Nombre_Proyecto: 'Proyecto B', Estatus: 'Activo', Creado_Por: sim.propietario });
  const base = { Tipo: 'Acuerdo', Prioridad: 'Media', Estatus: 'Pendiente', Creado_Por: sim.propietario, Fecha_Creación: '2026-11-01 10:00:00', Fecha_Modificación: '2026-11-01 10:00:00' };
  filaAntigua(sim, 'Acuerdos', Object.assign({}, base, { ID_Acuerdo: 'ACU-1', Origen: 'Minuta', Folio_Minuta: 'MIN-2026-001', ID_Proyecto: 'PRY-A', Descripción_Acuerdo: 'Segundo por fecha', Fecha_Límite: '2027-02-01', Subdirección_Asignada: 'Subdirección de Recursos Humanos', Responsables: 'op.a@ejemplo.com, Fulano Desconocido' }));
  filaAntigua(sim, 'Acuerdos', Object.assign({}, base, { ID_Acuerdo: 'ACU-2', Origen: 'Minuta', Folio_Minuta: 'MIN-2026-001', ID_Proyecto: 'PRY-A', Descripción_Acuerdo: 'Primero por fecha', Fecha_Límite: '2027-01-01', Subdirección_Asignada: 'Subdirección de Recursos Humanos, Subdirección de Servicios Internos', Responsables: 'Mtra. Ana Carolina Hidalgo Ortiz' }));
  filaAntigua(sim, 'Acuerdos', Object.assign({}, base, { ID_Acuerdo: 'ACU-IND-3', Origen: 'Individual', ID_Proyecto: 'PRY-B', Descripción_Acuerdo: 'Individual B', Fecha_Límite: '2027-03-01', Subdirección_Asignada: 'Subdirección de Servicios Internos', Responsables: 'op.b@ejemplo.com' }));
  filaAntigua(sim, 'Acuerdos', Object.assign({}, base, { ID_Acuerdo: 'ACU-IND-4', Origen: 'Individual', ID_Proyecto: '', Descripción_Acuerdo: 'Sin proyecto', Fecha_Límite: '2027-04-01', Subdirección_Asignada: 'Subdirección de Servicios Internos', Responsables: 'Fulano Desconocido' }));
  filaAntigua(sim, 'Acuerdos', Object.assign({}, base, { ID_Acuerdo: 'ACU-5', Origen: 'Minuta', ID_Proyecto: 'PRY-BORRADO', Descripción_Acuerdo: 'Proyecto borrado', Fecha_Límite: '2027-05-01', Subdirección_Asignada: 'Subdirección de Servicios Internos', Responsables: '' }));
  return ctx;
}

function migrar(sim) {
  sim.comoEditor();
  const r = sim.ctx.migrarAPlanner();
  sim.comoVisitante();
  return r;
}

const acuerdo = (sim, id) => filas(sim.hoja('Acuerdos')).find(a => a.ID_Acuerdo === id);
const plan = (sim, id) => filas(sim.hoja('Planes')).find(p => p.ID_Plan === id);
const columna = (sim, id) => filas(sim.hoja('Columnas')).find(c => c.ID_Columna === id);

test('migra proyectos, sin proyecto y proyecto inexistente', () => {
  const { sim } = baseAntigua();
  const r = migrar(sim);
  assert.equal(r.planes, 3);
  assert.equal(r.tareas, 5);
  assert.equal(plan(sim, acuerdo(sim, 'ACU-1').ID_Plan).Nombre, 'Proyecto A');
  assert.equal(plan(sim, acuerdo(sim, 'ACU-IND-3').ID_Plan).Nombre, 'Proyecto B');
  assert.equal(plan(sim, acuerdo(sim, 'ACU-IND-4').ID_Plan).Nombre, 'Acuerdos sin proyecto');
  assert.equal(plan(sim, acuerdo(sim, 'ACU-5').ID_Plan).Nombre, 'Acuerdos sin proyecto');
  assert.ok(sim.logs.some(l => l.includes('sinResolver')), 'escribe el resumen en el registro');
});

test('cada tarea queda en la columna de su origen con título y orden por fecha', () => {
  const { sim } = baseAntigua();
  migrar(sim);
  assert.equal(columna(sim, acuerdo(sim, 'ACU-1').ID_Columna).Nombre, 'Acuerdos de minuta');
  assert.equal(columna(sim, acuerdo(sim, 'ACU-IND-3').ID_Columna).Nombre, 'Acuerdos individuales');
  assert.equal(Number(acuerdo(sim, 'ACU-2').Orden_Columna), 1000, 'la fecha más próxima va primero');
  assert.equal(Number(acuerdo(sim, 'ACU-1').Orden_Columna), 2000);
  assert.equal(acuerdo(sim, 'ACU-1').Título, '', 'el título derivado no se guarda');
});

test('responsables a asignaciones y sinResolver', () => {
  const { sim } = baseAntigua();
  const r = migrar(sim);
  const asig = filas(sim.hoja('Asignaciones'));
  assert.deepEqual(asig.filter(a => a.ID_Acuerdo === 'ACU-1').map(a => a.Correo), ['op.a@ejemplo.com']);
  assert.deepEqual(asig.filter(a => a.ID_Acuerdo === 'ACU-2').map(a => a.Correo), ['ana.hidalgo@merida.gob.mx']);
  assert.deepEqual(Array.from(r.sinResolver), ['Fulano Desconocido']);
  assert.equal(r.asignaciones, 3);
});

test('miembros por subdirección y propietario del proyecto', () => {
  const { sim } = baseAntigua();
  migrar(sim);
  const idPlanA = acuerdo(sim, 'ACU-1').ID_Plan;
  const miembros = filas(sim.hoja('Miembros_Plan')).filter(m => m.ID_Plan === idPlanA).map(m => [m.Tipo, m.Valor, m.Rol_Plan]);
  assert.deepEqual(miembros.sort(), [
    ['Subdirección', 'Subdirección de Recursos Humanos', 'Miembro'],
    ['Subdirección', 'Subdirección de Servicios Internos', 'Miembro'],
    ['Usuario', 'op.a@ejemplo.com', 'Propietario']
  ]);
});

test('idempotente', () => {
  const { sim } = baseAntigua();
  migrar(sim);
  const conteo = () => ['Planes', 'Columnas', 'Miembros_Plan', 'Asignaciones'].map(h => filas(sim.hoja(h)).length);
  const antes = conteo();
  const r2 = migrar(sim);
  assert.deepEqual(conteo(), antes);
  assert.equal(r2.tareas, 0);
  assert.equal(r2.planes, 0);
  assert.equal(r2.asignaciones, 0);
});

test('respeta tareas ya ubicadas', () => {
  const { sim } = baseAntigua();
  migrar(sim);
  const a1 = acuerdo(sim, 'ACU-1');
  const otraCol = filas(sim.hoja('Columnas')).find(c => c.ID_Plan === a1.ID_Plan && c.ID_Columna !== a1.ID_Columna);
  const hoja = sim.hoja('Acuerdos');
  const ci = hoja.datos[0].indexOf('ID_Columna');
  hoja.datos.find(f => f[0] === 'ACU-1')[ci] = otraCol.ID_Columna;
  migrar(sim);
  assert.equal(acuerdo(sim, 'ACU-1').ID_Columna, otraCol.ID_Columna);
});

test('visitante anónimo no puede migrar', () => {
  const { sim } = baseAntigua();
  sim.comoVisitante();
  assert.throws(() => sim.ctx.migrarAPlanner(), /editor/);
});

test('la interfaz actual sigue funcionando tras migrar', () => {
  const { sim, tokens } = baseAntigua();
  migrar(sim);
  assert.ok(sim.llamar('listarAcuerdos', [], tokens.admin).length >= 5);
  assert.ok(sim.llamar('listarAcuerdos', [], tokens.operadorB).some(a => a.ID_Acuerdo === 'ACU-IND-3'));
  assert.equal(sim.llamar('obtenerAcuerdo', ['ACU-1'], tokens.admin).acuerdo.Título, 'Segundo por fecha');
  assert.equal(sim.llamar('actualizarAcuerdo', ['ACU-IND-3', { estatus: 'En Proceso', avance: 20 }], tokens.operadorB).success, true);
  const m = sim.llamar('crearMinuta', [{ idProyecto: 'PRY-A', nombreReunion: 'Seguimiento', asistencia: [], ordenDelDia: [], acuerdos: [{ descripcionAcuerdo: 'Nuevo', prioridad: 'Media' }] }], tokens.admin);
  const nuevo = sim.llamar('listarAcuerdos', [{ folioMinuta: m.folio }], tokens.admin).find(a => a.Descripción_Acuerdo === 'Nuevo');
  assert.equal(nuevo.ID_Plan, acuerdo(sim, 'ACU-1').ID_Plan);
  assert.equal(nuevo.Orden_Columna, 3000);
  assert.equal(sim.llamar('obtenerKPIsDashboard', [], tokens.admin).totalAcuerdos, 6);
});
