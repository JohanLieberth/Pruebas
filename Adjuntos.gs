/**
 * SISTEMA DE ACUERDOS DE DIRECCIÓN - ADJUNTOS EN DRIVE (Adjuntos.gs)
 *
 * Los archivos se guardan en el Drive de la cuenta propietaria, en
 * "Planner Acuerdos/<ID_Plan>", con el servicio avanzado Drive v3 y el
 * permiso restringido drive.file (la app sólo ve los archivos que crea).
 * Nunca se comparten: se descargan a través de la app, que valida el acceso
 * a la tarea. El ID del archivo en Drive no se envía al cliente.
 */
const ADJUNTO_MAX_BYTES = 10 * 1024 * 1024;
const ADJUNTO_NOMBRE_MAX = 200;
const CARPETA_RAIZ_ADJUNTOS = 'Planner Acuerdos';
const MIME_CARPETA = 'application/vnd.google-apps.folder';
const MSG_ADJUNTO_SIN_ACCESO = 'Adjunto no encontrado o sin acceso.';

function limpiarNombreArchivo_(nombre) {
  const ultimo = String(nombre === undefined || nombre === null ? '' : nombre).split(/[\\/]/).pop();
  const limpio = ultimo.replace(/[\u0000-\u001f\u007f]/g, '').trim().substring(0, ADJUNTO_NOMBRE_MAX);
  if (!limpio || limpio === '.' || limpio === '..') throw new Error('El nombre del archivo no es válido.');
  return limpio;
}

function limpiarTipoMime_(tipo) {
  const t = String(tipo || '').trim().toLowerCase();
  return /^[a-z0-9.+-]+\/[a-z0-9.+-]+$/.test(t) ? t : 'application/octet-stream';
}

function crearCarpetaDrive_(nombre, idPadre) {
  const recurso = { name: nombre, mimeType: MIME_CARPETA };
  if (idPadre) recurso.parents = [idPadre];
  return Drive.Files.create(recurso).id;
}

/** Carpeta del plan (y la raíz), creadas la primera vez y recordadas en propiedades. */
function carpetaDePlan_(idPlan) {
  const props = PropertiesService.getScriptProperties();
  let raiz = props.getProperty('ADJ_CARPETA_RAIZ');
  if (!raiz) {
    raiz = crearCarpetaDrive_(CARPETA_RAIZ_ADJUNTOS, null);
    props.setProperty('ADJ_CARPETA_RAIZ', raiz);
  }
  const clave = 'ADJ_CARPETA_' + (idPlan || 'SIN_PLAN');
  let carpeta = props.getProperty(clave);
  if (!carpeta) {
    carpeta = crearCarpetaDrive_(idPlan || 'SIN_PLAN', raiz);
    props.setProperty(clave, carpeta);
  }
  return carpeta;
}

function adjuntosDe_(idAcuerdo) {
  return tabla_(HOJAS.ADJUNTOS).filtrarPor('ID_Acuerdo', String(idAcuerdo || '').trim()).map(function (a) {
    return { ID_Adjunto: a.ID_Adjunto, Nombre: String(a.Nombre), Tamaño: Number(a.Tamaño) || 0, Subido_Por: String(a.Subido_Por || ''), Fecha: String(a.Fecha || '') };
  });
}

/** Adjunto + tarea visible; si no, el mismo mensaje (no se confirma que exista). */
function adjuntoAutorizado_(idAdjunto, sesion) {
  const adj = tabla_(HOJAS.ADJUNTOS).buscarPor('ID_Adjunto', idAdjunto);
  if (!adj) throw new Error(MSG_ADJUNTO_SIN_ACCESO);
  try {
    obtenerAcuerdoAutorizado_(sesion, adj.ID_Acuerdo);
  } catch (e) {
    throw new Error(MSG_ADJUNTO_SIN_ACCESO);
  }
  return adj;
}

