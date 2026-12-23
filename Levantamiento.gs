/** Acciones del personal de campo. Reciben la sesión ya validada. */

function fotosDe_(bien) {
  return bien.fotoId.split(',').map(function (id) { return id.trim(); }).filter(String);
}

/** Lo que ve el campo: sin importe ni quién levantó. */
function paraCampo_(bien) {
  return {
    noInv: bien.noInv, descripcion: bien.descripcion, serie: bien.serie, marca: bien.marca, modelo: bien.modelo,
    ubicacion: bien.ubicacion, resguardado: bien.resguardado, ubicacionReal: bien.ubicacionReal,
    resguardanteReal: bien.resguardanteReal, estadoReal: bien.estadoReal, fotos: fotosDe_(bien)
  };
}

function enSuArea_(sesion, bien) {
  return bienesDeAreas_([bien], sesion.areas).length === 1;
}

function exigirArea_(sesion, bien) {
  if (!enSuArea_(sesion, bien)) {
    throw new Error('El bien ' + bien.noInv + ' pertenece a otra área. Repórtelo como hallazgo.');
  }
}

function distintos_(valores) {
  var vistos = {};
  valores.forEach(function (v) { if (v) vistos[v] = true; });
  return Object.keys(vistos).sort();
}

function misBienes_(sesion) {
  var bienes = bienesDeAreas_(leerBienes_(), sesion.areas);
  return {
    usuario: sesion.usuario,
    persona: sesion.persona,
    areas: sesion.areas,
    avance: avanceDe_(bienes),
    bienes: bienes.map(paraCampo_),
    ubicaciones: distintos_(bienes.map(function (b) { return b.ubicacionReal || b.ubicacion; })),
    resguardantes: distintos_(bienes.map(function (b) { return b.resguardanteReal || b.resguardado; }))
  };
}

function consultarBien_(sesion, noInv) {
  var bien = buscarBien_(noInv);
  if (enSuArea_(sesion, bien)) return { enMiArea: true, bien: paraCampo_(bien) };
  return {
    enMiArea: false,
    bien: { noInv: bien.noInv, descripcion: bien.descripcion, serie: bien.serie, marca: bien.marca, modelo: bien.modelo }
  };
}

function validarLevantamiento_(datos) {
  var d = datos || {};
  if (ESTADOS_REALES.indexOf(d.estadoReal) === -1) throw new Error('Estado no válido. Elija uno de la lista.');
  var limpio = {
    ubicacionReal: textoLimpio_(d.ubicacionReal, 'Ubicación'),
    resguardanteReal: textoLimpio_(d.resguardanteReal, 'Resguardante'),
    estadoReal: d.estadoReal
  };
  if (limpio.estadoReal !== 'No localizado') {
    if (!limpio.ubicacionReal) throw new Error('Escriba la ubicación real.');
    if (!limpio.resguardanteReal) throw new Error('Escriba el resguardante real.');
  }
  return limpio;
}

function guardarLevantamiento_(sesion, noInv, datos) {
  var nuevo = validarLevantamiento_(datos);
  return conBloqueo_(function () {
    confirmarSesion_(sesion);
    var bienes = leerBienes_();
    var bien = buscarEn_(bienes, noInv);
    exigirArea_(sesion, bien);
    var anterior = { ubicacionReal: bien.ubicacionReal, resguardanteReal: bien.resguardanteReal, estadoReal: bien.estadoReal };
    escribirCampos_(bien.fila, {
      UBICACION_REAL: nuevo.ubicacionReal, RESGUARDANTE_REAL: nuevo.resguardanteReal, ESTADO_REAL: nuevo.estadoReal,
      ULTIMA_ACTUALIZACION: new Date(), USUARIO_OPERADOR: sesion.usuario + ' / ' + sesion.persona
    });
    registrarBitacora_({
      accion: 'LEVANTAMIENTO', noInv: bien.noInv, puesto: sesion.usuario, persona: sesion.persona,
      detalle: { anterior: anterior, nuevo: nuevo }
    });
    bien.estadoReal = nuevo.estadoReal;
    return { noInv: bien.noInv, avance: avanceDe_(bienesDeAreas_(bienes, sesion.areas)) };
  });
}

function reportarHallazgo_(sesion, datos) {
  var d = datos || {};
  if (['OTRA_AREA', 'SIN_REGISTRO'].indexOf(d.tipo) === -1) throw new Error('Tipo de hallazgo no válido.');
  var h = {
    noInv: textoLimpio_(d.noInv, 'No. INV.'), descripcion: textoLimpio_(d.descripcion, 'Descripción'),
    serie: textoLimpio_(d.serie, 'Serie'), ubicacion: textoLimpio_(d.ubicacion, 'Ubicación')
  };
  if (!h.ubicacion) throw new Error('Escriba dónde encontró el bien.');
  var archivo = null;
  var foto = d.foto ? decodificarFoto_(d.foto) : null;

  return conBloqueo_(function () {
    confirmarSesion_(sesion);
    return unaVez_(sesion, d.opId, function () {
      var bienes = leerBienes_();
      if (d.tipo === 'OTRA_AREA') {
        var bien = buscarEn_(bienes, h.noInv);
        if (enSuArea_(sesion, bien)) throw new Error('Este bien es de su área. Regístrelo en su lista.');
        h.noInv = bien.noInv; h.descripcion = bien.descripcion; h.serie = bien.serie;
      } else {
        if (!h.descripcion) throw new Error('Escriba la descripción del bien.');
        if (h.noInv && coincidencias_(bienes, h.noInv).length) {
          throw new Error('El No. INV. ' + h.noInv + ' ya está registrado. Búsquelo por su número.');
        }
      }
      var id = 'H-' + aleatorio_().slice(0, 8).toUpperCase();
      if (foto) archivo = guardarArchivoFoto_(foto, id);
      agregarFilas_(HOJA_HALLAZGOS, [{
        ID: id, FECHA: new Date(), PUESTO: sesion.usuario, PERSONA: sesion.persona, TIPO: d.tipo, NO_INV: h.noInv,
        DESCRIPCION: h.descripcion, SERIE: h.serie, UBICACION: h.ubicacion, FOTO_ID: archivo ? archivo.getId() : '', ESTATUS: 'PENDIENTE'
      }]);
      registrarBitacora_({ accion: 'HALLAZGO', noInv: h.noInv, puesto: sesion.usuario, persona: sesion.persona, detalle: { id: id, tipo: d.tipo } });
      return { id: id };
    });
  });
}
