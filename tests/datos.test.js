'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { crearEntorno, entornoCon, filaBien, ENCABEZADOS } = require('./ayudantes');

test('el simulador aplica el límite de 9 KB y distingue fórmulas de texto', () => {
  const e = entornoCon(1);
  assert.throws(() => e.g.PropertiesService.getScriptProperties().setProperty('x', 'a'.repeat(9217)), /too large/);
});

test('300 y 3000 bienes se leen completos', () => {
  assert.equal(entornoCon(300).g.leerBienes_().length, 300);
  assert.equal(entornoCon(3000).g.leerBienes_().length, 3000);
});

test('buscarBien_ con texto, número y ceros a la izquierda', () => {
  const filas = [filaBien(1), filaBien(2), filaBien(3), filaBien(4), filaBien(5)];
  filas[0][1] = '00123'; filas[1][1] = 100002; filas[2][1] = 'DUP'; filas[3][1] = 'dup '; filas[4][1] = 77;
  const { g } = crearEntorno({ hojas: { 'Inventario-MR': [ENCABEZADOS.slice(), ...filas] } });
  assert.equal(g.buscarBien_('00123').noInv, '00123');
  assert.equal(g.buscarBien_('100002').noInv, '100002');
  assert.equal(g.buscarBien_('0077').noInv, '77');
  assert.throws(() => g.buscarBien_('DUP'), /duplicado/i);
  assert.throws(() => g.buscarBien_('nada'), /No se encontró/);
  assert.throws(() => g.buscarBien_(''), /número de inventario/i);
});

test('textoSeguro_ neutraliza fórmulas y conserva ceros', () => {
  const e = entornoCon(1);
  assert.equal(e.g.textoSeguro_('=IMAGE("x")'), "'=IMAGE(\"x\")");
  ['+1', '-1', '@x', '00123', '2027-01-31', '1-2'].forEach((t) => assert.equal(e.g.textoSeguro_(t), "'" + t));
  assert.equal(e.g.textoSeguro_('Archivo'), 'Archivo');
  assert.equal(e.g.textoSeguro_('100005'), '100005');
  e.g.escribirCampos_(2, { UBICACION_REAL: '=IMAGE("https://x/"&B2)' });
  assert.equal(e.hojas['Inventario-MR'][1][11], '=IMAGE("https://x/"&B2)');
});

test('asegurarEsquema_ crea hojas en un libro nuevo y no toca columnas ajenas', () => {
  const n = crearEntorno({ hojas: { 'Hoja 1': [] } });
  n.g.asegurarEsquema_();
  assert.equal(n.hojas['Inventario-MR'][0].length, 16);
  assert.deepEqual(Object.keys(n.hojas).slice(1).sort(), ['Bitacora', 'Hallazgos', 'Inventario-MR', 'Puestos']);
  const v = crearEntorno({ hojas: { 'Invetario': [['No. INV.', 'NOTAS'], ['1', 'n']], Bitacora: [['Fecha', 'Usuario', 'Accion', 'No. INV.', 'Detalle']] } });
  v.g.asegurarEsquema_();
  assert.equal(v.hojas['Inventario-MR'], undefined);
  assert.deepEqual(v.hojas.Invetario[0].slice(0, 2), ['No. INV.', 'NOTAS']);
  assert.equal(v.hojas.Invetario[0].length, 17);
  assert.equal(v.hojas.Invetario[1][1], 'n');
  assert.deepEqual(v.hojas.Bitacora[0].slice(5), ['PUESTO', 'PERSONA']);
});

test('un error de lectura se informa, no se disfraza de lista vacía', () => {
  const { g } = crearEntorno({ hojas: { 'Inventario-MR': [['OTRA'], ['x']] } });
  assert.throws(() => g.leerBienes_(), /No\. INV\./);
  assert.throws(() => crearEntorno({ hojas: { X: [] } }).g.leerBienes_(), /Inventario-MR/);
});

test('el bloqueo se libera aunque falle y no se anida', () => {
  const e = entornoCon(1);
  assert.throws(() => e.g.conBloqueo_(() => e.g.conBloqueo_(() => { throw new Error('x'); })), /x/);
  assert.equal(e.bloqueosAbiertos(), 0);
  assert.equal(e.maxBloqueos(), 1);
});
