/**
 * Pruebas del buscador general (Fase 5, Tarea 4).
 */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { XSS, cargarApp, OPERADOR, sinInyeccion } = require('./app-dom');
const { sistemaConUsuarios, crearAcuerdoAdmin } = require('./ayudantes');

function escenario() {
  const ctx = sistemaConUsuarios();
  const { sim, tokens } = ctx;
  const { idProyecto } = sim.llamar('crearProyecto', [{ nombreProyecto: 'Rehabilitación Centro' }], tokens.admin);
  // Tarea de Servicios Internos (visible para Operador B, no para Operador A)
  const idSI = crearAcuerdoAdmin(sim, tokens, { descripcionAcuerdo: 'Revisar nómina de limpieza', titulo: 'Nómina limpieza', idProyecto });
  // Tarea de Recursos Humanos (visible para Operador A)
  const idRH = crearAcuerdoAdmin(sim, tokens, { descripcionAcuerdo: 'Pagar nomina quincenal', responsables: 'op.a@ejemplo.com', subdireccionAsignada: ['Subdirección de Recursos Humanos'] });
  const min = sim.llamar('crearMinuta', [{ nombreReunion: 'Comité', fecha: '2026-12-01', asistencia: [], ordenDelDia: [],
    acuerdos: [{ descripcionAcuerdo: 'Acuerdo de comité', prioridad: 'Media', fechaLimite: '2030-01-01', subdireccionAsignada: 'Subdirección de Servicios Internos', estatus: 'Pendiente' }] }], tokens.admin);
  const { idPlan: planB } = sim.llamar('crearPlan', [{ nombre: 'Plan privado de B' }], tokens.operadorB);
  return Object.assign(ctx, { idProyecto, idSI, idRH, folio: min.folio, planB });
}
const plano = v => JSON.parse(JSON.stringify(v));

test('encuentra acuerdos por ID, folio y título/descripción sin importar acentos ni mayúsculas', () => {
  const { sim, tokens, idSI, idRH, folio } = escenario();
  const ids = r => r.acuerdos.map(a => a.ID_Acuerdo).sort();
  assert.deepEqual(ids(plano(sim.llamar('buscarGlobal', ['NOMINA'], tokens.admin))), [idRH, idSI].sort());
  assert.deepEqual(ids(plano(sim.llamar('buscarGlobal', [idSI.toLowerCase()], tokens.admin))), [idSI]);
  const porFolio = plano(sim.llamar('buscarGlobal', [folio], tokens.admin));
  assert.equal(porFolio.acuerdos.length, 1);
  assert.equal(porFolio.acuerdos[0].Folio_Minuta, folio);
  const a = plano(sim.llamar('buscarGlobal', ['nómina limpieza'], tokens.admin)).acuerdos[0];
  assert.ok(a.NombrePlan, 'trae el nombre del plan');
  assert.ok('ColorPlan' in a && 'Estatus' in a && 'Título' in a);
});

test('encuentra planes por nombre o por nombre del proyecto, y proyectos con su plan', () => {
  const { sim, tokens, idProyecto } = escenario();
  const r = plano(sim.llamar('buscarGlobal', ['rehabilitacion'], tokens.admin));
  assert.equal(r.proyectos.length, 1);
  assert.equal(r.proyectos[0].ID_Proyecto, idProyecto);
  assert.ok(r.proyectos[0].ID_Plan);
  assert.ok(r.planes.some(p => p.ID_Plan === r.proyectos[0].ID_Plan && p.NombreProyecto === 'Rehabilitación Centro'));
});

test('el Operador no encuentra tareas ni planes que no ve, y no recibe proyectos', () => {
  const { sim, tokens, idSI, idRH, planB } = escenario();
  const r = plano(sim.llamar('buscarGlobal', ['nomina'], tokens.operadorA));
  assert.deepEqual(r.acuerdos.map(a => a.ID_Acuerdo), [idRH]);
  assert.ok(!r.acuerdos.some(a => a.ID_Acuerdo === idSI));
  assert.deepEqual(plano(sim.llamar('buscarGlobal', ['privado'], tokens.operadorA)).planes, []);
  assert.deepEqual(plano(sim.llamar('buscarGlobal', ['rehabilitacion'], tokens.operadorA)).proyectos, []);
  assert.ok(plano(sim.llamar('buscarGlobal', ['privado'], tokens.operadorB)).planes.some(p => p.ID_Plan === planB));
});

test('con menos de 2 caracteres devuelve vacío; caracteres especiales no fallan y la coincidencia es literal', () => {
  const { sim, tokens } = escenario();
  assert.deepEqual(plano(sim.llamar('buscarGlobal', [' n '], tokens.admin)), { planes: [], proyectos: [], acuerdos: [], hayMasAcuerdos: false });
  for (const q of ['(', '.*', '?', '<script>', '[a-z]+']) {
    const r = plano(sim.llamar('buscarGlobal', [q], tokens.admin));
    assert.deepEqual(r.acuerdos, [], q);
  }
  assert.throws(() => sim.llamar('buscarGlobal', ['nomina'], 'token-falso'));
});

test('máximo 6 acuerdos por búsqueda, con aviso de que hay más', () => {
  const { sim, tokens } = escenario();
  for (let i = 0; i < 7; i++) crearAcuerdoAdmin(sim, tokens, { descripcionAcuerdo: 'Bacheo calle ' + i });
  const r = plano(sim.llamar('buscarGlobal', ['bacheo'], tokens.admin));
  assert.equal(r.acuerdos.length, 6);
  assert.equal(r.hayMasAcuerdos, true);
});

