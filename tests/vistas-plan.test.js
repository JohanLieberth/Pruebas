/**
 * Pruebas de la Fase 4: pestañas del plan (Lista, Calendario, Gráficos) e indicadores.
 */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { XSS, cargarApp, ADMIN, OPERADOR, sinInyeccion } = require('./app-dom');
const { sistemaConUsuarios } = require('./ayudantes');

const HOY = (() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; })();
function plan(extra) {
  return Object.assign({
    plan: { ID_Plan: 'PLN-1', Nombre: 'Obra', Descripción: '', Color: '#198754', Origen: 'Libre' },
    rol: 'Propietario', puedeAdministrar: true,
    columnas: [{ ID_Columna: 'COL-A', Nombre: 'Por hacer', Orden: 1000 }, { ID_Columna: 'COL-B', Nombre: 'Hecho', Orden: 2000 }],
    etiquetas: [{ ID_Etiqueta: 'E1', Nombre: 'Urgente', Color: '#d63384' }],
    tareas: [
      { ID_Acuerdo: 'T1', Título: 'Vencida', ID_Columna: 'COL-A', Orden_Columna: 1000, Estatus: 'Pendiente', Avance: 0, Fecha_Límite: '2000-01-01', Asignados: ['a@x.com'], Etiquetas: [{ ID_Etiqueta: 'E1', Nombre: 'Urgente', Color: '#d63384' }], Prioridad: 'Alta', Descripción: 'Revisar planos' },
      { ID_Acuerdo: 'T2', Título: 'Futura', ID_Columna: 'COL-B', Orden_Columna: 1000, Estatus: 'Cumplido', Avance: 100, Fecha_Límite: '2099-01-01', Asignados: [], Etiquetas: [], Prioridad: 'Baja' }
    ]
  }, extra || {});
}
function conPlan(usuario, datos, respuestas) {
  const w = cargarApp(usuario, Object.assign({ obtenerPlan: datos }, respuestas || {}));
  w.navegarA('plan', datos.plan.ID_Plan);
  return w;
}

// ---------------------------------------------------------------
// Tarea 1: pestañas
// ---------------------------------------------------------------
test('el plan tiene 4 pestañas accesibles y cambiar de pestaña no llama al servidor', () => {
  const w = conPlan(OPERADOR, plan());
  const doc = w.document;
  const tabs = Array.from(doc.querySelectorAll('#plan-pestanas [role="tab"]'));
  assert.deepEqual(tabs.map(t => t.dataset.vista), ['tablero', 'lista', 'calendario', 'graficos']);
  assert.equal(doc.querySelector('#plan-pestanas [aria-selected="true"]').dataset.vista, 'tablero');
  const llamadas = w.__llamadas.length;
  doc.querySelector('#plan-pestanas [data-vista="lista"]').click();
  assert.equal(w.__llamadas.length, llamadas, 'sin llamadas al servidor');
  assert.ok(!doc.getElementById('plan-vista-lista').classList.contains('d-none'));
  assert.ok(doc.getElementById('plan-vista-tablero').classList.contains('d-none'));
  assert.equal(doc.querySelector('#plan-pestanas [aria-selected="true"]').dataset.vista, 'lista');
});

test('recargar el plan conserva la pestaña elegida', () => {
  const w = conPlan(OPERADOR, plan());
  w.cambiarVistaPlan('calendario');
  w.cargarPlan('PLN-1');
  assert.ok(!w.document.getElementById('plan-vista-calendario').classList.contains('d-none'));
  assert.equal(w.document.querySelector('#plan-pestanas [aria-selected="true"]').dataset.vista, 'calendario');
});

test('abrir otro plan vuelve a la pestaña Tablero', () => {
  const w = conPlan(OPERADOR, plan());
  w.cambiarVistaPlan('lista');
  w.__respuestas.obtenerPlan = plan({ plan: { ID_Plan: 'PLN-2', Nombre: 'Otro', Descripción: '', Color: '#198754' } });
  w.navegarA('plan', 'PLN-2');
  assert.equal(w.document.querySelector('#plan-pestanas [aria-selected="true"]').dataset.vista, 'tablero');
});

