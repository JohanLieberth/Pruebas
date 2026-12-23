'use strict';
/** Casos encontrados en la revisión independiente. */
const test = require('node:test');
const assert = require('node:assert/strict');
const { entornoCon, entrarComo, abrirAdmin, FOTO } = require('./ayudantes');
const { abrir, campo, conPuesto, espera } = require('./pagina');

const hoja = (e) => e.hojas['Inventario-MR'];
const OK = { ubicacionReal: 'P', resguardanteReal: 'R', estadoReal: 'Bueno' };
const conAdmin = (n) => { const e = entornoCon(n, { email: 'jefa@x.mx' }); const t = abrirAdmin(e); return { e, admin: (a, ...x) => e.g.ejecutarAdmin(a, x, t) }; };

test('con red lenta no se puede salir de la ficha ni mezclar bienes', async () => {
  const { e, pin } = conPuesto(8);
  const p = await campo(e, pin, 'Ana Pérez');
  p.$('l-bienes').querySelectorAll('button')[0].click();
  p.poner('d-estado', 'Bueno'); p.poner('d-ubicacion', 'P'); p.poner('d-resguardante', 'R');
  e.demora = 60;
  await p.enviar('f-ficha');
  assert.equal(p.$('btn-volver').disabled, true); assert.equal(p.$('btn-salir').disabled, true);
  p.$('btn-volver').click();
  assert.equal(p.$('v-ficha').hidden, false);
  await espera(120);
  assert.equal(p.$('v-lista').hidden, false); assert.equal(p.$('btn-volver').disabled, false);
  // Una búsqueda que responde tarde no reemplaza la ficha que ya se abrió.
  p.poner('b-numero', '100008'); await p.enviar('f-buscar');
  p.$('l-bienes').querySelectorAll('button')[0].click();
  const abierto = p.$('d-datos').textContent;
  await espera(120);
  assert.equal(p.$('d-datos').textContent, abierto);
});

test('importar no revierte el trabajo de campo ni cambia su autor, y registra valores', () => {
  const { e, admin } = conAdmin(4);
  const { token } = entrarComo(e, 'LEV-01', ['Archivo'], 'Ana Pérez');
  e.g.ejecutarAccion('guardarLevantamiento', ['100002', OK], token);
  const r = admin('importar', [{ 'No. INV.': '100002', DESCRIPCION: 'CORREGIDA', ESTADO_REAL: 'Malo', UBICACION_REAL: 'vieja' }, { 'No. INV.': '100004', DESCRIPCION: 'MONITOR LCD 4' }], 'actualizar');
  assert.deepEqual([r.actualizados, r.omitidos], [1, 1]);
  assert.deepEqual([hoja(e)[2][2], hoja(e)[2][11], hoja(e)[2][12], hoja(e)[2][14]], ['CORREGIDA', 'P', 'Bueno', 'LEV-01 / Ana Pérez']);
  const mov = e.hojas.Bitacora.filter((f) => f[2] === 'CARGA_CAMBIO');
  assert.equal(mov.length, 1); assert.equal(JSON.parse(mov[0][4]).anterior.descripcion, 'MONITOR LCD 2');
});

test('importar y dar de alta reconocen números que perdieron los ceros', () => {
  const { e, admin } = conAdmin(2);
  hoja(e)[1][1] = 123;
  assert.equal(admin('importar', [{ 'No. INV.': '00123' }], 'omitir').omitidos, 1);
  assert.equal(admin('importar', [{ 'No. INV.': '00123', DESCRIPCION: 'X' }], 'actualizar').actualizados, 1);
  assert.throws(() => admin('altaBien', { noInv: '00123', descripcion: 'x' }), /ya existe/);
  assert.equal(hoja(e).length, 3);
  const r = admin('importar', [{ 'No. INV.': '7', FILA: 5 }, { 'No. INV.': '007', FILA: 6 }], 'omitir');
  assert.deepEqual([r.nuevos, r.errores], [1, 1]);
  assert.equal(r.detalles[0].fila, 6); assert.match(r.detalles[0].motivo, /ceros/);
});

