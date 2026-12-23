/**
 * Puestos de levantamiento. El usuario (LEV-01) es del puesto; la persona que
 * lo cubre cambia con un relevo sin perder el avance.
 */

var ALFABETO_PIN = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // 32 símbolos, sin I, O, 0 ni 1
var LARGO_PIN = 8;
var ITERACIONES_PIN = 2000;
var MAX_INTENTOS = 5;
var SEGUNDOS_BLOQUEO = 900;
var DURACION_SESION_MS = 8 * 60 * 60 * 1000;
var SEPARADOR_AREAS = ' | ';
var ERROR_ACCESO = 'Puesto o PIN incorrectos.';

// --- Criptografía ---

function aHex_(bytes) {
  return bytes.map(function (b) { return ('0' + (b & 255).toString(16)).slice(-2); }).join('');
}

function sha256_(texto) {
  return aHex_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, texto, Utilities.Charset.UTF_8));
}

function aleatorio_() {
  return (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '');
}

function generarPin_() {
  // El resumen reparte de forma uniforme los 122 bits aleatorios de cada UUID.
  var bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, aleatorio_(), Utilities.Charset.UTF_8);
  return bytes.slice(0, LARGO_PIN).map(function (b) { return ALFABETO_PIN.charAt((b & 255) % 32); }).join('');
}

function derivarPin_(pin, sal) {
  var bytes = Utilities.newBlob(sal + ':' + pin).getBytes();
  for (var i = 0; i < ITERACIONES_PIN; i++) {
    bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, bytes);
  }
  return aHex_(bytes);
}

function hashPin_(pin) {
  var sal = aleatorio_();
  return 'v1$' + sal + '$' + derivarPin_(pin, sal);
}

function iguales_(a, b) {
  if (a.length !== b.length) return false;
  var dif = 0;
  for (var i = 0; i < a.length; i++) dif |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return dif === 0;
}

function pinCorrecto_(pin, guardado) {
  var partes = String(guardado).split('$');
  return partes.length === 3 && partes[0] === 'v1' && iguales_(derivarPin_(pin, partes[1]), partes[2]);
}

// --- Lectura ---

function normalizarUsuario_(usuario) {
  var u = String(usuario === null || usuario === undefined ? '' : usuario).trim().toUpperCase();
  return /^[A-Z0-9][A-Z0-9-]{2,19}$/.test(u) ? u : '';
}

function leerPuestos_() {
  var tabla = leerTabla_(HOJA_PUESTOS);
  var c = {};
  ENCABEZADOS[HOJA_PUESTOS].forEach(function (h) { c[h] = columna_(tabla, h); });
  return tabla.filas.map(function (f, i) {
    return {
      fila: i + 2,
      usuario: normalizarUsuario_(f[c.USUARIO]),
      areas: String(f[c.AREAS]).split('|').map(function (a) { return a.trim(); }).filter(String),
      activo: normalizar_(f[c.ACTIVO]) === 'si',
      hash: String(f[c.PIN_HASH]),
      vence: textoDeCelda_(f[c.PIN_VENCE]).slice(0, 10),
      persona: textoDeCelda_(f[c.PERSONA_ACTUAL]),
      ultimoRelevo: textoDeCelda_(f[c.ULTIMO_RELEVO])
    };
  }).filter(function (p) { return p.usuario; });
}

function buscarPuesto_(usuario) {
  var u = normalizarUsuario_(usuario);
  return leerPuestos_().filter(function (p) { return u && p.usuario === u; })[0] || null;
}

function puestoObligatorio_(usuario) {
  var puesto = buscarPuesto_(usuario);
  if (!puesto) throw new Error('No existe el puesto ' + String(usuario).slice(0, 20) + '.');
  return puesto;
}

function hoy_() {
  return Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd');
}

function vencido_(puesto) {
  return !/^\d{4}-\d{2}-\d{2}$/.test(puesto.vence) || hoy_() > puesto.vence;
}

function bienesDeAreas_(bienes, areas) {
  var claves = areas.map(normalizar_);
  return bienes.filter(function (b) { return claves.indexOf(normalizar_(areaDe_(b))) !== -1; });
}

// --- Sesión ---

