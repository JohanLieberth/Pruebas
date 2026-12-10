/**
 * Simulador mínimo de Google Apps Script para probar Code.gs en Node.
 * Hojas en memoria + servicios usados por el backend. No es exhaustivo:
 * reproduce sólo el comportamiento que el sistema necesita.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const crypto = require('crypto');

function aBytesConSigno(buf) {
  return Array.from(buf).map(b => (b > 127 ? b - 256 : b));
}
function aBuffer(bytes) {
  return Buffer.from(bytes.map(b => (b + 256) % 256));
}

class Rango {
  constructor(hoja, fila, col, nFilas, nCols) {
    Object.assign(this, { hoja, fila, col, nFilas: nFilas || 1, nCols: nCols || 1 });
  }
  getValues() {
    const out = [];
    for (let r = 0; r < this.nFilas; r++) {
      const filaDatos = this.hoja.datos[this.fila - 1 + r] || [];
      const fila = [];
      for (let c = 0; c < this.nCols; c++) fila.push(this.hoja.leer(filaDatos[this.col - 1 + c]));
      out.push(fila);
    }
    return out;
  }
  getValue() { return this.getValues()[0][0]; }
  setValues(valores) {
    valores.forEach((fila, r) => fila.forEach((v, c) => this.hoja.escribir(this.fila + r, this.col + c, v)));
    return this;
  }
  setValue(v) { this.hoja.escribir(this.fila, this.col, v); return this; }
  setFontWeight() { return this; }
  setBackground() { return this; }
}

class Hoja {
  constructor(nombre, sim) { this.nombre = nombre; this.datos = []; this.sim = sim; }
  getName() { return this.nombre; }
  // Igual que Sheets: un apóstrofo inicial es un prefijo de texto que no se devuelve.
  leer(v) { return (typeof v === 'string' && v.startsWith("'")) ? v.slice(1) : (v === undefined ? '' : v); }
  escribir(fila, col, v) {
    if (typeof v === 'string' && /^[=+\-@]/.test(v)) {
      this.sim.formulasInyectadas.push({ hoja: this.nombre, fila, col, valor: v });
    }
    while (this.datos.length < fila) this.datos.push([]);
    const f = this.datos[fila - 1];
    while (f.length < col) f.push('');
    f[col - 1] = v;
  }
  getLastRow() {
    let n = this.datos.length;
    while (n > 0 && this.datos[n - 1].every(v => v === '' || v === undefined)) n--;
    return n;
  }
  getLastColumn() { return this.datos.reduce((m, f) => Math.max(m, f.length), 0); }
  getRange(fila, col, nFilas, nCols) { return new Rango(this, fila, col, nFilas, nCols); }
  getDataRange() { return new Rango(this, 1, 1, Math.max(this.getLastRow(), 1), Math.max(this.getLastColumn(), 1)); }
  appendRow(fila) {
    const n = this.getLastRow() + 1;
    fila.forEach((v, i) => this.escribir(n, i + 1, v));
    return this;
  }
  deleteRow(i) { this.datos.splice(i - 1, 1); }
  insertRowBefore(i) { this.datos.splice(i - 1, 0, []); }
  setFrozenRows() {}
}

function crearSimulador(opciones) {
  const op = Object.assign({ propietario: 'propietario@ejemplo.com' }, opciones);
  const sim = {
    formulasInyectadas: [],
    correos: [],
    logs: [],
    usuarioActivo: '',              // '' = visitante anónimo de la Web App
    propiedades: {},
    cache: {},
    activadores: [],
    drive: {},
    bloqueoTomado: false,
    erroresBloqueo: [],
    hojas: {}
  };

  const ss = {
    getSheetByName: n => sim.hojas[n] || null,
    insertSheet: n => (sim.hojas[n] = new Hoja(n, sim)),
    getId: () => 'SS-PRUEBA',
    getSpreadsheetTimeZone: () => sim.zonaHoja,
    setSpreadsheetTimeZone: (tz) => { sim.zonaHoja = tz; }
  };
  sim.zonaHoja = 'America/Merida';

  const formatearFecha = (fecha, tz, formato) => {
    const partes = {};
    new Intl.DateTimeFormat('en-CA', {
      timeZone: tz || 'America/Merida', year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23'
    }).formatToParts(fecha).forEach(p => { partes[p.type] = p.value; });
    return formato
      .replace('yyyy', partes.year).replace('MM', partes.month).replace('dd', partes.day)
      .replace('HH', partes.hour).replace('mm', partes.minute).replace('ss', partes.second);
  };

  const contexto = {
    console: { log: (...a) => sim.logs.push(a.join(' ')), error: () => {}, warn: () => {} },
    SpreadsheetApp: {
      getActiveSpreadsheet: () => ss,
      openById: () => ss,
      create: () => ss
    },
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: k => (k in sim.propiedades ? sim.propiedades[k] : null),
        setProperty: (k, v) => { sim.propiedades[k] = String(v); },
        deleteProperty: k => { delete sim.propiedades[k]; },
        getProperties: () => Object.assign({}, sim.propiedades)
      })
    },
    CacheService: {
      getScriptCache: () => ({
        get: k => (k in sim.cache ? sim.cache[k] : null),
        put: (k, v) => { sim.cache[k] = String(v); },
        remove: k => { delete sim.cache[k]; }
      })
    },
    LockService: {
      getScriptLock: () => ({
        waitLock: () => {
          if (sim.bloqueoTomado) sim.erroresBloqueo.push('waitLock con el bloqueo ya tomado (reentrada)');
          sim.bloqueoTomado = true;
        },
        releaseLock: () => {
          if (!sim.bloqueoTomado) sim.erroresBloqueo.push('releaseLock sin bloqueo tomado');
          sim.bloqueoTomado = false;
        }
      })
    },
    Utilities: {
      getUuid: () => crypto.randomUUID(),
      DigestAlgorithm: { SHA_256: 'sha256' },
      computeDigest: (alg, bytes) => aBytesConSigno(crypto.createHash('sha256').update(aBuffer(bytes)).digest()),
      newBlob: (contenido, tipo, nombre) => {
        const buf = Array.isArray(contenido) ? aBuffer(contenido) : Buffer.from(String(contenido), 'utf8');
        return {
          getBytes: () => aBytesConSigno(buf),
          getContentType: () => tipo || 'text/plain',
          getName: () => nombre || '',
          getAs: () => ({ setName: () => ({ pdf: true }) }),
          __buffer: buf
        };
      },
      base64Decode: (texto) => {
        const t = String(texto);
        if (!/^[A-Za-z0-9+/=\s]*$/.test(t)) throw new Error('Could not decode string.');
        return aBytesConSigno(Buffer.from(t, 'base64'));
      },
      base64Encode: (bytes) => aBuffer(bytes).toString('base64'),
      formatDate: formatearFecha
    },
    Session: {
      getActiveUser: () => ({ getEmail: () => sim.usuarioActivo }),
      getEffectiveUser: () => ({ getEmail: () => op.propietario }),
      getScriptTimeZone: () => 'America/Merida'
    },
    MailApp: { sendEmail: o => sim.correos.push(o) },
    // Servicio avanzado Drive v3 (sólo lo que usa Adjuntos.gs)
    Drive: {
      Files: {
        create: (recurso, blob) => {
          const id = 'DRV-' + crypto.randomUUID();
          sim.drive[id] = { name: recurso.name, mimeType: recurso.mimeType, parents: recurso.parents || [], trashed: false,
            contenido: blob ? blob.__buffer : null };
          return { id };
        },
        update: (recurso, id) => {
          if (!sim.drive[id]) throw new Error('File not found: ' + id);
          Object.assign(sim.drive[id], recurso);
          return { id };
        }
      }
    },
    UrlFetchApp: {
      fetch: (url, opciones) => {
        const m = /\/drive\/v3\/files\/([^?]+)\?alt=media$/.exec(url);
        const ok = m && sim.drive[m[1]] && opciones && opciones.headers && /^Bearer /.test(opciones.headers.Authorization);
        const f = ok ? sim.drive[m[1]] : null;
        return {
          getResponseCode: () => (f ? 200 : 404),
          getBlob: () => ({ getBytes: () => aBytesConSigno(f.contenido), getContentType: () => f.mimeType })
        };
      }
    },
    ScriptApp: {
      getOAuthToken: () => 'token-simulado',
      getProjectTriggers: () => sim.activadores.slice(),
      deleteTrigger: t => { sim.activadores = sim.activadores.filter(x => x !== t); },
      newTrigger: (fn) => {
        const t = { fn, id: String(Math.floor(Math.random() * 1e15)), getHandlerFunction: () => fn, getUniqueId() { return this.id; } };
        const b = { timeBased: () => b, everyDays: () => b, atHour: () => b, create: () => { sim.activadores.push(t); return t; } };
        return b;
      }
    },
    HtmlService: {
      XFrameOptionsMode: { ALLOWALL: 'ALLOWALL', DEFAULT: 'DEFAULT' },
      createTemplateFromFile: (nombre) => {
        const ruta = path.join(__dirname, '..', nombre + '.html');
        if (!fs.existsSync(ruta)) throw new Error('No existe ' + nombre);
        const salida = {
          setTitle: () => salida, addMetaTag: () => salida,
          setXFrameOptionsMode: (m) => { salida.xframe = m; return salida; },
          getContent: () => fs.readFileSync(ruta, 'utf8')
        };
        return { evaluate: () => salida };
      }
    },
    Date, JSON, Math, Object, Array, String, Number, Set, Map, Error, RegExp, parseInt, isNaN, isFinite, Buffer
  };

  vm.createContext(contexto);
  // Igual que Apps Script: todos los .gs comparten el ámbito global. Code.gs
  // primero (define constantes), luego el resto en orden alfabético.
  const raiz = path.join(__dirname, '..');
  const archivos = ['Code.gs'].concat(fs.readdirSync(raiz).filter(f => f.endsWith('.gs') && f !== 'Code.gs').sort());
  let codigo = '';
  archivos.forEach(f => {
    const fuente = fs.readFileSync(path.join(raiz, f), 'utf8');
    vm.runInContext(fuente, contexto, { filename: f });
    codigo += '\n' + fuente;
  });

  sim.ctx = contexto;
  sim.comoEditor = () => { sim.usuarioActivo = op.propietario; };
  sim.comoVisitante = () => { sim.usuarioActivo = ''; };
  sim.propietario = op.propietario;
  /** Llamada como lo hace el navegador: google.script.run.ejecutarAccion(...) */
  sim.llamar = (accion, args, token) => contexto.ejecutarAccion(accion, args || [], token);
  /** Funciones que google.script.run puede invocar (públicas, sin "_" final). */
  sim.funcionesPublicas = () => Object.keys(contexto)
    .filter(k => typeof contexto[k] === 'function' && !k.endsWith('_'))
    .filter(k => codigo.includes('function ' + k + '('));
  sim.hoja = (n) => sim.hojas[n];
  return sim;
}

module.exports = { crearSimulador };
