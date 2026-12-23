/**
 * Acceso a la hoja de cálculo: lectura completa, escritura por encabezado,
 * bloqueo y bitácora. Ningún otro archivo escribe celdas directamente.
 */

var HOJA_BIENES = 'Inventario-MR';
var HOJA_BITACORA = 'Bitacora';
var HOJA_PUESTOS = 'Puestos';
var HOJA_HALLAZGOS = 'Hallazgos';

var ENCABEZADOS = {
  'Inventario-MR': ['No.', 'No. INV.', 'DESCRIPCION', 'SERIE', 'MODELO', 'MARCA', 'ESTADO', 'IMPORTE',
    'UBICACION', 'RESGUARDADO', 'RESGUARDANTE_REAL', 'UBICACION_REAL', 'ESTADO_REAL',
    'ULTIMA_ACTUALIZACION', 'USUARIO_OPERADOR', 'FOTO_ID'],
  'Bitacora': ['Fecha', 'Usuario', 'Accion', 'No. INV.', 'Detalle', 'PUESTO', 'PERSONA'],
  'Puestos': ['USUARIO', 'AREAS', 'ACTIVO', 'PIN_HASH', 'PIN_VENCE', 'PERSONA_ACTUAL', 'ULTIMO_RELEVO'],
  'Hallazgos': ['ID', 'FECHA', 'PUESTO', 'PERSONA', 'TIPO', 'NO_INV', 'DESCRIPCION', 'SERIE', 'UBICACION', 'FOTO_ID', 'ESTATUS']
};

/** Propiedad del bien -> encabezado en la hoja. */
var CAMPOS_BIEN = {
  no: 'No.', noInv: 'No. INV.', descripcion: 'DESCRIPCION', serie: 'SERIE', modelo: 'MODELO', marca: 'MARCA',
  estado: 'ESTADO', importe: 'IMPORTE', ubicacion: 'UBICACION', resguardado: 'RESGUARDADO',
  resguardanteReal: 'RESGUARDANTE_REAL', ubicacionReal: 'UBICACION_REAL', estadoReal: 'ESTADO_REAL',
  ultimaActualizacion: 'ULTIMA_ACTUALIZACION', usuarioOperador: 'USUARIO_OPERADOR', fotoId: 'FOTO_ID'
};

var ESTADOS_REALES = ['Bueno', 'Regular', 'Malo', 'Baja', 'No localizado'];
var AREA_VACIA = 'SIN UBICACION';
var LARGO_MAXIMO = 300;

// --- Texto ---

function normalizar_(texto) {
  return String(texto === null || texto === undefined ? '' : texto)
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim().toLowerCase();
}

/**
 * Evita que Sheets interprete un texto como fórmula, fecha o número con ceros
 * perdidos. El apóstrofo inicial le indica que es texto y no queda guardado.
 */
function textoSeguro_(valor) {
  if (typeof valor !== 'string' || valor === '') return valor;
  var numeroNormal = /^(0|[1-9]\d{0,14})$/.test(valor);
  var empiezaConLetra = /^[A-Za-zÀ-ÖØ-öø-ÿ]/.test(valor);
  var pareceFechaOLogico = /^(ene|feb|mar|abr|may|jun|jul|ago|sep|oct|nov|dic|jan|apr|aug|dec|true|false|verdadero|falso)/i.test(valor);
  return numeroNormal || (empiezaConLetra && !pareceFechaOLogico) ? valor : "'" + valor;
}

function textoLimpio_(valor, nombre) {
  var texto = String(valor === null || valor === undefined ? '' : valor).trim();
  if (texto.length > LARGO_MAXIMO) throw new Error(nombre + ': el texto es demasiado largo (máximo ' + LARGO_MAXIMO + ' caracteres).');
  return texto;
}

