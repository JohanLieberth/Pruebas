'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { JSDOM } = require('jsdom');
const { entornoCon, abrirAdmin, FOTO } = require('./ayudantes');

const espera = (ms = 15) => new Promise((r) => setTimeout(r, ms));

/** Abre una página real conectada a los .gs reales mediante google.script.run. */
function abrir(e, html, almacen) {
  const errores = [];
  const dom = new JSDOM(html, { runScripts: 'dangerously', url: 'https://x.test/', beforeParse(w) {
    w.scrollTo = () => {};
    if (almacen) w.sessionStorage.setItem('smr_sesion', almacen);
    w.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
    w.HTMLDialogElement.prototype.close = function () { this.open = false; };
    const runner = (ok, mal) => new Proxy({}, { get: (_, n) => n === 'withSuccessHandler' ? (f) => runner(f, mal)
      : n === 'withFailureHandler' ? (f) => runner(ok, f)
      : (...a) => setTimeout(() => {
        let r; try { if (e.sinRed) throw new Error('NetworkError'); r = JSON.parse(JSON.stringify(e.g[n](...JSON.parse(JSON.stringify(a))) ?? null)); }
        catch (x) { return mal({ message: x.message }); } ok(r); }, 0) });
    w.google = { script: { run: runner() } };
  } });
  dom.window.addEventListener('error', (x) => errores.push(x.message));
  const $ = (id) => dom.window.document.getElementById(id);
  return { w: dom.window, $, errores, poner: (id, v) => { $(id).value = v; $(id).dispatchEvent(new dom.window.Event('input', { bubbles: true })); $(id).dispatchEvent(new dom.window.Event('change', { bubbles: true })); },
    enviar: async (id) => { $(id).dispatchEvent(new dom.window.Event('submit', { cancelable: true, bubbles: true })); await espera(); } };
}
async function campo(e, pin, persona, noinv) {
  const p = abrir(e, e.g.doGet({ parameter: noinv ? { noinv } : {} }).contenido);
  p.entrar = async (clave, nombre) => { p.poner('a-usuario', 'LEV-01'); p.poner('a-pin', clave); p.poner('a-persona', nombre); await p.enviar('f-acceso'); await espera(); };
  await p.entrar(pin, persona);
  return p;
}
const conPuesto = (n) => { const e = entornoCon(n); const { pin } = e.g.crearPuesto_('admin', 'LEV-01', ['Archivo'], '2027-01-31'); return { e, pin }; };

test('entrar, filtrar, guardar y ver el avance', async () => {
  const { e, pin } = conPuesto(10);
  e.hojas['Inventario-MR'][2][2] = '<img src=x onerror=alert(1)> Cámara';
  const p = await campo(e, pin, 'Ana Pérez');
  assert.equal(p.$('v-lista').hidden, false);
  assert.equal(p.$('l-avance').textContent, '0 de 5');
  assert.equal(p.$('l-bienes').querySelectorAll('img').length, 0);
  p.poner('l-filtro', 'camara');
  assert.equal(p.$('l-bienes').children.length, 1);
  p.$('l-bienes').querySelector('button').click();
  assert.equal(p.$('v-ficha').hidden, false);
  p.poner('d-estado', 'Bueno'); p.poner('d-ubicacion', 'Pasillo'); p.poner('d-resguardante', 'Marta');
  await p.enviar('f-ficha');
  assert.equal(p.$('l-avance').textContent, '1 de 5');
  assert.equal(p.$('l-filtro').value, 'camara');
  assert.equal(e.hojas['Inventario-MR'][2][14], 'LEV-01 / Ana Pérez');
  assert.deepEqual(p.errores, []);
});

test('si termina la sesión, la misma persona recupera lo escrito y otra no', async () => {
  for (const [nombre, recupera] of [['ana perez', true], ['Luis Gómez', false]]) {
    const { e, pin } = conPuesto(10);
    const p = await campo(e, pin, 'Ana Pérez');
    p.$('l-bienes').querySelector('button').click();
    p.poner('d-estado', 'Malo'); p.poner('d-ubicacion', 'Bodega norte'); p.poner('d-resguardante', 'Marta');
    const nuevo = e.g.relevarPuesto_('admin', 'LEV-01').pin;
    await p.enviar('f-ficha');
    assert.equal(p.$('v-acceso').hidden, false);
    assert.equal(p.$('l-bienes').children.length, 0);
    assert.equal(e.hojas['Inventario-MR'][2][12], '');
    await p.entrar(nuevo, nombre);
    assert.equal(p.$('v-ficha').hidden, !recupera);
    assert.equal(p.$('d-ubicacion').value, recupera ? 'Bodega norte' : '');
  }
});