test('reintentar una foto o reporte ya recibido no lo duplica', () => {
  const e = entornoCon(4);
  const { token } = entrarComo(e, 'LEV-01', ['Archivo'], 'Ana Pérez');
  const f = () => e.g.ejecutarAccion('subirFoto', ['100002', FOTO, 'op-12345678'], token).fotoId;
  assert.equal(f(), f()); assert.equal(Object.keys(e.archivos).length, 1);
  const h = () => e.g.ejecutarAccion('reportarHallazgo', [{ tipo: 'SIN_REGISTRO', descripcion: 'x', ubicacion: 'y', opId: 'op-87654321' }], token).id;
  assert.equal(h(), h()); assert.equal(e.hojas.Hallazgos.length, 2);
});

test('respuesta perdida: el reintento desde la pantalla no duplica la foto', async () => {
  const { e, pin } = conPuesto(4);
  const p = await campo(e, pin, 'Ana Pérez');
  p.w.prepararFoto = async () => FOTO;
  p.$('l-bienes').querySelector('button').click();
  p.poner('d-estado', 'Bueno'); p.poner('d-ubicacion', 'P'); p.poner('d-resguardante', 'R');
  Object.defineProperty(p.$('d-foto'), 'files', { value: [new p.w.File(['x'], 'a.jpg')] });
  p.$('d-foto').dispatchEvent(new p.w.Event('change')); await espera();
  e.perder = 'subirFoto';
  await p.enviar('f-ficha'); await espera();
  assert.match(p.$('aviso').textContent, /NetworkError/);
  e.perder = null;
  p.$('btn-reintentar').click(); await espera(40);
  assert.equal(hoja(e)[2][15], 'foto1');
});

test('el acceso fallido no toma el bloqueo general y el bloqueo queda en bitácora', () => {
  const e = entornoCon(2); entrarComo(e, 'LEV-01', ['Archivo'], 'Ana Pérez');
  const antes = e.vecesBloqueado();
  for (let i = 0; i < 4; i++) assert.throws(() => e.g.ejecutarAccion('entrar', ['LEV-01', 'AAAAAAAA', 'Ana Pérez'], null));
  assert.equal(e.vecesBloqueado(), antes);
  assert.throws(() => e.g.ejecutarAccion('entrar', ['LEV-01', 'AAAAAAAA', 'Ana Pérez'], null));
  assert.equal(e.hojas.Bitacora.filter((f) => f[2] === 'ACCESO_BLOQUEADO').length, 1);
});

test('una foto que ya no existe en Drive se puede quitar del bien', () => {
  const { e, admin } = conAdmin(2);
  hoja(e)[1][15] = 'perdida';
  assert.equal(admin('borrarFoto', '100001', 'perdida').enPapelera, false);
  assert.equal(hoja(e)[1][15], '');
});

test('Excel: lee el valor real de cada celda y el texto de CSV', async () => {
  const { e } = conAdmin(1);
  const { w } = abrir(e, e.dialogos[0].html);
  w.TextDecoder = TextDecoder;
  const t = (c) => w.celdaATexto(c);
  assert.equal(t({ t: 'n', v: 511200000123, w: '5.112E+11' }), '511200000123');
  assert.equal(t({ t: 'n', v: 1234.56, w: '$1,235' }), '1234.56');
  assert.equal(t({ t: 'n', v: 123, w: '00123' }), '00123');
  assert.equal(t({ t: 'n', v: 0, w: '$-' }), '0');
  assert.equal(t({ t: 'e', v: 42, w: '#N/A' }), ''); assert.equal(t(undefined), '');
  assert.equal(w.leerCsv(Buffer.from('Área,Descripción')), 'Área,Descripción');
  assert.equal(w.leerCsv(Buffer.from('Área', 'latin1')), 'Área');
  const m = w.mapearFilas([['Etiqueta', 'Resguardante', 'Color'], ['1', 'Eva', 'rojo'], [''], ['2', '', '']]);
  assert.deepEqual([...m.ignoradas], ['Color']); assert.equal(m.filas[0].RESGUARDADO, 'Eva'); assert.equal(m.filas[1].FILA, 4);
});