// ---------------------------------------------------------------
// Tarea 2: Lista
// ---------------------------------------------------------------
function sumarDias(iso, n) {
  const [a, m, d] = iso.split('-').map(Number);
  const f = new Date(a, m - 1, d + n);
  return `${f.getFullYear()}-${String(f.getMonth() + 1).padStart(2, '0')}-${String(f.getDate()).padStart(2, '0')}`;
}
function tareasFiltro() {
  const hoy = '2026-03-10';
  return {
    hoy,
    tareas: [
      { ID_Acuerdo: 'A', Título: 'Ayer', Estatus: 'Pendiente', Fecha_Límite: '2026-03-09', Asignados: ['a@x.com'], Etiquetas: [{ ID_Etiqueta: 'E1', Nombre: 'U', Color: '#d63384' }], Descripción: '' },
      { ID_Acuerdo: 'B', Título: 'Hoy con hora', Estatus: 'En Proceso', Fecha_Límite: '2026-03-10 18:30:00', Asignados: ['b@x.com'], Etiquetas: [], Descripción: 'contrato marco' },
      { ID_Acuerdo: 'C', Título: 'En siete', Estatus: 'Pendiente', Fecha_Límite: '2026-03-17', Asignados: [], Etiquetas: [], Descripción: '' },
      { ID_Acuerdo: 'D', Título: 'En ocho', Estatus: 'Pendiente', Fecha_Límite: '2026-03-18', Asignados: ['a@x.com'], Etiquetas: [], Descripción: '' },
      { ID_Acuerdo: 'E', Título: 'Sin fecha', Estatus: 'Pendiente', Fecha_Límite: '', Asignados: [], Etiquetas: [{ ID_Etiqueta: 'E1', Nombre: 'U', Color: '#d63384' }], Descripción: '' },
      { ID_Acuerdo: 'F', Título: 'Cerrada vieja', Estatus: 'Cumplido', Fecha_Límite: '2026-01-01', Asignados: ['a@x.com'], Etiquetas: [], Descripción: '' }
    ]
  };
}
const ids = arr => Array.from(arr).map(t => t.ID_Acuerdo);

test('filtrarTareasPlan: sin filtros ordena por fecha con las sin fecha al final', () => {
  const w = cargarApp(OPERADOR, {});
  const { hoy, tareas } = tareasFiltro();
  assert.deepEqual(ids(w.filtrarTareasPlan(tareas, {}, hoy)), ['F', 'A', 'B', 'C', 'D', 'E']);
});

test('filtrarTareasPlan: vencimiento (vencidas, hoy, semana, sin fecha) solo cuenta abiertas', () => {
  const w = cargarApp(OPERADOR, {});
  const { hoy, tareas } = tareasFiltro();
  assert.deepEqual(ids(w.filtrarTareasPlan(tareas, { vencimiento: 'vencidas' }, hoy)), ['A']);
  assert.deepEqual(ids(w.filtrarTareasPlan(tareas, { vencimiento: 'hoy' }, hoy)), ['B']);
  assert.deepEqual(ids(w.filtrarTareasPlan(tareas, { vencimiento: 'semana' }, hoy)), ['B', 'C']);
  assert.deepEqual(ids(w.filtrarTareasPlan(tareas, { vencimiento: 'sinfecha' }, hoy)), ['E']);
});

test('filtrarTareasPlan: etiqueta, asignado, estatus y texto, también combinados', () => {
  const w = cargarApp(OPERADOR, {});
  const { hoy, tareas } = tareasFiltro();
  assert.deepEqual(ids(w.filtrarTareasPlan(tareas, { idEtiqueta: 'E1' }, hoy)), ['A', 'E']);
  assert.deepEqual(ids(w.filtrarTareasPlan(tareas, { asignado: 'a@x.com' }, hoy)), ['F', 'A', 'D']);
  assert.deepEqual(ids(w.filtrarTareasPlan(tareas, { asignado: '__sin__' }, hoy)), ['C', 'E']);
  assert.deepEqual(ids(w.filtrarTareasPlan(tareas, { estatus: 'Pendiente' }, hoy)), ['A', 'C', 'D', 'E']);
  assert.deepEqual(ids(w.filtrarTareasPlan(tareas, { texto: 'CONTRATO' }, hoy)), ['B']);
  assert.deepEqual(ids(w.filtrarTareasPlan(tareas, { texto: 'en', asignado: 'a@x.com', estatus: 'Pendiente' }, hoy)), ['D']);
});

