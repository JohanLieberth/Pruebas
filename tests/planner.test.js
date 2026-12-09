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

// ---------------------------------------------------------------
// Tarea 4: plan y columna automáticos
// ---------------------------------------------------------------
function filasComoObjetos(hoja) {
  const [enc, ...filas] = hoja.datos;
  return filas.filter(f => f.some(v => v !== '')).map(f => Object.fromEntries(enc.map((h, i) => [h, f[i] === undefined ? '' : f[i]])));
}

test('crear proyecto crea su plan con dos columnas y propietario', () => {
  const { sim, tokens } = sistemaConUsuarios();
  const r = sim.llamar('crearProyecto', [{ nombreProyecto: 'Modernización', descripcion: 'TI' }], tokens.admin);
  const planes = filasComoObjetos(sim.hoja('Planes')).filter(p => p.ID_Proyecto === r.idProyecto);
  assert.equal(planes.length, 1);
  assert.equal(planes[0].Nombre, 'Modernización');
  assert.equal(planes[0].Origen, 'Proyecto');
  assert.equal(planes[0].Estatus, 'Activo');
  const cols = filasComoObjetos(sim.hoja('Columnas')).filter(c => c.ID_Plan === planes[0].ID_Plan);
  assert.deepEqual(cols.map(c => [c.Nombre, Number(c.Orden)]), [['Acuerdos de minuta', 1000], ['Acuerdos individuales', 2000]]);
  const miembros = filasComoObjetos(sim.hoja('Miembros_Plan')).filter(m => m.ID_Plan === planes[0].ID_Plan);
  assert.deepEqual(miembros.map(m => [m.Tipo, m.Valor, m.Rol_Plan]), [['Usuario', sim.propietario, 'Propietario']]);
});

test('acuerdo individual sin proyecto cae en "Acuerdos sin proyecto" con orden 1000, 2000', () => {
  const { sim, tokens } = sistemaConUsuarios();
  const id1 = crearAcuerdoAdmin(sim, tokens);
  const id2 = crearAcuerdoAdmin(sim, tokens);
  const a1 = sim.llamar('obtenerAcuerdo', [id1], tokens.admin).acuerdo;
  const a2 = sim.llamar('obtenerAcuerdo', [id2], tokens.admin).acuerdo;
  const plan = filasComoObjetos(sim.hoja('Planes')).find(p => p.ID_Plan === a1.ID_Plan);
  assert.equal(plan.Nombre, 'Acuerdos sin proyecto');
  const col = filasComoObjetos(sim.hoja('Columnas')).find(c => c.ID_Columna === a1.ID_Columna);
  assert.equal(col.Nombre, 'Acuerdos individuales');
  assert.equal(a1.Orden_Columna, 1000);
  assert.equal(a2.Orden_Columna, 2000);
  assert.equal(a2.ID_Plan, a1.ID_Plan);
});

test('acuerdo de minuta con proyecto cae en el plan del proyecto / "Acuerdos de minuta"', () => {
  const { sim, tokens } = sistemaConUsuarios();
  const pr = sim.llamar('crearProyecto', [{ nombreProyecto: 'Obra' }], tokens.admin);
  const m = sim.llamar('crearMinuta', [{ idProyecto: pr.idProyecto, nombreReunion: 'Comité', asistencia: [], ordenDelDia: [],
    acuerdos: [{ descripcionAcuerdo: 'A1', prioridad: 'Media' }, { descripcionAcuerdo: 'A2', prioridad: 'Media' }] }], tokens.admin);
  const acus = sim.llamar('listarAcuerdos', [{ folioMinuta: m.folio }], tokens.admin);
  const plan = filasComoObjetos(sim.hoja('Planes')).find(p => p.ID_Proyecto === pr.idProyecto);
  assert.ok(acus.every(a => a.ID_Plan === plan.ID_Plan));
  const col = filasComoObjetos(sim.hoja('Columnas')).find(c => c.ID_Columna === acus[0].ID_Columna);
  assert.equal(col.Nombre, 'Acuerdos de minuta');
  assert.deepEqual(acus.map(a => a.Orden_Columna).sort(), [1000, 2000]);
});