function textoDeCelda_(valor) {
  if (valor === null || valor === undefined) return '';
  if (Object.prototype.toString.call(valor) === '[object Date]') {
    return Utilities.formatDate(valor, Session.getScriptTimeZone(), 'yyyy-MM-dd HH:mm');
  }
  return String(valor).replace(/^'/, '').trim();
}

// --- Hojas ---

function libro_() {
  var libro = SpreadsheetApp.getActiveSpreadsheet();
  if (libro) return libro;
  var id = PropertiesService.getScriptProperties().getProperty('SPREADSHEET_ID');
  if (!id) throw new Error('El proyecto no está vinculado a una hoja de cálculo. Ábralo desde Extensiones > Apps Script.');
  return SpreadsheetApp.openById(id);
}

/** Devuelve la hoja o null. Tolera acentos, mayúsculas y «Invetario». */
function buscarHoja_(nombre) {
  var libro = libro_();
  var exacta = libro.getSheetByName(nombre);
  if (exacta) return exacta;
  var hojas = libro.getSheets();
  var i;
  for (i = 0; i < hojas.length; i++) {
    if (normalizar_(hojas[i].getName()) === normalizar_(nombre)) return hojas[i];
  }
  if (nombre === HOJA_BIENES) {
    for (i = 0; i < hojas.length; i++) {
      if (/^inv(en|e)tario/.test(normalizar_(hojas[i].getName()))) return hojas[i];
    }
  }
  return null;
}

function hoja_(nombre) {
  var hoja = buscarHoja_(nombre);
  if (!hoja) throw new Error('Falta la pestaña «' + nombre + '». Abra el menú Inventario SMR > Administrar para crearla.');
  return hoja;
}

/** Crea pestañas y agrega al final las columnas que falten. No mueve ni borra. */
function asegurarEsquema_() {
  Object.keys(ENCABEZADOS).forEach(function (nombre) {
    var hoja = buscarHoja_(nombre) || libro_().insertSheet(nombre);
    var ultima = hoja.getLastColumn();
    var actuales = ultima ? hoja.getRange(1, 1, 1, ultima).getValues()[0].map(normalizar_) : [];
    var faltan = ENCABEZADOS[nombre].filter(function (h) { return actuales.indexOf(normalizar_(h)) === -1; });
    if (!faltan.length) return;
    var sobran = hoja.getMaxColumns() - ultima;
    if (sobran < faltan.length) hoja.insertColumnsAfter(hoja.getMaxColumns(), faltan.length - sobran);
    hoja.getRange(1, ultima + 1, 1, faltan.length).setValues([faltan])
      .setBackground('#1B5E20').setFontColor('#FFFFFF').setFontWeight('bold');
  });
}

/** Lee una pestaña completa: { hoja, columnas: {encabezado: índice}, filas, ancho }. */
function leerTabla_(nombre) {
  var hoja = hoja_(nombre);
  var datos = hoja.getDataRange().getValues();
  var columnas = {};
  datos[0].forEach(function (h, i) {
    var clave = normalizar_(h);
    if (clave && !(clave in columnas)) columnas[clave] = i;
  });
  return { hoja: hoja, columnas: columnas, filas: datos.slice(1), ancho: datos[0].length };
}

function columna_(tabla, encabezado) {
  var i = tabla.columnas[normalizar_(encabezado)];
  if (i === undefined) throw new Error('Falta la columna «' + encabezado + '» en la pestaña «' + tabla.hoja.getName() + '».');
  return i;
}

// --- Bienes ---

function bienesDeTabla_(tabla) {
  columna_(tabla, 'No. INV.');
  var bienes = [];
  tabla.filas.forEach(function (fila, i) {
    var bien = { fila: i + 2 };
    Object.keys(CAMPOS_BIEN).forEach(function (campo) {
      var c = tabla.columnas[normalizar_(CAMPOS_BIEN[campo])];
      bien[campo] = c === undefined ? '' : textoDeCelda_(fila[c]);
    });
    if (bien.noInv) bienes.push(bien);
  });
  return bienes;
}

function leerBienes_() {
  return bienesDeTabla_(leerTabla_(HOJA_BIENES));
}

function sinCeros_(noInv) {
  return normalizar_(noInv).replace(/^0+(?=.)/, '');
}

/**
 * Bienes con ese número exacto. Si no hay, ignora los ceros a la izquierda: la
 * hoja pudo perderlos al guardar la etiqueta como número.
 */
function coincidencias_(bienes, noInv) {
  var exactas = bienes.filter(function (b) { return normalizar_(b.noInv) === normalizar_(noInv); });
  return exactas.length ? exactas : bienes.filter(function (b) { return sinCeros_(b.noInv) === sinCeros_(noInv); });
}

function buscarEn_(bienes, noInv) {
  if (!normalizar_(noInv)) throw new Error('Escriba el número de inventario.');
  var hallados = coincidencias_(bienes, noInv);
  if (!hallados.length) throw new Error('No se encontró ningún bien con No. INV. ' + String(noInv).slice(0, 60) + '.');
  if (hallados.length > 1) {
    throw new Error('El No. INV. ' + hallados[0].noInv + ' está duplicado en la hoja (filas ' +
      hallados.map(function (b) { return b.fila; }).join(', ') + '). Avise al administrador.');
  }
  return hallados[0];
}

function buscarBien_(noInv) {
  return buscarEn_(leerBienes_(), noInv);
}

function areaDe_(bien) {
  return bien.ubicacion || AREA_VACIA;
}

function avanceDe_(bienes) {
  var levantados = bienes.filter(function (b) { return b.estadoReal !== ''; }).length;
  return { total: bienes.length, levantados: levantados, pendientes: bienes.length - levantados };
}

// --- Escritura ---

/** Escribe celdas de una fila localizando cada columna por su encabezado. */
function escribirEnFila_(nombreHoja, fila, valores) {
  var hoja = hoja_(nombreHoja);
  var tabla = { hoja: hoja, columnas: {} };
  hoja.getRange(1, 1, 1, hoja.getLastColumn()).getValues()[0].forEach(function (h, i) {
    var clave = normalizar_(h);
    if (clave && !(clave in tabla.columnas)) tabla.columnas[clave] = i;
  });
  var encabezados = Object.keys(valores);
  encabezados.forEach(function (h) { columna_(tabla, h); }); // valida todo antes de escribir
  encabezados.forEach(function (h) {
    hoja.getRange(fila, columna_(tabla, h) + 1).setValue(textoSeguro_(valores[h]));
  });
}

function escribirCampos_(fila, valores) {
  escribirEnFila_(HOJA_BIENES, fila, valores);
}

function agregarFilas_(nombreHoja, registros) {
  if (!registros.length) return;
  var hoja = hoja_(nombreHoja);
  var encabezados = hoja.getRange(1, 1, 1, hoja.getLastColumn()).getValues()[0].map(normalizar_);
  var filas = registros.map(function (registro) {
    var fila = encabezados.map(function () { return ''; });
    Object.keys(registro).forEach(function (h) {
      var i = encabezados.indexOf(normalizar_(h));
      if (i !== -1) fila[i] = textoSeguro_(registro[h]);
    });
    return fila;
  });
  var inicio = hoja.getLastRow() + 1;
  var faltan = inicio + filas.length - 1 - hoja.getMaxRows();
  if (faltan > 0) hoja.insertRowsAfter(hoja.getMaxRows(), faltan);
  hoja.getRange(inicio, 1, filas.length, encabezados.length).setValues(filas);
}

var BLOQUEO_ACTIVO = false;

/** Una sola escritura a la vez. Quien escribe vuelve a leer dentro del bloqueo. */
function conBloqueo_(fn) {
  if (BLOQUEO_ACTIVO) return fn();
  var bloqueo = LockService.getScriptLock();
  try {
    bloqueo.waitLock(20000);
  } catch (e) {
    throw new Error('Hay muchas personas guardando a la vez. Intente de nuevo en unos segundos.');
  }
  BLOQUEO_ACTIVO = true;
  try {
    var resultado = fn();
    SpreadsheetApp.flush();
    return resultado;
  } finally {
    BLOQUEO_ACTIVO = false;
    bloqueo.releaseLock();
  }
}

/**
 * Ejecuta una sola vez una operación que el celular puede reintentar porque
 * perdió la respuesta. Usar dentro del bloqueo.
 */
function unaVez_(sesion, opId, fn) {
  if (typeof opId !== 'string' || !/^[\w-]{8,60}$/.test(opId)) return fn();
  var cache = CacheService.getScriptCache();
  var clave = 'OP_' + sesion.usuario + '_' + opId;
  var previo = cache.get(clave);
  if (previo) return JSON.parse(previo);
  var resultado = fn();
  cache.put(clave, JSON.stringify(resultado), 21600);
  return resultado;
}

function registrarBitacora_(m) {
  registrarMovimientos_([m]);
}

function registrarMovimientos_(movimientos) {
  agregarFilas_(HOJA_BITACORA, movimientos.map(function (m) { return {
    'Fecha': new Date(),
    'Usuario': m.usuario || 'Campo',
    'Accion': m.accion,
    'No. INV.': m.noInv || '',
    'Detalle': typeof m.detalle === 'string' ? m.detalle : JSON.stringify(m.detalle || {}),
    'PUESTO': m.puesto || '',
    'PERSONA': m.persona || ''
  }; }));
}
