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

// ---------------------------------------------------------------
// Tarea 6: permisos y acciones de planes
// ---------------------------------------------------------------
/** Mueve una tarea a un plan/columna escribiendo directo en la hoja. */
function moverEnHoja(sim, idAcuerdo, idPlan, idColumna) {
  const hoja = sim.hoja('Acuerdos');
  const enc = hoja.datos[0];
  const fila = hoja.datos.find(f => f[0] === idAcuerdo);
  fila[enc.indexOf('ID_Plan')] = idPlan;
  fila[enc.indexOf('ID_Columna')] = idColumna;
}

test('Operador crea plan y queda propietario con su subdirección como miembro', () => {
  const { sim, tokens } = sistemaConUsuarios();
  const r = sim.llamar('crearPlan', [{ nombre: 'Trabajo diario RH', color: '#198754' }], tokens.operadorA);
  const p = sim.llamar('obtenerPlan', [r.idPlan], tokens.operadorA);
  assert.equal(p.rol, 'Propietario');
  assert.equal(p.puedeAdministrar, true);
  assert.equal(p.plan.Origen, 'Libre');
  assert.deepEqual(Array.from(p.columnas, c => c.Nombre), ['Tareas pendientes']);
  assert.deepEqual(Array.from(p.miembros, m => [m.Tipo, m.Valor, m.Rol_Plan]).sort(), [
    ['Subdirección', 'Subdirección de Recursos Humanos', 'Miembro'],
    ['Usuario', 'op.a@ejemplo.com', 'Propietario']
  ]);
});

test('Jefatura y Lector no pueden crear planes', () => {
  const { sim, tokens } = sistemaConUsuarios();
  assert.throws(() => sim.llamar('crearPlan', [{ nombre: 'X' }], tokens.jefatura), /permisos/);
  assert.throws(() => sim.llamar('crearPlan', [{ nombre: 'X' }], tokens.lector), /permisos/);
});

test('nombre de plan vacío o > 100 se rechaza; "=SUMA(1)" se guarda como texto', () => {
  const { sim, tokens } = sistemaConUsuarios();
  assert.throws(() => sim.llamar('crearPlan', [{ nombre: '   ' }], tokens.admin), /obligatorio/);
  assert.throws(() => sim.llamar('crearPlan', [{ nombre: 'x'.repeat(101) }], tokens.admin), /100 caracteres/);
  const r = sim.llamar('crearPlan', [{ nombre: '=SUMA(1)' }], tokens.admin);
  assert.equal(sim.formulasInyectadas.length, 0);
  assert.equal(sim.llamar('obtenerPlan', [r.idPlan], tokens.admin).plan.Nombre, '=SUMA(1)');
});

test('color fuera de la paleta se rechaza', () => {
  const { sim, tokens } = sistemaConUsuarios();
  assert.throws(() => sim.llamar('crearPlan', [{ nombre: 'X', color: 'red;background:url(x)' }], tokens.admin), /Color no válido/);
});

test('ser miembro no amplía visibilidad', () => {
  const { sim, tokens } = sistemaConUsuarios();
  const r = sim.llamar('crearPlan', [{ nombre: 'Compartido' }], tokens.admin);
  const p = sim.llamar('obtenerPlan', [r.idPlan], tokens.admin);
  sim.llamar('actualizarMiembrosPlan', [r.idPlan, [
    { tipo: 'Usuario', valor: sim.propietario, rolPlan: 'Propietario' },
    { tipo: 'Subdirección', valor: 'Subdirección de Recursos Humanos', rolPlan: 'Miembro' }
  ]], tokens.admin);
  const ajena = crearAcuerdoAdmin(sim, tokens); // asignada a Servicios Internos
  const propia = crearAcuerdoAdmin(sim, tokens, { subdireccionAsignada: ['Subdirección de Recursos Humanos'], responsables: 'op.a@ejemplo.com' });
  moverEnHoja(sim, ajena, r.idPlan, p.columnas[0].ID_Columna);
  moverEnHoja(sim, propia, r.idPlan, p.columnas[0].ID_Columna);

  assert.ok(sim.llamar('listarPlanes', [], tokens.operadorA).some(x => x.ID_Plan === r.idPlan));
  const vista = sim.llamar('obtenerPlan', [r.idPlan], tokens.operadorA);
  assert.deepEqual(Array.from(vista.tareas, t => t.ID_Acuerdo), [propia]);
  assert.deepEqual(Array.from(vista.tareas[0].Asignados), ['op.a@ejemplo.com']);
  assert.equal(vista.miembros, undefined, 'un miembro no ve la lista de miembros');
  const enLista = sim.llamar('listarPlanes', [], tokens.operadorA).find(x => x.ID_Plan === r.idPlan);
  assert.equal(enLista.totalTareas, 1);
  assert.equal(sim.llamar('obtenerPlan', [r.idPlan], tokens.admin).tareas.length, 2);
});

