/**
 * Sistema de Gestión de Contratos con Indicadores Visuales
 * v4.0 - Sesiones validadas en el servidor, permisos por rol y lecturas optimizadas
 *
 * REGLA DE SEGURIDAD: cualquier función cuyo nombre NO termine en "_" puede ser
 * invocada desde el navegador por quien abra la app. Toda función pública que lea
 * o escriba datos debe empezar con requerirSesion_(token, roles).
 */

const HOJAS = {
  CONTRATOS: 'CONTRATOS',
  RESUMEN: 'RESUMEN_TIEMPOS',
  CONFIG: 'CONFIGURACION',
  INHABILES: 'DIAS_INHABILES',
  USUARIOS: 'Usuarios_Admin',
  BITACORA: 'Bitácora'
};

const PAGINAS = ['Login', 'listaRegistros', 'panelContrato', 'dashboardKPI', 'Bitacora', 'Usuarios_Admin', 'Configuracion'];

const ROL_ADMIN = 'Administrador';
const ROLES = [ROL_ADMIN, 'Supervisor', 'Auditor'];
const ROLES_EDICION = [ROL_ADMIN, 'Supervisor'];

const SEGURIDAD = {
  DURACION_SESION: 21600,     // 6 horas de inactividad (máximo que permite CacheService)
  MAX_INTENTOS: 5,
  BLOQUEO_SEGUNDOS: 900,      // 15 minutos
  ITERACIONES: 1000,
  MIN_CONTRASENA: 10,
  // Contraseñas de prueba que estuvieron publicadas en el repositorio: nunca se aceptan
  CONTRASENAS_PROHIBIDAS: ['admin123', 'super123', 'auditor123']
};

const MAX_BITACORA = 500;

const CAMPOS_INFO = [ // Columnas B a N
  'numContrato', 'dependencia', 'tipoContratacion', 'objeto', 'procedimiento', 'tipoContrato', 'proveedor',
  'inicioVigencia', 'finVigencia', 'monto', 'desglose', 'fechaAprobacion', 'fechaSolicitud'
];
const CAMPOS_INFO_FECHA = ['inicioVigencia', 'finVigencia', 'fechaAprobacion', 'fechaSolicitud'];

const CAMPOS_ETAPA = [
  'estatus', 'inicio', 'fin', 'fechaObs', 'detalleObs', 'fechaSolv',
  'tipoObs', 'origenJuridico', 'origenDependencia', 'fechaVigencia', 'montoSinIva'
];
const CAMPOS_ETAPA_FECHA = ['inicio', 'fin', 'fechaObs', 'fechaSolv', 'fechaVigencia'];

const ETAPAS = [
  { key: 'revisionDoc', col: 'REV_DOC', grupo: 'etapaInterna' },
  { key: 'elaboracion', col: 'ELAB_CONT', grupo: 'etapaInterna' },
  { key: 'validacion', col: 'VAL_JUR', grupo: 'etapaInterna' },
  { key: 'gobernacion', col: 'GOB', grupo: 'etapasExternas' },
  { key: 'proveedor', col: 'PROV', grupo: 'etapasExternas' },
  { key: 'dependenciaEjecutora', col: 'DEP_EJEC', grupo: 'etapasExternas' },
  { key: 'administracion', col: 'ADMIN', grupo: 'etapasExternas' },
  { key: 'secretaria', col: 'SEC', grupo: 'etapasExternas' },
  { key: 'alcaldesa', col: 'ALCALDESA', grupo: 'etapasExternas' },
  { key: 'anexo', col: 'ANEXO', grupo: 'etapasExternas' },
  { key: 'entrega', col: 'ENTREGA', grupo: 'etapasExternas' }
];
const COL_PRIMERA_ETAPA = 15; // Índice base 0 de la columna P

// Columnas que se ubican por encabezado (la primera opción es la que se crea si falta)
const COLUMNAS_EXTRA = {
  comite: ['URL_COMITE'],
  expediente: ['URL_EXPEDIENTE'],
  contratoFirmado: ['URL_CONTRATO_FIRMADO'],
  editor: ['Creado/Editado por', 'CREADO_EDITADO_POR'],
  seExime: ['ANEXO_SE_EXIME'],
  fechaExencion: ['ANEXO_FECHA_EXENCION']
};

const PARAMETROS = [ // [clave en la hoja, clave en la app, valor por defecto]
  ['FOLDER_ID_RAIZ', 'folderId', ''],
  ['UMBRAL_ESTANDAR_VERDE', 'estandarVerde', 3],
  ['UMBRAL_ESTANDAR_AMARILLO', 'estandarAmarillo', 5],
  ['UMBRAL_SECRETARIA_VERDE', 'secretariaVerde', 5],
  ['UMBRAL_SECRETARIA_AMARILLO', 'secretariaAmarillo', 9]
];

/* ============================================================
 * PÁGINAS WEB
 * ============================================================ */

function doGet(e) {
  const p = (e && e.parameter) || {};
  const pedida = String(p.page || p.v || 'Login');
  const page = PAGINAS.indexOf(pedida) !== -1 ? pedida : 'Login';

  const template = HtmlService.createTemplateFromFile(page);
  template.idCarga = String(p.id || p.consecutivo || '').slice(0, 50);
  template.webAppUrl = getWebAppUrl_();
  template.estilos = HtmlService.createHtmlOutputFromFile('Estilos').getContent();
  template.comun = HtmlService.createHtmlOutputFromFile('Comun').getContent();
  return template.evaluate()
    .setTitle('Sistema de Gestión de Contratos')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.DEFAULT)
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

function getWebAppUrl_() {
  return ScriptApp.getService().getUrl() || '';
}

/* ============================================================
 * MENÚ DE LA HOJA DE CÁLCULO
 * getUi() falla fuera de la hoja, por eso siempre va primero: impide
 * que estas funciones se ejecuten desde la app web.
 * ============================================================ */

function onOpen() {
  SpreadsheetApp.getUi().createMenu('Gestión de Contratos')
    .addItem('Abrir aplicación', 'mostrarAplicacion')
    .addItem('Calcular Tiempos', 'generarReporteKPI')
    .addSeparator()
    .addItem('Preparar para publicar', 'prepararPublicacion')
    .addToUi();
}

function mostrarAplicacion() {
  const ui = SpreadsheetApp.getUi();
  const url = getWebAppUrl_();
  if (!url) {
    ui.alert('La aplicación aún no está publicada. En Apps Script use Implementar > Nueva implementación > Aplicación web.');
    return;
  }
  const html = HtmlService.createHtmlOutput(
    '<p style="font-family:sans-serif"><a href="' + encodeURI(url) + '" target="_blank">Abrir Gestión de Contratos</a></p>'
  ).setWidth(320).setHeight(80);
  ui.showModalDialog(html, 'Gestión de Contratos');
}

