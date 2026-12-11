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

// ---------------------------------------------------------------
// Tarea 2: crear tarea en columna, asignados y personas asignables
// ---------------------------------------------------------------
const filasHoja = (sim, nombre) => {
  const [enc, ...resto] = sim.hoja(nombre).datos;
  return resto.filter(f => f.some(v => v !== '')).map(f => Object.fromEntries(enc.map((h, i) => [h, f[i] === undefined ? '' : f[i]])));
};

test('crear tarea en columna queda al final, asignada al creador y en el proyecto del plan', () => {
  const { sim, tokens } = sistemaConUsuarios();
  const pr = sim.llamar('crearProyecto', [{ nombreProyecto: 'Obra' }], tokens.admin);
  const plan = sim.llamar('listarPlanes', [], tokens.admin).find(p => p.ID_Proyecto === pr.idProyecto);
  const col = sim.llamar('obtenerPlan', [plan.ID_Plan], tokens.admin).columnas[1].ID_Columna;
  // El Operador B necesita ver el plan: se agrega su subdirección como miembro.
  sim.llamar('actualizarMiembrosPlan', [plan.ID_Plan, [
    { tipo: 'Usuario', valor: sim.propietario, rolPlan: 'Propietario' },
    { tipo: 'Subdirección', valor: 'Subdirección de Servicios Internos', rolPlan: 'Miembro' }]], tokens.admin);
  const r1 = sim.llamar('crearTareaEnColumna', [col, { titulo: 'Revisar planos', fechaLimite: '2030-01-10' }], tokens.operadorB);
  const r2 = sim.llamar('crearTareaEnColumna', [col, { titulo: 'Licencia' }], tokens.operadorB);
  const a1 = sim.llamar('obtenerAcuerdo', [r1.idAcuerdo], tokens.operadorB).acuerdo;
  const a2 = sim.llamar('obtenerAcuerdo', [r2.idAcuerdo], tokens.operadorB).acuerdo;
  assert.equal(a1.ID_Columna, col);
  assert.equal(a1.ID_Proyecto, pr.idProyecto);
  assert.equal(a1.Título, 'Revisar planos');
  assert.equal(a1.Fecha_Límite, '2030-01-10');
  assert.equal(a1.Subdirección_Asignada, 'Subdirección de Servicios Internos');
  assert.ok(a2.Orden_Columna > a1.Orden_Columna);
  sim.ctx.invalidarTodasLasTablas_();
  assert.deepEqual(Array.from(sim.ctx.asignadosDe_(r1.idAcuerdo)), ['op.b@ejemplo.com']);
});

test('Jefatura y Lector no crean tareas; plan ajeno sin acceso', () => {
  const { sim, tokens } = sistemaConUsuarios();
  const { idPlan } = sim.llamar('crearPlan', [{ nombre: 'De B' }], tokens.operadorB);
  const col = sim.llamar('obtenerPlan', [idPlan], tokens.operadorB).columnas[0].ID_Columna;
  assert.throws(() => sim.llamar('crearTareaEnColumna', [col, { titulo: 'x' }], tokens.jefatura), /permisos/);
  assert.throws(() => sim.llamar('crearTareaEnColumna', [col, { titulo: 'x' }], tokens.lector), /permisos/);
  assert.throws(() => sim.llamar('crearTareaEnColumna', [col, { titulo: 'x' }], tokens.operadorA), /sin acceso/);
  assert.throws(() => sim.llamar('crearTareaEnColumna', [col, { titulo: '  ' }], tokens.operadorB), /obligatoria/);
});