test('plan ajeno sin tareas visibles no aparece y obtenerPlan lo niega', () => {
  const { sim, tokens } = sistemaConUsuarios();
  const r = sim.llamar('crearPlan', [{ nombre: 'Privado de B' }], tokens.operadorB);
  assert.ok(!sim.llamar('listarPlanes', [], tokens.operadorA).some(x => x.ID_Plan === r.idPlan));
  assert.throws(() => sim.llamar('obtenerPlan', [r.idPlan], tokens.operadorA), /sin acceso/);
  assert.throws(() => sim.llamar('obtenerPlan', ['PLN-NO-EXISTE'], tokens.operadorA), /sin acceso/);
});

test('Operador no administra un plan del que no es propietario', () => {
  const { sim, tokens } = sistemaConUsuarios();
  const r = sim.llamar('crearPlan', [{ nombre: 'De A' }], tokens.operadorA);
  // B es miembro (por subdirección) pero no propietario
  sim.llamar('actualizarMiembrosPlan', [r.idPlan, [
    { tipo: 'Usuario', valor: 'op.a@ejemplo.com', rolPlan: 'Propietario' },
    { tipo: 'Subdirección', valor: 'Subdirección de Servicios Internos', rolPlan: 'Miembro' }
  ]], tokens.operadorA);
  assert.equal(sim.llamar('obtenerPlan', [r.idPlan], tokens.operadorB).puedeAdministrar, false);
  assert.throws(() => sim.llamar('actualizarPlan', [r.idPlan, { nombre: 'Hackeado' }], tokens.operadorB), /sin acceso/);
  assert.throws(() => sim.llamar('archivarPlan', [r.idPlan, true], tokens.operadorB), /sin acceso/);
  assert.throws(() => sim.llamar('actualizarMiembrosPlan', [r.idPlan, [{ tipo: 'Usuario', valor: 'op.b@ejemplo.com', rolPlan: 'Propietario' }]], tokens.operadorB), /sin acceso/);
});

test('actualizarMiembrosPlan valida usuario activo, subdirección existente y al menos un propietario', () => {
  const { sim, tokens } = sistemaConUsuarios();
  const r = sim.llamar('crearPlan', [{ nombre: 'P' }], tokens.admin);
  const prop = { tipo: 'Usuario', valor: sim.propietario, rolPlan: 'Propietario' };
  assert.throws(() => sim.llamar('actualizarMiembrosPlan', [r.idPlan, [prop, { tipo: 'Usuario', valor: 'nadie@ejemplo.com', rolPlan: 'Miembro' }]], tokens.admin), /usuario activo/);
  assert.throws(() => sim.llamar('actualizarMiembrosPlan', [r.idPlan, [prop, { tipo: 'Subdirección', valor: 'Subdirección Inventada', rolPlan: 'Miembro' }]], tokens.admin), /Subdirección no válida/);
  assert.throws(() => sim.llamar('actualizarMiembrosPlan', [r.idPlan, [{ tipo: 'Usuario', valor: 'op.a@ejemplo.com', rolPlan: 'Miembro' }]], tokens.admin), /al menos un Propietario/);
  assert.throws(() => sim.llamar('actualizarMiembrosPlan', [r.idPlan, [prop, { tipo: 'Usuario', valor: 'op.a@ejemplo.com', rolPlan: 'Jefe' }]], tokens.admin), /Rol de plan no válido/);
  assert.equal(sim.llamar('actualizarMiembrosPlan', [r.idPlan, [prop, { tipo: 'Usuario', valor: 'op.a@ejemplo.com', rolPlan: 'Lector' }]], tokens.admin).success, true);
  assert.equal(sim.llamar('obtenerPlan', [r.idPlan], tokens.operadorA).rol, 'Lector');
});

