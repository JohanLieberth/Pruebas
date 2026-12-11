/**
 * Pruebas de la vista Acuerdos global (Fase 5, Tarea 5).
 */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { XSS, cargarApp, ADMIN, OPERADOR, JEFATURA, LECTOR, sinInyeccion } = require('./app-dom');
const { sistemaConUsuarios, crearAcuerdoAdmin } = require('./ayudantes');

test('listarAcuerdos trae plan, columna, proyecto y asignados, y sigue respetando la visibilidad', () => {
  const { sim, tokens } = sistemaConUsuarios();
  const { idProyecto } = sim.llamar('crearProyecto', [{ nombreProyecto: 'Rehabilitación' }], tokens.admin);
  const id = crearAcuerdoAdmin(sim, tokens, { idProyecto });
  const idRH = crearAcuerdoAdmin(sim, tokens, { responsables: 'op.a@ejemplo.com', subdireccionAsignada: ['Subdirección de Recursos Humanos'] });
  const a = sim.llamar('listarAcuerdos', [], tokens.admin).find(x => x.ID_Acuerdo === id);
  assert.equal(a.NombreProyecto, 'Rehabilitación');
  assert.equal(a.NombrePlan, 'Rehabilitación');
  assert.ok(a.ColorPlan);
  assert.ok(a.NombreColumna);
  assert.deepEqual(Array.from(a.Asignados), ['op.b@ejemplo.com']);
  const ids = sim.llamar('listarAcuerdos', [], tokens.operadorA).map(x => x.ID_Acuerdo);
  assert.ok(ids.includes(idRH));
  assert.ok(!ids.includes(id), 'el Operador A no ve la tarea de Servicios Internos');
});

function acuerdos() {
  const base = { Tipo: 'Acuerdo', Descripción_Acuerdo: '', Responsables: '', Subdirección_Asignada: 'RH', Jefaturas_Asignadas: '', Avance: 0, Version: 'v' };
  return [
    Object.assign({}, base, { ID_Acuerdo: 'A', Título: 'Nómina', Folio_Minuta: 'MIN-1', ID_Plan: 'P1', NombrePlan: 'Obra', ColorPlan: '#198754', NombreColumna: 'Por hacer', ID_Proyecto: 'PRY-1', NombreProyecto: 'Rehabilitación', Asignados: ['a@x.com'], Prioridad: 'Alta', Estatus: 'Pendiente', Fecha_Límite: '2026-03-09' }),
    Object.assign({}, base, { ID_Acuerdo: 'B', Título: 'Licencia', Folio_Minuta: '', ID_Plan: 'P2', NombrePlan: 'Nómina 2027', ColorPlan: '#0d6efd', NombreColumna: 'Hecho', ID_Proyecto: '', NombreProyecto: '', Asignados: [], Prioridad: 'Baja', Estatus: 'Cumplido', Fecha_Límite: '2026-01-01', Subdirección_Asignada: 'SI', Jefaturas_Asignadas: 'Jefa de Prestaciones' }),
    Object.assign({}, base, { ID_Acuerdo: 'C', Título: 'Contrato', Folio_Minuta: '', ID_Plan: 'P1', NombrePlan: 'Obra', ColorPlan: '#198754', NombreColumna: 'Por hacer', ID_Proyecto: 'PRY-1', NombreProyecto: 'Rehabilitación', Asignados: ['b@x.com'], Prioridad: 'Media', Estatus: 'En Proceso', Fecha_Límite: '2026-03-12' })
  ];
}
const ids = arr => Array.from(arr).map(a => a.ID_Acuerdo);

