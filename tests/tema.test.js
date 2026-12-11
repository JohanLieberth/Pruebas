/**
 * Pruebas del tema zafiro / perla / brasa (Fase 5): valores y contraste WCAG AA.
 */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const RAIZ = path.join(__dirname, '..');
const estilos = fs.readFileSync(path.join(RAIZ, 'Styles.html'), 'utf8');

function variables() {
  const raiz = estilos.match(/:root\s*{([^}]*)}/)[1];
  const vars = {};
  raiz.replace(/--([\w-]+)\s*:\s*([^;]+);/g, (_, n, v) => { vars[n] = v.trim(); });
  // resuelve var(--x)
  Object.keys(vars).forEach(k => { const m = vars[k].match(/^var\(--([\w-]+)\)$/); if (m) vars[k] = vars[m[1]]; });
  return vars;
}
function luminancia(hex) {
  const n = hex.replace('#', '');
  const c = [0, 2, 4].map(i => parseInt(n.substr(i, 2), 16) / 255)
    .map(v => v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}
function contraste(a, b) {
  const [x, y] = [luminancia(a), luminancia(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

test('los colores principales del tema son los del spec', () => {
  const v = variables();
  assert.equal(v['zafiro'].toUpperCase(), '#13285A');
  assert.equal(v['perla'].toUpperCase(), '#ECEBE6');
  assert.equal(v['brasa'].toUpperCase(), '#FF5A12');
  assert.equal(v['primary-color'].toUpperCase(), '#13285A');
});

test('todo par de texto y fondo del tema cumple WCAG AA (4.5:1)', () => {
  const v = variables();
  const pares = [
    ['texto-sobre-perla', 'perla'], ['texto-sobre-zafiro', 'zafiro'], ['texto-suave-sobre-zafiro', 'zafiro'],
    ['zafiro', 'brasa'], ['texto-sobre-perla', 'perla-oscuro'], ['zafiro', 'advertencia'],
    ['#ffffff', 'exito'], ['#ffffff', 'peligro'], ['#ffffff', 'info'], ['#ffffff', 'zafiro-claro']
  ];
  pares.forEach(([t, f]) => {
    const ct = t.startsWith('#') ? t : v[t];
    const cf = v[f];
    assert.ok(ct && cf, `faltan variables ${t}/${f}`);
    const r = contraste(ct, cf);
    assert.ok(r >= 4.5, `${t} sobre ${f}: ${r.toFixed(2)}:1`);
  });
});

test('el fondo, la barra y el botón principal usan el tema; no queda el azul anterior', () => {
  assert.match(estilos, /body\s*{[^}]*background-color:\s*var\(--zafiro\)/);
  assert.match(estilos, /\.btn-primary-custom\s*{[^}]*background-color:\s*var\(--brasa\)[^}]*color:\s*var\(--zafiro\)/);
  const archivos = ['Styles.html', 'JavaScript.html', 'JavaScriptPlanner.html', 'Index.html'];
  archivos.forEach(a => {
    const lineas = fs.readFileSync(path.join(RAIZ, a), 'utf8').split('\n')
      .filter(l => /#2b4c7e|#1f375c/i.test(l) && !/PALETA_COLORES_UI\s*=/.test(l));
    assert.deepEqual(lineas, [], `${a} aún usa el azul anterior`);
  });
});