test('archivados no se listan salvo incluirArchivados', () => {
  const { sim, tokens } = sistemaConUsuarios();
  const r = sim.llamar('crearPlan', [{ nombre: 'Viejo' }], tokens.operadorA);
  sim.llamar('archivarPlan', [r.idPlan, true], tokens.operadorA);
  assert.ok(!sim.llamar('listarPlanes', [], tokens.operadorA).some(x => x.ID_Plan === r.idPlan));
  assert.ok(sim.llamar('listarPlanes', [{ incluirArchivados: true }], tokens.operadorA).some(x => x.ID_Plan === r.idPlan));
  sim.llamar('archivarPlan', [r.idPlan, false], tokens.operadorA);
  assert.ok(sim.llamar('listarPlanes', [], tokens.operadorA).some(x => x.ID_Plan === r.idPlan));
});

test('actualizarPlan de origen Proyecto actualiza el nombre del proyecto', () => {
  const { sim, tokens } = sistemaConUsuarios();
  const pr = sim.llamar('crearProyecto', [{ nombreProyecto: 'Antes' }], tokens.admin);
  const plan = sim.llamar('listarPlanes', [], tokens.admin).find(p => p.ID_Proyecto === pr.idProyecto);
  sim.llamar('actualizarPlan', [plan.ID_Plan, { nombre: 'Después', color: '#6f42c1' }], tokens.admin);
  const proy = sim.llamar('listarProyectos', [], tokens.admin).find(p => p.ID_Proyecto === pr.idProyecto);
  assert.equal(proy.Nombre_Proyecto, 'Después');
  assert.equal(sim.llamar('obtenerPlan', [plan.ID_Plan], tokens.admin).plan.Color, '#6f42c1');
});

test('las acciones nuevas no se pueden llamar sin sesión', () => {
  const { sim } = sistemaConUsuarios();
  for (const accion of ['listarPlanes', 'obtenerPlan', 'crearPlan', 'actualizarPlan', 'archivarPlan', 'actualizarMiembrosPlan']) {
    assert.throws(() => sim.llamar(accion, [], null), /Sesión no válida/, accion);
  }
});

// ---------------------------------------------------------------
// Tarea 7: columnas
// ---------------------------------------------------------------
const nombresColumnas = (sim, token, idPlan) => Array.from(sim.llamar('obtenerPlan', [idPlan], token).columnas, c => c.Nombre);

test('propietario crea, renombra y reordena columnas', () => {
  const { sim, tokens } = sistemaConUsuarios();
  const { idPlan } = sim.llamar('crearPlan', [{ nombre: 'P' }], tokens.operadorA);
  const c2 = sim.llamar('crearColumna', [idPlan, 'En revisión'], tokens.operadorA).idColumna;
  const c3 = sim.llamar('crearColumna', [idPlan, 'Hecho'], tokens.operadorA).idColumna;
  assert.deepEqual(nombresColumnas(sim, tokens.operadorA, idPlan), ['Tareas pendientes', 'En revisión', 'Hecho']);
  sim.llamar('renombrarColumna', [c2, 'Revisión Dirección'], tokens.operadorA);
  const c1 = sim.llamar('obtenerPlan', [idPlan], tokens.operadorA).columnas[0].ID_Columna;
  sim.llamar('reordenarColumnas', [idPlan, [c3, c1, c2]], tokens.operadorA);
  assert.deepEqual(nombresColumnas(sim, tokens.operadorA, idPlan), ['Hecho', 'Tareas pendientes', 'Revisión Dirección']);
});

test('nombre de columna duplicado (ignorando mayúsculas), vacío o > 100 se rechaza; "=" se guarda como texto', () => {
  const { sim, tokens } = sistemaConUsuarios();
  const { idPlan } = sim.llamar('crearPlan', [{ nombre: 'P' }], tokens.admin);
  assert.throws(() => sim.llamar('crearColumna', [idPlan, 'TAREAS PENDIENTES'], tokens.admin), /Ya existe/);
  assert.throws(() => sim.llamar('crearColumna', [idPlan, ''], tokens.admin), /obligatorio/);
  assert.throws(() => sim.llamar('crearColumna', [idPlan, 'x'.repeat(101)], tokens.admin), /100 caracteres/);
  const c = sim.llamar('crearColumna', [idPlan, '=HOY()'], tokens.admin).idColumna;
  assert.equal(sim.formulasInyectadas.length, 0);
  assert.throws(() => sim.llamar('renombrarColumna', [c, 'tareas pendientes'], tokens.admin), /Ya existe/);
});