test('la vista Lista dibuja una fila por tarea, filtra y abre el detalle', () => {
  const w = conPlan(OPERADOR, plan());
  w.cambiarVistaPlan('lista');
  const doc = w.document;
  const filas = () => Array.from(doc.querySelectorAll('#plan-vista-lista tbody tr[data-id]'));
  assert.deepEqual(filas().map(f => f.dataset.id), ['T1', 'T2']);
  assert.match(filas()[0].textContent, /Por hacer/);
  assert.match(filas()[0].textContent, /Urgente/);
  const sel = doc.getElementById('lista-filtro-vencimiento');
  sel.value = 'vencidas';
  sel.dispatchEvent(new w.Event('change'));
  assert.deepEqual(filas().map(f => f.dataset.id), ['T1']);
  assert.equal(sel.value, 'vencidas', 'los controles no se redibujan al filtrar');
  filas()[0].dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  assert.ok(w.__llamadas.some(l => l.accion === 'obtenerAcuerdo' && l.args[0] === 'T1'), 'abre el detalle de T1');
});

test('la vista Lista muestra un mensaje cuando no hay tareas o el filtro no coincide', () => {
  const w = conPlan(OPERADOR, plan({ tareas: [] }));
  w.cambiarVistaPlan('lista');
  assert.match(w.document.getElementById('plan-vista-lista').textContent, /No hay tareas/);
});

test('la vista Lista escapa títulos, etiquetas, asignados y columnas', () => {
  const datos = plan({
    columnas: [{ ID_Columna: 'COL-A', Nombre: XSS, Orden: 1000 }],
    etiquetas: [{ ID_Etiqueta: 'E1', Nombre: XSS, Color: '#d63384' }],
    tareas: [{ ID_Acuerdo: 'T1', Título: XSS, ID_Columna: 'COL-A', Estatus: 'Pendiente', Avance: 0, Fecha_Límite: '', Asignados: [XSS], Etiquetas: [{ ID_Etiqueta: 'E1', Nombre: XSS, Color: XSS }], Prioridad: XSS }]
  });
  const w = conPlan(OPERADOR, datos);
  w.cambiarVistaPlan('lista');
  sinInyeccion(w);
  assert.match(w.document.getElementById('plan-vista-lista').textContent, /onerror/);
});

// ---------------------------------------------------------------
// Tarea 3: Calendario
// ---------------------------------------------------------------
test('construirMes arma semanas de lunes a domingo, incluidos bisiestos y cambio de año', () => {
  const w = cargarApp(OPERADOR, {});
  const feb = JSON.parse(JSON.stringify(w.construirMes(2028, 2)));
  assert.equal(feb[0][0], '2028-01-31', 'el 1 de febrero de 2028 es martes');
  assert.ok(feb.flat().includes('2028-02-29'));
  assert.ok(feb.every(s => s.length === 7));
  const jun = JSON.parse(JSON.stringify(w.construirMes(2025, 6))); // 1 de junio de 2025 es domingo
  assert.equal(jun[0][0], '2025-05-26');
  assert.equal(jun[0][6], '2025-06-01');
  assert.equal(jun[jun.length - 1][6], '2025-07-06');
  const dic = JSON.parse(JSON.stringify(w.construirMes(2026, 12)));
  assert.equal(dic[dic.length - 1][6], '2027-01-03');
});

test('tareasPorFecha agrupa por día, también con hora, y omite las sin fecha', () => {
  const w = cargarApp(OPERADOR, {});
  const g = JSON.parse(JSON.stringify(w.tareasPorFecha([
    { ID_Acuerdo: 'A', Fecha_Límite: '2026-03-10' },
    { ID_Acuerdo: 'B', Fecha_Límite: '2026-03-10 18:30:00' },
    { ID_Acuerdo: 'C', Fecha_Límite: '' }
  ])));
  assert.deepEqual(Object.keys(g), ['2026-03-10']);
  assert.deepEqual(g['2026-03-10'].map(t => t.ID_Acuerdo), ['A', 'B']);
});