function subirAdjunto_(idAcuerdo, archivo) {
  const sesion = validarSesion_();
  exigirEdicionTarea_(sesion);
  if (!archivo || typeof archivo !== 'object' || typeof archivo.base64 !== 'string') {
    throw new Error('El archivo no es válido.');
  }
  const nombre = limpiarNombreArchivo_(archivo.nombre);
  const tipo = limpiarTipoMime_(archivo.tipoMime);
  if (!archivo.base64.trim()) throw new Error('El archivo está vacío.');
  // Se rechaza por longitud ANTES de decodificar (decodificar decenas de MB
  // en Apps Script consume mucha memoria).
  if (archivo.base64.length > Math.ceil(ADJUNTO_MAX_BYTES / 3) * 4 + 4) {
    throw new Error('El archivo excede el máximo de 10 MB.');
  }
  let bytes;
  try {
    bytes = Utilities.base64Decode(archivo.base64);
  } catch (e) {
    throw new Error('El archivo no es válido.');
  }
  if (!bytes.length) throw new Error('El archivo está vacío.');
  if (bytes.length > ADJUNTO_MAX_BYTES) throw new Error('El archivo excede el máximo de 10 MB.');

  const tarea = obtenerAcuerdoAutorizado_(sesion, idAcuerdo);
  // La subida a Drive va fuera del bloqueo (puede tardar); sólo el registro lo usa.
  const idCarpeta = conBloqueo_(function () { return carpetaDePlan_(String(tarea.ID_Plan || '').trim()); }, 10000);
  const blob = Utilities.newBlob(bytes, tipo, nombre);
  const creado = Drive.Files.create({ name: nombre, mimeType: tipo, parents: [idCarpeta] }, blob, { fields: 'id' });

  return conBloqueo_(function () {
    const idAdjunto = generarIDUnico_(HOJAS.ADJUNTOS, 'ADJ');
    tabla_(HOJAS.ADJUNTOS).agregar({
      'ID_Adjunto': idAdjunto, 'ID_Acuerdo': String(tarea.ID_Acuerdo).trim(), 'Nombre': nombre,
      'ID_Archivo_Drive': creado.id, 'Tamaño': bytes.length, 'Subido_Por': normalizarCorreo_(sesion.email),
      'Fecha': formatDate_(new Date())
    });
    return { success: true, idAdjunto: idAdjunto };
  }, 10000);
}

function descargarAdjunto_(idAdjunto) {
  const sesion = validarSesion_();
  const adj = adjuntoAutorizado_(idAdjunto, sesion);
  const respuesta = UrlFetchApp.fetch('https://www.googleapis.com/drive/v3/files/' + encodeURIComponent(adj.ID_Archivo_Drive) + '?alt=media', {
    headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() },
    muteHttpExceptions: true
  });
  if (respuesta.getResponseCode() !== 200) throw new Error('No se pudo descargar el archivo.');
  const blob = respuesta.getBlob();
  return { nombre: String(adj.Nombre), tipoMime: limpiarTipoMime_(blob.getContentType()), base64: Utilities.base64Encode(blob.getBytes()) };
}

function eliminarAdjunto_(idAdjunto) {
  const sesion = validarSesion_();
  return conBloqueo_(function () {
    const adj = adjuntoAutorizado_(idAdjunto, sesion);
    if (sesion.rol !== ROLES.ADMINISTRADOR && normalizarCorreo_(adj.Subido_Por) !== normalizarCorreo_(sesion.email)) {
      throw new Error('Sólo quien subió el archivo o un Administrador puede eliminarlo.');
    }
    try {
      Drive.Files.update({ trashed: true }, adj.ID_Archivo_Drive);   // a la papelera, no borrado definitivo
    } catch (e) {
      console.warn('No se pudo enviar a la papelera ' + adj.ID_Archivo_Drive + ': ' + e.message);
    }
    tabla_(HOJAS.ADJUNTOS).eliminarFilas([adj._fila]);
    return { success: true };
  }, 10000);
}