test('reordenar con lista incompleta, repetida o con columna de otro plan se rechaza y no cambia el orden', () => {
  const { sim, tokens } = sistemaConUsuarios();
  const { idPlan } = sim.llamar('crearPlan', [{ nombre: 'P' }], tokens.admin);
  const otro = sim.llamar('crearPlan', [{ nombre: 'Q' }], tokens.admin).idPlan;
  const c2 = sim.llamar('crearColumna', [idPlan, 'B'], tokens.admin).idColumna;
  const c1 = sim.llamar('obtenerPlan', [idPlan], tokens.admin).columnas[0].ID_Columna;
  const ajena = sim.llamar('obtenerPlan', [otro], tokens.admin).columnas[0].ID_Columna;
  const antes = nombresColumnas(sim, tokens.admin, idPlan);
  assert.throws(() => sim.llamar('reordenarColumnas', [idPlan, [c2]], tokens.admin), /todas las columnas/);
  assert.throws(() => sim.llamar('reordenarColumnas', [idPlan, [c2, c2]], tokens.admin), /todas las columnas/);
  assert.throws(() => sim.llamar('reordenarColumnas', [idPlan, [c2, ajena]], tokens.admin), /todas las columnas/);
  assert.throws(() => sim.llamar('reordenarColumnas', [idPlan, [c2, c1, ajena]], tokens.admin), /todas las columnas/);
  assert.deepEqual(nombresColumnas(sim, tokens.admin, idPlan), antes);
});

test('no se elimina una columna con tareas, aunque el propietario no las vea', () => {
  const { sim, tokens } = sistemaConUsuarios();
  const { idPlan } = sim.llamar('crearPlan', [{ nombre: 'P' }], tokens.operadorA);
  const col = sim.llamar('crearColumna', [idPlan, 'Con tareas'], tokens.operadorA).idColumna;
  const ajena = crearAcuerdoAdmin(sim, tokens); // de Servicios Internos: A no la ve
  moverEnHoja(sim, ajena, idPlan, col);
  assert.equal(sim.llamar('obtenerPlan', [idPlan], tokens.operadorA).tareas.length, 0);
  assert.throws(() => sim.llamar('eliminarColumna', [col], tokens.operadorA), /tiene tareas/);
  const vacia = sim.llamar('crearColumna', [idPlan, 'Vacía'], tokens.operadorA).idColumna;
  assert.equal(sim.llamar('eliminarColumna', [vacia], tokens.operadorA).success, true);
  assert.ok(!nombresColumnas(sim, tokens.operadorA, idPlan).includes('Vacía'));
});

test('no se elimina la última columna', () => {
  const { sim, tokens } = sistemaConUsuarios();
  const { idPlan } = sim.llamar('crearPlan', [{ nombre: 'P' }], tokens.admin);
  const unica = sim.llamar('obtenerPlan', [idPlan], tokens.admin).columnas[0].ID_Columna;
  assert.throws(() => sim.llamar('eliminarColumna', [unica], tokens.admin), /al menos una columna/);
});

test('Operador no propietario no administra columnas', () => {
  const { sim, tokens } = sistemaConUsuarios();
  const { idPlan } = sim.llamar('crearPlan', [{ nombre: 'De B' }], tokens.operadorB);
  const c = sim.llamar('obtenerPlan', [idPlan], tokens.operadorB).columnas[0].ID_Columna;
  assert.throws(() => sim.llamar('crearColumna', [idPlan, 'X'], tokens.operadorA), /sin acceso/);
  assert.throws(() => sim.llamar('renombrarColumna', [c, 'X'], tokens.operadorA), /sin acceso/);
  assert.throws(() => sim.llamar('reordenarColumnas', [idPlan, [c]], tokens.operadorA), /sin acceso/);
  assert.throws(() => sim.llamar('eliminarColumna', [c], tokens.operadorA), /sin acceso/);
  assert.throws(() => sim.llamar('renombrarColumna', ['COL-NO-EXISTE', 'X'], tokens.operadorA), /sin acceso/);
});