/**
 * Crea las hojas y columnas que falten, cifra las contraseñas antiguas, bloquea las
 * de prueba y crea (o restablece) un Administrador. Se puede ejecutar varias veces.
 */
function prepararPublicacion() {
  const ui = SpreadsheetApp.getUi();
  const res = conCandado_(function () {
    setupDatabase_();
    return protegerContrasenas_();
  });

  let mensaje = 'Contraseñas cifradas: ' + res.cifradas + '\nCuentas de prueba bloqueadas: ' + res.bloqueadas;
  let crear = res.administradores === 0;
  if (!crear) {
    crear = ui.alert('Preparar para publicar',
      mensaje + '\n\nYa existe un Administrador activo. ¿Desea crear o restablecer otro?',
      ui.ButtonSet.YES_NO) === ui.Button.YES;
    if (!crear) return;
    mensaje = '';
  }

  const r1 = ui.prompt('Administrador', 'Correo del Administrador:', ui.ButtonSet.OK_CANCEL);
  if (r1.getSelectedButton() !== ui.Button.OK) return;
  const email = normalizarEmail_(r1.getResponseText());
  if (!esEmail_(email)) {
    ui.alert('El correo no es válido. Ejecute de nuevo esta opción.');
    return;
  }
  const r2 = ui.prompt('Administrador', 'Nombre completo:', ui.ButtonSet.OK_CANCEL);
  if (r2.getSelectedButton() !== ui.Button.OK) return;
  const nombre = texto_(r2.getResponseText(), 150) || email;

  const temporal = Utilities.getUuid().replace(/-/g, '').slice(0, 16);
  conCandado_(function () {
    const usuario = buscarUsuario_(email);
    escribirUsuario_(usuario ? usuario.fila : 0, email, crearHash_(temporal), ROL_ADMIN, nombre);
  });
  CacheService.getScriptCache().remove(claveIntentos_(email));
  registrarEnBitacora_('Hoja de cálculo', 'Editar', 'Usuarios', 'Administrador creado o restablecido: ' + email);
  ui.alert('Administrador listo',
    (mensaje ? mensaje + '\n\n' : '') + 'Correo: ' + email + '\nContraseña temporal: ' + temporal +
    '\n\nCópiela ahora: no se volverá a mostrar. Cámbiela en la pantalla Usuarios.', ui.ButtonSet.OK);
}

/* ============================================================
 * ESTRUCTURA DE LA BASE DE DATOS
 * ============================================================ */

let ss_ = null;
function libro_() {
  return ss_ || (ss_ = SpreadsheetApp.getActiveSpreadsheet());
}

/** Obtiene una hoja sin distinguir mayúsculas ni espacios. Devuelve null si no existe. */
function buscarHoja_(nombre) {
  const exacta = libro_().getSheetByName(nombre);
  if (exacta) return exacta;
  const buscado = nombre.trim().toUpperCase();
  return libro_().getSheets().find(function (s) {
    return s.getName().trim().toUpperCase() === buscado;
  }) || null;
}

function hojaContratos_() {
  const hoja = buscarHoja_(HOJAS.CONTRATOS);
  if (!hoja) throw new Error('No existe la hoja ' + HOJAS.CONTRATOS + '. Use el menú "Preparar para publicar".');
  return hoja;
}

function crearHojaSiFalta_(nombre, filas) {
  let hoja = buscarHoja_(nombre);
  if (hoja) return hoja;
  hoja = libro_().insertSheet(nombre);
  asegurarTamano_(hoja, filas.length, filas[0].length);
  hoja.getRange(1, 1, filas.length, filas[0].length).setValues(filas);
  hoja.getRange(1, 1, 1, filas[0].length).setFontWeight('bold').setBackground('#f3f3f3');
  hoja.setFrozenRows(1);
  return hoja;
}

function asegurarTamano_(hoja, filas, columnas) {
  const maxF = hoja.getMaxRows(), maxC = hoja.getMaxColumns();
  if (filas > maxF) hoja.insertRowsAfter(maxF, filas - maxF);
  if (columnas > maxC) hoja.insertColumnsAfter(maxC, columnas - maxC);
}

function setupDatabase_() {
  const encabezados = ['CONSECUTIVO', 'NUM_CONTRATO', 'DEPENDENCIA_EJECUTORA', 'TIPO_CONTRATACION', 'OBJETO', 'PROCEDIMIENTO',
    'TIPO_CONTRATO', 'PROVEEDOR', 'INICIO_VIGENCIA', 'FIN_VIGENCIA', 'MONTO', 'DESGLOSE', 'FECHA_APROBACION', 'FECHA_SOLICITUD', 'ESTATUS_GENERAL'];
  ETAPAS.forEach(function (et) {
    ['ESTATUS', 'INICIO', 'FIN', 'FECHA_OBS', 'DETALLE_OBS', 'FECHA_SOLV', 'TIPO_OBS', 'ORIGEN_JURIDICO',
      'ORIGEN_DEPENDENCIA', 'FECHA_VIGENCIA', 'MONTO_SIN_IVA'].forEach(function (c) { encabezados.push(et.col + '_' + c); });
  });
  Object.keys(COLUMNAS_EXTRA).forEach(function (k) { encabezados.push(COLUMNAS_EXTRA[k][0]); });

  // En una hoja existente solo se agregan columnas faltantes; nunca se reescriben los encabezados
  ubicarColumnas_(crearHojaSiFalta_(HOJAS.CONTRATOS, [encabezados]), true);
  crearHojaSiFalta_(HOJAS.RESUMEN, [['CONSECUTIVO']]);
  crearHojaSiFalta_(HOJAS.CONFIG, [['PARAMETRO', 'VALOR']].concat(PARAMETROS.map(function (p) { return [p[0], p[2]]; })));
  crearHojaSiFalta_(HOJAS.INHABILES, [['FECHA', 'MOTIVO']]);
  crearHojaSiFalta_(HOJAS.USUARIOS, [['Email', 'Contraseña', 'Rol', 'Nombre']]);
  crearHojaSiFalta_(HOJAS.BITACORA, [['Fecha/Hora', 'Usuario', 'Acción (Crear/Editar/Eliminar)', 'Módulo', 'Detalle/ID afectado']]);
}

/**
 * Devuelve el índice (base 0) de cada columna extra, o -1. Con crear=true agrega
 * al final las que falten.
 */
