/**
 * Pruebas de adjuntos en Drive (Adjuntos.gs) con Drive v3 y UrlFetchApp simulados.
 */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { sistemaConUsuarios, crearAcuerdoAdmin } = require('./ayudantes');

const b64 = s => Buffer.from(s, 'utf8').toString('base64');

function escenario() {
  const ctx = sistemaConUsuarios();
  const { sim, tokens } = ctx;
  const id = crearAcuerdoAdmin(sim, tokens, { responsables: 'op.b@ejemplo.com, jef@ejemplo.com, lector@ejemplo.com' });
  return Object.assign(ctx, { id });
}

test('subir, listar y descargar un adjunto (ida y vuelta)', () => {
  const { sim, tokens, id } = escenario();
  const r = sim.llamar('subirAdjunto', [id, { nombre: 'oficio.pdf', tipoMime: 'application/pdf', base64: b64('%PDF contenido') }], tokens.jefatura);
  assert.equal(r.success, true);
  const det = sim.llamar('obtenerAcuerdo', [id], tokens.lector);
  assert.equal(det.adjuntos.length, 1);
  assert.equal(det.adjuntos[0].Nombre, 'oficio.pdf');
  assert.equal(Number(det.adjuntos[0].Tamaño), 14);
  assert.equal(det.adjuntos[0].Subido_Por, 'jef@ejemplo.com');
  assert.ok(!JSON.stringify(det).includes(Object.keys(sim.drive).find(k => sim.drive[k].name === 'oficio.pdf')), 'el ID de Drive no sale al cliente');
  const d = sim.llamar('descargarAdjunto', [r.idAdjunto], tokens.lector);
  assert.equal(Buffer.from(d.base64, 'base64').toString('utf8'), '%PDF contenido');
  assert.equal(d.nombre, 'oficio.pdf');
  assert.equal(d.tipoMime, 'application/pdf');
  // Se guarda en "Planner Acuerdos/<ID_Plan>", sin compartir.
  const archivo = Object.values(sim.drive).find(f => f.name === 'oficio.pdf');
  const carpeta = sim.drive[archivo.parents[0]];
  assert.equal(carpeta.name, det.acuerdo.ID_Plan);
  assert.equal(sim.drive[carpeta.parents[0]].name, 'Planner Acuerdos');
});

test('límites: vacío, más de 10 MB, nombre vacío o con ruta, base64 inválido', () => {
  const { sim, tokens, id } = escenario();
  const subir = a => sim.llamar('subirAdjunto', [id, a], tokens.operadorB);
  assert.throws(() => subir({ nombre: 'a.txt', tipoMime: 'text/plain', base64: '' }), /vacío/);
  assert.throws(() => subir({ nombre: 'a.txt', tipoMime: 'text/plain', base64: Buffer.alloc(10 * 1024 * 1024 + 1).toString('base64') }), /10 MB/);
  assert.throws(() => subir({ nombre: '   ', tipoMime: 'text/plain', base64: b64('x') }), /nombre/);
  assert.throws(() => subir({ nombre: 'a.txt', tipoMime: 'text/plain', base64: '###no-es-base64###' }), /no es válido/);
  assert.throws(() => subir(null), /no es válido/);
  const r = subir({ nombre: '../../secreto\\..\\informe.docx', tipoMime: 'text/html"><script>', base64: b64('x') });
  const adj = sim.llamar('obtenerAcuerdo', [id], tokens.admin).adjuntos.find(a => a.ID_Adjunto === r.idAdjunto);
  assert.equal(adj.Nombre, 'informe.docx');
  assert.equal(sim.llamar('descargarAdjunto', [r.idAdjunto], tokens.admin).tipoMime, 'application/octet-stream');
});

test('el Lector no sube; tarea ajena: descarga y borrado no confirman que existe', () => {
  const { sim, tokens, id } = escenario();
  assert.throws(() => sim.llamar('subirAdjunto', [id, { nombre: 'a.txt', tipoMime: 'text/plain', base64: b64('x') }], tokens.lector), /Lector/);
  const r = sim.llamar('subirAdjunto', [id, { nombre: 'a.txt', tipoMime: 'text/plain', base64: b64('x') }], tokens.operadorB);
  assert.throws(() => sim.llamar('descargarAdjunto', [r.idAdjunto], tokens.operadorA), /no encontrado o sin acceso/);
  assert.throws(() => sim.llamar('eliminarAdjunto', [r.idAdjunto], tokens.operadorA), /no encontrado o sin acceso/);
  assert.throws(() => sim.llamar('descargarAdjunto', ['ADJ-NO-EXISTE'], tokens.operadorA), /no encontrado o sin acceso/);
  assert.throws(() => sim.llamar('subirAdjunto', [id, { nombre: 'a.txt', tipoMime: 'text/plain', base64: b64('x') }], tokens.operadorA), /sin acceso/);
});

test('sólo el autor o un Administrador eliminan; el archivo va a la papelera', () => {
  const { sim, tokens, id } = escenario();
  const r = sim.llamar('subirAdjunto', [id, { nombre: 'a.txt', tipoMime: 'text/plain', base64: b64('x') }], tokens.operadorB);
  assert.throws(() => sim.llamar('eliminarAdjunto', [r.idAdjunto], tokens.jefatura), /quien subió/);
  sim.llamar('eliminarAdjunto', [r.idAdjunto], tokens.operadorB);
  assert.equal(sim.llamar('obtenerAcuerdo', [id], tokens.admin).adjuntos.length, 0);
  assert.equal(Object.values(sim.drive).find(f => f.name === 'a.txt').trashed, true);
  const r2 = sim.llamar('subirAdjunto', [id, { nombre: 'b.txt', tipoMime: 'text/plain', base64: b64('y') }], tokens.operadorB);
  assert.equal(sim.llamar('eliminarAdjunto', [r2.idAdjunto], tokens.admin).success, true);
});

test('el manifiesto declara drive.file, solicitudes externas y el servicio avanzado Drive v3', () => {
  const m = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'appsscript.json'), 'utf8'));
  assert.ok(m.oauthScopes.includes('https://www.googleapis.com/auth/drive.file'));
  assert.ok(m.oauthScopes.includes('https://www.googleapis.com/auth/script.external_request'));
  assert.ok(!m.oauthScopes.includes('https://www.googleapis.com/auth/drive'), 'sin acceso completo a Drive');
  assert.deepEqual(m.dependencies.enabledAdvancedServices, [{ userSymbol: 'Drive', version: 'v3', serviceId: 'drive' }]);
});

test('un base64 mayor al límite se rechaza antes de decodificarlo', () => {
  const { sim, tokens, id } = escenario();
  let decodificaciones = 0;
  const original = sim.ctx.Utilities.base64Decode;
  sim.ctx.Utilities.base64Decode = (t) => { decodificaciones++; return original(t); };
  const enorme = 'A'.repeat(Math.ceil((10 * 1024 * 1024) / 3) * 4 + 8);
  assert.throws(() => sim.llamar('subirAdjunto', [id, { nombre: 'g.bin', tipoMime: 'application/octet-stream', base64: enorme }], tokens.operadorB), /10 MB/);
  assert.equal(decodificaciones, 0);
});
