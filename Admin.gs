/**
 * Administración desde el menú de la hoja. Solo entra quien puede editarla.
 */

var SEGUNDOS_ADMIN = 2 * 60 * 60;
var CAMPOS_PATRIMONIO = ['descripcion', 'serie', 'marca', 'modelo', 'estado', 'importe', 'ubicacion', 'resguardado'];
var CAMPOS_REALES = ['ubicacionReal', 'resguardanteReal', 'estadoReal'];

function onOpen() {
  SpreadsheetApp.getUi().createMenu('Inventario SMR').addItem('Administrar', 'abrirAdministracion').addToUi();
}

/**
 * El orden protege: getUi() falla si se llama desde la app web, y escribir la
 * bitácora falla si la persona no puede editar. Solo después se crea el token,
 * que va dentro del diálogo y nunca se devuelve.
 */
function abrirAdministracion() {
  var ui = SpreadsheetApp.getUi();
  var actor = Session.getActiveUser().getEmail() || 'Administrador';
  conBloqueo_(function () {
    asegurarEsquema_();
    registrarBitacora_({ accion: 'ADMIN_ABRE', usuario: actor });
  });
  var token = aleatorio_();
  CacheService.getScriptCache().put('ADM_' + sha256_(token), actor, SEGUNDOS_ADMIN);
  var plantilla = HtmlService.createTemplateFromFile('Panel');
  plantilla.token = token;
  ui.showModalDialog(plantilla.evaluate().setWidth(1200).setHeight(760), 'Administrar inventario');
}

/** Acciones de administración. Reciben el correo de quien actúa como primer argumento. */
function accionesAdmin_() {
  return {
    listarPuestos: listarPuestos_,
    crearPuesto: crearPuesto_,
    actualizarPuesto: actualizarPuesto_,
    relevarPuesto: relevarPuesto_,
    desactivarPuesto: desactivarPuesto_,
    listarBienes: function () { return leerBienes_(); },
    editarBien: editarBien_,
    trasladarBien: trasladarBien_,
    altaBien: altaBien_,
    importar: importar_,
    listarHallazgos: listarHallazgos_,
    resolverHallazgo: resolverHallazgo_,
    verFoto: verFotoAdmin_,
    borrarFoto: borrarFoto_,
    privatizarFotos: privatizarFotos_
  };
}

function ejecutarAdmin(nombre, args, tokenAdmin) {
  var actor = typeof tokenAdmin === 'string' && tokenAdmin
    ? CacheService.getScriptCache().get('ADM_' + sha256_(tokenAdmin)) : null;
  if (!actor) throw new Error('ADMIN_INVALIDO: Cierre esta ventana y vuelva a abrirla desde el menú Inventario SMR.');
  return tomarAccion_(accionesAdmin_(), nombre).apply(null, [actor].concat(Array.isArray(args) ? args : []));
}

// --- Bienes ---

function leerImporte_(valor) {
  if (valor === '' || valor === null || valor === undefined) return 0;
  var texto = String(valor).replace(/[$,\s]/g, '');
  if (!/^\d+(\.\d+)?$/.test(texto)) throw new Error('El importe «' + String(valor).slice(0, 30) + '» no es válido.');
  return Number(texto);
}

/** Limpia un objeto {campo: valor}. Solo acepta los campos permitidos. */
function limpiarCampos_(datos, permitidos) {
  var limpio = {};
  Object.keys(datos || {}).forEach(function (campo) {
    if (permitidos.indexOf(campo) === -1) throw new Error('El campo «' + campo + '» no se puede modificar.');
    limpio[campo] = campo === 'importe' ? leerImporte_(datos[campo]) : textoLimpio_(datos[campo], CAMPOS_BIEN[campo]);
  });
  if (limpio.estadoReal) {
    var i = ESTADOS_REALES.map(normalizar_).indexOf(normalizar_(limpio.estadoReal));
    if (i === -1) throw new Error('Estado no válido: ' + limpio.estadoReal);
    limpio.estadoReal = ESTADOS_REALES[i];
  }
  return limpio;
}

