'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { entornoCon, entrarComo, RAIZ } = require('./ayudantes');

test('el relevo cierra la sesión, anula el PIN y deja entrar a la nueva persona', () => {
  const e = entornoCon(10);
  const ana = entrarComo(e, 'LEV-01', ['Archivo'], 'Ana Pérez');
  assert.match(ana.pin, /^[A-HJ-NP-Z2-9]{8}$/);
  const nuevo = e.g.relevarPuesto_('admin', 'LEV-01').pin;
  assert.throws(() => e.g.exigirSesion_(ana.token), /SESION_INVALIDA/);
  assert.throws(() => e.g.ejecutarAccion('entrar', ['LEV-01', ana.pin, 'Ana Pérez'], null), /incorrectos/);
  const luis = e.g.ejecutarAccion('entrar', ['lev-01 ', nuevo.toLowerCase(), 'Luis Gómez'], null);
  assert.equal(luis.persona, 'Luis Gómez');
  assert.deepEqual(Array.from(luis.areas), ['Archivo']);
  assert.ok(!JSON.stringify(e.hojas.Puestos).includes(nuevo));
});

test('rechazos: sin nombre, inactivo, PIN vencido, mismo mensaje', () => {
  const e = entornoCon(4);
  const { pin, token } = entrarComo(e, 'LEV-01', ['Archivo'], 'Ana Pérez');
  const entrar = (u, p, n) => () => e.g.ejecutarAccion('entrar', [u, p, n], null);
  assert.throws(entrar('LEV-01', pin, '  '), /nombre/);
  const msj = (f) => { try { f(); } catch (x) { return x.message; } };
  assert.equal(msj(entrar('NADIE', 'AAAAAAAA', 'Ana Pérez')), msj(entrar('LEV-01', 'AAAAAAAA', 'Ana Pérez')));
  e.estado.ahora = Date.parse('2027-02-01T05:00:00Z'); // aún 31 de enero en Mérida
  assert.doesNotThrow(entrar('LEV-01', pin, 'Ana Pérez'));
  e.estado.ahora = Date.parse('2027-02-01T07:00:00Z');
  assert.throws(entrar('LEV-01', pin, 'Ana Pérez'), /venció/);
  assert.throws(() => e.g.exigirSesion_(token), /SESION_INVALIDA/);
  e.g.actualizarPuesto_('admin', 'LEV-01', ['Archivo'], '2027-02-28');
  const s = e.g.ejecutarAccion('entrar', ['LEV-01', pin, 'Ana Pérez'], null);
  e.g.desactivarPuesto_('admin', 'LEV-01');
  assert.throws(() => e.g.exigirSesion_(s.token), /SESION_INVALIDA/);
  assert.throws(entrar('LEV-01', pin, 'Ana Pérez'), /incorrectos/);
});

test('cinco fallos bloquean 15 minutos; relevar desbloquea', () => {
  const e = entornoCon(4);
  const { pin } = entrarComo(e, 'LEV-01', ['Archivo'], 'Ana Pérez');
  const entrar = (p) => e.g.ejecutarAccion('entrar', ['LEV-01', p, 'Ana Pérez'], null);
  for (let i = 0; i < 5; i++) assert.throws(() => entrar('AAAAAAAA'), /incorrectos/);
  assert.throws(() => entrar(pin), /intentos/);
  e.estado.ahora += 901000;
  assert.ok(entrar(pin).token);
  for (let i = 0; i < 5; i++) assert.throws(() => entrar('AAAAAAAA'));
  assert.ok(entrar(e.g.relevarPuesto_('admin', 'LEV-01').pin).token);
});

test('sesión: 8 horas, una por puesto, salir la cierra', () => {
  const e = entornoCon(4);
  const { pin, token } = entrarComo(e, 'LEV-01', ['Archivo'], 'Ana Pérez');
  const dos = e.g.ejecutarAccion('entrar', ['LEV-01', pin, 'Ana Pérez'], null).token;
  assert.throws(() => e.g.exigirSesion_(token), /SESION_INVALIDA/);
  e.estado.ahora += 8 * 3600e3 - 1000; assert.ok(e.g.exigirSesion_(dos));
  e.estado.ahora += 2000; assert.throws(() => e.g.exigirSesion_(dos), /SESION_INVALIDA/);
  const tres = e.g.ejecutarAccion('entrar', ['LEV-01', pin, 'Ana Pérez'], null).token;
  e.g.ejecutarAccion('salir', [], tres);
  assert.throws(() => e.g.exigirSesion_(tres), /SESION_INVALIDA/);
  [null, '', 'x', 'LEV-01.', {}, 5].forEach((t) => assert.throws(() => e.g.exigirSesion_(t), /SESION_INVALIDA/));
});

test('solo se aceptan acciones de campo', () => {
  const e = entornoCon(4);
  const { token } = entrarComo(e, 'LEV-01', ['Archivo'], 'Ana Pérez');
  ['constructor', '__proto__', 'crearPuesto', 'importar', null].forEach((n) =>
    assert.throws(() => e.g.ejecutarAccion(n, [], token), /Acción no permitida/));
  assert.throws(() => e.g.ejecutarAccion('misBienes', [], null), /SESION_INVALIDA/);
});

test('funciones públicas: solo las cinco previstas', () => {
  const publicas = fs.readdirSync(RAIZ).filter((f) => f.endsWith('.gs'))
    .flatMap((f) => [...fs.readFileSync(path.join(RAIZ, f), 'utf8').matchAll(/^(?:async )?(?:function\s+(\w+)|(?:var|let|const)\s+(\w+)\s*=\s*(?:function|\())/gm)].map((m) => m[1] || m[2]))
    .filter((n) => !n.endsWith('_'));
  assert.deepEqual(publicas.sort(), ['abrirAdministracion', 'doGet', 'ejecutarAccion', 'ejecutarAdmin', 'onOpen']);
});

test('crear puesto valida usuario, áreas y fecha, y no lista el hash', () => {
  const { g } = entornoCon(4);
  const crear = (...a) => () => g.crearPuesto_('admin', ...a);
  assert.throws(crear('a b', ['Archivo'], '2027-01-31'), /usuario/i);
  assert.throws(crear('LEV-01', [], '2027-01-31'), /área/);
  assert.throws(crear('LEV-01', ['No existe'], '2027-01-31'), /área/i);
  assert.throws(crear('LEV-01', ['Archivo'], '2026-12-01'), /fecha/i);
  assert.throws(crear('LEV-01', ['Archivo'], '2027-02-31'), /fecha/i);
  crear('LEV-01', ['Archivo', 'Área Jurídica'], '2027-01-31')();
  assert.throws(crear('lev-01', ['Archivo'], '2027-01-31'), /existe/);
  const [p] = g.listarPuestos_();
  assert.deepEqual(Array.from(p.areas), ['Archivo', 'Área Jurídica']);
  assert.equal(p.vence, '2027-01-31');
  assert.ok(!/hash/i.test(JSON.stringify(p)));
});

test('la página escapa el número del enlace y no se puede incrustar', () => {
  const { g } = entornoCon(1);
  const p = g.doGet({ parameter: { noinv: '"><script>alert(1)</script>' } });
  assert.ok(!p.contenido.includes('<script>alert(1)'));
  assert.equal(p.marco, 'DEFAULT');
});