test('actualizarAsignados reemplaza, actualiza Responsables y registra evento', () => {
  const { sim, tokens } = sistemaConUsuarios();
  const id = crearAcuerdoAdmin(sim, tokens, { responsables: 'op.b@ejemplo.com' });
  sim.llamar('actualizarAsignados', [id, ['op.a@ejemplo.com', 'jef@ejemplo.com']], tokens.operadorB);
  const det = sim.llamar('obtenerAcuerdo', [id], tokens.admin);
  assert.equal(det.acuerdo.Responsables, 'op.a@ejemplo.com, jef@ejemplo.com');
  assert.deepEqual(filasHoja(sim, 'Asignaciones').filter(a => a.ID_Acuerdo === id).map(a => a.Correo), ['op.a@ejemplo.com', 'jef@ejemplo.com']);
  const ev = det.comentarios.find(c => c.Tipo === 'Evento_Asignacion');
  assert.match(ev.Comentario, /op\.a@ejemplo\.com, jef@ejemplo\.com/);
  assert.equal(sim.correos.filter(c => /asign/i.test(c.subject)).length, 0, 'no se envía correo al asignar');
});

test('asignar a inactivo o inexistente se rechaza; vaciar se permite', () => {
  const { sim, tokens } = sistemaConUsuarios();
  const id = crearAcuerdoAdmin(sim, tokens, { responsables: 'op.b@ejemplo.com' });
  sim.llamar('guardarUsuario', [{ correo: 'lector@ejemplo.com', nombre: 'Lector', rol: 'Lector', subdireccion: 'Subdirección de Recursos Humanos', activo: 'No' }], tokens.admin);
  assert.throws(() => sim.llamar('actualizarAsignados', [id, ['lector@ejemplo.com']], tokens.admin), /no es un usuario activo/);
  assert.throws(() => sim.llamar('actualizarAsignados', [id, ['nadie@ejemplo.com']], tokens.admin), /no es un usuario activo/);
  assert.throws(() => sim.llamar('actualizarAsignados', [id, 'op.a@ejemplo.com'], tokens.admin), /Lista/);
  assert.equal(sim.llamar('actualizarAsignados', [id, []], tokens.admin).success, true);
  assert.equal(filasHoja(sim, 'Asignaciones').filter(a => a.ID_Acuerdo === id).length, 0);
  assert.throws(() => sim.llamar('actualizarAsignados', [id, []], tokens.jefatura), /permisos/);
});

test('listarPersonasAsignables sólo activos, sin hash, prohibido a Jefatura y Lector', () => {
  const { sim, tokens } = sistemaConUsuarios();
  sim.llamar('guardarUsuario', [{ correo: 'jef@ejemplo.com', nombre: 'Jefa', rol: 'Jefatura', subdireccion: 'Subdirección de Recursos Humanos', activo: 'No' }], tokens.admin);
  const lista = sim.llamar('listarPersonasAsignables', [], tokens.operadorA);
  assert.ok(lista.some(p => p.correo === 'op.b@ejemplo.com' && p.nombre === 'Operador B' && p.subdireccion === 'Subdirección de Servicios Internos'));
  assert.ok(!lista.some(p => p.correo === 'jef@ejemplo.com'));
  assert.ok(!JSON.stringify(lista).includes('sha256$'));
  assert.deepEqual(Object.keys(lista[0]).sort(), ['correo', 'nombre', 'subdireccion']);
  assert.throws(() => sim.llamar('listarPersonasAsignables', [], tokens.lector), /permisos/);
});

test('título derivado no se guarda y sigue la descripción', () => {
  const { sim, tokens } = sistemaConUsuarios();
  const id = crearAcuerdoAdmin(sim, tokens, { descripcionAcuerdo: 'Primera versión' });
  const hoja = sim.hoja('Acuerdos');
  assert.equal(hoja.datos.find(f => f[0] === id)[hoja.datos[0].indexOf('Título')], '');
  sim.llamar('actualizarAcuerdo', [id, { descripcionAcuerdo: 'Segunda versión' }], tokens.admin);
  assert.equal(sim.llamar('obtenerAcuerdo', [id], tokens.admin).acuerdo.Título, 'Segunda versión');
});