function entrar_(usuario, pin, persona) {
  var u = normalizarUsuario_(usuario);
  var nombre = textoLimpio_(persona, 'Nombre').replace(/\s+/g, ' ');
  if (nombre.length < 3 || nombre.length > 80) throw new Error('Escriba su nombre completo.');
  if (!u) throw new Error(ERROR_ACCESO);

  // Los intentos fallidos se resuelven sin tomar el bloqueo general, para que
  // nadie desde fuera pueda frenar los guardados del personal.
  var cache = CacheService.getScriptCache();
  var clave = 'INTENTOS_' + u;
  var intentos = parseInt(cache.get(clave) || '0', 10);
  if (intentos >= MAX_INTENTOS) throw new Error('Demasiados intentos. Espere 15 minutos o pida un relevo al administrador.');
  var puesto = buscarPuesto_(u);
  var pinLimpio = String(pin === null || pin === undefined ? '' : pin).trim().toUpperCase().slice(0, 40);
  if (!puesto || !puesto.activo || !pinCorrecto_(pinLimpio, puesto.hash)) {
    cache.put(clave, String(intentos + 1), SEGUNDOS_BLOQUEO);
    if (intentos + 1 === MAX_INTENTOS && puesto) {
      conBloqueo_(function () { registrarBitacora_({ accion: 'ACCESO_BLOQUEADO', puesto: u, detalle: { intentos: MAX_INTENTOS } }); });
    }
    throw new Error(ERROR_ACCESO);
  }
  if (vencido_(puesto)) throw new Error('El PIN venció. Pida al administrador que amplíe la fecha del puesto.');

  return conBloqueo_(function () {
    // Pudo haber un relevo mientras se comprobaba el PIN.
    var vigente = buscarPuesto_(u);
    if (!vigente || !vigente.activo || vigente.hash !== puesto.hash) throw new Error(ERROR_ACCESO);
    cache.remove(clave);
    var secreto = aleatorio_();
    PropertiesService.getScriptProperties().setProperty('SES_' + u, JSON.stringify({
      hash: sha256_(secreto), persona: nombre, inicio: Date.now()
    }));
    if (vigente.persona !== nombre) escribirEnFila_(HOJA_PUESTOS, vigente.fila, { PERSONA_ACTUAL: nombre });
    registrarBitacora_({ accion: 'ENTRADA', puesto: u, persona: nombre });
    return { token: u + '.' + secreto, usuario: u, persona: nombre, areas: vigente.areas };
  });
}

// --- Validación de sesión ---

function sesionInvalida_() {
  return new Error('SESION_INVALIDA: Su sesión terminó. Vuelva a entrar con su puesto y PIN.');
}

/** Valida el token y relee el puesto: un relevo surte efecto de inmediato. */
function exigirSesion_(token) {
  var partes = typeof token === 'string' ? token.split('.') : [];
  var u = partes.length === 2 ? normalizarUsuario_(partes[0]) : '';
  if (!u || !partes[1]) throw sesionInvalida_();
  var guardada = PropertiesService.getScriptProperties().getProperty('SES_' + u);
  if (!guardada) throw sesionInvalida_();
  var sesion = JSON.parse(guardada);
  if (!iguales_(sha256_(partes[1]), sesion.hash) || Date.now() - sesion.inicio > DURACION_SESION_MS) throw sesionInvalida_();
  var puesto = buscarPuesto_(u);
  if (!puesto || !puesto.activo || vencido_(puesto)) throw sesionInvalida_();
  return { usuario: u, persona: sesion.persona, areas: puesto.areas, hash: sesion.hash };
}

/**
 * Se llama dentro del bloqueo, justo antes de escribir: si hubo un relevo
 * mientras la petición esperaba turno, ya no se guarda con la persona anterior.
 */
function confirmarSesion_(sesion) {
  var guardada = PropertiesService.getScriptProperties().getProperty('SES_' + sesion.usuario);
  if (!guardada || JSON.parse(guardada).hash !== sesion.hash) throw sesionInvalida_();
}

function cerrarSesion_(usuario) {
  PropertiesService.getScriptProperties().deleteProperty('SES_' + usuario);
}

function salir_(sesion) {
  conBloqueo_(function () {
    confirmarSesion_(sesion);
    cerrarSesion_(sesion.usuario);
    registrarBitacora_({ accion: 'SALIDA', puesto: sesion.usuario, persona: sesion.persona });
  });
  return true;
}

// --- Administración de puestos (solo desde ejecutarAdmin) ---

function validarVence_(vence) {
  var v = String(vence || '');
  var fecha = new Date(v + 'T00:00:00Z');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v) || isNaN(fecha.getTime()) || fecha.toISOString().slice(0, 10) !== v || v < hoy_()) {
    throw new Error('Indique una fecha de cierre válida, de hoy en adelante.');
  }
  return v;
}

