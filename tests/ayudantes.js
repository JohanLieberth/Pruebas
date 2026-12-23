'use strict';
/** Google Apps Script simulado: ejecuta los .gs reales contra hojas en memoria. */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const crypto = require('crypto');

const RAIZ = path.join(__dirname, '..');
const ENCABEZADOS = ['No.', 'No. INV.', 'DESCRIPCION', 'SERIE', 'MODELO', 'MARCA', 'ESTADO', 'IMPORTE',
  'UBICACION', 'RESGUARDADO', 'RESGUARDANTE_REAL', 'UBICACION_REAL', 'ESTADO_REAL',
  'ULTIMA_ACTUALIZACION', 'USUARIO_OPERADOR', 'FOTO_ID'];

/** Imita la interpretación que Sheets hace de un texto escrito con setValue. */
function interpretar(v) {
  if (typeof v !== 'string') return v;
  if (v[0] === "'") return v.slice(1);
  if (v[0] === '=' || v[0] === '+') return { formula: v };
  if (/^\d+(\.\d+)?$/.test(v)) return Number(v);
  if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return new Date(v + 'T00:00:00Z');
  return v;
}

function crearEntorno(op = {}) {
  const estado = { ahora: op.ahora || Date.parse('2026-12-23T16:00:00Z'), email: op.email || '',
    enHoja: !!op.enHoja, soloLectura: false, fallaFoto: false };
  const props = {}; const cache = {}; const archivos = {}; const carpetas = {}; const dialogos = []; const menus = [];
  let bloqueos = 0; let conteoId = 0; let maxBloqueos = 0; let veces = 0;
  const hojas = {}; const orden = [];

  class FechaSimulada extends Date {
    constructor(...a) { if (a.length) super(...a); else super(estado.ahora); }
    static now() { return estado.ahora; }
  }

  function crearHoja(nombre, datos) { hojas[nombre] = datos; orden.push(nombre); return hoja(nombre); }
  function hoja(nombre) {
    const d = hojas[nombre];
    const rango = (f, c, h = 1, w = 1) => {
      if (f < 1 || c < 1 || h < 1 || w < 1) throw new Error('Las coordenadas del rango no son válidas.');
      const r = {
        getValues: () => Array.from({ length: h }, (_, i) => Array.from({ length: w }, (_, j) => {
          const x = (d[f - 1 + i] || [])[c - 1 + j];
          if (x === undefined || x === null) return '';
          return x && x.formula ? '#FORMULA' : x;
        })),
        getValue: () => r.getValues()[0][0],
        setValues: (v) => {
          if (estado.soloLectura) throw new Error('No tienes permiso para editar.');
          if (v.length !== h || v.some((x) => x.length !== w)) throw new Error('Dimensiones incorrectas.');
          v.forEach((fila, i) => fila.forEach((x, j) => {
            while (d.length < f + i) d.push([]);
            const destino = d[f - 1 + i];
            while (destino.length < c - 1 + j) destino.push('');
            destino[c - 1 + j] = interpretar(x);
          }));
          return r;
        },
        setValue: (v) => r.setValues([[v]]),
        setBackground: () => r, setFontColor: () => r, setFontWeight: () => r, setNumberFormat: () => r
      };
      return r;
    };
    const lleno = (fila) => fila.some((x) => x !== '' && x !== undefined && x !== null);
    const api = {
      getName: () => nombre,
      getLastRow: () => { let n = d.length; while (n && !lleno(d[n - 1])) n--; return n; },
      getLastColumn: () => d.reduce((m, f) => { let n = f.length; while (n && (f[n - 1] === '' || f[n - 1] === undefined)) n--; return Math.max(m, n); }, 0),
      getMaxRows: () => 1000000, getMaxColumns: () => 100, insertColumnsAfter: () => api, setFrozenRows: () => api,
      getRange: rango,
      getDataRange: () => rango(1, 1, Math.max(1, api.getLastRow()), Math.max(1, api.getLastColumn()))
    };
    return api;
  }
  Object.keys(op.hojas || {}).forEach((n) => crearHoja(n, op.hojas[n]));

  const libro = {
    getSheets: () => orden.map(hoja),
    getSheetByName: (n) => (hojas[n] ? hoja(n) : null),
    insertSheet: (n) => { if (estado.soloLectura) throw new Error('No tienes permiso para editar.'); return crearHoja(n, []); },
    getId: () => 'LIBRO'
  };

  const crearArchivo = (a) => {
    const id = a.id || 'foto' + (++conteoId);
    const f = Object.assign({ id, acceso: 'PRIVATE', papelera: false }, a, { id });
    archivos[id] = f;
    return archivo(f);
  };
  const archivo = (f) => ({
    getId: () => f.id,
    getBlob: () => f.blob,
    setTrashed: (v) => { f.papelera = v; },
    setSharing: (a) => { if (f.bloqueado) throw new Error('Acceso denegado'); f.acceso = a; }
  });
  const carpeta = (id) => ({ getId: () => id, createFile: (blob) => { if (estado.fallaFoto) throw new Error('Drive no disponible'); return crearArchivo({ blob, carpeta: id }); }, setSharing: () => {} });

  const html = (contenido) => {
    const h = { contenido, titulo: '', marco: '', getContent: () => contenido,
      setTitle: (t) => { h.titulo = t; return h; }, setXFrameOptionsMode: (m) => { h.marco = m; return h; },
      addMetaTag: (n, v) => { h.meta = [n, v]; return h; }, setWidth: () => h, setHeight: () => h };
    return h;
  };
  const escapar = (t) => String(t).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
  const leerHtml = (n) => fs.readFileSync(path.join(RAIZ, n + '.html'), 'utf8');

  const firmar = (b) => Array.from(b, (x) => (x > 127 ? x - 256 : x));
  const ctx = {
    console, Date: FechaSimulada,
    Logger: { log: () => {} },
    SpreadsheetApp: {
      getActiveSpreadsheet: () => (op.sinLibro ? null : libro), openById: () => libro, flush: () => {},
      getUi: () => {
        if (!estado.enHoja) throw new Error('Cannot call SpreadsheetApp.getUi() from this context.');
        const menu = { addItem: (t, f) => { menus.push([t, f]); return menu; }, addToUi: () => {} };
        return { createMenu: () => menu, showModalDialog: (h, t) => dialogos.push({ html: h.contenido, titulo: t }) };
      }
    },
    Session: { getActiveUser: () => ({ getEmail: () => estado.email }), getScriptTimeZone: () => 'America/Merida' },
    PropertiesService: { getScriptProperties: () => ({
      getProperty: (k) => (k in props ? props[k] : null),
      setProperty: (k, v) => { if (Buffer.byteLength(String(v)) > 9216) throw new Error('Argument too large: value'); props[k] = String(v); },
      deleteProperty: (k) => { delete props[k]; }
    }) },
    CacheService: { getScriptCache: () => ({
      get: (k) => (cache[k] && cache[k].vence > estado.ahora ? cache[k].v : null),
      put: (k, v, s) => { if (k.length > 250) throw new Error('Clave demasiado larga'); cache[k] = { v: String(v), vence: estado.ahora + s * 1000 }; },
      remove: (k) => { delete cache[k]; }
    }) },
    LockService: { getScriptLock: () => ({ waitLock: () => { bloqueos++; veces++; maxBloqueos = Math.max(maxBloqueos, bloqueos); }, releaseLock: () => { bloqueos--; } }) },
    DriveApp: {
      Access: { PRIVATE: 'PRIVATE', ANYONE_WITH_LINK: 'ANYONE_WITH_LINK' }, Permission: { VIEW: 'VIEW' },
      createFolder: (n) => { const id = 'carpeta' + (Object.keys(carpetas).length + 1); carpetas[id] = n; return carpeta(id); },
      getFolderById: (id) => { if (!carpetas[id]) throw new Error('No existe la carpeta'); return carpeta(id); },
      getFileById: (id) => { if (!archivos[id]) throw new Error('No existe el archivo'); return archivo(archivos[id]); }
    },
    HtmlService: {
      XFrameOptionsMode: { DEFAULT: 'DEFAULT', ALLOWALL: 'ALLOWALL' },
      createHtmlOutput: (t) => html(t),
      createHtmlOutputFromFile: (n) => html(leerHtml(n)),
      createTemplateFromFile: (n) => {
        const t = { evaluate: () => html(leerHtml(n)
          .replace(/<\?!=\s*(.+?)\s*;?\s*\?>/g, (_, e) => vm.runInContext('(function(t){with(t){return ' + e + '}})', ctx)(t))
          .replace(/<\?=\s*(.+?)\s*;?\s*\?>/g, (_, e) => escapar(vm.runInContext('(function(t){with(t){return ' + e + '}})', ctx)(t)))) };
        return t;
      }
    },
    Utilities: {
      DigestAlgorithm: { SHA_256: 'sha256' }, Charset: { UTF_8: 'utf8' },
      getUuid: () => crypto.randomUUID(),
      computeDigest: (a, x) => firmar(crypto.createHash(a).update(typeof x === 'string' ? x : Buffer.from(x.map((b) => b & 255))).digest()),
      newBlob: (x, tipo, nombre) => { const b = typeof x === 'string' ? firmar(Buffer.from(x)) : x; return { getBytes: () => b, getContentType: () => tipo, getName: () => nombre }; },
      base64Decode: (t) => firmar(Buffer.from(t, 'base64')),
      base64Encode: (b) => Buffer.from(b.map((x) => x & 255)).toString('base64'),
      formatDate: (d, zona, f) => {
        const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: zona, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(+d)).map((x) => [x.type, x.value]));
        return f.replace('yyyy', p.year).replace('MM', p.month).replace('dd', p.day).replace('HH', p.hour).replace('mm', p.minute);
      }
    }
  };
  vm.createContext(ctx);
  fs.readdirSync(RAIZ).filter((f) => f.endsWith('.gs')).sort()
    .forEach((f) => vm.runInContext(fs.readFileSync(path.join(RAIZ, f), 'utf8'), ctx, { filename: f }));
  return { g: ctx, hojas, archivos, carpetas, props, cache, dialogos, menus, estado, crearArchivo,
    bloqueosAbiertos: () => bloqueos, vecesBloqueado: () => veces, maxBloqueos: () => maxBloqueos };
}

