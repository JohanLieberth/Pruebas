'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { crearEntorno, entornoCon, entrarComo, abrirAdmin, ENCABEZADOS } = require('./ayudantes');

const hoja = (e) => e.hojas['Inventario-MR'];
const conAdmin = (n, op) => { const e = entornoCon(n, { email: 'jefa@x.mx', ...op }); const t = abrirAdmin(e); return { e, admin: (a, ...args) => e.g.ejecutarAdmin(a, args, t), t }; };

test('no se puede abrir desde la web ni con solo lectura', () => {
  const e = entornoCon(2);
  assert.throws(() => e.g.abrirAdministracion());
  e.estado.enHoja = true; e.estado.soloLectura = true;
  assert.throws(() => e.g.abrirAdministracion(), /permiso/);
  assert.equal(Object.keys(e.cache).filter((k) => k.startsWith('ADM')).length, 0);
  assert.equal(e.dialogos.length, 0);
});

test('token ausente, de campo, vencido o acción desconocida', () => {
  const { e, t } = conAdmin(4);
  const campo = entrarComo(e, 'LEV-01', ['Archivo'], 'Ana Pérez').token;
  [null, '', 'x', campo].forEach((x) => assert.throws(() => e.g.ejecutarAdmin('listarBienes', [], x), /ADMIN_INVALIDO/));
  assert.throws(() => e.g.ejecutarAdmin('constructor', [], t), /Acción no permitida/);
  assert.throws(() => e.g.exigirSesion_(t), /SESION_INVALIDA/);
  assert.equal(e.g.ejecutarAdmin('listarBienes', [], t).length, 4);
  e.estado.ahora += 7201e3;
  assert.throws(() => e.g.ejecutarAdmin('listarBienes', [], t), /ADMIN_INVALIDO/);
});

test('editar guarda datos patrimoniales sin cambiar al autor del levantamiento', () => {
  const { e, admin } = conAdmin(4);
  hoja(e)[2][14] = 'LEV-01 / Ana Pérez';
  admin('editarBien', '100002', { descripcion: 'SILLA', serie: 'S', marca: 'M', modelo: 'O', importe: '1,250.50', ubicacion: 'Archivo', resguardado: 'R' });
  assert.deepEqual(hoja(e)[2].slice(2, 8), ['SILLA', 'S', 'O', 'M', 'BUENO', 1250.5]);
  assert.equal(hoja(e)[2][14], 'LEV-01 / Ana Pérez');
  assert.throws(() => admin('editarBien', '100002', { importe: 'abc' }), /importe/i);
  assert.throws(() => admin('editarBien', '100002', { fotoId: 'x' }), /campo/i);
  admin('editarBien', '100002', { estadoReal: 'Malo' });
  assert.match(hoja(e)[2][14], /^ADMIN \/ jefa@x\.mx/);
});

test('alta: rechaza duplicado con 300 bienes, conserva ceros y sirve en hoja vacía', () => {
  const { e, admin } = conAdmin(300);
  assert.throws(() => admin('altaBien', { noInv: '100005', descripcion: 'x' }), /ya existe/);
  admin('altaBien', { noInv: '00900', descripcion: 'MESA', ubicacion: 'Archivo' });
  assert.equal(hoja(e)[301][1], '00900'); assert.equal(hoja(e)[301][0], 301);
  const n = crearEntorno({ hojas: { 'Hoja 1': [] } }); const t = abrirAdmin(n);
  n.g.ejecutarAdmin('altaBien', [{ noInv: '1', descripcion: 'x' }], t);
  assert.equal(n.hojas['Inventario-MR'].length, 2);
});

test('trasladar no marca como levantado', () => {
  const { e, admin } = conAdmin(4);
  admin('trasladarBien', '100002', { ubicacionReal: 'Bodega', resguardanteReal: 'R', motivo: 'obra' });
  const { token } = entrarComo(e, 'LEV-01', ['Archivo'], 'Ana Pérez');
  assert.equal(e.g.ejecutarAccion('misBienes', [], token).avance.levantados, 0);
  assert.equal(hoja(e)[2][11], 'Bodega');
});