function aEncabezados_(datos) {
  var salida = {};
  Object.keys(datos).forEach(function (campo) { salida[CAMPOS_BIEN[campo]] = datos[campo]; });
  return salida;
}

function editarBien_(actor, noInv, datos) {
  var nuevo = limpiarCampos_(datos, CAMPOS_PATRIMONIO.concat(CAMPOS_REALES));
  return conBloqueo_(function () {
    var bien = buscarBien_(noInv);
    var anterior = {};
    var cambios = {};
    Object.keys(nuevo).forEach(function (c) {
      var igual = c === 'importe' ? Number(bien[c]) === nuevo[c] : bien[c] === nuevo[c];
      if (!igual) { anterior[c] = bien[c]; cambios[c] = nuevo[c]; }
    });
    if (!Object.keys(cambios).length) return true;
    // Quien levantó el bien se conserva si solo cambian datos patrimoniales.
    if (CAMPOS_REALES.some(function (c) { return c in cambios; })) {
      cambios.ultimaActualizacion = new Date();
      cambios.usuarioOperador = 'ADMIN / ' + actor;
    }
    escribirCampos_(bien.fila, aEncabezados_(cambios));
    registrarBitacora_({ accion: 'EDICION', usuario: actor, noInv: bien.noInv, detalle: { anterior: anterior, nuevo: cambios } });
    return true;
  });
}

function trasladarBien_(actor, noInv, datos) {
  var d = datos || {};
  var motivo = textoLimpio_(d.motivo, 'Motivo');
  var nuevo = limpiarCampos_({ ubicacionReal: d.ubicacionReal, resguardanteReal: d.resguardanteReal }, CAMPOS_REALES);
  if (!nuevo.ubicacionReal || !nuevo.resguardanteReal || !motivo) throw new Error('Escriba la nueva ubicación, el resguardante y el motivo.');
  return conBloqueo_(function () {
    var bien = buscarBien_(noInv);
    escribirCampos_(bien.fila, {
      UBICACION_REAL: nuevo.ubicacionReal, RESGUARDANTE_REAL: nuevo.resguardanteReal,
      ULTIMA_ACTUALIZACION: new Date(), USUARIO_OPERADOR: 'ADMIN / ' + actor
    });
    registrarBitacora_({
      accion: 'TRASLADO', usuario: actor, noInv: bien.noInv,
      detalle: { anterior: { ubicacionReal: bien.ubicacionReal, resguardanteReal: bien.resguardanteReal }, nuevo: nuevo, motivo: motivo }
    });
    return true;
  });
}

function mayorConsecutivo_(bienes) {
  return bienes.reduce(function (m, b) { return Math.max(m, parseInt(b.no, 10) || 0); }, 0);
}

function altaBien_(actor, datos) {
  var d = datos || {};
  var noInv = textoLimpio_(d.noInv, 'No. INV.');
  if (!noInv) throw new Error('Escriba el número de inventario.');
  var resto = {};
  Object.keys(d).forEach(function (c) { if (c !== 'noInv') resto[c] = d[c]; });
  var nuevo = limpiarCampos_(resto, CAMPOS_PATRIMONIO.concat(CAMPOS_REALES));
  if (!nuevo.descripcion) throw new Error('Escriba la descripción.');
  return conBloqueo_(function () {
    var bienes = leerBienes_();
    var previos = coincidencias_(bienes, noInv);
    if (previos.length) throw new Error('El No. INV. ' + previos[0].noInv + ' ya existe.');
    nuevo.no = mayorConsecutivo_(bienes) + 1;
    nuevo.noInv = noInv;
    nuevo.ultimaActualizacion = new Date();
    nuevo.usuarioOperador = 'ADMIN / ' + actor;
    agregarFilas_(HOJA_BIENES, [aEncabezados_(nuevo)]);
    registrarBitacora_({ accion: 'ALTA', usuario: actor, noInv: noInv, detalle: { descripcion: nuevo.descripcion } });
    return { noInv: noInv };
  });
}

