/**
 * SISTEMA DE ACUERDOS DE DIRECCIÓN - CAPA DE ACCESO A DATOS (Repositorio.gs)
 *
 * tabla_(nombreHoja) da acceso a una hoja como lista de objetos con caché
 * por ejecución: la hoja se lee una sola vez por petición y cada escritura
 * hecha por aquí invalida la caché. Cada objeto trae `_fila` (número de fila
 * en la hoja). Las escrituras se sanean contra inyección de fórmulas.
 *
 * Esta capa aísla el acceso a Sheets para poder cambiar de almacenamiento
 * en el futuro sin reescribir la lógica de negocio.
 */

let CACHE_TABLAS = {};

function invalidarTabla_(nombreHoja) {
  // Se vacía también la entrada: los objetos de API ya entregados vuelven a leer.
  if (CACHE_TABLAS[nombreHoja]) {
    CACHE_TABLAS[nombreHoja].filas = null;
    CACHE_TABLAS[nombreHoja].indices = {};
  }
  delete CACHE_TABLAS[nombreHoja];
}

function invalidarTodasLasTablas_() {
  Object.keys(CACHE_TABLAS).forEach(invalidarTabla_);
  CACHE_TABLAS = {};
}

function tabla_(nombreHoja) {
  if (CACHE_TABLAS[nombreHoja]) return CACHE_TABLAS[nombreHoja].api;

  const hoja = obtenerHoja_(getSpreadsheet_(), nombreHoja);
  const entrada = { sheet: hoja.sheet, headers: hoja.headers, filas: null, indices: {} };

  const leer = function () {
    if (entrada.filas) return entrada.filas;
    const sheet = entrada.sheet;
    const lastRow = sheet.getLastRow();
    const nCols = entrada.headers.length;
    if (lastRow <= 1 || nCols === 0) {
      entrada.filas = [];
      return entrada.filas;
    }
    const datos = sheet.getRange(2, 1, lastRow - 1, nCols).getValues();
    entrada.filas = datos.map(function (fila, i) {
      const obj = { _fila: i + 2 };
      entrada.headers.forEach(function (h, j) {
        let v = fila[j];
        if (v instanceof Date) v = formatDate_(v);
        obj[h] = (v === undefined || v === null) ? '' : v;
      });
      return obj;
    });
    return entrada.filas;
  };

  const api = {
    headers: entrada.headers,
    filas: function () { return leer(); },
    buscarPor: function (campo, valor) {
      const objetivo = String(valor === undefined || valor === null ? '' : valor).trim();
      const coincidencias = api.indice(campo)[objetivo];
      return coincidencias && coincidencias.length ? coincidencias[0] : null;
    },
    filtrarPor: function (campo, valor) {
      const objetivo = String(valor === undefined || valor === null ? '' : valor).trim();
      return (api.indice(campo)[objetivo] || []).slice();
    },
    /** Índice {valor → filas} por campo, construido una vez por ejecución. */
    indice: function (campo) {
      const filas = leer();
      if (entrada.indices[campo] && entrada.indices[campo].filas === filas) return entrada.indices[campo].mapa;
      const mapa = {};
      filas.forEach(function (f) {
        const clave = String(f[campo]).trim();
        (mapa[clave] = mapa[clave] || []).push(f);
      });
      entrada.indices[campo] = { filas: filas, mapa: mapa };
      return mapa;
    },
    agregar: function (obj) {
      entrada.sheet.appendRow(construirFila_(entrada.headers, obj || {}));
      entrada.filas = null;
      return obj;
    },
    actualizar: function (numFila, cambios) {
      Object.keys(cambios || {}).forEach(function (campo) {
        const i = entrada.headers.indexOf(campo);
        if (i === -1) throw new Error('Columna inexistente en ' + nombreHoja + ': ' + campo);
        entrada.sheet.getRange(numFila, i + 1).setValue(sanearCelda_(cambios[campo]));
      });
      entrada.filas = null;
    },
    eliminarFilas: function (numsFila) {
      (numsFila || []).slice().sort(function (a, b) { return b - a; }).forEach(function (n) {
        entrada.sheet.deleteRow(n);
      });
      entrada.filas = null;
    }
  };

  entrada.api = api;
  CACHE_TABLAS[nombreHoja] = entrada;
  return api;
}
