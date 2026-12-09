/**
 * Pruebas de la interfaz del Planner (JavaScriptPlanner.html) sobre el
 * Index.html completo, en un DOM simulado (jsdom).
 */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

const RAIZ = path.join(__dirname, '..');
const XSS = '<img src=x onerror="window.__pwned=1">';

/** Expande Index.html como lo haría HtmlService (include y año), sin cargar recursos externos. */
function htmlApp() {
  let html = fs.readFileSync(path.join(RAIZ, 'Index.html'), 'utf8');
  html = html.replace(/<\?!=\s*include\('([^']+)'\);?\s*\?>/g, (_, f) => f === 'Styles' ? '' : fs.readFileSync(path.join(RAIZ, f + '.html'), 'utf8'));
  return html.replace(/<\?!=[^?]*\?>/g, '2026');
}

/**
 * Carga la app con un usuario. `respuestas` simula el backend:
 * { accion: valor | (args) => valor | Error }.
 */
function cargarApp(usuario, respuestas) {
  const llamadas = [];
  const dom = new JSDOM(htmlApp(), {
    runScripts: 'dangerously',
    beforeParse(w) {
      const runner = (exito, fallo) => new Proxy({}, {
        get(_, prop) {
          if (prop === 'withSuccessHandler') return fn => runner(fn, fallo);
          if (prop === 'withFailureHandler') return fn => runner(exito, fn);
          if (prop === 'withUserObject') return () => runner(exito, fallo);
          return (accion, args) => {
            llamadas.push({ accion, args });
            const r = (respuestas || {})[accion];
            const valor = typeof r === 'function' ? r(args) : r;
            if (valor instanceof Error) { if (fallo) fallo(valor); return; }
            if (exito) exito(valor === undefined ? { success: true } : valor);
          };
        }
      });
      w.google = { script: { run: runner() } };
      w.bootstrap = { Modal: function () { this.show = () => {}; this.hide = () => {}; }, Toast: function () { this.show = () => {}; }, Tab: function () { this.show = () => {}; }, Collapse: function () { this.hide = () => {}; } };
      w.bootstrap.Modal.getInstance = () => ({ hide() {} });
      w.confirm = () => true;
    }
  });
  const w = dom.window;
  w.__llamadas = llamadas;
  if (usuario) {
    w.eval(`CURRENT_USER = ${JSON.stringify(usuario)}; aplicarPermisosRolUI();`);
  }
  return w;
}

const ADMIN = { rol: 'Administrador', email: 'admin@ejemplo.com', nombre: 'Admin', subdireccion: 'Dirección de Administración' };
const OPERADOR = { rol: 'Operador', email: 'op.a@ejemplo.com', nombre: 'Operador A', subdireccion: 'Subdirección de Recursos Humanos' };
const JEFATURA = { rol: 'Jefatura', email: 'jef@ejemplo.com', nombre: 'Jefa', subdireccion: 'Subdirección de Recursos Humanos', jefaturaDepartamento: 'Jefa de Prestaciones' };
const LECTOR = { rol: 'Lector', email: 'lector@ejemplo.com', nombre: 'Lector', subdireccion: 'X' };

function sinInyeccion(w) {
  assert.equal(w.document.querySelectorAll('img[src="x"]').length, 0, 'se creó un elemento inyectado');
  assert.equal(w.__pwned, undefined, 'se ejecutó código inyectado');
}

// ---------------------------------------------------------------
// Tarea 4: navegación y vista Planes
// ---------------------------------------------------------------
test('vistaInicioPorRol', () => {
  const w = cargarApp(null, {});
  assert.equal(w.vistaInicioPorRol('Operador'), 'mis-tareas');
  assert.equal(w.vistaInicioPorRol('Jefatura'), 'mis-tareas');
  assert.equal(w.vistaInicioPorRol('Administrador'), 'planes');
  assert.equal(w.vistaInicioPorRol('Lector'), 'planes');
});