/** Convierte una fila de Excel. Omite celdas vacías: nunca borran lo existente. */
function filaImportada_(fila) {
  var datos = {};
  CAMPOS_PATRIMONIO.concat(CAMPOS_REALES).forEach(function (campo) {
    var valor = fila[CAMPOS_BIEN[campo]];
    if (valor !== undefined && valor !== null && String(valor).trim() !== '') datos[campo] = valor;
  });
  return limpiarCampos_(datos, CAMPOS_PATRIMONIO.concat(CAMPOS_REALES));
}

/** Escribe solo las celdas que cambiaron, agrupando filas consecutivas de cada columna. */
function escribirCambios_(tabla, cambios) {
  var porColumna = {};
  Object.keys(cambios).forEach(function (fila) {
    Object.keys(cambios[fila]).forEach(function (h) {
      (porColumna[h] = porColumna[h] || []).push([Number(fila), textoSeguro_(cambios[fila][h])]);
    });
  });
  Object.keys(porColumna).forEach(function (h) {
    var celdas = porColumna[h].sort(function (a, b) { return a[0] - b[0]; });
    var col = columna_(tabla, h) + 1;
    var inicio = 0;
    for (var i = 1; i <= celdas.length; i++) {
      if (i < celdas.length && celdas[i][0] === celdas[i - 1][0] + 1) continue;
      var grupo = celdas.slice(inicio, i);
      tabla.hoja.getRange(grupo[0][0], col, grupo.length, 1).setValues(grupo.map(function (c) { return [c[1]]; }));
      inicio = i;
    }
  });
}

var MAX_DETALLES = 50;

/**
 * Carga de Excel. En bienes existentes corrige solo datos patrimoniales; los de
 * levantamiento se llenan únicamente si están vacíos, para no revertir el
 * trabajo de campo con un archivo exportado antes.
 */
function importar_(actor, filas, modo) {
  if (modo !== 'omitir' && modo !== 'actualizar') throw new Error('Elija una opción para los duplicados.');
  if (!Array.isArray(filas)) throw new Error('El archivo no tiene filas.');
  return conBloqueo_(function () {
    asegurarEsquema_();
    var tabla = leerTabla_(HOJA_BIENES);
    var bienes = bienesDeTabla_(tabla);
    var exactos = {};
    var porCeros = {};
    var indexar = function (b) {
      var a = 'n:' + normalizar_(b.noInv); var c = 'n:' + sinCeros_(b.noInv);
      (exactos[a] = exactos[a] || []).push(b);
      (porCeros[c] = porCeros[c] || []).push(b);
    };
    bienes.forEach(indexar);
    var r = { nuevos: 0, actualizados: 0, omitidos: 0, errores: 0, detalles: [] };
    var cambios = {};
    var movimientos = [];
    var nuevos = [];
    var consecutivo = mayorConsecutivo_(bienes);

    filas.forEach(function (fila, i) {
      var noInv = '';
      try {
        noInv = textoLimpio_(fila && fila['No. INV.'], 'No. INV.');
        if (!noInv) throw new Error('Falta el número de inventario.');
        var datos = filaImportada_(fila);
        var previos = exactos['n:' + normalizar_(noInv)] || porCeros['n:' + sinCeros_(noInv)];

        if (!previos) {
          datos.no = ++consecutivo;
          datos.noInv = noInv;
          datos.ultimaActualizacion = new Date();
          if (datos.estadoReal) datos.usuarioOperador = 'ADMIN / ' + actor;
          nuevos.push(aEncabezados_(datos));
          indexar({ noInv: noInv, nuevo: true });
          r.nuevos++;
          return;
        }
        if (previos[0].nuevo) {
          if (normalizar_(previos[0].noInv) !== normalizar_(noInv)) {
            throw new Error('Solo se distingue de ' + previos[0].noInv + ' por los ceros a la izquierda.');
          }
          r.omitidos++;
          return;
        }
        if (modo === 'omitir') { r.omitidos++; return; }
        if (previos.length > 1) throw new Error('El número está repetido en la hoja.');

        var bien = previos[0];
        var anterior = {};
        var nuevo = {};
        Object.keys(datos).forEach(function (c) {
          var esReal = CAMPOS_REALES.indexOf(c) !== -1;
          if (esReal && (bien.estadoReal || bien[c])) return;
          var igual = c === 'importe' ? Number(bien[c]) === datos[c] : bien[c] === String(datos[c]);
          if (!igual) { anterior[c] = bien[c]; nuevo[c] = datos[c]; }
        });
        if (!Object.keys(nuevo).length) { r.omitidos++; return; }
        if (nuevo.estadoReal) {
          nuevo.ultimaActualizacion = new Date();
          nuevo.usuarioOperador = 'ADMIN / ' + actor;
        }
        cambios[bien.fila] = Object.assign(cambios[bien.fila] || {}, aEncabezados_(nuevo));
        movimientos.push({ accion: 'CARGA_CAMBIO', usuario: actor, noInv: bien.noInv, detalle: { anterior: anterior, nuevo: nuevo } });
        r.actualizados++;
      } catch (e) {
        r.errores++;
        if (r.detalles.length < MAX_DETALLES) {
          r.detalles.push({ fila: Number(fila && fila.FILA) || i + 2, noInv: noInv, motivo: e.message });
        }
      }
    });

    // La bitácora va primero: si la ejecución se corta, quedan los valores anteriores.
    registrarMovimientos_(movimientos.concat({
      accion: 'CARGA_EXCEL', usuario: actor,
      detalle: { modo: modo, nuevos: r.nuevos, actualizados: r.actualizados, omitidos: r.omitidos, errores: r.errores }
    }));
    escribirCambios_(tabla, cambios);
    agregarFilas_(HOJA_BIENES, nuevos);
    return r;
  });
}

