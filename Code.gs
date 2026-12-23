/**
 * INVENTARIO FÍSICO SMR - Entrada de la aplicación web.
 *
 * La app web corre con la cuenta del propietario y es accesible sin cuenta de
 * Google, así que TODO lo que no termine en "_" puede llamarlo cualquiera.
 * Aquí solo son públicas doGet y ejecutarAccion (campo); en Admin.gs, onOpen,
 * abrirAdministracion y ejecutarAdmin. Una prueba verifica esta lista.
 */

function doGet(e) {
  var plantilla = HtmlService.createTemplateFromFile('Index');
  plantilla.noinv = String((e && e.parameter && (e.parameter.noinv || e.parameter.noInv)) || '').slice(0, 60);
  return plantilla.evaluate()
    .setTitle('Inventario Físico SMR')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.DEFAULT);
}

function include_(archivo) {
  return HtmlService.createHtmlOutputFromFile(archivo).getContent();
}

/** Acciones de campo. Reciben la sesión validada como primer argumento. */
function accionesCampo_() {
  return {
    salir: salir_,
    misBienes: misBienes_,
    consultarBien: consultarBien_,
    guardarLevantamiento: guardarLevantamiento_,
    reportarHallazgo: reportarHallazgo_,
    subirFoto: subirFoto_,
    verFoto: verFoto_
  };
}

/** Única puerta del personal de campo. */
function ejecutarAccion(nombre, args, token) {
  var lista = Array.isArray(args) ? args : [];
  if (nombre === 'entrar') return entrar_(lista[0], lista[1], lista[2]);
  var accion = tomarAccion_(accionesCampo_(), nombre);
  return accion.apply(null, [exigirSesion_(token)].concat(lista));
}

function tomarAccion_(acciones, nombre) {
  if (typeof nombre !== 'string' || !Object.prototype.hasOwnProperty.call(acciones, nombre)) {
    throw new Error('Acción no permitida.');
  }
  return acciones[nombre];
}
