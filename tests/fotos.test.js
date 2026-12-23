'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { entornoCon, entrarComo, FOTO } = require('./ayudantes');

function preparar() {
  const e = entornoCon(6);
  const { token } = entrarComo(e, 'LEV-01', ['Archivo'], 'Ana Pérez');
  return { e, token, subir: (n, d) => e.g.ejecutarAccion('subirFoto', [n, d || FOTO], token), ver: (n, id) => e.g.ejecutarAccion('verFoto', [n, id], token) };
}

test('las fotos quedan privadas y se sirven solo a su puesto', () => {
  const { e, subir, ver } = preparar();
  const { fotoId } = subir('100002');
  assert.equal(e.archivos[fotoId].acceso, 'PRIVATE');
  assert.equal(ver('100002', fotoId), FOTO);
  assert.throws(() => ver('100004', fotoId), /no pertenece/);
  const otro = entrarComo(e, 'LEV-02', ['Área Jurídica'], 'Eva Ruiz');
  assert.throws(() => e.g.ejecutarAccion('verFoto', ['100002', fotoId], otro.token), /otra área/);
  assert.equal(e.hojas['Inventario-MR'][2][15], fotoId);
});

test('no borra archivos ajenos', () => {
  const { e, subir } = preparar();
  e.crearArchivo({ id: 'CONTRATO' });
  const { fotoId } = subir('100002');
  assert.throws(() => e.g.borrarFoto_('admin', '100002', 'CONTRATO'), /no pertenece/);
  assert.equal(e.archivos.CONTRATO.papelera, false);
  e.g.borrarFoto_('admin', '100002', fotoId);
  assert.equal(e.archivos[fotoId].papelera, true);
  assert.equal(e.hojas['Inventario-MR'][2][15], '');
});

test('límites: 3 fotos, tipo y 5 MB', () => {
  const { e, subir } = preparar();
  assert.throws(() => subir('100002', 'data:image/svg+xml;base64,AAAA'), /formato/i);
  assert.throws(() => subir('100002', 'data:text/html;base64,AAAA'), /formato/i);
  assert.throws(() => subir('100002', 'data:image/png;base64,' + 'A'.repeat(7 * 1024 * 1024)), /5 MB/);
  subir('100002'); subir('100002'); subir('100002');
  assert.throws(() => subir('100002'), /3 fotos/);
  assert.equal(Object.values(e.archivos).filter((a) => !a.papelera).length, 3);
  assert.equal(Object.keys(e.carpetas).length, 1);
});

test('si falla la foto, el levantamiento se conserva', () => {
  const { e, token, subir } = preparar();
  e.g.ejecutarAccion('guardarLevantamiento', ['100002', { ubicacionReal: 'P', resguardanteReal: 'R', estadoReal: 'Bueno' }], token);
  e.estado.fallaFoto = true;
  assert.throws(() => subir('100002'), /Drive/);
  assert.equal(e.hojas['Inventario-MR'][2][12], 'Bueno');
  e.estado.fallaFoto = false;
  assert.ok(subir('100002').fotoId);
});

test('privatizar fotos antiguas por lotes y contando errores', () => {
  const { e } = preparar();
  e.crearArchivo({ id: 'a1', acceso: 'ANYONE_WITH_LINK' }); e.crearArchivo({ id: 'a2', acceso: 'ANYONE_WITH_LINK', bloqueado: true });
  e.hojas['Inventario-MR'][1][15] = 'a1,a2';
  const r = e.g.privatizarFotos_('admin', 0);
  assert.deepEqual({ ...r }, { revisadas: 2, errores: 1, siguiente: null });
  assert.equal(e.archivos.a1.acceso, 'PRIVATE');
});