test('el calendario muestra las tareas en su día, marca vencidas y cerradas, navega y abre el detalle', () => {
  const hoy = HOY;
  const datos = plan({ tareas: [
    { ID_Acuerdo: 'V', Título: 'Vencida', Estatus: 'Pendiente', Fecha_Límite: sumarDias(hoy, -1) + ' 09:00:00', Asignados: [], Etiquetas: [] },
    { ID_Acuerdo: 'C', Título: 'Cerrada', Estatus: 'Cumplido', Fecha_Límite: hoy, Asignados: [], Etiquetas: [] },
    { ID_Acuerdo: 'S', Título: 'Sin fecha', Estatus: 'Pendiente', Fecha_Límite: '', Asignados: [], Etiquetas: [] }
  ] });
  const w = conPlan(OPERADOR, datos);
  w.moverMesCalendario('hoy');
  w.cambiarVistaPlan('calendario');
  const doc = w.document;
  const celda = iso => doc.querySelector(`#plan-vista-calendario [data-fecha="${iso}"]`);
  const chipV = celda(sumarDias(hoy, -1)).querySelector('button[data-id="V"]');
  assert.ok(chipV, 'la vencida aparece en su día');
  assert.ok(chipV.classList.contains('vencida'));
  assert.ok(celda(hoy).querySelector('button[data-id="C"]').classList.contains('cerrada'));
  assert.ok(celda(hoy).classList.contains('hoy'));
  assert.match(doc.getElementById('plan-vista-calendario').textContent, /1 tarea sin fecha/);

  const titulo = () => doc.getElementById('calendario-titulo').textContent;
  const inicial = titulo();
  doc.querySelector('#plan-vista-calendario [data-mover="1"]').click();
  assert.notEqual(titulo(), inicial);
  doc.querySelector('#plan-vista-calendario [data-mover="hoy"]').click();
  assert.equal(titulo(), inicial);

  celda(hoy).querySelector('button[data-id="C"]').click();
  assert.ok(w.__llamadas.some(l => l.accion === 'obtenerAcuerdo' && l.args[0] === 'C'));
});

test('el calendario escapa los títulos', () => {
  const datos = plan({ tareas: [{ ID_Acuerdo: 'X', Título: XSS, Estatus: 'Pendiente', Fecha_Límite: HOY, Asignados: [], Etiquetas: [] }] });
  const w = conPlan(OPERADOR, datos);
  w.moverMesCalendario('hoy');
  w.cambiarVistaPlan('calendario');
  sinInyeccion(w);
  assert.match(w.document.getElementById('plan-vista-calendario').textContent, /onerror/);
});

// ---------------------------------------------------------------
// Tarea 4: Gráficos del plan
// ---------------------------------------------------------------
test('estadisticasPlan cuenta por progreso, columna (con ceros), asignado abierto y vencidas', () => {
  const w = cargarApp(OPERADOR, {});
  const columnas = [{ ID_Columna: 'B', Nombre: 'Dos', Orden: 2000 }, { ID_Columna: 'A', Nombre: 'Uno', Orden: 1000 }, { ID_Columna: 'Z', Nombre: 'Vacía', Orden: 3000 }];
  const tareas = [
    { ID_Acuerdo: '1', ID_Columna: 'A', Estatus: 'Pendiente', Fecha_Límite: '2026-03-01', Asignados: ['a@x.com', 'b@x.com'] },
    { ID_Acuerdo: '2', ID_Columna: 'A', Estatus: 'En Proceso', Fecha_Límite: '2026-02-01 10:00:00', Asignados: ['a@x.com'] },
    { ID_Acuerdo: '3', ID_Columna: 'B', Estatus: 'Cumplido', Fecha_Límite: '2026-01-01', Asignados: ['b@x.com'] },
    { ID_Acuerdo: '4', ID_Columna: 'B', Estatus: 'Pendiente', Fecha_Límite: '', Asignados: [] }
  ];
  const e = JSON.parse(JSON.stringify(w.estadisticasPlan(tareas, columnas, '2026-03-10')));
  assert.deepEqual(e.porEstatus, { 'Pendiente': 2, 'En Proceso': 1, 'Cumplido': 1 });
  assert.deepEqual(e.porColumna, [{ nombre: 'Uno', n: 2 }, { nombre: 'Dos', n: 2 }, { nombre: 'Vacía', n: 0 }]);
  assert.deepEqual(e.porAsignado, [{ correo: 'a@x.com', abiertas: 2 }, { correo: 'b@x.com', abiertas: 1 }, { correo: '', abiertas: 1 }]);
  assert.deepEqual(e.vencidas.map(t => t.ID_Acuerdo), ['2', '1']);
});