// ---------------------------------------------------------------
// Cliente
// ---------------------------------------------------------------
const RESULTADOS = {
  planes: [{ ID_Plan: 'PLN-1', Nombre: 'Obra Centro', Color: '#198754', NombreProyecto: 'Rehabilitación' }],
  proyectos: [{ ID_Proyecto: 'PRY-1', Nombre_Proyecto: XSS, ID_Plan: 'PLN-1' }],
  acuerdos: [{ ID_Acuerdo: 'ACU-7', Título: XSS, Folio_Minuta: 'MIN-1', Estatus: 'Pendiente', NombrePlan: 'Obra Centro', ColorPlan: '#198754' }],
  hayMasAcuerdos: true
};
const esperar = ms => new Promise(r => setTimeout(r, ms));
async function escribir(w, texto) {
  const input = w.document.getElementById('buscador-global');
  input.value = texto;
  input.dispatchEvent(new w.Event('input'));
  await esperar(350);
  return input;
}
const tecla = (w, el, key) => el.dispatchEvent(new w.KeyboardEvent('keydown', { key, bubbles: true }));

test('el buscador espera a que se deje de escribir, agrupa resultados y escapa el texto', async () => {
  const w = cargarApp(OPERADOR, { buscarGlobal: RESULTADOS });
  const input = await escribir(w, 'ob');
  const llamadas = w.__llamadas.filter(l => l.accion === 'buscarGlobal');
  assert.equal(llamadas.length, 1);
  assert.equal(llamadas[0].args[0], 'ob');
  assert.equal(input.getAttribute('aria-expanded'), 'true');
  const lista = w.document.getElementById('buscador-resultados');
  assert.match(lista.textContent, /Planes/);
  assert.match(lista.textContent, /Proyectos/);
  assert.match(lista.textContent, /Acuerdos/);
  assert.equal(lista.querySelectorAll('[role="option"]').length, 4, '3 resultados + "ver todos"');
  sinInyeccion(w);
});

test('con un carácter no busca; Escape cierra la lista', async () => {
  const w = cargarApp(OPERADOR, { buscarGlobal: RESULTADOS });
  let input = await escribir(w, 'o');
  assert.equal(w.__llamadas.filter(l => l.accion === 'buscarGlobal').length, 0);
  input = await escribir(w, 'obra');
  tecla(w, input, 'Escape');
  assert.equal(input.getAttribute('aria-expanded'), 'false');
  assert.ok(w.document.getElementById('buscador-resultados').classList.contains('d-none'));
});

test('flechas y Enter abren el resultado elegido', async () => {
  const w = cargarApp(OPERADOR, { buscarGlobal: RESULTADOS, obtenerPlan: { plan: { ID_Plan: 'PLN-1', Nombre: 'Obra', Color: '#198754' }, columnas: [], tareas: [], etiquetas: [] } });
  const input = await escribir(w, 'obra');
  tecla(w, input, 'ArrowDown');
  const activo = w.document.getElementById(input.getAttribute('aria-activedescendant'));
  assert.equal(activo.getAttribute('aria-selected'), 'true');
  tecla(w, input, 'Enter');
  assert.ok(w.__llamadas.some(l => l.accion === 'obtenerPlan' && l.args[0] === 'PLN-1'));
  assert.equal(input.getAttribute('aria-expanded'), 'false');
  // tercer resultado = acuerdo
  await escribir(w, 'obra');
  tecla(w, input, 'ArrowDown'); tecla(w, input, 'ArrowDown'); tecla(w, input, 'ArrowDown');
  tecla(w, input, 'Enter');
  assert.ok(w.__llamadas.some(l => l.accion === 'obtenerAcuerdo' && l.args[0] === 'ACU-7'));
});

test('"Ver todos los acuerdos" abre Acuerdos con el texto como filtro', async () => {
  const w = cargarApp(OPERADOR, { buscarGlobal: RESULTADOS, listarAcuerdos: [] });
  await escribir(w, 'obra');
  w.document.querySelector('#buscador-resultados [data-ver-todos]').click();
  assert.ok(!w.document.getElementById('view-acuerdos').classList.contains('d-none'));
  assert.ok(w.__llamadas.some(l => l.accion === 'listarAcuerdos'));
  assert.equal(w.document.getElementById('filtro-acuerdo-busqueda').value, 'obra');
});

test('una respuesta vieja no reemplaza los resultados de la búsqueda más reciente', async () => {
  let w;
  let primera = true;
  w = cargarApp(OPERADOR, { buscarGlobal: args => {
    if (primera) {
      primera = false;
      w.buscarAhora('nuevo');            // llega una búsqueda más reciente antes de responder
      return { planes: [{ ID_Plan: 'VIEJO', Nombre: 'Viejo', Color: '#198754' }], proyectos: [], acuerdos: [], hayMasAcuerdos: false };
    }
    return { planes: [{ ID_Plan: 'NUEVO', Nombre: 'Nuevo', Color: '#198754' }], proyectos: [], acuerdos: [], hayMasAcuerdos: false };
  } });
  w.buscarAhora('viejo');
  const txt = w.document.getElementById('buscador-resultados').textContent;
  assert.match(txt, /Nuevo/);
  assert.doesNotMatch(txt, /Viejo/);
});

test('al elegir un resultado o pulsar Escape, una búsqueda pendiente no vuelve a abrir la lista', async () => {
  const w = cargarApp(OPERADOR, { buscarGlobal: RESULTADOS, listarAcuerdos: [] });
  const input = await escribir(w, 'obra');
  input.value = 'obras';
  input.dispatchEvent(new w.Event('input'));      // queda una búsqueda pendiente
  tecla(w, input, 'Escape');
  await esperar(350);
  assert.equal(input.getAttribute('aria-expanded'), 'false');
  assert.ok(w.document.getElementById('buscador-resultados').classList.contains('d-none'));
});
