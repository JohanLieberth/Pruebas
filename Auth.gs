/**
 * Control Machete - Authentication and Session Management
 *
 * Seguridad:
 *  - Contraseñas con SHA-256 iterado (PBKDF-like) + salt. Los hashes antiguos (SHA-256 simple)
 *    se siguen aceptando y se actualizan al nuevo formato en el siguiente inicio de sesión.
 *  - Bloqueo temporal tras varios intentos fallidos.
 *  - Sesiones en CacheService con versión por usuario: al desactivar un usuario, cambiar su rol,
 *    subdirección o contraseña, sus sesiones abiertas dejan de ser válidas.
 *  - Las funciones internas terminan en "_" para que NO puedan invocarse desde el navegador
 *    con google.script.run.
 */

var HASH_ITERACIONES_ = 1500;
var MAX_INTENTOS_LOGIN_ = 5;
var BLOQUEO_LOGIN_SEG_ = 900;      // 15 minutos
var SESION_TTL_SEG_ = 21600;       // 6 horas (máximo de CacheService)
var PASSWORD_MIN_LEN_ = 8;

function bytesAHex_(bytes) {
  var txt = '';
  for (var i = 0; i < bytes.length; i++) {
    var b = bytes[i];
    if (b < 0) b += 256;
    var s = b.toString(16);
    if (s.length === 1) s = '0' + s;
    txt += s;
  }
  return txt;
}

/** Hash heredado (SHA-256 simple). Solo se usa para validar cuentas antiguas. */
function hashLegacy_(password, salt) {
  return bytesAHex_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(password) + salt, Utilities.Charset.UTF_8));
}

/** Hash iterado. Formato almacenado: v2$<iteraciones>$<hex>. */
function hashPassword_(password, salt, iteraciones) {
  iteraciones = iteraciones || HASH_ITERACIONES_;
  var digest = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, salt + ':' + String(password), Utilities.Charset.UTF_8);
  for (var i = 1; i < iteraciones; i++) {
    digest = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, bytesAHex_(digest) + salt);
  }
  return 'v2$' + iteraciones + '$' + bytesAHex_(digest);
}