test('sin Chart.js la vista Gráficos muestra tablas y la lista de vencidas, con texto escapado', () => {
  const datos = plan({ columnas: [{ ID_Columna: 'COL-A', Nombre: XSS, Orden: 1000 }], tareas: [
    { ID_Acuerdo: 'T1', Título: XSS, ID_Columna: 'COL-A', Estatus: 'Pendiente', Avance: 0, Fecha_Límite: '2000-01-01', Asignados: [XSS], Etiquetas: [] }
  ] });
  const w = conPlan(OPERADOR, datos);
  w.cambiarVistaPlan('graficos');
  const cont = w.document.getElementById('plan-vista-graficos');
  assert.ok(cont.querySelectorAll('table').length >= 3, 'tablas de respaldo');
  assert.ok(cont.querySelector('#graficos-vencidas button[data-id="T1"]'));
  sinInyeccion(w);
});

test('con Chart.js se dibujan 3 gráficas y cambiar de pestaña no las acumula', () => {
  const w = conPlan(OPERADOR, plan());
  w.eval(`
    window.__vivas = 0; window.__etiquetas = [];
    window.Chart = function (canvas, cfg) { window.__vivas++; window.__etiquetas.push(...cfg.data.labels); this.destroy = () => { window.__vivas--; }; };
  `);
  for (let i = 0; i < 3; i++) { w.cambiarVistaPlan('graficos'); w.cambiarVistaPlan('lista'); }
  w.cambiarVistaPlan('graficos');
  assert.equal(w.__vivas, 3);
  assert.ok(Array.from(w.__etiquetas).includes('Por hacer'), 'Chart recibe el texto original');
});

test('la vista Gráficos de un plan sin tareas muestra un mensaje', () => {
  const w = conPlan(OPERADOR, plan({ tareas: [] }));
  w.cambiarVistaPlan('graficos');
  assert.match(w.document.getElementById('plan-vista-graficos').textContent, /No hay tareas/);
});

// ---------------------------------------------------------------
// Tarea 5: indicadores generales
// ---------------------------------------------------------------
function escenarioKPIs() {
  const ctx = sistemaConUsuarios();
  const { sim, tokens } = ctx;
  const crear = (nombre, titulos, token) => {
    const { idPlan } = sim.llamar('crearPlan', [{ nombre }], token);
    const col = sim.llamar('obtenerPlan', [idPlan], token).columnas[0].ID_Columna;
    const ids = titulos.map(t => sim.llamar('crearTareaEnColumna', [col, t], token).idAcuerdo);
    return { idPlan, ids };
  };
  const rh = crear('RH', [{ titulo: 'Nómina' }, { titulo: 'Plazas' }, { titulo: 'Bajas' }], tokens.operadorA);
  const si = crear('Servicios', [{ titulo: 'Limpieza' }], tokens.operadorB);
  const viejo = crear('Viejo', [{ titulo: 'Archivo' }], tokens.operadorA);
  sim.llamar('archivarPlan', [viejo.idPlan, true], tokens.operadorA);
  return Object.assign(ctx, { rh, si, viejo });
}

