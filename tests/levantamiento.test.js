'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { entornoCon, entrarComo, FOTO } = require('./ayudantes');

const OK = { ubicacionReal: 'Pasillo 2', resguardanteReal: 'Marta Díaz', estadoReal: 'Bueno' };
const guardar = (e, t, n, d) => e.g.ejecutarAccion('guardarLevantamiento', [n, d || OK], t);

test('el puesto solo recibe su área y nunca el importe', () => {
  const e = entornoCon(10);
  const { token } = entrarComo(e, 'LEV-01', ['ARCHIVO'], 'Ana Pérez');
  const r = e.g.ejecutarAccion('misBienes', [], token);
  assert.equal(r.bienes.length, 5);
  assert.ok(!JSON.stringify(r).includes('importe') && !JSON.stringify(r).includes('1774'));
  assert.ok(r.bienes.every((b) => b.ubicacion === 'Archivo'));
  assert.deepEqual({ ...r.avance }, { total: 5, levantados: 0, pendientes: 5 });
  const jur = entrarComo(e, 'LEV-02', ['area juridica'], 'Eva Ruiz');
  assert.equal(e.g.ejecutarAccion('misBienes', [], jur.token).bienes.length, 5);
});

test('bienes sin ubicación forman su propia área', () => {
  const e = entornoCon(4);
  e.hojas['Inventario-MR'][1][8] = '';
  const { token } = entrarComo(e, 'LEV-01', ['SIN UBICACION'], 'Ana Pérez');
  assert.equal(e.g.ejecutarAccion('misBienes', [], token).bienes.length, 1);
});

test('relevo a la mitad conserva avance y autoría', () => {
  const e = entornoCon(10);
  const ana = entrarComo(e, 'LEV-01', ['Archivo'], 'Ana Pérez');
  guardar(e, ana.token, '100002'); guardar(e, ana.token, '100004');
  const { pin } = e.g.relevarPuesto_('admin', 'LEV-01');
  assert.throws(() => guardar(e, ana.token, '100006'), /SESION_INVALIDA/);
  const luis = e.g.ejecutarAccion('entrar', ['LEV-01', pin, 'Luis Gómez'], null).token;
  assert.equal(e.g.ejecutarAccion('misBienes', [], luis).avance.levantados, 2);
  assert.deepEqual({ ...guardar(e, luis, '100006').avance }, { total: 5, levantados: 3, pendientes: 2 });
  assert.deepEqual([2, 4, 6].map((f) => e.hojas['Inventario-MR'][f][14]), ['LEV-01 / Ana Pérez', 'LEV-01 / Ana Pérez', 'LEV-01 / Luis Gómez']);
});

test('valida área, estado y campos, y no escribe si falla', () => {
  const e = entornoCon(10);
  const { token } = entrarComo(e, 'LEV-01', ['Archivo'], 'Ana Pérez');
  const antes = JSON.stringify(e.hojas['Inventario-MR']);
  assert.throws(() => guardar(e, token, '100001'), /otra área/);
  assert.throws(() => guardar(e, token, '100002', { ...OK, estadoReal: 'x' }), /Estado no válido/);
  assert.throws(() => guardar(e, token, '100002', { ...OK, ubicacionReal: ' ' }), /ubicación/i);
  assert.throws(() => guardar(e, token, '100002', { ...OK, ubicacionReal: 'x'.repeat(301) }), /largo/);
  assert.throws(() => guardar(e, token, '100002', {}), /Estado no válido/);
  assert.equal(JSON.stringify(e.hojas['Inventario-MR']), antes);
  e.hojas['Inventario-MR'][4][1] = '100002';
  assert.throws(() => guardar(e, token, '100002'), /duplicado/i);
});

test('No localizado no exige ubicación ni resguardante y cuenta como levantado', () => {
  const e = entornoCon(4);
  const { token } = entrarComo(e, 'LEV-01', ['Archivo'], 'Ana Pérez');
  assert.equal(guardar(e, token, '100002', { estadoReal: 'No localizado' }).avance.levantados, 1);
});

test('dos guardados del mismo bien dejan ambos movimientos; columna extra intacta', () => {
  const e = entornoCon(4);
  e.hojas['Inventario-MR'][0].push('NOTAS'); e.hojas['Inventario-MR'][2].push('nota');
  const a = entrarComo(e, 'LEV-01', ['Archivo'], 'Ana Pérez'); const b = entrarComo(e, 'LEV-02', ['Archivo'], 'Eva Ruiz');
  guardar(e, a.token, '100002'); guardar(e, b.token, '100002', { ...OK, estadoReal: 'Malo' });
  const mov = e.hojas.Bitacora.filter((f) => f[2] === 'LEVANTAMIENTO');
  assert.deepEqual(mov.map((f) => f[6]), ['Ana Pérez', 'Eva Ruiz']);
  assert.equal(JSON.parse(mov[1][4]).anterior.estadoReal, 'Bueno');
  assert.equal(e.hojas['Inventario-MR'][2][12], 'Malo');
  assert.equal(e.hojas['Inventario-MR'][2][16], 'nota');
});

test('consultar fuera del área devuelve solo lo mínimo', () => {
  const e = entornoCon(4);
  const { token } = entrarComo(e, 'LEV-01', ['Archivo'], 'Ana Pérez');
  const r = e.g.ejecutarAccion('consultarBien', ['100001'], token);
  assert.equal(r.enMiArea, false);
  assert.deepEqual(Object.keys(r.bien).sort(), ['descripcion', 'marca', 'modelo', 'noInv', 'serie']);
  assert.equal(e.g.ejecutarAccion('consultarBien', ['100002'], token).enMiArea, true);
});

test('hallazgos', () => {
  const e = entornoCon(4);
  const { token } = entrarComo(e, 'LEV-01', ['Archivo'], 'Ana Pérez');
  const rep = (d) => e.g.ejecutarAccion('reportarHallazgo', [d], token);
  assert.ok(rep({ tipo: 'OTRA_AREA', noInv: '100001', ubicacion: 'Pasillo' }).id);
  assert.ok(rep({ tipo: 'SIN_REGISTRO', descripcion: '=SILLA', ubicacion: 'Pasillo', foto: FOTO }).id);
  assert.throws(() => rep({ tipo: 'OTRA_AREA', noInv: '100002', ubicacion: 'P' }), /su área/);
  assert.throws(() => rep({ tipo: 'SIN_REGISTRO', noInv: '100001', descripcion: 'x', ubicacion: 'P' }), /ya está registrado/);
  assert.throws(() => rep({ tipo: 'SIN_REGISTRO', ubicacion: 'P' }), /descripción/i);
  assert.throws(() => rep({ tipo: 'X', ubicacion: 'P' }), /Tipo/);
  assert.equal(e.hojas.Hallazgos.length, 3);
  assert.equal(e.hojas.Hallazgos[2][6], '=SILLA');
  assert.equal(e.hojas['Inventario-MR'].length, 5);
});