/** Devuelve las áreas tal como están escritas en el inventario. */
function validarAreas_(areas) {
  var existentes = {};
  leerBienes_().forEach(function (b) {
    var clave = normalizar_(areaDe_(b));
    if (!existentes[clave]) existentes[clave] = areaDe_(b);
  });
  var elegidas = {};
  (Array.isArray(areas) ? areas : []).forEach(function (a) {
    var clave = normalizar_(a);
    if (!Object.prototype.hasOwnProperty.call(existentes, clave)) throw new Error('El área «' + a + '» no existe en el inventario.');
    if (existentes[clave].indexOf('|') !== -1) throw new Error('El área «' + a + '» contiene el símbolo «|». Quítelo en la hoja.');
    elegidas[clave] = existentes[clave];
  });
  var lista = Object.keys(elegidas).map(function (k) { return elegidas[k]; });
  if (!lista.length) throw new Error('Elija al menos un área.');
  return lista;
}

function crearPuesto_(actor, usuario, areas, vence) {
  var u = normalizarUsuario_(usuario);
  if (!u) throw new Error('El usuario debe tener de 3 a 20 letras, números o guiones, por ejemplo LEV-01.');
  return conBloqueo_(function () {
    if (buscarPuesto_(u)) throw new Error('Ya existe el puesto ' + u + '.');
    var lista = validarAreas_(areas);
    var fecha = validarVence_(vence);
    var pin = generarPin_();
    agregarFilas_(HOJA_PUESTOS, [{
      USUARIO: u, AREAS: lista.join(SEPARADOR_AREAS), ACTIVO: 'SI', PIN_HASH: hashPin_(pin),
      PIN_VENCE: fecha, PERSONA_ACTUAL: '', ULTIMO_RELEVO: new Date()
    }]);
    registrarBitacora_({ accion: 'PUESTO_CREADO', usuario: actor, puesto: u, detalle: { areas: lista, vence: fecha } });
    return { usuario: u, pin: pin };
  });
}

/** Cierra la sesión, anula el PIN anterior y entrega uno nuevo. Reactiva el puesto. */
function relevarPuesto_(actor, usuario) {
  return conBloqueo_(function () {
    var puesto = puestoObligatorio_(usuario);
    if (vencido_(puesto)) throw new Error('La fecha de cierre ya pasó. Amplíela antes de hacer el relevo.');
    var pin = generarPin_();
    cerrarSesion_(puesto.usuario);
    escribirEnFila_(HOJA_PUESTOS, puesto.fila, {
      PIN_HASH: hashPin_(pin), PERSONA_ACTUAL: '', ULTIMO_RELEVO: new Date(), ACTIVO: 'SI'
    });
    CacheService.getScriptCache().remove('INTENTOS_' + puesto.usuario);
    registrarBitacora_({ accion: 'RELEVO', usuario: actor, puesto: puesto.usuario, detalle: { sale: puesto.persona } });
    return { usuario: puesto.usuario, pin: pin };
  });
}

function actualizarPuesto_(actor, usuario, areas, vence) {
  return conBloqueo_(function () {
    var puesto = puestoObligatorio_(usuario);
    var lista = validarAreas_(areas);
    var fecha = validarVence_(vence);
    escribirEnFila_(HOJA_PUESTOS, puesto.fila, { AREAS: lista.join(SEPARADOR_AREAS), PIN_VENCE: fecha });
    registrarBitacora_({ accion: 'PUESTO_EDITADO', usuario: actor, puesto: puesto.usuario, detalle: { areas: lista, vence: fecha } });
    return true;
  });
}

function desactivarPuesto_(actor, usuario) {
  return conBloqueo_(function () {
    var puesto = puestoObligatorio_(usuario);
    cerrarSesion_(puesto.usuario);
    escribirEnFila_(HOJA_PUESTOS, puesto.fila, { ACTIVO: 'NO', PERSONA_ACTUAL: '' });
    registrarBitacora_({ accion: 'PUESTO_DESACTIVADO', usuario: actor, puesto: puesto.usuario });
    return true;
  });
}

function listarPuestos_() {
  var bienes = leerBienes_();
  return leerPuestos_().map(function (p) {
    return {
      usuario: p.usuario, areas: p.areas, activo: p.activo, vence: p.vence, vencido: vencido_(p),
      persona: p.persona, ultimoRelevo: p.ultimoRelevo, avance: avanceDe_(bienesDeAreas_(bienes, p.areas))
    };
  });
}
