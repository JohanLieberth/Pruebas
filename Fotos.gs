/** Fotografías de evidencia: siempre privadas; la app las entrega a quien puede verlas. */

var MAX_FOTOS = 3;
var MAX_BYTES_FOTO = 5 * 1024 * 1024;
var EXTENSIONES_FOTO = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
var LOTE_PRIVATIZAR = 150;

function decodificarFoto_(dataUrl) {
  var texto = String(dataUrl || '');
  var coma = texto.indexOf(',');
  var cabecera = /^data:(image\/(?:jpeg|png|webp));base64$/.exec(texto.slice(0, coma));
  if (coma === -1 || !cabecera) throw new Error('Formato de foto no permitido. Use JPG, PNG o WEBP.');
  if ((texto.length - coma) * 0.75 > MAX_BYTES_FOTO) throw new Error('La foto supera 5 MB.');
  return { tipo: cabecera[1], bytes: Utilities.base64Decode(texto.slice(coma + 1)) };
}

function carpetaFotos_() {
  var props = PropertiesService.getScriptProperties();
  var id = props.getProperty('CARPETA_FOTOS_ID');
  if (id) return DriveApp.getFolderById(id);
  var carpeta = DriveApp.createFolder('Inventario SMR - Fotos (privada)');
  props.setProperty('CARPETA_FOTOS_ID', carpeta.getId());
  return carpeta;
}

function guardarArchivoFoto_(foto, referencia) {
  var marca = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyyMMdd_HHmm');
  var nombre = String(referencia).replace(/[^\w.-]/g, '_') + '_' + marca + '.' + EXTENSIONES_FOTO[foto.tipo];
  return carpetaFotos_().createFile(Utilities.newBlob(foto.bytes, foto.tipo, nombre));
}

function subirFoto_(sesion, noInv, dataUrl, opId) {
  var foto = decodificarFoto_(dataUrl);
  return conBloqueo_(function () {
    confirmarSesion_(sesion);
    return unaVez_(sesion, opId, function () {
      var bien = buscarBien_(noInv);
      exigirArea_(sesion, bien);
      var fotos = fotosDe_(bien);
      if (fotos.length >= MAX_FOTOS) throw new Error('Este bien ya tiene ' + MAX_FOTOS + ' fotos.');
      var archivo = guardarArchivoFoto_(foto, bien.noInv);
      try {
        escribirCampos_(bien.fila, { FOTO_ID: fotos.concat(archivo.getId()).join(',') });
      } catch (e) {
        archivo.setTrashed(true);
        throw e;
      }
      registrarBitacora_({ accion: 'FOTO_ADJUNTA', noInv: bien.noInv, puesto: sesion.usuario, persona: sesion.persona, detalle: { fotoId: archivo.getId() } });
      return { fotoId: archivo.getId() };
    });
  });
}

function exigirFotoDe_(bien, fotoId) {
  if (typeof fotoId !== 'string' || fotosDe_(bien).indexOf(fotoId) === -1) throw new Error('La foto no pertenece a este bien.');
}

function leerFoto_(fotoId) {
  var blob = DriveApp.getFileById(fotoId).getBlob();
  var tipo = blob.getContentType();
  if (!EXTENSIONES_FOTO[tipo] && tipo !== 'image/gif') throw new Error('El archivo no es una foto.');
  return 'data:' + tipo + ';base64,' + Utilities.base64Encode(blob.getBytes());
}

function verFoto_(sesion, noInv, fotoId) {
  var bien = buscarBien_(noInv);
  exigirArea_(sesion, bien);
  exigirFotoDe_(bien, fotoId);
  return leerFoto_(fotoId);
}

// --- Solo administración ---

function borrarFoto_(actor, noInv, fotoId) {
  return conBloqueo_(function () {
    var bien = buscarBien_(noInv);
    exigirFotoDe_(bien, fotoId);
    // Si ya no existe o es de otra cuenta, se quita la referencia de todos modos.
    var enPapelera = true;
    try { DriveApp.getFileById(fotoId).setTrashed(true); } catch (e) { enPapelera = false; }
    escribirCampos_(bien.fila, { FOTO_ID: fotosDe_(bien).filter(function (id) { return id !== fotoId; }).join(',') });
    registrarBitacora_({ accion: 'FOTO_ELIMINADA', usuario: actor, noInv: bien.noInv, detalle: { fotoId: fotoId, enPapelera: enPapelera } });
    return { enPapelera: enPapelera };
  });
}

/** Quita el acceso por enlace a las fotos anteriores, por lotes para no exceder el tiempo de ejecución. */
function privatizarFotos_(actor, desde) {
  var ids = [];
  leerBienes_().forEach(function (b) { ids = ids.concat(fotosDe_(b)); });
  var inicio = Math.max(0, parseInt(desde, 10) || 0);
  var lote = ids.slice(inicio, inicio + LOTE_PRIVATIZAR);
  var errores = 0;
  lote.forEach(function (id) {
    try {
      DriveApp.getFileById(id).setSharing(DriveApp.Access.PRIVATE, DriveApp.Permission.VIEW);
    } catch (e) {
      errores++;
    }
  });
  var siguiente = inicio + lote.length;
  conBloqueo_(function () {
    registrarBitacora_({ accion: 'FOTOS_PRIVATIZADAS', usuario: actor, detalle: { revisadas: lote.length, errores: errores } });
  });
  return { revisadas: lote.length, errores: errores, siguiente: siguiente < ids.length ? siguiente : null };
}