test('obtenerKPIsDashboard agrega planesActivos y porPlan con tareas visibles, sin planes archivados', () => {
  const { sim, tokens, rh, si, viejo } = escenarioKPIs();
  const k = sim.llamar('obtenerKPIsDashboard', [], tokens.admin);
  const porPlan = JSON.parse(JSON.stringify(k.porPlan));
  const fila = id => porPlan.find(p => p.ID_Plan === id);
  assert.equal(fila(rh.idPlan).abiertas, 3);
  assert.equal(fila(rh.idPlan).Nombre, 'RH');
  assert.equal(fila(si.idPlan).abiertas, 1);
  assert.equal(fila(viejo.idPlan), undefined, 'el plan archivado no aparece');
  assert.ok(porPlan.every(p => 'vencidas' in p && 'cumplidas' in p && 'Color' in p));
  assert.equal(porPlan[0].ID_Plan, rh.idPlan, 'ordenado por abiertas');
  assert.ok(k.planesActivos >= 2);
  assert.ok('totalAcuerdos' in k && 'desglosePorSubdireccion' in k, 'se conservan los campos existentes');
});

test('un Operador solo cuenta sus tareas y planes visibles en los indicadores', () => {
  const { sim, tokens, rh, si } = escenarioKPIs();
  const k = sim.llamar('obtenerKPIsDashboard', [], tokens.operadorB);
  const ids = Array.from(k.porPlan, p => p.ID_Plan);
  assert.ok(ids.includes(si.idPlan));
  assert.ok(!ids.includes(rh.idPlan), 'no ve el plan de RH');
  const planes = sim.llamar('listarPlanes', [], tokens.operadorB);
  assert.equal(k.planesActivos, planes.length);
});

test('el panel de Gráficos muestra Planes activos, Vencidas y la gráfica o tabla por plan, escapada', () => {
  const kpis = { totalProyectos: 1, totalMinutas: 2, totalAcuerdos: 5, pendientes: 3, enProceso: 1, cumplidos: 1, cancelados: 0, porVencer: 1, vencidos: 4,
    porSubdireccion: {}, desglosePorSubdireccion: {}, planesActivos: 7,
    porPlan: [{ ID_Plan: 'P1', Nombre: XSS, Color: '#198754', abiertas: 2, vencidas: 1, cumplidas: 1 }] };
  const w = cargarApp(ADMIN, { obtenerKPIsDashboard: kpis, obtenerKPIsAdminDashboard: { eficienciaGeneral: 0, totalCerradosGeneral: 0, totalAcuerdosGeneral: 0, porSubdireccion: [] }, listarAcuerdos: [] });
  w.navegarA('dashboard');
  const doc = w.document;
  assert.equal(doc.getElementById('kpi-planes').textContent, '7');
  assert.equal(doc.getElementById('kpi-vencidas').textContent, '4');
  assert.ok(doc.querySelector('#contenedor-por-plan table'), 'tabla de respaldo sin Chart.js');
  assert.match(doc.getElementById('contenedor-por-plan').textContent, /onerror/);
  sinInyeccion(w);
});

test('un filtro de Lista que ya no tiene opción (estatus, etiqueta o persona) se descarta al recargar', () => {
  const w = conPlan(OPERADOR, plan());
  w.cambiarVistaPlan('lista');
  const doc = w.document;
  const cambiar = (id, valor) => { const s = doc.getElementById(id); s.value = valor; s.dispatchEvent(new w.Event('change')); };
  cambiar('lista-filtro-estatus', 'Pendiente');
  cambiar('lista-filtro-etiqueta', 'E1');
  cambiar('lista-filtro-asignado', 'a@x.com');
  assert.deepEqual(Array.from(doc.querySelectorAll('#lista-plan-cuerpo tr[data-id]'), f => f.dataset.id), ['T1']);
  // T1 se cumplió, perdió su etiqueta (eliminada del plan) y su asignado
  const datos = plan({ etiquetas: [] });
  Object.assign(datos.tareas[0], { Estatus: 'Cumplido', Etiquetas: [], Asignados: [] });
  w.__respuestas.obtenerPlan = datos;
  w.cargarPlan('PLN-1');
  assert.equal(doc.getElementById('lista-filtro-estatus').value, '');
  assert.equal(doc.getElementById('lista-filtro-etiqueta').value, '');
  assert.equal(doc.getElementById('lista-filtro-asignado').value, '');
  assert.deepEqual(Array.from(doc.querySelectorAll('#lista-plan-cuerpo tr[data-id]'), f => f.dataset.id), ['T1', 'T2']);
});
