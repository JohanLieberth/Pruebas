/**
 * Carga la app completa (Index.html expandido) en jsdom con un backend simulado.
 * Compartido por las pruebas de interfaz del Planner.
 */
'use strict';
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
  w.__respuestas = respuestas = respuestas || {};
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

module.exports = { RAIZ, XSS, htmlApp, cargarApp, ADMIN, OPERADOR, JEFATURA, LECTOR, sinInyeccion };
