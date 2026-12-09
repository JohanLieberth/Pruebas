/**
 * Pruebas del Planner (Fase 1): esquema, asignaciones, planes y columnas.
 */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { crearSimulador } = require('./simulador-gas');
const { sistemaConUsuarios, crearAcuerdoAdmin } = require('./ayudantes');

const ESQUEMA_PLANNER = {
  Planes: ['ID_Plan', 'Nombre', 'Descripción', 'Color', 'Origen', 'ID_Proyecto', 'Estatus', 'Creado_Por', 'Fecha_Creación'],
  Columnas: ['ID_Columna', 'ID_Plan', 'Nombre', 'Orden'],
  Miembros_Plan: ['ID_Plan', 'Tipo', 'Valor', 'Rol_Plan'],
  Asignaciones: ['ID_Acuerdo', 'Correo', 'Fecha_Asignación', 'Asignado_Por'],
  Checklist: ['ID_Item', 'ID_Acuerdo', 'Texto', 'Completado', 'Orden', 'Completado_Por', 'Fecha_Completado'],
  Etiquetas: ['ID_Etiqueta', 'ID_Plan', 'Nombre', 'Color'],
  Etiquetas_Tarea: ['ID_Acuerdo', 'ID_Etiqueta'],
  Adjuntos: ['ID_Adjunto', 'ID_Acuerdo', 'Nombre', 'ID_Archivo_Drive', 'Tamaño', 'Subido_Por', 'Fecha']
};

// ---------------------------------------------------------------
// Tarea 2: esquema
// ---------------------------------------------------------------
test('setup crea las hojas del planner con sus encabezados', () => {
  const sim = crearSimulador();
  sim.comoEditor();
  sim.ctx.setup();
  for (const [hoja, encabezados] of Object.entries(ESQUEMA_PLANNER)) {
    assert.ok(sim.hoja(hoja), 'falta la hoja ' + hoja);
    assert.deepEqual(Array.from(sim.hoja(hoja).datos[0]), encabezados, hoja);
  }
  const acu = Array.from(sim.hoja('Acuerdos').datos[0]);
  assert.deepEqual(acu.slice(-4), ['ID_Plan', 'ID_Columna', 'Orden_Columna', 'Título']);
});

test('setup sobre una base existente agrega columnas sin perder datos', () => {
  const sim = crearSimulador();
  sim.comoEditor();
  const ss = sim.ctx.SpreadsheetApp.getActiveSpreadsheet();
  const viejos = ['ID_Acuerdo', 'Folio_Minuta', 'Tipo', 'Descripción_Acuerdo'];
  ss.insertSheet('Acuerdos').appendRow(viejos);
  sim.hoja('Acuerdos').appendRow(['ACU-VIEJO-001', '', 'Acuerdo', 'Algo previo']);
  sim.ctx.setup();
  assert.equal(sim.hoja('Acuerdos').datos[1][0], 'ACU-VIEJO-001');
  assert.ok(sim.hoja('Acuerdos').datos[0].includes('Título'));
});

// ---------------------------------------------------------------
// Tarea 3: asignaciones
// ---------------------------------------------------------------
test('nombre con coma se resuelve', () => {
  const sim = crearSimulador();
  sim.comoEditor();
  sim.ctx.setup();
  const r = sim.ctx.correosDeLista_('Licda. María Cecilia Ruiz del Hoyo Cervera, Mtra., Lic. Joaquín Gustavo Chan Espinosa');
  assert.deepEqual(Array.from(r), ['maria.ruizdelhoyo@merida.gob.mx', 'joaquin.chane@merida.gob.mx']);
});

test('crear acuerdo crea asignaciones', () => {
  const { sim, tokens } = sistemaConUsuarios();
  const id = crearAcuerdoAdmin(sim, tokens, { responsables: 'op.a@ejemplo.com, Mtra. Ana Carolina Hidalgo Ortiz' });
  sim.ctx.invalidarTodasLasTablas_();
  assert.deepEqual(Array.from(sim.ctx.asignadosDe_(id)), ['op.a@ejemplo.com', 'ana.hidalgo@merida.gob.mx']);
});

test('asignación da visibilidad', () => {
  const { sim, tokens } = sistemaConUsuarios();
  const id = crearAcuerdoAdmin(sim, tokens, { responsables: 'op.b@ejemplo.com' });
  assert.ok(!sim.llamar('listarAcuerdos', [], tokens.operadorA).some(a => a.ID_Acuerdo === id));
  sim.hoja('Asignaciones').appendRow([id, 'op.a@ejemplo.com', '2026-12-09 10:00:00', 'admin']);
  sim.ctx.invalidarTodasLasTablas_();
  assert.ok(sim.llamar('listarAcuerdos', [], tokens.operadorA).some(a => a.ID_Acuerdo === id));
  assert.equal(sim.llamar('agregarComentario', [id, 'Voy en ello'], tokens.operadorA).success, true);
});

test('editar responsables resincroniza', () => {
  const { sim, tokens } = sistemaConUsuarios();
  const id = crearAcuerdoAdmin(sim, tokens, { responsables: 'op.a@ejemplo.com, op.b@ejemplo.com' });
  sim.llamar('actualizarAcuerdo', [id, { responsables: 'op.b@ejemplo.com' }], tokens.admin);
  sim.ctx.invalidarTodasLasTablas_();
  assert.deepEqual(Array.from(sim.ctx.asignadosDe_(id)), ['op.b@ejemplo.com']);
  assert.equal(sim.hoja('Asignaciones').datos.slice(1).filter(f => f[0] === id).length, 1);
});

test('recordatorio incluye asignados', () => {
  const { sim, tokens } = sistemaConUsuarios();
  const id = crearAcuerdoAdmin(sim, tokens, { responsables: 'op.b@ejemplo.com' });
  sim.hoja('Asignaciones').appendRow([id, 'lector@ejemplo.com', '2026-12-09 10:00:00', 'admin']);
  sim.ctx.invalidarTodasLasTablas_();
  sim.correos.length = 0;
  sim.llamar('enviarRecordatorioManualAcuerdo', [id], tokens.admin);
  assert.match(sim.correos[0].to, /lector@ejemplo\.com/);
});