function compararSeguro_(a, b) {
  a = String(a || '');
  b = String(b || '');
  if (a.length !== b.length) return false;
  var diff = 0;
  for (var i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** Devuelve true si la contraseña coincide con el hash almacenado (v2 o heredado). */
function verificarPassword_(password, salt, almacenado) {
  almacenado = String(almacenado || '');
  if (almacenado.indexOf('v2$') === 0) {
    var partes = almacenado.split('$');
    var iter = parseInt(partes[1], 10) || HASH_ITERACIONES_;
    return compararSeguro_(hashPassword_(password, salt, iter), almacenado);
  }
  return compararSeguro_(hashLegacy_(password, salt), almacenado);
}

function validarPasswordNueva_(password) {
  password = String(password || '');
  if (password.length < PASSWORD_MIN_LEN_) {
    throw new Error('La contraseña debe tener al menos ' + PASSWORD_MIN_LEN_ + ' caracteres.');
  }
  if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
    throw new Error('La contraseña debe combinar letras y números.');
  }
  if (/^admin/i.test(password)) {
    throw new Error('La contraseña es demasiado predecible.');
  }
}

function esActivo_(valor) {
  return valor === true || String(valor).toUpperCase() === 'TRUE';
}

/* ---------- Versión de sesión por usuario ---------- */

function obtenerVersionSesion_(usuarioID) {
  return PropertiesService.getScriptProperties().getProperty('SESSION_VER_' + usuarioID) || '1';
}

/** Invalida todas las sesiones abiertas de un usuario. */
function invalidarSesionesUsuario_(usuarioID) {
  var sp = PropertiesService.getScriptProperties();
  var actual = parseInt(sp.getProperty('SESSION_VER_' + usuarioID) || '1', 10);
  sp.setProperty('SESSION_VER_' + usuarioID, String(actual + 1));
}

/* ---------- API pública (llamada desde el navegador) ---------- */

function login(email, password) {
  try {
    if (!email || !password || typeof email !== 'string' || typeof password !== 'string') {
      return { success: false, message: 'Correo y contraseña son requeridos.' };
    }
    if (email.length > 254 || password.length > 256) {
      return { success: false, message: 'Usuario o contraseña incorrectos.' };
    }

    var emailNorm = email.toLowerCase().trim();
    var cache = CacheService.getScriptCache();
    var claveIntentos = 'LOGIN_FAIL_' + Utilities.base64EncodeWebSafe(emailNorm);
    var intentos = parseInt(cache.get(claveIntentos) || '0', 10);
    if (intentos >= MAX_INTENTOS_LOGIN_) {
      return { success: false, message: 'Demasiados intentos fallidos. Espere 15 minutos e intente de nuevo.' };
    }

    var users = getSheetObjects_('Usuarios');
    var targetUser = null;
    for (var i = 0; i < users.length; i++) {
      if (String(users[i].Email).toLowerCase().trim() === emailNorm) {
        targetUser = users[i];
        break;
      }
    }

    var valido = targetUser && esActivo_(targetUser.Activo) &&
                 verificarPassword_(password, targetUser.Salt, targetUser.PasswordHash);

    if (!valido) {
      cache.put(claveIntentos, String(intentos + 1), BLOQUEO_LOGIN_SEG_);
      logAccion_(emailNorm, 'Login fallido', 'Intento ' + (intentos + 1));
      // Mensaje genérico: no revela si la cuenta existe o está desactivada.
      return { success: false, message: 'Usuario o contraseña incorrectos.' };
    }

    cache.remove(claveIntentos);

    // Migrar hash heredado al formato iterado.
    if (String(targetUser.PasswordHash).indexOf('v2$') !== 0) {
      var nuevaSalt = Utilities.getUuid();
      var sheet = getSheetSafe_('Usuarios');
      sheet.getRange(targetUser._rowIndex, 4).setValue(hashPassword_(password, nuevaSalt));
      sheet.getRange(targetUser._rowIndex, 5).setValue(nuevaSalt);
    }

    var token = Utilities.getUuid() + Utilities.getUuid().replace(/-/g, '');
    var sessionData = {
      usuarioID: targetUser.UsuarioID,
      email: targetUser.Email,
      nombre: targetUser.Nombre,
      rol: targetUser.Rol,
      subdireccionID: targetUser.SubdireccionID,
      ver: obtenerVersionSesion_(targetUser.UsuarioID),
      createdAt: new Date().getTime()
    };
    cache.put('SESSION_' + token, JSON.stringify(sessionData), SESION_TTL_SEG_);

    logAccion_(targetUser.Email, 'Login', 'Inicio de sesión exitoso');

    return {
      success: true,
      token: token,
      usuario: {
        usuarioID: targetUser.UsuarioID,
        email: targetUser.Email,
        nombre: targetUser.Nombre,
        rol: targetUser.Rol,
        subdireccionID: targetUser.SubdireccionID
      }
    };
  } catch (e) {
    console.error('Error en login: ' + e.message);
    return { success: false, message: 'Error interno de autenticación. Intente más tarde.' };
  }
}

function logout(token) {
  if (!token || typeof token !== 'string') return { success: true };
  var cache = CacheService.getScriptCache();
  var sessionStr = cache.get('SESSION_' + token);
  if (sessionStr) {
    try {
      logAccion_(JSON.parse(sessionStr).email, 'Logout', 'Cierre de sesión');
    } catch (e) {}
    cache.remove('SESSION_' + token);
  }
  return { success: true, message: 'Sesión cerrada exitosamente.' };
}

/* ---------- Validación de sesión (interna) ---------- */

function validateSessionToken_(token) {
  if (!token || typeof token !== 'string' || token.length > 200) return null;
  var sessionStr = CacheService.getScriptCache().get('SESSION_' + token);
  if (!sessionStr) return null;
  try {
    var session = JSON.parse(sessionStr);
    if (String(session.ver) !== String(obtenerVersionSesion_(session.usuarioID))) {
      CacheService.getScriptCache().remove('SESSION_' + token);
      return null;
    }
    return session;
  } catch (e) {
    return null;
  }
}

function requireAuth_(token, requiredRole) {
  var session = validateSessionToken_(token);
  if (!session) {
    throw new Error('Sesión no válida o expirada. Por favor vuelva a iniciar sesión.');
  }
  if (requiredRole) {
    var roles = Array.isArray(requiredRole) ? requiredRole : [requiredRole];
    if (roles.indexOf(session.rol) === -1) {
      throw new Error('Acceso denegado: No tiene permisos suficientes.');
    }
  }
  return session;
}
