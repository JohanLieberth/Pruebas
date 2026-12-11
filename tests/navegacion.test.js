/**
 * Pruebas de la Fase 5: menú, Proyectos, Planes agrupados, migas de pan.
 */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { XSS, cargarApp, ADMIN, OPERADOR, JEFATURA, LECTOR, sinInyeccion } = require('./app-dom');
const { sistemaConUsuarios, crearAcuerdoAdmin } = require('./ayudantes');

// ---------------------------------------------------------------
// Tarea 2: menú, Proyectos y Planes
// ---------------------------------------------------------------
test('listarProyectos incluye el ID_Plan del plan del proyecto y listarPlanes el NombreProyecto', () => {
  const { sim, tokens } = sistemaConUsuarios();
  const { idProyecto } = sim.llamar('crearProyecto', [{ nombreProyecto: 'Rehabilitación Centro' }], tokens.admin);
  const pr = Array.from(sim.llamar('listarProyectos', [], tokens.admin)).find(p => p.ID_Proyecto === idProyecto);
  const plan = sim.llamar('listarPlanes', [], tokens.admin).find(p => p.ID_Proyecto === idProyecto);
  assert.ok(pr.ID_Plan, 'el proyecto trae su plan');
  assert.equal(pr.ID_Plan, plan.ID_Plan);
  assert.equal(plan.NombreProyecto, 'Rehabilitación Centro');
  const { idPlan: idLibre } = sim.llamar('crearPlan', [{ nombre: 'Libre' }], tokens.admin);
  const libre = sim.llamar('listarPlanes', [], tokens.admin).find(p => p.ID_Plan === idLibre);
  assert.equal(libre.NombreProyecto, '');
});

test('el menú muestra Mis tareas, Planes, Acuerdos, Proyectos, Minutas y Gráficos en orden; el Operador no ve Proyectos', () => {
  const w = cargarApp(ADMIN, {});
  const ids = Array.from(w.document.querySelectorAll('#navbarMain .nav-btn'), a => a.id);
  assert.deepEqual(ids.slice(0, 6), ['nav-mis-tareas', 'nav-planes', 'nav-acuerdos', 'nav-proyectos', 'nav-minutas', 'nav-dashboard']);
  const op = cargarApp(OPERADOR, {});
  assert.ok(op.document.getElementById('nav-item-proyectos').classList.contains('d-none'));
  assert.ok(!op.document.getElementById('nav-item-acuerdos').classList.contains('d-none'));
  for (const u of [JEFATURA, LECTOR]) {
    assert.ok(!cargarApp(u, {}).document.getElementById('nav-item-proyectos').classList.contains('d-none'), u.rol);
  }
});

test('la Jefatura puede abrir Proyectos (solo lectura) y "Abrir plan" lleva al tablero', () => {
  const proyectos = [{ ID_Proyecto: 'PRY-1', Nombre_Proyecto: 'Obra', Descripción: '', Etapa: 'Ejecución', Estatus: 'Activo', Fecha_Creación: '2026-01-01', Creado_Por: 'a@x.com', ID_Plan: 'PLN-9' },
    { ID_Proyecto: 'PRY-2', Nombre_Proyecto: XSS, Descripción: XSS, Etapa: '', Estatus: 'Activo', Fecha_Creación: '', Creado_Por: '', ID_Plan: '' }];
  const w = cargarApp(JEFATURA, { listarProyectos: proyectos, obtenerPlan: { plan: { ID_Plan: 'PLN-9', Nombre: 'Obra', Color: '#198754' }, columnas: [], tareas: [], etiquetas: [] } });
  w.navegarA('proyectos');
  const doc = w.document;
  assert.ok(!doc.getElementById('view-proyectos').classList.contains('d-none'), 'no la redirige');
  const filas = doc.querySelectorAll('#tabla-proyectos tbody tr');
  assert.equal(filas.length, 2);
  assert.equal(filas[0].querySelector('[title="Editar"]'), null, 'sin editar');
  assert.equal(filas[1].querySelector('.btn-abrir-plan-proyecto'), null, 'sin plan no hay botón');
  filas[0].querySelector('.btn-abrir-plan-proyecto').click();
  assert.ok(w.__llamadas.some(l => l.accion === 'obtenerPlan' && l.args[0] === 'PLN-9'));
  sinInyeccion(w);
});

test('agruparPlanes separa planes de proyecto y otros, y filtra sin acentos ni mayúsculas', () => {
  const w = cargarApp(OPERADOR, {});
  const planes = [
    { ID_Plan: 'A', Nombre: 'Obra Centro', Origen: 'Proyecto', NombreProyecto: 'Rehabilitación' },
    { ID_Plan: 'B', Nombre: 'Nómina 2027', Origen: 'Libre' },
    { ID_Plan: 'C', Nombre: 'Acuerdos sin proyecto', Origen: 'Sistema' }
  ];
  let g = JSON.parse(JSON.stringify(w.agruparPlanes(planes, '')));
  assert.deepEqual(g.deProyecto.map(p => p.ID_Plan), ['A']);
  assert.deepEqual(g.otros.map(p => p.ID_Plan), ['B', 'C']);
  g = JSON.parse(JSON.stringify(w.agruparPlanes(planes, 'NOMINA')));
  assert.deepEqual([g.deProyecto.length, g.otros.map(p => p.ID_Plan)], [0, ['B']]);
  g = JSON.parse(JSON.stringify(w.agruparPlanes(planes, 'rehabilitacion')));
  assert.deepEqual(g.deProyecto.map(p => p.ID_Plan), ['A'], 'también busca en el nombre del proyecto');
});

test('Planes muestra las dos secciones con conteo, la insignia del proyecto y filtra al escribir', () => {
  const planes = [
    { ID_Plan: 'A', Nombre: 'Obra Centro', Origen: 'Proyecto', NombreProyecto: XSS, Color: '#198754', totalTareas: 1, cumplidas: 0, vencidas: 0, Estatus: 'Activo' },
    { ID_Plan: 'B', Nombre: 'Nómina', Origen: 'Libre', Color: '#0d6efd', totalTareas: 0, cumplidas: 0, vencidas: 0, Estatus: 'Activo' }
  ];
  const w = cargarApp(OPERADOR, { listarPlanes: planes });
  w.navegarA('planes');
  const doc = w.document;
  assert.equal(doc.querySelectorAll('#planes-de-proyecto .tarjeta-plan').length, 1);
  assert.equal(doc.querySelectorAll('#planes-otros .tarjeta-plan').length, 1);
  assert.match(doc.getElementById('planes-de-proyecto').textContent, /Proyecto/);
  assert.match(doc.getElementById('planes-de-proyecto').textContent, /onerror/);
  assert.equal(doc.querySelector('#view-planes [onclick*="navegarA(\'acuerdos\')"]'), null, 'sin botón Todos los acuerdos');
  const f = doc.getElementById('planes-filtro');
  f.value = 'nomina';
  f.dispatchEvent(new w.Event('input'));
  assert.equal(doc.querySelectorAll('#planes-de-proyecto .tarjeta-plan').length, 0);
  assert.equal(doc.querySelectorAll('#planes-otros .tarjeta-plan').length, 1);
  sinInyeccion(w);
});