test('asegurarPlanParaProyecto_ es idempotente', () => {
  const { sim, tokens } = sistemaConUsuarios();
  const pr = sim.llamar('crearProyecto', [{ nombreProyecto: 'Obra' }], tokens.admin);
  sim.ctx.invalidarTodasLasTablas_();
  sim.ctx.asegurarPlanParaProyecto_(pr.idProyecto, sim.propietario);
  sim.ctx.invalidarTodasLasTablas_();
  sim.ctx.asegurarPlanParaProyecto_(pr.idProyecto, sim.propietario);
  const planes = filasComoObjetos(sim.hoja('Planes')).filter(p => p.ID_Proyecto === pr.idProyecto);
  assert.equal(planes.length, 1);
  assert.equal(filasComoObjetos(sim.hoja('Columnas')).filter(c => c.ID_Plan === planes[0].ID_Plan).length, 2);
});

test('derivarTitulo_ corta en palabra completa', () => {
  const sim = crearSimulador();
  const largo = 'Revisar los contratos de mantenimiento vehicular de la central y preparar el informe trimestral para Dirección';
  const t = sim.ctx.derivarTitulo_(largo);
  assert.ok(t.length <= 80, t.length);
  assert.ok(largo.startsWith(t));
  assert.equal(largo[t.length], ' ');
  assert.equal(sim.ctx.derivarTitulo_('Corto'), 'Corto');
  assert.equal(sim.ctx.derivarTitulo_('x'.repeat(100)).length, 80);
});

test('título mayor a 120 se rechaza; título se guarda y se presenta', () => {
  const { sim, tokens } = sistemaConUsuarios();
  assert.throws(() => crearAcuerdoAdmin(sim, tokens, { titulo: 'a'.repeat(121) }), /120 caracteres/);
  const id = crearAcuerdoAdmin(sim, tokens, { titulo: 'Contratos 2027' });
  assert.equal(sim.llamar('obtenerAcuerdo', [id], tokens.admin).acuerdo.Título, 'Contratos 2027');
  const id2 = crearAcuerdoAdmin(sim, tokens, { descripcionAcuerdo: 'Sin título explícito' });
  assert.equal(sim.llamar('obtenerAcuerdo', [id2], tokens.admin).acuerdo.Título, 'Sin título explícito');
});

test('cambiar ID_Proyecto mueve la tarea al plan del nuevo proyecto', () => {
  const { sim, tokens } = sistemaConUsuarios();
  const id = crearAcuerdoAdmin(sim, tokens);
  const pr = sim.llamar('crearProyecto', [{ nombreProyecto: 'Destino' }], tokens.admin);
  sim.llamar('actualizarAcuerdo', [id, { idProyecto: pr.idProyecto }], tokens.admin);
  const a = sim.llamar('obtenerAcuerdo', [id], tokens.admin).acuerdo;
  const plan = filasComoObjetos(sim.hoja('Planes')).find(p => p.ID_Proyecto === pr.idProyecto);
  assert.equal(a.ID_Plan, plan.ID_Plan);
  const col = filasComoObjetos(sim.hoja('Columnas')).find(c => c.ID_Columna === a.ID_Columna);
  assert.equal(col.Nombre, 'Acuerdos individuales');
});

test('actualizar proyecto sincroniza el nombre de su plan', () => {
  const { sim, tokens } = sistemaConUsuarios();
  const pr = sim.llamar('crearProyecto', [{ nombreProyecto: 'Viejo' }], tokens.admin);
  sim.llamar('actualizarProyecto', [pr.idProyecto, { nombreProyecto: 'Nuevo', descripcion: 'd' }], tokens.admin);
  const plan = filasComoObjetos(sim.hoja('Planes')).find(p => p.ID_Proyecto === pr.idProyecto);
  assert.equal(plan.Nombre, 'Nuevo');
  assert.equal(plan.Descripción, 'd');
});