test('editar minuta sin cambiar responsables conserva asignaciones hechas en el tablero', () => {
  const { sim, tokens } = sistemaConUsuarios();
  const m = sim.llamar('crearMinuta', [{ nombreReunion: 'C', asistencia: [], ordenDelDia: [],
    acuerdos: [{ descripcionAcuerdo: 'A', prioridad: 'Media', responsables: 'op.b@ejemplo.com', subdireccionAsignada: 'Subdirección de Servicios Internos' }] }], tokens.admin);
  const acu = sim.llamar('listarAcuerdos', [{ folioMinuta: m.folio }], tokens.admin)[0];
  sim.llamar('actualizarAsignados', [acu.ID_Acuerdo, ['op.b@ejemplo.com', 'op.a@ejemplo.com']], tokens.admin);
  // El formulario de minuta reenvía los responsables tal como los tiene (texto actual).
  const actual = sim.llamar('obtenerAcuerdo', [acu.ID_Acuerdo], tokens.admin).acuerdo.Responsables;
  sim.llamar('actualizarMinuta', [m.folio, { acuerdos: [{ idAcuerdo: acu.ID_Acuerdo, descripcionAcuerdo: 'A', prioridad: 'Media', responsables: actual }] }], tokens.admin);
  assert.deepEqual(filasHoja(sim, 'Asignaciones').filter(a => a.ID_Acuerdo === acu.ID_Acuerdo).map(a => a.Correo).sort(), ['op.a@ejemplo.com', 'op.b@ejemplo.com']);
  assert.ok(!sim.llamar('obtenerAcuerdo', [acu.ID_Acuerdo], tokens.admin).comentarios.some(c => c.Tipo === 'Evento_Asignacion' && /^Asignados: op\.b@ejemplo\.com$/.test(c.Comentario)));
});

// ---------------------------------------------------------------
// Tarea 3: Mis tareas
// ---------------------------------------------------------------
test('Mis tareas sólo abiertas y asignadas, con nombre y color de plan', () => {
  const { sim, tokens } = sistemaConUsuarios();
  const abierta = crearAcuerdoAdmin(sim, tokens, { responsables: 'op.b@ejemplo.com', descripcionAcuerdo: 'Abierta' });
  const cerrada = crearAcuerdoAdmin(sim, tokens, { responsables: 'op.b@ejemplo.com', descripcionAcuerdo: 'Cerrada' });
  crearAcuerdoAdmin(sim, tokens, { responsables: 'op.a@ejemplo.com', descripcionAcuerdo: 'De otro' });
  sim.llamar('actualizarAcuerdo', [cerrada, { estatus: 'Cumplido', comentarioCambio: 'ok' }], tokens.admin);
  const r = sim.llamar('listarMisTareas', [], tokens.operadorB);
  assert.deepEqual(Array.from(r.asignadas, t => t.ID_Acuerdo), [abierta]);
  assert.equal(r.asignadas[0].NombrePlan, 'Acuerdos sin proyecto');
  assert.ok(r.asignadas[0].ColorPlan.startsWith('#'));
  assert.deepEqual(Array.from(r.asignadas[0].Asignados), ['op.b@ejemplo.com']);
  assert.equal(r.deMiArea.length, 0);
});

test('Jefatura ve "De mi área" sin duplicar sus asignadas', () => {
  const { sim, tokens } = sistemaConUsuarios();
  const area = crearAcuerdoAdmin(sim, tokens, { subdireccionAsignada: ['Subdirección de Recursos Humanos'], jefaturasAsignadas: ['Jefa de Prestaciones'], responsables: 'op.a@ejemplo.com' });
  const ambas = crearAcuerdoAdmin(sim, tokens, { subdireccionAsignada: ['Subdirección de Recursos Humanos'], jefaturasAsignadas: ['Jefa de Prestaciones'], responsables: 'jef@ejemplo.com' });
  const r = sim.llamar('listarMisTareas', [], tokens.jefatura);
  assert.deepEqual(Array.from(r.asignadas, t => t.ID_Acuerdo), [ambas]);
  assert.deepEqual(Array.from(r.deMiArea, t => t.ID_Acuerdo), [area]);
  assert.equal(sim.llamar('listarMisTareas', [], tokens.operadorA).deMiArea.length, 0);
});