/** Bien i: impares en «Área Jurídica», pares en «Archivo». */
function filaBien(i) {
  return [i, String(100000 + i), 'MONITOR LCD ' + i, 'SER' + i, 'VA1913N', 'VIEWSONIC', 'BUENO', 1774,
    i % 2 ? 'Área Jurídica' : 'Archivo', 'PERSONA ' + i, '', '', '', '', '', ''];
}
function entornoCon(n, op = {}) {
  const e = crearEntorno(Object.assign({ hojas: { 'Inventario-MR': [ENCABEZADOS.slice()].concat(Array.from({ length: n }, (_, i) => filaBien(i + 1))) } }, op));
  e.g.asegurarEsquema_();
  return e;
}
/** Crea un puesto y entra con él. */
function entrarComo(e, usuario, areas, persona) {
  const { pin } = e.g.crearPuesto_('admin', usuario, areas, '2027-01-31');
  return { pin, token: e.g.ejecutarAccion('entrar', [usuario, pin, persona], null).token };
}
function abrirAdmin(e) {
  e.estado.enHoja = true; e.g.abrirAdministracion(); e.estado.enHoja = false;
  return /data-token="([^"]+)"/.exec(e.dialogos[e.dialogos.length - 1].html)[1];
}
const FOTO = 'data:image/jpeg;base64,' + Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 200]).toString('base64');

module.exports = { crearEntorno, entornoCon, entrarComo, abrirAdmin, filaBien, ENCABEZADOS, FOTO, RAIZ };