function ubicarColumnas_(hoja, crear, encabezados) {
  const enc = (encabezados || hoja.getRange(1, 1, 1, Math.max(hoja.getLastColumn(), 1)).getValues()[0])
    .map(function (h) { return String(h).trim(); });
  const cols = {}, faltan = [];
  // Las columnas nuevas nunca deben caer dentro del bloque fijo de etapas
  const base = Math.max(enc.length, COL_PRIMERA_ETAPA + ETAPAS.length * CAMPOS_ETAPA.length);
  Object.keys(COLUMNAS_EXTRA).forEach(function (k) {
    let idx = -1;
    COLUMNAS_EXTRA[k].forEach(function (nombre) { if (idx === -1) idx = enc.indexOf(nombre); });
    if (idx === -1 && crear) {
      idx = base + faltan.length;
      faltan.push(COLUMNAS_EXTRA[k][0]);
    }
    cols[k] = idx;
  });
  if (faltan.length) {
    asegurarTamano_(hoja, 1, base + faltan.length);
    hoja.getRange(1, base + 1, 1, faltan.length).setValues([faltan]).setFontWeight('bold').setBackground('#f3f3f3');
  }
  return cols;
}

/* ============================================================
 * UTILIDADES
 * ============================================================ */

function conCandado_(fn) {
  const candado = LockService.getScriptLock();
  if (!candado.tryLock(15000)) throw new Error('El sistema está ocupado. Intente de nuevo en unos segundos.');
  try {
    const res = fn();
    SpreadsheetApp.flush();
    return res;
  } finally {
    candado.releaseLock();
  }
}

function texto_(v, max) {
  if (v === null || v === undefined) return '';
  return String(v).trim().slice(0, max || 5000);
}

/**
 * Prepara un texto para escribirlo en una celda. El apóstrofo obliga a Sheets a
 * guardarlo como texto: evita inyección de fórmulas y que "1/2026" se vuelva fecha.
 */
function celdaTexto_(v) {
  const t = v === null || v === undefined ? '' : String(v);
  return t === '' ? '' : "'" + t;
}

/** Lee una celda de texto como cadena. */
function leerTexto_(v) {
  if (v === null || v === undefined) return '';
  if (esFecha_(v)) return fechaISO_(v);
  return String(v).replace(/^'/, '').trim();
}

function esFecha_(v) {
  return Object.prototype.toString.call(v) === '[object Date]' && !isNaN(v.getTime());
}

/** Convierte "$1,234.50" o 1234.5 a número; vacío o inválido devuelve ''. */
function numero_(v) {
  const t = String(v === null || v === undefined ? '' : v).replace(/[$,\s]/g, '');
  return t === '' || !isFinite(Number(t)) ? '' : Number(t);
}

function esVerdadero_(v) {
  return v === true || ['TRUE', 'VERDADERO', 'SÍ', 'SI'].indexOf(String(v).trim().toUpperCase()) !== -1;
}

let tz_ = null;
function zona_() {
  return tz_ || (tz_ = libro_().getSpreadsheetTimeZone());
}

const fechasLeidas_ = {};
/** Normaliza una fecha de la hoja a 'yyyy-MM-dd' (o '' si no es válida). */
function fechaISO_(v) {
  if (!v) return '';
  if (esFecha_(v)) {
    const t = v.getTime();
    return fechasLeidas_[t] || (fechasLeidas_[t] = Utilities.formatDate(v, zona_(), 'yyyy-MM-dd'));
  }
  const s = String(v).trim();
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return fechaValida_(m[0]) ? m[0] : '';
  m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (!m) return '';
  const iso = m[3] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[1]).slice(-2);
  return fechaValida_(iso) ? iso : '';
}

function fechaValida_(iso) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return false;
  const d = new Date(iso + 'T00:00:00Z');
  return !isNaN(d.getTime()) && d.toISOString().slice(0, 10) === iso && iso >= '1990-01-01' && iso <= '2100-12-31';
}

function celdaFecha_(iso) {
  return iso ? Utilities.parseDate(iso, zona_(), 'yyyy-MM-dd') : '';
}

function hoyISO_() {
  return Utilities.formatDate(new Date(), zona_(), 'yyyy-MM-dd');
}

/* ============================================================
 * CONTRASEÑAS, SESIONES Y PERMISOS
 * ============================================================ */

function sha256_(t) {
  return Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(t), Utilities.Charset.UTF_8));
}

let clave_ = null;
/** Clave secreta del proyecto; vive fuera de la hoja de cálculo. */
function claveServidor_() {
  if (clave_) return clave_;
  const props = PropertiesService.getScriptProperties();
  clave_ = props.getProperty('CLAVE_CONTRASENAS');
  if (!clave_) {
    clave_ = Utilities.getUuid() + Utilities.getUuid();
    props.setProperty('CLAVE_CONTRASENAS', clave_);
  }
  return clave_;
}

function derivar_(contrasena, sal, iteraciones) {
  const llave = Utilities.newBlob(claveServidor_()).getBytes();
  let h = Utilities.computeHmacSha256Signature(Utilities.newBlob(sal + '|' + contrasena).getBytes(), llave);
  for (let i = 1; i < iteraciones; i++) h = Utilities.computeHmacSha256Signature(h, llave);
  return Utilities.base64EncodeWebSafe(h);
}

function crearHash_(contrasena) {
  const sal = Utilities.getUuid();
  return ['v1', SEGURIDAD.ITERACIONES, sal, derivar_(contrasena, sal, SEGURIDAD.ITERACIONES)].join('$');
}

function esHash_(v) {
  return /^v1\$\d+\$[^$]+\$[^$]+$/.test(v);
}

function verificarContrasena_(contrasena, guardada) {
  if (esHash_(guardada)) {
    const p = guardada.split('$');
    return derivar_(contrasena, p[2], Number(p[1])) === p[3];
  }
  // Cuenta anterior a esta versión: se acepta una vez y se cifra al entrar
  derivar_(contrasena, 'x', SEGURIDAD.ITERACIONES);
  return guardada !== '' && SEGURIDAD.CONTRASENAS_PROHIBIDAS.indexOf(guardada) === -1 && contrasena.trim() === guardada;
}

function normalizarEmail_(v) {
  return texto_(v, 200).toLowerCase();
}