// ---------------------------------------------------------------
// Revisión final de la Fase 2
// ---------------------------------------------------------------
test('moverTarea indica cuándo renumeró la columna', () => {
  const { sim, tokens, ids, colInd } = escenario();
  fijarOrden(sim, ids[0], 1000); fijarOrden(sim, ids[1], 1001);
  const r = sim.llamar('moverTarea', [ids[2], { idColumna: colInd, idAnterior: ids[0], idSiguiente: ids[1] }], tokens.admin);
  assert.equal(r.renumerado, true);
  const r2 = sim.llamar('moverTarea', [ids[2], { idColumna: colInd }], tokens.admin);
  assert.equal(r2.renumerado, false);
});

test('moverTarea devuelve la versión tal como queda guardada en la hoja', () => {
  const { sim, tokens, ids, colMinuta } = escenario();
  const r = sim.llamar('moverTarea', [ids[0], { idColumna: colMinuta }], tokens.admin);
  assert.equal(r.version, sim.llamar('obtenerAcuerdo', [ids[0]], tokens.admin).acuerdo.Version);
  // con esa versión el siguiente movimiento no da conflicto
  assert.equal(sim.llamar('moverTarea', [ids[0], { idColumna: colMinuta, versionEsperada: r.version }], tokens.admin).success, true);
});

test('sólo Administrador o miembros/propietarios del plan crean tareas; no en planes archivados', () => {
  const { sim, tokens } = sistemaConUsuarios();
  const { idPlan } = sim.llamar('crearPlan', [{ nombre: 'Privado de A' }], tokens.operadorA);
  const col = sim.llamar('obtenerPlan', [idPlan], tokens.operadorA).columnas[0].ID_Columna;
  const t = sim.llamar('crearTareaEnColumna', [col, { titulo: 'De A' }], tokens.operadorA).idAcuerdo;
  sim.llamar('actualizarAsignados', [t, ['op.a@ejemplo.com', 'op.b@ejemplo.com']], tokens.operadorA);
  // B ve el plan sólo por su tarea asignada: no puede crear tareas en él.
  assert.equal(sim.llamar('obtenerPlan', [idPlan], tokens.operadorB).rol, null);
  assert.throws(() => sim.llamar('crearTareaEnColumna', [col, { titulo: 'Intrusa' }], tokens.operadorB), /miembro/);
  // Archivado: nadie crea ni mueve.
  sim.llamar('archivarPlan', [idPlan, true], tokens.operadorA);
  assert.throws(() => sim.llamar('crearTareaEnColumna', [col, { titulo: 'x' }], tokens.operadorA), /archivado/);
  assert.throws(() => sim.llamar('moverTarea', [t, { idColumna: col }], tokens.operadorA), /archivado/);
  assert.throws(() => sim.llamar('crearTareaEnColumna', [col, { titulo: 'x' }], tokens.admin), /archivado/);
});

test('actualizarAsignados conserva los nombres sin correo en Responsables', () => {
  const { sim, tokens } = sistemaConUsuarios();
  const id = crearAcuerdoAdmin(sim, tokens, { responsables: 'op.b@ejemplo.com, Persona Externa Sin Correo' });
  sim.llamar('actualizarAsignados', [id, ['op.a@ejemplo.com']], tokens.admin);
  assert.equal(sim.llamar('obtenerAcuerdo', [id], tokens.admin).acuerdo.Responsables, 'op.a@ejemplo.com, Persona Externa Sin Correo');
});

test('setup/migración alinean la zona horaria de la hoja con la del script', () => {
  const { crearSimulador } = require('./simulador-gas');
  const sim = crearSimulador();
  sim.zonaHoja = 'America/Mexico_City';
  sim.comoEditor();
  sim.ctx.setup();
  assert.equal(sim.zonaHoja, 'America/Merida');
});
