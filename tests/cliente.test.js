/**
 * Pruebas del cliente (JavaScript.html) en un DOM simulado con datos maliciosos.
 * Verifica que ningún dato del servidor se interprete como HTML o como código.
 */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

const RAIZ = path.join(__dirname, '..');
const XSS = '<img src=x onerror="window.__pwned=1">';
const XSS_JS = `x');window.__pwned=1;//`;

function cargarCliente() {
  // Se arma el DOM con las vistas reales de la app.
  const leer = f => fs.readFileSync(path.join(RAIZ, f), 'utf8');
  const cuerpo = ['Dashboard', 'Acuerdos', 'DetalleAcuerdo', 'Usuarios', 'Catalogos', 'Login'].map(f => leer(f + '.html')).join('\n');
  const dom = new JSDOM(`<!DOCTYPE html><body><div id="spinner-overlay"><span id="spinner-message"></span></div>
    <div id="app-layout"></div><div id="liveToast"><div id="toast-message"></div></div>${cuerpo}</body>`, { runScripts: 'dangerously' });
  const w = dom.window;
  w.google = { script: { run: {} } };
  w.bootstrap = { Modal: function () { this.show = () => {}; }, Toast: function () { this.show = () => {}; } };
  w.bootstrap.Modal.getInstance = () => null;
  const script = leer('JavaScript.html').replace(/^[\s\S]*?<script>/, '').replace(/<\/script>[\s\S]*$/, '');
  w.eval(script + '\n;window.__api = { renderizarTablaAcuerdos, renderizarTimelineComentarios, renderizarTablaUsuarios, renderizarTablaCatalogos, renderizarNotificacionesDetalle, html, js, esc, setUser: u => { CURRENT_USER = u; }, setCatalogos: c => { GLOBAL_CATALOGOS = c; } };');
  return w;
}

function sinInyeccion(w, raiz) {
  assert.equal(raiz.querySelectorAll('img, script, iframe, svg').length, 0, 'se creó un elemento inyectado');
  assert.equal(w.__pwned, undefined, 'se ejecutó código inyectado');
}

test('html`` escapa valores y js() produce argumentos seguros', () => {
  const w = cargarCliente();
  const { html, js } = w.__api;
  const div = w.document.createElement('div');
  div.innerHTML = html`<span title="${XSS}">${XSS}</span>`;
  sinInyeccion(w, div);
  assert.equal(div.querySelector('span').textContent, XSS);
  assert.equal(div.querySelector('span').getAttribute('title'), XSS);

  let recibido = null;
  w.capturar = v => { recibido = v; };
  div.innerHTML = html`<button onclick="capturar(${js(XSS_JS)})">x</button>`;
  div.querySelector('button').click();
  assert.equal(recibido, XSS_JS, 'el argumento llega intacto');
  assert.equal(w.__pwned, undefined);
});

test('tabla de acuerdos con datos maliciosos', () => {
  const w = cargarCliente();
  w.__api.setUser({ rol: 'Operador', email: 'a@b.com' });
  let args = null;
  w.abrirModalCambiarEstatusOperador = (...a) => { args = a; };
  w.__api.renderizarTablaAcuerdos([{
    ID_Acuerdo: XSS_JS, ID_Proyecto: XSS, Folio_Minuta: XSS, Tipo: XSS, Descripción_Acuerdo: XSS,
    Prioridad: XSS, Subdirección_Asignada: XSS, Jefaturas_Asignadas: XSS, Responsables: XSS,
    Fecha_Límite: '2030-01-01', Estatus: XSS_JS, Avance: 40
  }]);
  const tbody = w.document.querySelector('#tabla-acuerdos tbody');
  sinInyeccion(w, tbody);
  assert.ok(tbody.textContent.includes(XSS));
  tbody.querySelector('button.btn-outline-warning').click();
  assert.equal(args[0], XSS_JS);
  assert.equal(args[1], XSS_JS);
  assert.equal(w.__pwned, undefined);
  assert.ok(tbody.querySelector('.progress-bar').style.width === '40%');
});

test('línea de tiempo: comentarios maliciosos y eventos falsos', () => {
  const w = cargarCliente();
  w.__api.renderizarTimelineComentarios([
    { Usuario: XSS, Fecha_Hora: XSS, Comentario: XSS, Tipo: 'Comentario' },
    { Usuario: 'x', Fecha_Hora: '', Comentario: '[EVENTO_ESTATUS] falso', Tipo: 'Comentario' },
    { Usuario: 'sis', Fecha_Hora: '', Comentario: 'Cambio de estatus: "A" ➔ "B"', Tipo: 'Evento_Estatus' }
  ]);
  const cont = w.document.getElementById('contenedor-timeline-comentarios');
  sinInyeccion(w, cont);
  const badges = Array.from(cont.querySelectorAll('.badge')).map(b => b.textContent.trim());
  assert.deepEqual(badges, ['Cambio de Estatus'], 'sólo el evento real se muestra como evento');
});

test('usuarios, catálogos y notificaciones con datos maliciosos', () => {
  const w = cargarCliente();
  w.__api.setUser({ rol: 'Administrador', email: 'a@b.com' });
  let eliminado = null;
  w.eliminarCatalogoItemModal = (t, v) => { eliminado = [t, v]; };
  w.__api.renderizarTablaUsuarios([{ Correo: XSS_JS, Nombre: XSS, Rol: XSS, Subdirección: XSS, Jefatura_Departamento: XSS, Activo: XSS, TieneContrasena: false }]);
  w.__api.setCatalogos({ Dependencia: [XSS_JS], Organigrama: [] });
  w.__api.renderizarTablaCatalogos();
  w.__api.renderizarNotificacionesDetalle([{ Fecha_Envío: XSS, Correo_Destino: XSS, Asunto: XSS, Estatus_Envío: XSS }]);
  sinInyeccion(w, w.document.body);
  w.document.querySelector('#tabla-catalogos tbody button').click();
  assert.equal(eliminado[1], XSS_JS);
  assert.equal(w.__pwned, undefined);
  assert.ok(w.document.querySelector('#tabla-usuarios .badge.bg-warning'), 'insignia de credencial pendiente se conserva');
});
