'use strict';
/** Abre las páginas reales conectadas a los .gs reales. */
const { JSDOM } = require('jsdom');
const { entornoCon } = require('./ayudantes');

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
        let r; try { if (e.sinRed) throw new Error('NetworkError'); r = JSON.parse(JSON.stringify(e.g[n](...JSON.parse(JSON.stringify(a))) ?? null)); if (e.perder && a[0] === e.perder) throw new Error('NetworkError'); }
        catch (x) { return mal({ message: x.message }); } ok(r); }, e.demora || 0) });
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

module.exports = { abrir, campo, conPuesto, espera };
