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

test('los textos de estado y las insignias sobre el fondo zafiro también cumplen AA', () => {
  const v = variables();
  ['peligro-sobre-zafiro', 'exito-sobre-zafiro', 'advertencia-sobre-zafiro', 'secundario-sobre-zafiro'].forEach(t => {
    assert.ok(v[t], `falta --${t}`);
    const r = contraste(v[t], v['zafiro']);
    assert.ok(r >= 4.5, `${t} sobre zafiro: ${r.toFixed(2)}:1`);
  });
  assert.match(estilos, /\.app-view \.text-danger\s*{[^}]*var\(--peligro-sobre-zafiro\)/);
  assert.match(estilos, /\.app-view \.text-success\s*{[^}]*var\(--exito-sobre-zafiro\)/);
  assert.match(estilos, /\.app-view \.text-secondary\s*{[^}]*var\(--secundario-sobre-zafiro\)/);
  // Dentro de superficies perla vuelven a los colores de estado normales
  assert.match(estilos, /\.card \.text-danger[^{]*{[^}]*var\(--peligro\)/);
  // Insignias claras: texto oscuro aunque estén sobre zafiro
  assert.match(estilos, /\.badge\.bg-light\s*{[^}]*color:\s*var\(--texto-sobre-perla\)\s*!important/);
  // Mensaje del spinner sobre la capa oscura
  assert.match(estilos, /#spinner-overlay[^{]*\.text-primary[^{]*{[^}]*var\(--texto-sobre-zafiro\)/);
  // texto secundario sobre perla
  assert.ok(contraste(v['texto-suave-sobre-perla'], v['perla']) >= 4.5);
  assert.match(estilos, /\.card \.text-secondary[^{]*{[^}]*var\(--texto-suave-sobre-perla\)/);
});

test('el bloque del usuario en la barra solo aparece en pantallas muy anchas para que la barra no se desborde', () => {
  const index = fs.readFileSync(path.join(RAIZ, 'Index.html'), 'utf8');
  assert.match(index, /class="[^"]*usuario-barra[^"]*"/);
  assert.doesNotMatch(index, /d-xxl-block fs-7/);
  assert.match(estilos, /@media \(min-width: 1700px\)\s*{[^}]*\.usuario-barra/);
});