test('importar en hoja nueva', () => {
  const e = crearEntorno({ hojas: { 'Hoja 1': [] } }); const t = abrirAdmin(e);
  const r = e.g.ejecutarAdmin('importar', [[{ 'No. INV.': '00123', DESCRIPCION: 'A', IMPORTE: '$1,774.00', UBICACION: 'Archivo' }, { 'No. INV.': '' }, { 'No. INV.': '00123' }], 'omitir'], t);
  assert.deepEqual({ ...r }, { nuevos: 1, actualizados: 0, omitidos: 1, errores: 1 });
  assert.equal(e.hojas['Inventario-MR'][1][1], '00123');
  assert.equal(e.hojas['Inventario-MR'][1][7], 1774);
});

test('importar no pisa levantamientos, notas ni fórmulas', () => {
  const { e, admin } = conAdmin(3);
  const f = { formula: '=1+1' };
  hoja(e)[0].push('NOTAS'); hoja(e).slice(1).forEach((x, i) => x.push(i ? 'nota' : f));
  hoja(e)[1][1] = '00777'; hoja(e)[1][12] = 'Bueno';
  const antes = JSON.stringify(hoja(e));
  assert.equal(admin('importar', [{ 'No. INV.': '00777', DESCRIPCION: 'NUEVA' }], 'omitir').omitidos, 1);
  assert.equal(JSON.stringify(hoja(e)), antes);
  const r = admin('importar', [{ 'No. INV.': '00777', DESCRIPCION: 'NUEVA', ESTADO_REAL: '', SERIE: '' }, { 'No. INV.': '5', DESCRIPCION: 'B' }], 'actualizar');
  assert.deepEqual({ ...r }, { nuevos: 1, actualizados: 1, omitidos: 0, errores: 0 });
  assert.deepEqual([hoja(e)[1][1], hoja(e)[1][2], hoja(e)[1][3], hoja(e)[1][12], hoja(e)[1][16]], ['00777', 'NUEVA', 'SER1', 'Bueno', f]);
  assert.equal(hoja(e)[2][16], 'nota');
  assert.throws(() => admin('importar', [], 'borrar'), /opción/i);
});

test('importar: datos inválidos cuentan como error', () => {
  const { admin } = conAdmin(3);
  const r = admin('importar', [{ 'No. INV.': '9', IMPORTE: 'abc' }, { 'No. INV.': '10', ESTADO_REAL: 'raro' }, null], 'actualizar');
  assert.equal(r.errores, 3); assert.equal(r.nuevos, 0);
});

test('puestos y hallazgos desde el panel', () => {
  const { e, admin } = conAdmin(4);
  const { pin } = admin('crearPuesto', 'LEV-01', ['Archivo'], '2027-01-31');
  const t = e.g.ejecutarAccion('entrar', ['LEV-01', pin, 'Ana Pérez'], null).token;
  e.g.ejecutarAccion('guardarLevantamiento', ['100002', { estadoReal: 'No localizado' }], t);
  const [p] = admin('listarPuestos');
  assert.equal(p.persona, 'Ana Pérez'); assert.deepEqual({ ...p.avance }, { total: 2, levantados: 1, pendientes: 1 });
  const { id } = e.g.ejecutarAccion('reportarHallazgo', [{ tipo: 'SIN_REGISTRO', descripcion: 'x', ubicacion: 'y' }], t);
  assert.equal(admin('listarHallazgos').length, 1);
  admin('resolverHallazgo', id, 'ATENDIDO');
  assert.equal(admin('listarHallazgos')[0].estatus, 'ATENDIDO');
  assert.throws(() => admin('resolverHallazgo', id, 'x'), /Estatus/);
  assert.ok(e.hojas.Bitacora.some((f) => f[2] === 'PUESTO_CREADO' && f[1] === 'jefa@x.mx'));
  assert.ok(!JSON.stringify(e.hojas.Bitacora).includes(pin));
});

test('los datos con fechas llegan como texto', () => {
  const { e, admin } = conAdmin(2);
  hoja(e)[1][13] = new Date(0);
  const s = admin('listarBienes');

  assert.equal(typeof s[0].ultimaActualizacion, 'string');
});