test('la navegación nueva: Mis tareas, Planes, Minutas, Gráficos; Usuarios/Catálogos sólo Administrador', () => {
  const w = cargarApp(OPERADOR, {});
  const doc = w.document;
  for (const id of ['nav-mis-tareas', 'nav-planes', 'nav-dashboard']) assert.ok(doc.getElementById(id), id);
  assert.match(doc.getElementById('nav-dashboard').textContent, /Gráficos/);
  assert.equal(doc.getElementById('nav-proyectos'), null, 'Proyectos ya no está en la barra');
  assert.equal(doc.getElementById('nav-acuerdos'), null, 'Acuerdos ya no está en la barra');
  assert.ok(doc.getElementById('nav-item-usuarios').classList.contains('d-none'));
  assert.ok(doc.getElementById('nav-item-minutas').classList.contains('d-none'));
  const wa = cargarApp(ADMIN, {});
  assert.ok(!wa.document.getElementById('nav-item-usuarios').classList.contains('d-none'));
});

test('renderizarPlanes escapa nombres y calcula porcentaje y vencidas', () => {
  const w = cargarApp(OPERADOR, {});
  w.renderizarPlanes([
    { ID_Plan: 'PLN-1', Nombre: XSS, Descripción: XSS, Color: '#198754', rol: 'Propietario', totalTareas: 4, cumplidas: 1, vencidas: 2, Estatus: 'Activo' },
    { ID_Plan: 'PLN-2', Nombre: 'Vacío', Color: '#2b4c7e', rol: 'Miembro', totalTareas: 0, cumplidas: 0, vencidas: 0, Estatus: 'Activo' }
  ]);
  const cont = w.document.getElementById('contenedor-planes');
  sinInyeccion(w);
  const tarjetas = cont.querySelectorAll('.tarjeta-plan');
  assert.equal(tarjetas.length, 2);
  assert.ok(tarjetas[0].textContent.includes(XSS));
  assert.match(tarjetas[0].textContent, /25%/);
  assert.match(tarjetas[0].textContent, /2 vencidas/);
  assert.match(tarjetas[1].textContent, /0%/);
  assert.ok(tarjetas[0].querySelector('.btn-editar-plan'), 'el propietario puede editar');
  assert.equal(tarjetas[1].querySelector('.btn-editar-plan'), null, 'un miembro no edita');
});

test('abrir un plan navega al tablero; Lector no ve "Nuevo plan"', () => {
  const w = cargarApp(LECTOR, { obtenerPlan: { plan: { ID_Plan: 'PLN-1', Nombre: 'P', Color: '#2b4c7e' }, columnas: [], tareas: [], rol: null, puedeAdministrar: false } });
  w.renderizarPlanes([{ ID_Plan: 'PLN-1', Nombre: 'P', Color: '#2b4c7e', rol: null, totalTareas: 0, cumplidas: 0, vencidas: 0, Estatus: 'Activo' }]);
  assert.ok(w.document.getElementById('btn-nuevo-plan').classList.contains('d-none'));
  w.document.querySelector('.tarjeta-plan .btn-abrir-plan').click();
  assert.ok(!w.document.getElementById('view-plan').classList.contains('d-none'));
  assert.ok(w.__llamadas.some(l => l.accion === 'obtenerPlan' && l.args[0] === 'PLN-1'));
});

test('guardar plan nuevo llama a crearPlan con nombre, descripción y color', () => {
  const w = cargarApp(OPERADOR, { crearPlan: { success: true, idPlan: 'PLN-9' }, listarPlanes: [] });
  w.abrirModalPlan();
  w.document.getElementById('plan-nombre').value = 'Trabajo diario';
  w.document.getElementById('plan-descripcion').value = 'RH';
  w.document.querySelector('input[name="plan-color"][value="#6f42c1"]').checked = true;
  w.guardarPlanModal();
  const ll = w.__llamadas.find(l => l.accion === 'crearPlan');
  assert.deepEqual(JSON.parse(JSON.stringify(ll.args[0])), { nombre: 'Trabajo diario', descripcion: 'RH', color: '#6f42c1' });
});

test('Index incluye SortableJS con SRI y las vistas nuevas', () => {
  const index = fs.readFileSync(path.join(RAIZ, 'Index.html'), 'utf8');
  assert.match(index, /sortablejs@1\.15\.6\/Sortable\.min\.js" integrity="sha384-HZZ\/fukV\+9G8gwTNjN7zQDG0Sp7MsZy5DDN6VfY3Be7V9dvQpEpR2jF2HlyFUUjU" crossorigin="anonymous"/);
  for (const v of ['Planes', 'JavaScriptPlanner']) assert.match(index, new RegExp(`include\\('${v}'\\)`));
});