// ---------------------------------------------------------------
// Revisión final: correcciones
// ---------------------------------------------------------------
test('la app sigue funcionando si el código nuevo se publica antes de migrar (sin hojas nuevas)', () => {
  const { sim, tokens } = sistemaConUsuarios();
  const id = crearAcuerdoAdmin(sim, tokens, { responsables: 'op.b@ejemplo.com' });
  // Simula una base previa: no existen las hojas del planner.
  for (const h of ['Planes', 'Columnas', 'Miembros_Plan', 'Asignaciones', 'Checklist', 'Etiquetas', 'Etiquetas_Tarea', 'Adjuntos']) delete sim.hojas[h];
  assert.ok(Array.isArray(Array.from(sim.llamar('listarAcuerdos', [], tokens.operadorA))));
  assert.ok(sim.llamar('listarAcuerdos', [], tokens.operadorB).some(a => a.ID_Acuerdo === id));
  assert.ok(sim.llamar('crearAcuerdo', [{ descripcionAcuerdo: 'x', prioridad: 'Media', responsables: 'op.a@ejemplo.com' }], tokens.operadorA).success);
  assert.ok(sim.llamar('crearProyecto', [{ nombreProyecto: 'P' }], tokens.admin).success);
  assert.ok(sim.llamar('obtenerKPIsDashboard', [], tokens.operadorA));
});

test('visibilidad con muchas asignaciones no recorre la hoja por cada acuerdo', () => {
  const { sim, tokens } = sistemaConUsuarios();
  const acu = sim.hoja('Acuerdos');
  const enc = acu.datos[0];
  const asig = sim.hoja('Asignaciones');
  for (let i = 0; i < 3000; i++) {
    const fila = enc.map(() => '');
    fila[enc.indexOf('ID_Acuerdo')] = 'ACU-P-' + i;
    fila[enc.indexOf('Descripción_Acuerdo')] = 'Tarea ' + i;
    fila[enc.indexOf('Estatus')] = 'Pendiente';
    fila[enc.indexOf('Subdirección_Asignada')] = 'Subdirección de Servicios Internos';
    fila[enc.indexOf('Responsables')] = 'Fulano ' + i;
    acu.datos.push(fila);
    asig.datos.push(['ACU-P-' + i, 'otro' + i + '@ejemplo.com', '', '']);
    if (i % 2) asig.datos.push(['ACU-P-' + i, 'otro.mas' + i + '@ejemplo.com', '', '']);
  }
  asig.datos.push(['ACU-P-7', 'op.a@ejemplo.com', '', '']);
  const t0 = Date.now();
  const r = sim.llamar('listarAcuerdos', [], tokens.operadorA);
  const ms = Date.now() - t0;
  assert.deepEqual(Array.from(r, a => a.ID_Acuerdo), ['ACU-P-7']);
  assert.ok(ms < 600, 'listarAcuerdos tardó ' + ms + ' ms');
});

test('el plan "Acuerdos sin proyecto" del sistema no se puede suplantar, duplicar ni archivar', () => {
  const { sim, tokens } = sistemaConUsuarios();
  // Suplantación: un Operador no puede crear un plan con el nombre reservado.
  assert.throws(() => sim.llamar('crearPlan', [{ nombre: 'Acuerdos sin proyecto' }], tokens.operadorA), /reservado/);
  // Aunque exista un plan libre con ese nombre (p. ej. creado a mano), no se usa.
  const hojaPlanes = sim.hoja('Planes');
  hojaPlanes.appendRow(['PLN-FALSO', 'Acuerdos sin proyecto', '', '#2b4c7e', 'Libre', '', 'Activo', 'op.a@ejemplo.com', '']);
  const id1 = crearAcuerdoAdmin(sim, tokens);
  const a1 = sim.llamar('obtenerAcuerdo', [id1], tokens.admin).acuerdo;
  assert.notEqual(a1.ID_Plan, 'PLN-FALSO');
  // Renombrarlo no genera un duplicado.
  sim.llamar('actualizarPlan', [a1.ID_Plan, { nombre: 'Pendientes generales' }], tokens.admin);
  const id2 = crearAcuerdoAdmin(sim, tokens);
  assert.equal(sim.llamar('obtenerAcuerdo', [id2], tokens.admin).acuerdo.ID_Plan, a1.ID_Plan);
  // No se puede archivar.
  assert.throws(() => sim.llamar('archivarPlan', [a1.ID_Plan, true], tokens.admin), /no puede archivarse/);
});