// --- Hallazgos ---

function listarHallazgos_() {
  var tabla = leerTabla_(HOJA_HALLAZGOS);
  var c = {};
  ENCABEZADOS[HOJA_HALLAZGOS].forEach(function (h) { c[h] = columna_(tabla, h); });
  return tabla.filas.map(function (f, i) {
    return {
      fila: i + 2, id: textoDeCelda_(f[c.ID]), fecha: textoDeCelda_(f[c.FECHA]), puesto: textoDeCelda_(f[c.PUESTO]),
      persona: textoDeCelda_(f[c.PERSONA]), tipo: textoDeCelda_(f[c.TIPO]), noInv: textoDeCelda_(f[c.NO_INV]),
      descripcion: textoDeCelda_(f[c.DESCRIPCION]), serie: textoDeCelda_(f[c.SERIE]), ubicacion: textoDeCelda_(f[c.UBICACION]),
      fotoId: textoDeCelda_(f[c.FOTO_ID]), estatus: textoDeCelda_(f[c.ESTATUS])
    };
  }).filter(function (h) { return h.id; }).reverse();
}

function resolverHallazgo_(actor, id, estatus) {
  if (['PENDIENTE', 'ATENDIDO', 'DESCARTADO'].indexOf(estatus) === -1) throw new Error('Estatus no válido.');
  return conBloqueo_(function () {
    var h = listarHallazgos_().filter(function (x) { return x.id === id; })[0];
    if (!h) throw new Error('No se encontró el hallazgo.');
    escribirEnFila_(HOJA_HALLAZGOS, h.fila, { ESTATUS: estatus });
    registrarBitacora_({ accion: 'HALLAZGO_' + estatus, usuario: actor, noInv: h.noInv, detalle: { id: id } });
    return true;
  });
}

/** referencia: No. INV. del bien o ID del hallazgo al que pertenece la foto. */
function verFotoAdmin_(actor, referencia, fotoId) {
  var h = listarHallazgos_().filter(function (x) { return x.id === referencia; })[0];
  if (h) {
    if (!fotoId || h.fotoId !== fotoId) throw new Error('La foto no pertenece a este hallazgo.');
  } else {
    exigirFotoDe_(buscarBien_(referencia), fotoId);
  }
  return leerFoto_(fotoId);
}