test('si falla la foto, el levantamiento queda y se reintenta solo la foto', async () => {
  const { e, pin } = conPuesto(4);
  const p = await campo(e, pin, 'Ana Pérez');
  p.w.prepararFoto = async () => FOTO;
  p.$('l-bienes').querySelector('button').click();
  p.poner('d-estado', 'Bueno'); p.poner('d-ubicacion', 'P'); p.poner('d-resguardante', 'R');
  Object.defineProperty(p.$('d-foto'), 'files', { value: [new p.w.File(['x'], 'a.jpg')] });
  p.$('d-foto').dispatchEvent(new p.w.Event('change')); await espera();
  e.estado.fallaFoto = true;
  await p.enviar('f-ficha'); await espera();
  assert.equal(e.hojas['Inventario-MR'][2][12], 'Bueno');
  assert.equal(p.$('btn-reintentar').hidden, false);
  e.estado.fallaFoto = false;
  p.$('btn-reintentar').click(); await espera(40);
  assert.ok(e.hojas['Inventario-MR'][2][15]);
  assert.equal(p.$('v-lista').hidden, false);
  assert.equal(e.hojas.Bitacora.filter((f) => f[2] === 'LEVANTAMIENTO').length, 1);
});

test('sin red avisa y conserva el formulario', async () => {
  const { e, pin } = conPuesto(4);
  const p = await campo(e, pin, 'Ana Pérez');
  p.$('l-bienes').querySelector('button').click();
  p.poner('d-estado', 'Bueno'); p.poner('d-ubicacion', 'P'); p.poner('d-resguardante', 'R');
  e.sinRed = true; await p.enviar('f-ficha');
  assert.equal(p.$('v-ficha').hidden, false); assert.equal(p.$('d-ubicacion').value, 'P'); assert.equal(p.$('btn-guardar').disabled, false);
});

test('enlace con número abre el bien; el de otra área se reporta', async () => {
  const { e, pin } = conPuesto(4);
  let p = await campo(e, pin, 'Ana Pérez', '100002'); await espera();
  assert.equal(p.$('v-ficha').hidden, false);
  p = await campo(e, pin, 'Ana Pérez', '100001'); await espera();
  assert.equal(p.$('v-hallazgo').hidden, false);
  p.poner('h-ubicacion', 'Pasillo'); await p.enviar('f-hallazgo');
  assert.equal(e.hojas.Hallazgos.length, 2);
});

test('panel: crear puesto, relevar, filtrar y conservar filtro al guardar', async () => {
  const e = entornoCon(6, { email: 'jefa@x.mx' });
  abrirAdmin(e);
  const p = abrir(e, e.dialogos[0].html); await espera();
  p.$('btn-crear-puesto').click(); await espera();
  p.poner('p-usuario', 'LEV-01'); p.poner('p-vence', '2027-01-31');
  p.w.document.querySelector('#p-areas input[value="Archivo"]').checked = true;
  p.w.document.querySelector('#dlg-cuerpo form').dispatchEvent(new p.w.Event('submit', { cancelable: true })); await espera(40);
  const pin = p.w.document.querySelector('.pin').textContent;
  assert.ok(e.g.ejecutarAccion('entrar', ['LEV-01', pin, 'Ana Pérez'], null).token);
  p.w.document.querySelector('[data-ver=bienes]').click(); await espera();
  p.poner('q-area', 'Área Jurídica'); p.poner('q-texto', 'ser3');
  assert.equal(p.$('t-bienes').children.length, 1);
  p.$('t-bienes').querySelector('button').click();
  p.poner('e-descripcion', 'MONITOR 3 NUEVO');
  p.w.document.querySelector('#dlg-cuerpo form').dispatchEvent(new p.w.Event('submit', { cancelable: true })); await espera(40);
  assert.equal(e.hojas['Inventario-MR'][3][2], 'MONITOR 3 NUEVO');
  assert.equal(p.$('q-area').value, 'Área Jurídica'); assert.equal(p.$('t-bienes').children.length, 1);
  assert.deepEqual(p.errores, []);
});

test('mapeo de Excel: sinónimos, columnas ausentes y ceros', () => {
  const e = entornoCon(1); abrirAdmin(e);
  const { w } = abrir(e, e.dialogos[0].html);
  const m = w.mapearFilas([['Etiqueta', 'Descripción', 'Costo'], ['00123', 'SILLA', '$5'], ['', '', ''], [null]]);
  assert.deepEqual(JSON.parse(JSON.stringify(m.filas)), [{ 'No. INV.': '00123', DESCRIPCION: 'SILLA', IMPORTE: '$5' }]);
  assert.throws(() => w.mapearFilas([['X'], ['1']]), /número de inventario/);
});