test('filtrarAcuerdosGlobal: cada filtro por separado y combinados, conservando el orden', () => {
  const w = cargarApp(ADMIN, {});
  const hoy = '2026-03-10';
  const f = filtros => ids(w.filtrarAcuerdosGlobal(acuerdos(), filtros, hoy));
  assert.deepEqual(f({}), ['A', 'B', 'C']);
  assert.deepEqual(f({ texto: 'nomina' }), ['A', 'B'], 'título o nombre del plan, sin acentos');
  assert.deepEqual(f({ texto: 'min-1' }), ['A'], 'por folio');
  assert.deepEqual(f({ idPlan: 'P1' }), ['A', 'C']);
  assert.deepEqual(f({ idProyecto: 'PRY-1' }), ['A', 'C']);
  assert.deepEqual(f({ idProyecto: '__sin__' }), ['B']);
  assert.deepEqual(f({ asignado: 'b@x.com' }), ['C']);
  assert.deepEqual(f({ asignado: '__sin__' }), ['B']);
  assert.deepEqual(f({ estatus: 'Cumplido' }), ['B']);
  assert.deepEqual(f({ prioridad: 'Media' }), ['C']);
  assert.deepEqual(f({ subdireccion: 'SI' }), ['B']);
  assert.deepEqual(f({ jefatura: 'Jefa de Prestaciones' }), ['B']);
  assert.deepEqual(f({ vencimiento: 'vencidas' }), ['A']);
  assert.deepEqual(f({ vencimiento: 'semana' }), ['C']);
  assert.deepEqual(f({ idPlan: 'P1', vencimiento: 'vencidas', asignado: 'a@x.com' }), ['A']);
});

function vista(usuario) {
  const w = cargarApp(usuario, { listarAcuerdos: acuerdos(), obtenerPlan: { plan: { ID_Plan: 'P1', Nombre: 'Obra', Color: '#198754' }, columnas: [], tareas: [], etiquetas: [] } });
  w.navegarA('acuerdos');
  return w;
}
const filas = w => Array.from(w.document.querySelectorAll('#tabla-acuerdos tbody tr[data-id]'));

test('la tabla muestra plan con enlace, columna y conteo; filtra con los controles y "Limpiar" restablece', () => {
  const w = vista(ADMIN);
  const doc = w.document;
  assert.deepEqual(filas(w).map(f => f.dataset.id), ['A', 'B', 'C']);
  assert.match(doc.getElementById('acuerdos-conteo').textContent, /3 de 3/);
  const fila = filas(w)[0];
  assert.match(fila.textContent, /Obra/);
  assert.match(fila.textContent, /Por hacer/);
  const sel = doc.getElementById('filtro-acuerdo-plan');
  assert.deepEqual(Array.from(sel.options, o => o.value).slice(1).sort(), ['P1', 'P2']);
  sel.value = 'P2';
  sel.dispatchEvent(new w.Event('change'));
  assert.deepEqual(filas(w).map(f => f.dataset.id), ['B']);
  assert.match(doc.getElementById('acuerdos-conteo').textContent, /1 de 3/);
  doc.querySelector('#view-acuerdos [data-limpiar-filtros]').click();
  assert.equal(sel.value, '');
  assert.equal(filas(w).length, 3);
  fila.querySelector('a.enlace-plan').click();
  assert.ok(w.__llamadas.some(l => l.accion === 'obtenerPlan' && l.args[0] === 'P1'));
});

test('acciones por rol: Operador y Jefatura cambian estatus, Administrador edita, Lector solo ve', () => {
  const accion = (u, sel) => !!filas(vista(u))[0].querySelector(sel);
  assert.ok(accion(OPERADOR, 'button.btn-outline-warning'));
  assert.ok(accion(JEFATURA, 'button.btn-outline-warning'));
  assert.ok(accion(ADMIN, 'button[title="Editar"]'));
  assert.ok(!accion(LECTOR, 'button.btn-outline-warning') && !accion(LECTOR, 'button[title="Editar"]'));
  assert.ok(accion(LECTOR, 'button[title="Ver detalle"]'));
});

test('un filtro de plan que ya no existe se descarta al recargar', () => {
  const w = vista(ADMIN);
  const sel = w.document.getElementById('filtro-acuerdo-plan');
  sel.value = 'P2'; sel.dispatchEvent(new w.Event('change'));
  w.__respuestas.listarAcuerdos = acuerdos().filter(a => a.ID_Plan !== 'P2');
  w.navegarA('acuerdos');
  assert.equal(w.document.getElementById('filtro-acuerdo-plan').value, '');
  assert.equal(filas(w).length, 2);
});

test('la tabla escapa plan, columna, título y asignados', () => {
  const datos = acuerdos();
  Object.assign(datos[0], { NombrePlan: XSS, NombreColumna: XSS, Título: XSS, Asignados: [XSS], NombreProyecto: XSS });
  const w = cargarApp(ADMIN, { listarAcuerdos: datos });
  w.navegarA('acuerdos');
  sinInyeccion(w);
  assert.match(w.document.getElementById('tabla-acuerdos').textContent, /onerror/);
});