function esEmail_(v) {
  return /^[^\s@<>"'`&]+@[^\s@<>"'`&]+\.[^\s@<>"'`&]+$/.test(v);
}

function hojaUsuarios_() {
  const hoja = buscarHoja_(HOJAS.USUARIOS);
  if (!hoja) throw new Error('Falta la tabla de usuarios. Use el menú "Preparar para publicar" en la hoja de cálculo.');
  return hoja;
}

function leerUsuarios_() {
  const datos = hojaUsuarios_().getDataRange().getValues();
  const lista = [];
  for (let i = 1; i < datos.length; i++) {
    const email = normalizarEmail_(leerTexto_(datos[i][0]));
    if (!email) continue;
    lista.push({ fila: i + 1, email: email, guardada: leerTexto_(datos[i][1]), rol: leerTexto_(datos[i][2]), nombre: leerTexto_(datos[i][3]) });
  }
  return lista;
}

function buscarUsuario_(email) {
  return leerUsuarios_().find(function (u) { return u.email === email; }) || null;
}

function escribirUsuario_(fila, email, hash, rol, nombre) {
  const hoja = hojaUsuarios_();
  const destino = fila || hoja.getLastRow() + 1;
  asegurarTamano_(hoja, destino, 4);
  hoja.getRange(destino, 1, 1, 4).setValues([[email, hash, rol, nombre].map(celdaTexto_)]);
}

function protegerContrasenas_() {
  const res = { cifradas: 0, bloqueadas: 0, administradores: 0 };
  leerUsuarios_().forEach(function (u) {
    if (SEGURIDAD.CONTRASENAS_PROHIBIDAS.indexOf(u.guardada) !== -1) {
      escribirUsuario_(u.fila, u.email, '', u.rol, u.nombre);
      res.bloqueadas++;
      return;
    }
    if (u.guardada === '') return;
    if (!esHash_(u.guardada)) {
      escribirUsuario_(u.fila, u.email, crearHash_(u.guardada), u.rol, u.nombre);
      res.cifradas++;
    }
    if (u.rol === ROL_ADMIN) res.administradores++;
  });
  return res;
}

function claveIntentos_(email) {
  return 'intentos_' + sha256_(email);
}

/** Inicio de sesión. Es la única función pública que no exige token. */
function validarCredenciales(email, password) {
  const correo = normalizarEmail_(email);
  const contrasena = String(password === null || password === undefined ? '' : password).slice(0, 200);
  const fallo = { success: false, message: 'Correo o contraseña incorrectos.' };
  if (!correo || !contrasena) return fallo;

  const cache = CacheService.getScriptCache();
  const clave = claveIntentos_(correo);
  const intento = conCandado_(function () {
    const n = Number(cache.get(clave) || 0) + 1;
    if (n <= SEGURIDAD.MAX_INTENTOS) cache.put(clave, String(n), SEGURIDAD.BLOQUEO_SEGUNDOS);
    return n;
  });
  if (intento > SEGURIDAD.MAX_INTENTOS) {
    return { success: false, message: 'Demasiados intentos fallidos. Espere 15 minutos.' };
  }

  let usuario = buscarUsuario_(correo);
  const valida = verificarContrasena_(contrasena, usuario ? usuario.guardada : '');
  if (!usuario || !valida || ROLES.indexOf(usuario.rol) === -1) {
    if (usuario && intento === SEGURIDAD.MAX_INTENTOS) {
      registrarEnBitacora_(correo, 'Bloqueo', 'Acceso', 'Cuenta bloqueada 15 minutos por intentos fallidos');
    }
    return fallo;
  }
  if (!esHash_(usuario.guardada)) {
    const hash = crearHash_(usuario.guardada);
    conCandado_(function () {
      const actual = buscarUsuario_(correo); // La fila pudo moverse
      if (actual && actual.guardada === usuario.guardada) escribirUsuario_(actual.fila, correo, hash, actual.rol, actual.nombre);
    });
    usuario = buscarUsuario_(correo);
    if (!usuario) return fallo;
  }

  cache.remove(clave);
  const token = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '');
  cache.put('sesion_' + sha256_(token), JSON.stringify({ email: correo, marca: sha256_(usuario.guardada) }), SEGURIDAD.DURACION_SESION);
  registrarEnBitacora_(identidad_(usuario), 'Acceso', 'Acceso', 'Inicio de sesión');
  return { success: true, token: token, user: { email: usuario.email, nombre: usuario.nombre, rol: usuario.rol } };
}

/**
 * Valida el token y devuelve el usuario con su rol ACTUAL en la hoja. Si se elimina
 * al usuario o cambia su contraseña, sus sesiones abiertas dejan de servir.
 */
function requerirSesion_(token, roles) {
  const expirada = 'SESION_EXPIRADA: Inicie sesión de nuevo.';
  if (typeof token !== 'string' || !/^[0-9a-f]{64}$/.test(token)) throw new Error(expirada);
  const cache = CacheService.getScriptCache();
  const clave = 'sesion_' + sha256_(token);
  const guardada = cache.get(clave);
  if (!guardada) throw new Error(expirada);
  const sesion = JSON.parse(guardada);
  const usuario = buscarUsuario_(sesion.email);
  if (!usuario || sha256_(usuario.guardada) !== sesion.marca || ROLES.indexOf(usuario.rol) === -1) {
    cache.remove(clave);
    throw new Error(expirada);
  }
  if ((roles || ROLES).indexOf(usuario.rol) === -1) throw new Error('No tiene permisos para realizar esta acción.');
  cache.put(clave, guardada, SEGURIDAD.DURACION_SESION);
  return usuario;
}

function cerrarSesion(token) {
  if (typeof token === 'string') CacheService.getScriptCache().remove('sesion_' + sha256_(token));
  return true;
}

function identidad_(usuario) {
  return usuario.nombre + ' (' + usuario.email + ')';
}

/* ============================================================
 * BITÁCORA
 * ============================================================ */

function registrarEnBitacora_(usuario, accion, modulo, detalle) {
  try {
    const hoja = buscarHoja_(HOJAS.BITACORA);
    if (!hoja) return;
    const fecha = Utilities.formatDate(new Date(), zona_(), 'dd/MM/yyyy HH:mm:ss');
    hoja.appendRow([fecha, usuario, accion, modulo, detalle].map(celdaTexto_));
  } catch (e) {
    console.error('Error al registrar en bitácora: ' + e);
  }
}

function obtenerRegistrosBitacora(token) {
  requerirSesion_(token, [ROL_ADMIN]);
  const hoja = buscarHoja_(HOJAS.BITACORA);
  const ultima = hoja ? hoja.getLastRow() : 0;
  if (ultima < 2) return [];
  const n = Math.min(ultima - 1, MAX_BITACORA);
  return hoja.getRange(ultima - n + 1, 1, n, 5).getDisplayValues().reverse().map(function (r) {
    return { fechaHora: leerTexto_(r[0]), usuario: leerTexto_(r[1]), accion: leerTexto_(r[2]), modulo: leerTexto_(r[3]), detalle: leerTexto_(r[4]) };
  });
}

/* ============================================================
 * CONFIGURACIÓN, DÍAS HÁBILES E INDICADORES
 * ============================================================ */

let config_ = null;
/** Lee la configuración una sola vez por ejecución. */
function configuracion_() {
  if (config_) return config_;
  const hoja = buscarHoja_(HOJAS.CONFIG);
  const valores = {};
  if (hoja) hoja.getDataRange().getValues().forEach(function (r) { valores[String(r[0]).trim()] = r[1]; });
  config_ = {};
  PARAMETROS.forEach(function (p) {
    if (p[1] === 'folderId') {
      config_.folderId = leerTexto_(valores[p[0]]);
    } else {
      const n = numero_(valores[p[0]]);
      config_[p[1]] = n === '' ? p[2] : n;
    }
  });
  return config_;
}

function obtenerConfiguracionFull(token) {
  requerirSesion_(token, [ROL_ADMIN]);
  return configuracion_();
}

function guardarConfiguracionServer(token, config) {
  const usuario = requerirSesion_(token, [ROL_ADMIN]);
  const nueva = { folderId: texto_(config && config.folderId, 200) };
  PARAMETROS.slice(1).forEach(function (p) {
    const n = Number(config && config[p[1]]);
    if (!Number.isInteger(n) || n < 1 || n > 365) throw new Error('Los límites deben ser números enteros entre 1 y 365.');
    nueva[p[1]] = n;
  });
  if (nueva.estandarAmarillo < nueva.estandarVerde || nueva.secretariaAmarillo < nueva.secretariaVerde) {
    throw new Error('El límite amarillo no puede ser menor que el verde.');
  }
  conCandado_(function () {
    const hoja = crearHojaSiFalta_(HOJAS.CONFIG, [['PARAMETRO', 'VALOR']]);
    const claves = hoja.getDataRange().getValues().map(function (r) { return String(r[0]).trim(); });
    PARAMETROS.forEach(function (p) {
      const valor = p[1] === 'folderId' ? celdaTexto_(nueva.folderId) : nueva[p[1]];
      const i = claves.indexOf(p[0]);
      if (i === -1) hoja.appendRow([p[0], valor]);
      else hoja.getRange(i + 1, 2).setValue(valor);
    });
  });
  config_ = null;
  registrarEnBitacora_(identidad_(usuario), 'Editar', 'Configuración',
    'Estándar ' + nueva.estandarVerde + '/' + nueva.estandarAmarillo + ', Secretaría ' + nueva.secretariaVerde + '/' + nueva.secretariaAmarillo);
  return { success: true, message: 'Configuración guardada.' };
}

let inhabiles_ = null;
/** Fechas de la hoja DIAS_INHABILES como { 'yyyy-MM-dd': true }. */
function diasInhabiles_() {
  if (inhabiles_) return inhabiles_;
  inhabiles_ = {};
  const hoja = buscarHoja_(HOJAS.INHABILES);
  if (hoja) {
    hoja.getDataRange().getValues().forEach(function (r) {
      const f = fechaISO_(r[0]);
      if (f) inhabiles_[f] = true;
    });
  }
  return inhabiles_;
}

/**
 * Días hábiles entre dos fechas 'yyyy-MM-dd', contando ambas. Usa UTC para que el
 * resultado no dependa de la zona horaria. Comun.html tiene la misma lógica.
 */
function calcularDiasHabiles_(inicio, fin, inhabiles) {
  if (!inicio || !fin) return 0;
  const limite = Date.parse(fin + 'T00:00:00Z');
  let dias = 0;
  for (let t = Date.parse(inicio + 'T00:00:00Z'); t <= limite; t += 86400000) {
    const d = new Date(t), sem = d.getUTCDay();
    if (sem !== 0 && sem !== 6 && !inhabiles[d.toISOString().slice(0, 10)]) dias++;
  }
  return dias;
}

function calcularIndicador_(dias, esSecretaria) {
  const c = configuracion_();
  if (dias <= (esSecretaria ? c.secretariaVerde : c.estandarVerde)) return { color: 'VERDE', emoji: '🟢' };
  if (dias <= (esSecretaria ? c.secretariaAmarillo : c.estandarAmarillo)) return { color: 'AMARILLO', emoji: '🟡' };
  return { color: 'ROJO', emoji: '🔴' };
}

/* ============================================================
 * CONTRATOS
 * ============================================================ */

function procesarFila_(fila, cols) {
  const celda = function (i) { return i === -1 || fila[i] === undefined || fila[i] === null ? '' : fila[i]; };
  const c = {
    consecutivo: leerTexto_(celda(0)),
    infoGeneral: {}, etapaInterna: {}, etapasExternas: {},
    documentos: {
      comite: leerTexto_(celda(cols.comite)),
      expediente: leerTexto_(celda(cols.expediente)),
      contratoFirmado: leerTexto_(celda(cols.contratoFirmado))
    },
    creadoEditadoPor: leerTexto_(celda(cols.editor))
  };
  CAMPOS_INFO.forEach(function (campo, i) {
    const v = celda(i + 1);
    c.infoGeneral[campo] = campo === 'monto' ? numero_(v) : CAMPOS_INFO_FECHA.indexOf(campo) !== -1 ? fechaISO_(v) : leerTexto_(v);
  });
  ETAPAS.forEach(function (et, n) {
    const e = { key: et.key };
    CAMPOS_ETAPA.forEach(function (campo, i) {
      const v = celda(COL_PRIMERA_ETAPA + n * CAMPOS_ETAPA.length + i);
      if (CAMPOS_ETAPA_FECHA.indexOf(campo) !== -1) e[campo] = fechaISO_(v);
      else if (campo === 'montoSinIva') e[campo] = numero_(v);
      else if (campo === 'origenJuridico' || campo === 'origenDependencia') e[campo] = esVerdadero_(v);
      else e[campo] = leerTexto_(v);
    });
    if (et.key === 'anexo') {
      e.seExime = esVerdadero_(celda(cols.seExime));
      e.fechaExencion = fechaISO_(celda(cols.fechaExencion));
    }
    c[et.grupo][et.key] = e;
  });
  return c;
}

/** Lee todos los contratos con una sola lectura de la hoja. */
function leerContratos_() {
  const datos = hojaContratos_().getDataRange().getValues();
  const cols = ubicarColumnas_(null, false, datos[0]);
  const lista = [];
  for (let i = 1; i < datos.length; i++) {
    if (String(datos[i][0]).trim() !== '') lista.push(procesarFila_(datos[i], cols));
  }
  return lista;
}

function leerIds_(hoja) {
  return hoja.getRange(1, 1, Math.max(hoja.getLastRow(), 1), 1).getValues().map(function (r) { return leerTexto_(r[0]); });
}

/** Fila (base 1) de un consecutivo, o -1. */
function buscarFila_(ids, consecutivo) {
  const id = texto_(consecutivo, 50);
  if (!id) return -1;
  for (let i = 1; i < ids.length; i++) if (ids[i] === id) return i + 1;
  return -1;
}

/** Último consecutivo usado, incluidos los de contratos ya eliminados. */
function ultimoConsecutivo_(ids) {
  let max = Number(PropertiesService.getScriptProperties().getProperty('ULTIMO_CONSECUTIVO')) || 0;
  for (let i = 1; i < ids.length; i++) {
    const n = parseInt(ids[i], 10);
    if (n > max) max = n;
  }
  return max;
}

function tiempoTranscurrido_(c) {
  const entrega = c.etapasExternas.entrega;
  const finalizado = entrega.estatus === 'Completa' && entrega.fin !== '';
  const dias = calcularDiasHabiles_(c.infoGeneral.fechaSolicitud, finalizado ? entrega.fin : hoyISO_(), diasInhabiles_());
  return { finalizado: finalizado, dias: dias, texto: (finalizado ? 'Finalizado (' : 'En Proceso (') + dias + ' días)' };
}

function obtenerListaContratos(token) {
  requerirSesion_(token);
  return leerContratos_().map(function (c) {
    const t = tiempoTranscurrido_(c);
    return {
      consecutivo: c.consecutivo,
      numContrato: c.infoGeneral.numContrato,
      dependencia: c.infoGeneral.dependencia,
      tipo: c.infoGeneral.tipoContratacion,
      proveedor: c.infoGeneral.proveedor,
      estatus: t.texto,
      esFinalizado: t.finalizado,
      creadoEditadoPor: c.creadoEditadoPor,
      expedienteUrl: c.documentos.expediente,
      contratoUrl: c.documentos.contratoFirmado
    };
  });
}

/** Todo lo que necesita el panel, en una sola llamada. */
function obtenerPanel(token, consecutivo) {
  requerirSesion_(token);
  const res = { listas: listasDesplegables_(), umbrales: configuracion_(), inhabiles: diasInhabiles_(), hoy: hoyISO_(), contrato: null };
  if (texto_(consecutivo)) {
    const hoja = hojaContratos_();
    const fila = buscarFila_(leerIds_(hoja), consecutivo);
    if (fila !== -1) {
      const ancho = hoja.getLastColumn();
      const cols = ubicarColumnas_(hoja, false);
      res.contrato = procesarFila_(hoja.getRange(fila, 1, 1, ancho).getValues()[0], cols);
    }
  }
  return res;
}

function validarFecha_(v, nombre) {
  const s = texto_(v, 30);
  if (s && !fechaValida_(s)) throw new Error('La fecha de ' + nombre + ' no es válida.');
  return s;
}

function validarNumero_(v, nombre) {
  if (texto_(v) === '') return '';
  const n = numero_(v);
  if (n === '' || n < 0) throw new Error('El valor de ' + nombre + ' no es válido.');
  return n;
}

function validarUrl_(v, nombre) {
  const s = texto_(v, 2000);
  if (s && !/^https?:\/\/[^\s"'<>]+$/i.test(s)) throw new Error('El enlace de ' + nombre + ' debe empezar con http:// o https://');
  return s;
}

/** Valida lo recibido y lo convierte en { índiceDeColumna: valor }. */
function contratoACeldas_(datos, cols, editor) {
  if (!datos || !datos.infoGeneral || !datos.etapaInterna || !datos.etapasExternas) throw new Error('Datos del contrato incompletos.');
  const celdas = {};
  CAMPOS_INFO.forEach(function (campo, i) {
    const v = datos.infoGeneral[campo];
    celdas[i + 1] = campo === 'monto' ? validarNumero_(v, 'Monto')
      : CAMPOS_INFO_FECHA.indexOf(campo) !== -1 ? celdaFecha_(validarFecha_(v, campo)) : celdaTexto_(texto_(v));
  });
  celdas[14] = 'Activo';

  ETAPAS.forEach(function (et, n) {
    const e = datos[et.grupo][et.key];
    if (!e) throw new Error('Falta la etapa ' + et.key + '.');
    CAMPOS_ETAPA.forEach(function (campo, i) {
      const v = e[campo];
      celdas[COL_PRIMERA_ETAPA + n * CAMPOS_ETAPA.length + i] =
        CAMPOS_ETAPA_FECHA.indexOf(campo) !== -1 ? celdaFecha_(validarFecha_(v, et.key))
          : campo === 'montoSinIva' ? validarNumero_(v, 'Monto sin IVA')
            : campo === 'origenJuridico' || campo === 'origenDependencia' ? v === true
              : celdaTexto_(texto_(v));
    });
  });

  const anexo = datos.etapasExternas.anexo, docs = datos.documentos || {};
  celdas[cols.seExime] = anexo.seExime === true ? 'SÍ' : 'NO';
  celdas[cols.fechaExencion] = anexo.seExime === true ? celdaFecha_(validarFecha_(anexo.fechaExencion, 'exención')) : '';
  celdas[cols.comite] = celdaTexto_(validarUrl_(docs.comite, 'Comité'));
  celdas[cols.expediente] = celdaTexto_(validarUrl_(docs.expediente, 'Expediente'));
  celdas[cols.contratoFirmado] = celdaTexto_(validarUrl_(docs.contratoFirmado, 'Contrato con garantía'));
  celdas[cols.editor] = celdaTexto_(editor);
  return celdas;
}

/** Escribe agrupando columnas contiguas; no toca columnas ajenas a la app. */
function escribirCeldas_(hoja, fila, celdas) {
  const idx = Object.keys(celdas).map(Number).sort(function (a, b) { return a - b; });
  asegurarTamano_(hoja, fila, idx[idx.length - 1] + 1);
  let ini = 0;
  for (let i = 1; i <= idx.length; i++) {
    if (i === idx.length || idx[i] !== idx[i - 1] + 1) {
      const bloque = idx.slice(ini, i);
      hoja.getRange(fila, bloque[0] + 1, 1, bloque.length).setValues([bloque.map(function (k) { return celdas[k]; })]);
      ini = i;
    }
  }
}

function guardarProgresoContrato(token, datos) {
  const usuario = requerirSesion_(token, ROLES_EDICION);
  const res = conCandado_(function () {
    const hoja = hojaContratos_();
    const cols = ubicarColumnas_(hoja, true);
    const celdas = contratoACeldas_(datos, cols, identidad_(usuario));
    const ids = leerIds_(hoja);
    const pedido = texto_(datos.consecutivo, 50);
    let fila = buscarFila_(ids, pedido);
    if (pedido && fila === -1) throw new Error('El registro ' + pedido + ' ya no existe; es posible que lo hayan eliminado.');

    let consecutivo = pedido;
    if (!pedido) {
      const nuevo = ultimoConsecutivo_(ids) + 1;
      fila = hoja.getLastRow() + 1;
      celdas[0] = nuevo;
      consecutivo = String(nuevo);
    }
    escribirCeldas_(hoja, fila, celdas);
    if (!pedido) PropertiesService.getScriptProperties().setProperty('ULTIMO_CONSECUTIVO', consecutivo);
    return { consecutivo: consecutivo, accion: pedido ? 'Editar' : 'Crear' };
  });
  registrarEnBitacora_(identidad_(usuario), res.accion, 'Contratos',
    'Consecutivo ID: ' + res.consecutivo + ', No. Contrato: ' + texto_(datos.infoGeneral.numContrato, 200));
  return { success: true, message: 'Contrato guardado exitosamente', consecutivo: res.consecutivo };
}

function eliminarContrato(token, consecutivo) {
  const usuario = requerirSesion_(token, [ROL_ADMIN]);
  const id = texto_(consecutivo, 50);
  const numContrato = conCandado_(function () {
    const hoja = hojaContratos_();
    const ids = leerIds_(hoja);
    const fila = buscarFila_(ids, id);
    if (fila === -1) return null;
    const num = leerTexto_(hoja.getRange(fila, 2).getValue());
    // Se recuerda el último ID para no reutilizar el de un contrato eliminado
    PropertiesService.getScriptProperties().setProperty('ULTIMO_CONSECUTIVO', String(ultimoConsecutivo_(ids)));
    hoja.deleteRow(fila);
    return num;
  });
  if (numContrato === null) return { success: false, message: 'Registro no encontrado.' };
  registrarEnBitacora_(identidad_(usuario), 'Eliminar', 'Contratos', 'Consecutivo ID: ' + id + ', No. Contrato: ' + numContrato);
  return { success: true, message: 'Contrato eliminado exitosamente.' };
}

function listasDesplegables_() {
  return {
    dependencias: [
      "Secretaría Municipal", "Instituto Municipal de Planeación de Mérida", "Unidad de Transparencia",
      "Unidad de Comunicación Ciudadana", "Dirección de la Policía Municipal", "Dirección de Contraloría Municipal",
      "Secretaría de Participación y Atención Ciudadana", "Coordinación General de Buen Gobierno", "Unidad de Planeación y Gestión",
      "Dirección de Gobernación", "Dirección de Administración", "Dirección de Finanzas y Tesorería Municipal",
      "Dirección de Innovación y Gobierno Inteligente", "Coordinación General de Justicia Social y Desarrollo Humano",
      "Unidad de Turismo", "Dirección de Desarrollo Integral de la Familia", "Dirección de Desarrollo Social y Combate a la Pobreza",
      "Dirección de Bienestar Humano", "Dirección de Prosperidad y Bienestar Económico", "Instituto de las Mujeres",
      "Dirección de Identidad y Cultura", "Coordinación General de Desarrollo Ordenado y Gestión de la Ciudad",
      "Dirección de Desarrollo Urbano", "Dirección de Obras Públicas", "Dirección de Servicios Públicos",
      "Unidad de Medio Ambiente y Bienestar Animal", "Dirección de Catastro", "Secretaría Ejecutiva del Comité Permanente del Carnaval",
      "Reserva Cuxtal", "Central de Abastos", "Abastos de Mérida", "SERVI-LIMPIA"
    ],
    tiposContratacion: ["Prestación de servicios", "Arrendamiento muebles", "Arrendamiento inmuebles", "Adquisición", "Comodato"],
    procedimientos: ["Adjudicación Directa", "Licitiación Pública", "Concurso por Invitación", "Otros"],
    estatus: ["Pendiente", "Revisión", "Observación", "Completa"]
  };
}

/* ============================================================
 * DASHBOARD Y REPORTE
 * ============================================================ */

function obtenerMetricasDashboard(token, filtroDependencia) {
  requerirSesion_(token);
  const inhabiles = diasInhabiles_(), hoy = hoyISO_(), filtro = texto_(filtroDependencia);
  const r = { verdes: 0, amarillos: 0, rojos: 0, abiertasVencidas: 0, secretariaRojo: 0, obsJuridico: 0, obsDependencia: 0 };
  const dependencias = {};
  let total = 0, conObs = 0, sumaTAT = 0, conteoTAT = 0;

  leerContratos_().forEach(function (c) {
    const dep = c.infoGeneral.dependencia;
    if (dep) dependencias[dep] = true;
    if (filtro && dep !== filtro) return;
    total++;
    const t = tiempoTranscurrido_(c);
    let tieneObs = false;

    ETAPAS.forEach(function (et) {
      const e = c[et.grupo][et.key];
      // Una etapa iniciada y sin terminar se mide contra hoy, salvo que el contrato ya se entregó
      const abierta = !e.fin && !t.finalizado && e.estatus !== 'Completa';
      const fin = e.fin || (abierta ? hoy : '');
      if (e.inicio && fin) {
        const color = calcularIndicador_(calcularDiasHabiles_(e.inicio, fin, inhabiles), et.key === 'secretaria').color;
        if (color === 'VERDE') r.verdes++;
        else if (color === 'AMARILLO') r.amarillos++;
        else {
          r.rojos++;
          if (abierta) r.abiertasVencidas++;
          if (et.key === 'secretaria') r.secretariaRojo++;
        }
      }
      if (e.detalleObs) {
        tieneObs = true;
        if (e.origenJuridico) r.obsJuridico++;
        if (e.origenDependencia) r.obsDependencia++;
      }
    });
    if (tieneObs) conObs++;
    if (t.finalizado && c.infoGeneral.fechaSolicitud) {
      sumaTAT += t.dias;
      conteoTAT++;
    }
  });

  r.tasaRetrabajo = total ? (conObs / total * 100).toFixed(1) : 0;
  r.tatPromedio = conteoTAT ? (sumaTAT / conteoTAT).toFixed(1) : 0;
  r.dependencias = Object.keys(dependencias).sort();
  return r;
}

/**
 * Genera la hoja RESUMEN_TIEMPOS desde el menú o un activador. No devuelve datos;
 * fuera de la hoja se limita a una ejecución por minuto.
 */
function generarReporteKPI() {
  let ui = null;
  try { ui = SpreadsheetApp.getUi(); } catch (e) { /* Activador por tiempo: no hay interfaz */ }
  if (!ui) {
    const cache = CacheService.getScriptCache();
    if (cache.get('reporte_kpi')) return;
    cache.put('reporte_kpi', '1', 60);
  }

  const inhabiles = diasInhabiles_();
  const resultados = [[
    'CONSECUTIVO', 'NÚMERO DE CONTRATO', 'DEPENDENCIA', 'TIPO DE CONTRATO',
    'FECHA_SOLICITUD', 'FECHA_JURIDICO', 'DIAS_ETAPA_INTERNA', 'INDICADOR_ETAPA_INTERNA',
    'AREAS_EXTERNAS_SELECCIONADAS', 'FECHA_ULTIMA_ETAPA_EXTERNA', 'DIAS_ETAPA_EXTERNA_TOTAL',
    'INDICADOR_ETAPA_EXTERNA', 'TIEMPO_TOTAL_CONTRATO', 'INDICADOR_TOTAL_CONTRATO',
    'ESTADO_ACTUAL', 'DOCUMENTACION_COMPLETA', 'INDICADOR_SECRETARIA_ESPECIFICO'
  ]];

  leerContratos_().forEach(function (c) {
    const info = c.infoGeneral, ex = c.etapasExternas;
    const diasInt = calcularDiasHabiles_(info.fechaSolicitud, c.etapaInterna.validacion.fin, inhabiles);
    const ultimaExt = ex.entrega.fin || ex.anexo.fin || ex.alcaldesa.fin;
    const diasExt = calcularDiasHabiles_(ex.gobernacion.inicio, ultimaExt, inhabiles);
    const diasSec = calcularDiasHabiles_(ex.secretaria.inicio, ex.secretaria.fin, inhabiles);
    const t = tiempoTranscurrido_(c);
    const docs = c.documentos;
    resultados.push([
      celdaTexto_(c.consecutivo), celdaTexto_(info.numContrato), celdaTexto_(info.dependencia), celdaTexto_(info.tipoContrato),
      celdaFecha_(info.fechaSolicitud), celdaFecha_(c.etapaInterna.validacion.fin), diasInt, calcularIndicador_(diasInt, false).emoji,
      'Gobernación, Proveedor, Jurídico, etc', celdaFecha_(ultimaExt), diasExt,
      calcularIndicador_(diasExt, false).emoji, t.dias, '',
      t.texto, docs.comite && docs.expediente && docs.contratoFirmado ? 'COMPLETA' : 'FALTANTE',
      ex.secretaria.inicio ? calcularIndicador_(diasSec, true).emoji : '-'
    ]);
  });

  conCandado_(function () {
    const hoja = crearHojaSiFalta_(HOJAS.RESUMEN, [['CONSECUTIVO']]);
    const ancho = resultados[0].length;
    hoja.clear();
    asegurarTamano_(hoja, resultados.length, ancho);
    hoja.getRange(1, 1, resultados.length, ancho).setValues(resultados);
    hoja.getRange(1, 1, 1, ancho).setFontWeight('bold').setBackground('#d9ead3');
  });
  if (ui) ui.alert('Reporte KPI generado con éxito en la hoja: ' + HOJAS.RESUMEN);
}

/* ============================================================
 * ADMINISTRACIÓN DE USUARIOS (solo Administrador)
 * ============================================================ */

/** Nunca devuelve contraseñas, ni siquiera cifradas. */
function obtenerUsuariosAdmin(token) {
  requerirSesion_(token, [ROL_ADMIN]);
  return leerUsuarios_().map(function (u) {
    return { email: u.email, rol: u.rol, nombre: u.nombre, activo: u.guardada !== '' && SEGURIDAD.CONTRASENAS_PROHIBIDAS.indexOf(u.guardada) === -1 };
  });
}

/** Al editar, una contraseña vacía conserva la actual. */
function guardarUsuarioAdmin(token, datos) {
  const solicitante = requerirSesion_(token, [ROL_ADMIN]);
  const d = datos || {};
  const email = normalizarEmail_(d.email), nombre = texto_(d.nombre, 150), esNuevo = d.esNuevo === true;
  const contrasena = String(d.contrasena || '');
  const error = function (m) { return { success: false, message: m }; };

  if (!nombre) return error('El nombre es obligatorio.');
  if (esNuevo && !esEmail_(email)) return error('El correo no es válido.');
  if (ROLES.indexOf(d.rol) === -1) return error('El rol no es válido.');
  if (esNuevo && !contrasena) return error('La contraseña es obligatoria.');
  if (contrasena && (contrasena.length < SEGURIDAD.MIN_CONTRASENA || contrasena.length > 200)) {
    return error('La contraseña debe tener al menos ' + SEGURIDAD.MIN_CONTRASENA + ' caracteres.');
  }
  if (email === solicitante.email && d.rol !== ROL_ADMIN) return error('No puede quitarse a sí mismo el rol de Administrador.');

  const hash = contrasena ? crearHash_(contrasena) : null;
  const res = conCandado_(function () {
    const actual = buscarUsuario_(email);
    if (esNuevo && actual) return error('Ya existe un usuario con ese correo.');
    if (!esNuevo && !actual) return error('No se encontró el usuario.');
    escribirUsuario_(actual ? actual.fila : 0, email, hash || actual.guardada, d.rol, nombre);
    return { success: true, message: esNuevo ? 'Usuario creado exitosamente.' : 'Usuario actualizado exitosamente.' };
  });
  if (res.success) {
    registrarEnBitacora_(identidad_(solicitante), esNuevo ? 'Crear' : 'Editar', 'Usuarios',
      'Email: ' + email + ', Rol: ' + d.rol + ', Nombre: ' + nombre + (!esNuevo && hash ? ', contraseña cambiada' : ''));
  }
  return res;
}

function eliminarUsuarioAdmin(token, email) {
  const solicitante = requerirSesion_(token, [ROL_ADMIN]);
  const correo = normalizarEmail_(email);
  if (correo === solicitante.email) return { success: false, message: 'No puede eliminar su propia cuenta.' };
  const eliminado = conCandado_(function () {
    const u = buscarUsuario_(correo);
    if (!u) return false;
    hojaUsuarios_().deleteRow(u.fila);
    return true;
  });
  if (!eliminado) return { success: false, message: 'Usuario no encontrado.' };
  registrarEnBitacora_(identidad_(solicitante), 'Eliminar', 'Usuarios', 'Email: ' + correo);
  return { success: true, message: 'Usuario eliminado exitosamente.' };
}
