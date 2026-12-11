/**
 * SISTEMA DE ACUERDOS DE DIRECCIÓN - BACKEND (Code.gs)
 * Google Apps Script V8 Runtime
 */

// ==========================================
// CONSTANTES Y CONFIGURACIÓN
// ==========================================
const SPREADSHEET_ID_PROPERTY = 'ACUERDOS_SPREADSHEET_ID';

// Configuración de autenticación y sesiones.
const SESSION_PREFIX = 'AUTH_SESSION_';
const SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12 horas
const SESSION_CLEANUP_CACHE_KEY = 'AUTH_SESSION_CLEANUP';
const PASSWORD_HASH_PREFIX = 'sha256';
const PASSWORD_HASH_ITERATIONS = 10000;
const PASSWORD_GENERATED_LENGTH = 16;
const LOGIN_MAX_INTENTOS = 5;
const LOGIN_BLOQUEO_SEGUNDOS = 300;
const USER_STATE_CACHE_TTL = 60;

// Administrador principal. No hay correos ni contraseñas fijas en el código:
// el correo se toma de la propiedad del script ADMIN_INICIAL_CORREO o, si no
// existe, de la cuenta propietaria que ejecuta el script. La contraseña se
// genera aleatoriamente en cada arranque y sólo se muestra en el registro de
// ejecución del editor.
const ADMIN_CORREO_PROPERTY = 'ADMIN_INICIAL_CORREO';
const ADMIN_NOMBRE_PROPERTY = 'ADMIN_INICIAL_NOMBRE';
const ADMIN_INICIAL_SUBDIRECCION = 'Dirección de Administración';

// Recordatorios automáticos
const RECORDATORIO_DIAS_ANTICIPACION = 3;
const RECORDATORIO_MAX_POR_EJECUCION = 50;
const RECORDATORIO_MANUAL_ESPERA_SEG = 600; // 10 minutos entre recordatorios manuales del mismo acuerdo
const COMENTARIO_MAX_LONGITUD = 5000;

// Estatus base y reglas de transición
const ESTATUS = {
  PENDIENTE: 'Pendiente',
  EN_PROCESO: 'En Proceso',
  CUMPLIDO: 'Cumplido',
  CANCELADO: 'Cancelado'
};
const ESTATUS_CERRADOS = [ESTATUS.CUMPLIDO, ESTATUS.CANCELADO];
const TRANSICIONES_ESTATUS = {
  'Pendiente': ['En Proceso', 'Cumplido', 'Cancelado'],
  'En Proceso': ['Pendiente', 'Cumplido', 'Cancelado'],
  'Cumplido': ['En Proceso'],   // Reapertura: sólo Administrador
  'Cancelado': ['Pendiente']    // Reactivación: sólo Administrador
};
const TIPOS_ACUERDO = ['Acuerdo', 'Compromiso', 'Tarea', 'Informativo'];
const TIPOS_CATALOGO = ['Dependencia', 'Subdirección', 'Jefatura', 'Etapa', 'Prioridad', 'Estatus'];
const TIPOS_COMENTARIO = {
  COMENTARIO: 'Comentario',
  ESTATUS: 'Evento_Estatus',
  RECORDATORIO: 'Evento_Recordatorio',
  PRORROGA: 'Evento_Prorroga',
  ASIGNACION: 'Evento_Asignacion',
  MOVIMIENTO: 'Evento_Movimiento'
};
const ARCHIVOS_HTML_PERMITIDOS = ['Styles', 'Dashboard', 'Proyectos', 'Minutas', 'Acuerdos', 'DetalleAcuerdo', 'Usuarios', 'Catalogos', 'Login', 'JavaScript',
  'MisTareas', 'Planes', 'Tablero', 'JavaScriptPlanner'];

const HOJAS = {
  HOJA1: 'Hoja 1',
  PROYECTOS: 'Proyectos',
  MINUTAS: 'Minutas',
  ASISTENCIA: 'Asistencia',
  ORDEN_DEL_DIA: 'OrdenDelDia',
  ACUERDOS: 'Acuerdos',
  CATALOGOS: 'Catálogos',
  LOG_NOTIFICACIONES: 'Log_Notificaciones',
  COMENTARIOS_SEGUIMIENTO: 'Comentarios_Seguimiento',
  USUARIOS: 'Usuarios',
  // Planner
  PLANES: 'Planes',
  COLUMNAS: 'Columnas',
  MIEMBROS_PLAN: 'Miembros_Plan',
  ASIGNACIONES: 'Asignaciones',
  CHECKLIST: 'Checklist',
  ETIQUETAS: 'Etiquetas',
  ETIQUETAS_TAREA: 'Etiquetas_Tarea',
  ADJUNTOS: 'Adjuntos'
};

const ENCABEZADOS = {
  [HOJAS.HOJA1]: [],
  [HOJAS.PROYECTOS]: ['ID_Proyecto', 'Nombre_Proyecto', 'Descripción', 'Estatus', 'Fecha_Creación', 'Creado_Por', 'Etapa'],
  [HOJAS.MINUTAS]: ['Folio', 'ID_Proyecto', 'Etapa', 'Nombre_Reunión', 'Fecha', 'Lugar', 'Objetivos', 'Creado_Por', 'Fecha_Creación'],
  [HOJAS.ASISTENCIA]: ['ID_Asistencia', 'Folio_Minuta', 'Nombre', 'Dependencia_Area', 'Cargo', 'Correo Electrónico', 'Asistencia'],
  [HOJAS.ORDEN_DEL_DIA]: ['ID_Punto', 'Folio_Minuta', 'Número_Punto', 'Descripción_Punto'],
  [HOJAS.ACUERDOS]: ['ID_Acuerdo', 'Folio_Minuta', 'Tipo', 'Descripción_Acuerdo', 'Prioridad', 'Solicitantes', 'Responsables', 'Fecha_Límite', 'Subdirección_Asignada', 'Estatus', 'Origen', 'Creado_Por', 'Fecha_Creación', 'Fecha_Modificación', 'ID_Proyecto', 'Jefaturas_Asignadas', 'Fecha_Inicio', 'Avance', 'Fecha_Límite_Original', 'Fecha_Cierre', 'Cerrado_Por', 'Último_Recordatorio', 'ID_Plan', 'ID_Columna', 'Orden_Columna', 'Título'],
  [HOJAS.CATALOGOS]: ['Tipo', 'Valor', 'Padre'],
  [HOJAS.LOG_NOTIFICACIONES]: ['ID_Log', 'ID_Acuerdo', 'Correo_Destino', 'Asunto', 'Fecha_Envío', 'Estatus_Envío'],
  [HOJAS.COMENTARIOS_SEGUIMIENTO]: ['ID_Comentario', 'ID_Acuerdo', 'Usuario', 'Fecha_Hora', 'Comentario', 'Tipo'],
  [HOJAS.USUARIOS]: ['Correo', 'Nombre', 'Rol', 'Subdirección', 'Activo', 'Jefatura_Departamento', 'Contrasena_Hash', 'Contrasena_Actualizada'],
  [HOJAS.PLANES]: ['ID_Plan', 'Nombre', 'Descripción', 'Color', 'Origen', 'ID_Proyecto', 'Estatus', 'Creado_Por', 'Fecha_Creación'],
  [HOJAS.COLUMNAS]: ['ID_Columna', 'ID_Plan', 'Nombre', 'Orden'],
  [HOJAS.MIEMBROS_PLAN]: ['ID_Plan', 'Tipo', 'Valor', 'Rol_Plan'],
  [HOJAS.ASIGNACIONES]: ['ID_Acuerdo', 'Correo', 'Fecha_Asignación', 'Asignado_Por'],
  [HOJAS.CHECKLIST]: ['ID_Item', 'ID_Acuerdo', 'Texto', 'Completado', 'Orden', 'Completado_Por', 'Fecha_Completado'],
  [HOJAS.ETIQUETAS]: ['ID_Etiqueta', 'ID_Plan', 'Nombre', 'Color'],
  [HOJAS.ETIQUETAS_TAREA]: ['ID_Acuerdo', 'ID_Etiqueta'],
  [HOJAS.ADJUNTOS]: ['ID_Adjunto', 'ID_Acuerdo', 'Nombre', 'ID_Archivo_Drive', 'Tamaño', 'Subido_Por', 'Fecha']
};

// --- Planner ---
const PALETA_COLORES = ['#2b4c7e', '#198754', '#0d6efd', '#6f42c1', '#d63384', '#fd7e14', '#ffc107', '#20c997'];
const COLUMNA_MINUTA = 'Acuerdos de minuta';
const COLUMNA_INDIVIDUAL = 'Acuerdos individuales';
const COLUMNA_LIBRE = 'Tareas pendientes';
const PLAN_SIN_PROYECTO = 'Acuerdos sin proyecto';
const ORIGEN_SISTEMA = 'Sistema'; // plan del sistema para acuerdos sin proyecto
const ROLES_PLAN = { PROPIETARIO: 'Propietario', MIEMBRO: 'Miembro', LECTOR: 'Lector' };
const ORDEN_PASO = 1000;
const TITULO_MAX = 120;
const NOMBRE_MAX = 100;

const ROLES = {
  ADMINISTRADOR: 'Administrador',
  OPERADOR: 'Operador',
  JEFATURA: 'Jefatura',
  LECTOR: 'Lector'
};

const ASISTENTES_PREDETERMINADOS = [
  { nombre: 'Lic. Mariana Gaber Fernández Montilla', cargo: 'Directora de Administración', correo: 'mariana.gaber@merida.gob.mx' },
  { nombre: 'C.P. Edith Verónica Aguilar Rivero', cargo: 'Jefa Despacho Administración', correo: 'edith.aguilar@merida.gob.mx' },
  { nombre: 'MTRO. Edgar Miguel Poot Delfino', cargo: 'Subdirector de Administración y Proveeduría', correo: 'edgar.poot@merida.gob.mx' },
  { nombre: 'M.A.D. Eric Gerardo Millet Corona', cargo: 'Subdirector de Servicios Internos', correo: 'eric.millet@merida.gob.mx' },
  { nombre: 'M.D.O. Wendy Leticia Rejón Barrancos', cargo: 'Subdirectora de Recursos Humanos', correo: 'wendy.rejon@merida.gob.mx' },
  { nombre: 'Mtra. Ana Carolina Hidalgo Ortiz', cargo: 'Subdirectora de Mejora Regulatoria', correo: 'ana.hidalgo@merida.gob.mx' },
  { nombre: 'Licda. María Cecilia Ruiz del Hoyo Cervera, Mtra.', cargo: 'Encargada de la Subdirección de Patrimonio Municipal', correo: 'maria.ruizdelhoyo@merida.gob.mx' },
  { nombre: 'Lic. Joaquín Gustavo Chan Espinosa', cargo: 'Subdirector de Ventanillas Únicas', correo: 'joaquin.chane@merida.gob.mx' }
];

const ORGANIGRAMA_COMPLETO = [
  // Subdirecciones y Jefatura directa de Dirección
  ['Subdirección', 'Jefa Despacho Administración', 'Dirección de Administración'],
  ['Subdirección', 'Subdirección de Administración y de Proveeduría', 'Dirección de Administración'],
  ['Subdirección', 'Subdirección de Servicios Internos', 'Dirección de Administración'],
  ['Subdirección', 'Subdirección de Recursos Humanos', 'Dirección de Administración'],
  ['Subdirección', 'Subdirección de Mejora Regulatoria', 'Dirección de Administración'],
  ['Subdirección', 'Subdirección de Patrimonio Municipal', 'Dirección de Administración'],
  ['Subdirección', 'Subdirección de Ventanilla Única', 'Dirección de Administración'],

  // Jefaturas dependientes de Subdirección de Administración y de Proveeduría
  ['Jefatura', 'Jefa de Almacén', 'Subdirección de Administración y de Proveeduría'],
  ['Jefatura', 'Jefe de Concursos Electrónicos', 'Subdirección de Administración y de Proveeduría'],
  ['Jefatura', 'Jefa Administrativa', 'Subdirección de Administración y de Proveeduría'],
  ['Jefatura', 'Jefa de Licitaciones', 'Subdirección de Administración y de Proveeduría'],
  ['Jefatura', 'Jefa de Contratación de Servicios', 'Subdirección de Administración y de Proveeduría'],
  ['Jefatura', 'Jefe de Seguimiento a Servicios', 'Subdirección de Administración y de Proveeduría'],
  ['Jefatura', 'Jefe de Atención y Control Interno', 'Subdirección de Administración y de Proveeduría'],

  // Jefaturas dependientes de Subdirección de Servicios Internos
  ['Jefatura', 'Jefa del Despacho del Subdirector', 'Subdirección de Servicios Internos'],
  ['Jefatura', 'Jefe de Conservación', 'Subdirección de Servicios Internos'],
  ['Jefatura', 'Jefa de Administración Interna', 'Subdirección de Servicios Internos'],
  ['Jefatura', 'Jefa Jurídico', 'Subdirección de Servicios Internos'],
  ['Jefatura', 'Jefa de Central de Mantenimiento Vehicular', 'Subdirección de Servicios Internos'],

  // Jefaturas dependientes de Subdirección de Recursos Humanos
  ['Jefatura', 'Jefa de Despacho de la Subdirección', 'Subdirección de Recursos Humanos'],
  ['Jefatura', 'Jefa de Desarrollo Humano y Capacitación', 'Subdirección de Recursos Humanos'],
  ['Jefatura', 'Jefa de Selección e Ingreso', 'Subdirección de Recursos Humanos'],
  ['Jefatura', 'Jefa de Prestaciones', 'Subdirección de Recursos Humanos'],
  ['Jefatura', 'Jefe de Servicios Médicos Administrativos', 'Subdirección de Recursos Humanos'],
  ['Jefatura', 'Jefe de Central de Nóminas', 'Subdirección de Recursos Humanos'],
  ['Jefatura', 'Jefa de Relaciones Laborales', 'Subdirección de Recursos Humanos'],
  ['Jefatura', 'Encargado del departamento de Jubilados y Pensionados', 'Subdirección de Recursos Humanos'],

  // Jefaturas dependientes de Subdirección de Mejora Regulatoria
  ['Jefatura', 'Jefe de Despacho de la Subdirección', 'Subdirección de Mejora Regulatoria'],
  ['Jefatura', 'Jefa de Calidad y Mejora Continua', 'Subdirección de Mejora Regulatoria'],
  ['Jefatura', 'Jefe de Proyectos de Innovación', 'Subdirección de Mejora Regulatoria'],
  ['Jefatura', 'Jefa de Mejora Regulatoria', 'Subdirección de Mejora Regulatoria'],

  // Jefaturas dependientes de Subdirección de Patrimonio Municipal
  ['Jefatura', 'Jefe de Control y Regularización de Inmuebles', 'Subdirección de Patrimonio Municipal'],
  ['Jefatura', 'Encargado del Departamento Control de Inventarios y Requisición Tipo mantenimiento', 'Subdirección de Patrimonio Municipal'],
  ['Jefatura', 'Departamento de Seguimiento a Contratos', 'Subdirección de Patrimonio Municipal'],

  // Jefaturas dependientes de Subdirección de Ventanilla Única
  ['Jefatura', 'Jefa de Control Interno', 'Subdirección de Ventanilla Única']
];

// ==========================================
// INICIALIZACIÓN Y CONFIGURACIÓN (setup)
// ==========================================
/**
 * Inicializa la base de datos. Sólo puede ejecutarse desde el editor de Apps
 * Script por la cuenta propietaria (no desde la Web App).
 */
function setup() {
  exigirEjecucionDesdeEditor_();
  const ss = getSpreadsheet_();

  // 1. Crear hojas si no existen y colocar encabezados
  asegurarEsquema_(ss);

  // 2. Cargar catálogos iniciales
  poblarCatalogosOrganigrama_(ss);
  return setupUsuariosIniciales_(ss);
}

/** Crea las hojas que falten y agrega las columnas que falten (sin borrar datos). */
function asegurarEsquema_(ss) {
  // Las fechas "yyyy-MM-dd HH:mm:ss" se escriben como texto y Sheets las
  // interpreta en SU zona horaria; si difiere de la del script, la versión
  // de los acuerdos leída de vuelta no coincide y aparecen conflictos falsos.
  const zonaScript = Session.getScriptTimeZone();
  if (zonaScript && ss.getSpreadsheetTimeZone && ss.getSpreadsheetTimeZone() !== zonaScript) {
    ss.setSpreadsheetTimeZone(zonaScript);
  }
  Object.keys(ENCABEZADOS).forEach(nombreHoja => {
    let sheet = ss.getSheetByName(nombreHoja);
    if (!sheet) {
      sheet = ss.insertSheet(nombreHoja);
    }
    const headers = ENCABEZADOS[nombreHoja];
    if (headers.length > 0) {
      const lastCol = sheet.getLastColumn();
      if (lastCol === 0 || sheet.getLastRow() === 0) {
        sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
        sheet.getRange(1, 1, 1, headers.length).setFontWeight('bold').setBackground('#E0E0E0');
        sheet.setFrozenRows(1);
      } else {
        asegurarColumnas_(sheet, headers);
      }
    }
  });
  if (typeof invalidarTodasLasTablas_ === 'function') invalidarTodasLasTablas_();
}

function setupUsuariosIniciales_(ss) {
  // 3. Cargar usuarios iniciales con contraseñas temporales aleatorias
  const usrSheet = ss.getSheetByName(HOJAS.USUARIOS);
  if (usrSheet.getLastRow() <= 1) {
    const admin = obtenerDatosAdministradorInicial_();
    const usuariosIniciales = [
      [admin.correo, admin.nombre, ROLES.ADMINISTRADOR, ADMIN_INICIAL_SUBDIRECCION, 'Sí', ''],
      ['mariana.gaber@merida.gob.mx', 'Mariana Gaber Fernández Montilla', ROLES.ADMINISTRADOR, 'Dirección de Administración', 'Sí', ''],
      ['ana.hidalgo@merida.gob.mx', 'Ana Carolina Hidalgo Ortiz', ROLES.OPERADOR, 'Subdirección de Mejora Regulatoria', 'Sí', '']
    ].filter(function (u, i, arr) {
      // Evita duplicados si el administrador inicial coincide con otro usuario.
      return arr.findIndex(function (x) { return normalizarCorreo_(x[0]) === normalizarCorreo_(u[0]); }) === i;
    });

    const credencialesIniciales = [];
    const filasUsuarios = usuariosIniciales.map(function (usuario) {
      const contrasenaTemporal = generarContrasenaTemporal_();
      credencialesIniciales.push({ correo: usuario[0], contrasena: contrasenaTemporal });
      return usuario.concat([generarHashContrasena_(contrasenaTemporal), ahoraTexto_()]);
    });
    usrSheet.getRange(2, 1, filasUsuarios.length, ENCABEZADOS[HOJAS.USUARIOS].length).setValues(filasUsuarios);

    // Las contraseñas temporales sólo se muestran en el registro de ejecución
    // del editor (visible únicamente para el propietario del script).
    console.log('=== CREDENCIALES TEMPORALES INICIALES ===');
    console.log('Guárdelas y distribúyalas por un canal seguro. No se volverán a mostrar.');
    credencialesIniciales.forEach(function (c) {
      console.log(c.correo + ' | ' + c.contrasena);
    });
  }

  // Limpieza de la configuración de arranque anterior (secreto ya no utilizado).
  PropertiesService.getScriptProperties().deleteProperty('AUTH_BOOTSTRAP_SECRET');

  return 'Setup completado. Revise el registro de ejecución para las credenciales iniciales.';
}

/**
 * Impide que una función pública de mantenimiento se ejecute desde la Web App.
 * Sólo pasa cuando la ejecuta la propia cuenta propietaria (editor, o
 * activadores instalados por ella). Un visitante anónimo o cualquier otra
 * cuenta obtiene un usuario activo vacío o distinto del propietario.
 */
function exigirEjecucionDesdeEditor_() {
  let activo = '';
  let efectivo = '';
  try { activo = normalizarCorreo_(Session.getActiveUser().getEmail()); } catch (e) {}
  try { efectivo = normalizarCorreo_(Session.getEffectiveUser().getEmail()); } catch (e) {}
  if (!activo || !efectivo || activo !== efectivo) {
    throw new Error('Esta función sólo puede ejecutarse desde el editor de Apps Script por la cuenta propietaria.');
  }
}

function obtenerDatosAdministradorInicial_() {
  const props = PropertiesService.getScriptProperties();
  let correo = normalizarCorreo_(props.getProperty(ADMIN_CORREO_PROPERTY));
  if (!correo) {
    try { correo = normalizarCorreo_(Session.getEffectiveUser().getEmail()); } catch (e) {}
  }
  if (!correo) {
    throw new Error('Defina la propiedad del script ' + ADMIN_CORREO_PROPERTY + ' con el correo del Administrador principal.');
  }
  const nombre = String(props.getProperty(ADMIN_NOMBRE_PROPERTY) || 'Administrador principal').trim();
  return { correo: correo, nombre: nombre };
}

function eliminarTriggersRecordatorios_() {
  const triggers = ScriptApp.getProjectTriggers();
  for (let i = 0; i < triggers.length; i++) {
    if (triggers[i].getHandlerFunction() === 'procesarRecordatorios') {
      ScriptApp.deleteTrigger(triggers[i]);
    }
  }
}

function poblarCatalogosOrganigrama_(ss) {
  const catSheet = ss.getSheetByName(HOJAS.CATALOGOS);
  const rows = catSheet.getLastRow() > 1 ? catSheet.getRange(2, 1, catSheet.getLastRow() - 1, catSheet.getLastColumn()).getValues() : [];

  const catalogosExistentes = new Set(rows.map(r => `${String(r[0]).trim()}|${String(r[1]).trim()}`));

  const nuevosRegistros = [];

  const basicos = [
    ['Dependencia', 'Dirección de Administración', ''],
    ['Dependencia', 'Dirección de Tecnologías', ''],
    ['Dependencia', 'Dirección de Gobernación', ''],
    ['Etapa', 'Planeación', ''],
    ['Etapa', 'Ejecución', ''],
    ['Etapa', 'Seguimiento', ''],
    ['Etapa', 'Cierre', ''],
    ['Prioridad', 'Alta', ''],
    ['Prioridad', 'Media', ''],
    ['Prioridad', 'Baja', ''],
    ['Estatus', 'Pendiente', ''],
    ['Estatus', 'En Proceso', ''],
    ['Estatus', 'Cumplido', ''],
    ['Estatus', 'Cancelado']
  ];

  basicos.forEach(b => {
    const key = `${b[0]}|${b[1]}`;
    if (!catalogosExistentes.has(key)) {
      nuevosRegistros.push(b);
      catalogosExistentes.add(key);
    }
  });

  ORGANIGRAMA_COMPLETO.forEach(item => {
    const key = `${item[0]}|${item[1]}`;
    if (!catalogosExistentes.has(key)) {
      nuevosRegistros.push([item[0], item[1], item[2]]);
      catalogosExistentes.add(key);
    }
  });

  if (nuevosRegistros.length > 0) {
    catSheet.getRange(catSheet.getLastRow() + 1, 1, nuevosRegistros.length, 3).setValues(nuevosRegistros);
  }
}

// ==========================================
// MANEJO DE BD Y SHEETS
// ==========================================
function getSpreadsheet_() {
  let ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) {
    const props = PropertiesService.getScriptProperties();
    let id = props.getProperty(SPREADSHEET_ID_PROPERTY);
    if (id) {
      ss = SpreadsheetApp.openById(id);
    } else {
      // Sin acceso amplio a Drive: si no hay ID configurado se crea la base
      // y se guarda su ID en las propiedades del script.
      ss = SpreadsheetApp.create('Sistema_Acuerdos_Direccion_BD');
      props.setProperty(SPREADSHEET_ID_PROPERTY, ss.getId());
    }
  }
  return ss;
}

// --- Utilidades de escritura segura ---

/**
 * Evita la inyección de fórmulas: un texto que inicia con = + - @ (o
 * tabulador/retorno) se guardaría como fórmula. Se antepone un apóstrofo,
 * que Sheets oculta y no devuelve al leer el valor.
 */
function sanearCelda_(valor) {
  if (typeof valor !== 'string') return valor;
  return /^[=+\-@\t\r]/.test(valor) ? "'" + valor : valor;
}

function sanearFila_(fila) {
  return fila.map(sanearCelda_);
}

/** Agrega al final las columnas que falten. Devuelve los encabezados vigentes. */
function asegurarColumnas_(sheet, requeridos) {
  const lastCol = sheet.getLastColumn();
  const actuales = lastCol > 0
    ? sheet.getRange(1, 1, 1, lastCol).getValues()[0].map(function (h) { return String(h).trim(); })
    : [];
  let siguiente = actuales.length + 1;
  (requeridos || []).forEach(function (h) {
    if (actuales.indexOf(h) === -1) {
      sheet.getRange(1, siguiente).setValue(h).setFontWeight('bold').setBackground('#E0E0E0');
      actuales.push(h);
      siguiente++;
    }
  });
  return actuales;
}

/** Obtiene una hoja garantizando las columnas definidas en ENCABEZADOS. */
function obtenerHoja_(ss, nombreHoja) {
  // Quien pide la hoja por aquí suele ir a escribir: la caché de lectura
  // de Repositorio.gs para esa hoja deja de ser confiable.
  if (typeof invalidarTabla_ === 'function') invalidarTabla_(nombreHoja);
  let sheet = ss.getSheetByName(nombreHoja);
  // Una hoja del esquema que aún no existe (p. ej. código nuevo publicado
  // antes de ejecutar setup()/migrarAPlanner()) se crea con sus encabezados.
  if (!sheet && ENCABEZADOS[nombreHoja] && ENCABEZADOS[nombreHoja].length) {
    sheet = ss.insertSheet(nombreHoja);
    const enc = ENCABEZADOS[nombreHoja];
    sheet.getRange(1, 1, 1, enc.length).setValues([enc]).setFontWeight('bold').setBackground('#E0E0E0');
    sheet.setFrozenRows(1);
  }
  if (!sheet) throw new Error('La hoja "' + nombreHoja + '" no existe. Ejecute setup() desde el editor.');
  const headers = asegurarColumnas_(sheet, ENCABEZADOS[nombreHoja] || []);
  return { sheet: sheet, headers: headers };
}

/** Construye una fila ordenada según los encabezados a partir de un objeto {columna: valor}. */
function construirFila_(headers, valores) {
  return headers.map(function (h) {
    const v = Object.prototype.hasOwnProperty.call(valores, h) ? valores[h] : '';
    return sanearCelda_(v === undefined || v === null ? '' : v);
  });
}

// --- Bloqueo reentrante ---
// LockService no es reentrante: si una función con bloqueo llama a otra que
// también lo toma y lo libera, el bloqueo exterior se pierde. conBloqueo_
// sólo toma/libera el bloqueo en la llamada más externa.
let PROFUNDIDAD_BLOQUEO = 0;
function conBloqueo_(fn, esperaMs) {
  if (PROFUNDIDAD_BLOQUEO > 0) {
    PROFUNDIDAD_BLOQUEO++;
    try { return fn(); } finally { PROFUNDIDAD_BLOQUEO--; }
  }
  const lock = LockService.getScriptLock();
  lock.waitLock(esperaMs || 15000);
  PROFUNDIDAD_BLOQUEO = 1;
  try {
    return fn();
  } finally {
    PROFUNDIDAD_BLOQUEO = 0;
    lock.releaseLock();
  }
}

function escaparHtml_(valor) {
  return String(valor === undefined || valor === null ? '' : valor)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function normalizarNombre_(valor) {
  return String(valor || '')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase().replace(/\s+/g, ' ').trim();
}

function esFechaISO_(valor) {
  return /^\d{4}-\d{2}-\d{2}$/.test(String(valor || '').trim());
}

function hoyISO_() {
  return formatDateShort_(new Date());
}

function getSheetData_(nombreHoja) {
  const sheet = getSpreadsheet_().getSheetByName(nombreHoja);
  if (!sheet) return [];
  const lastRow = sheet.getLastRow();
  const lastCol = sheet.getLastColumn();
  if (lastRow <= 1 || lastCol === 0) return [];
  const headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
  const data = sheet.getRange(2, 1, lastRow - 1, lastCol).getValues();

  return data.map(row => {
    const obj = {};
    headers.forEach((h, idx) => {
      let val = row[idx];
      if (val instanceof Date) {
        val = formatDate_(val);
      }
      obj[h] = val !== undefined && val !== null ? val : '';
    });
    return obj;
  });
}

function formatDate_(dateObj) {
  if (!(dateObj instanceof Date) || isNaN(dateObj.getTime())) return dateObj;
  const timeZone = Session.getScriptTimeZone() || 'America/Merida';
  return Utilities.formatDate(dateObj, timeZone, 'yyyy-MM-dd HH:mm:ss');
}

function ahoraTexto_() {
  const timeZone = Session.getScriptTimeZone() || 'America/Merida';
  return Utilities.formatDate(new Date(), timeZone, 'yyyy-MM-dd HH:mm:ss');
}

function formatDateShort_(dateObj) {
  if (!dateObj) return '';
  if (typeof dateObj === 'string') {
    if (dateObj.includes('T')) return dateObj.split('T')[0];
    if (dateObj.includes(' ')) return dateObj.split(' ')[0];
    return dateObj;
  }
  if (dateObj instanceof Date) {
    const timeZone = Session.getScriptTimeZone() || 'America/Merida';
    return Utilities.formatDate(dateObj, timeZone, 'yyyy-MM-dd');
  }
  return String(dateObj);
}

// ==========================================
// GENERACIÓN DE IDS Y UNICIDAD
// ==========================================
function generarRandomStr_(len) {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  let res = '';
  for (let i = 0; i < len; i++) {
    res += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return res;
}

function generarIDUnico_(nombreHoja, prefijo, numColumna = 1) {
  const sheet = ENCABEZADOS[nombreHoja] ? obtenerHoja_(getSpreadsheet_(), nombreHoja).sheet : getSpreadsheet_().getSheetByName(nombreHoja);
  const data = sheet.getLastRow() > 1 ? sheet.getRange(2, numColumna, sheet.getLastRow() - 1, 1).getValues() : [];
  const idsExistentes = new Set(data.map(r => String(r[0])));

  let idCandidate = '';
  let counter = 1;
  do {
    const rand = generarRandomStr_(8);
    const num = String(counter).padStart(3, '0');
    idCandidate = `${prefijo}-${rand}-${num}`;
    counter++;
  } while (idsExistentes.has(idCandidate));

  return idCandidate;
}

function generarFolioMinutaAnual_() {
  const sheet = getSpreadsheet_().getSheetByName(HOJAS.MINUTAS);
  const currentYear = new Date().getFullYear();
  const prefixYear = `MIN-${currentYear}-`;

  let maxSeq = 0;
  if (sheet.getLastRow() > 1) {
    const folios = sheet.getRange(2, 1, sheet.getLastRow() - 1, 1).getValues();
    folios.forEach(r => {
      const folioStr = String(r[0] || '');
      if (folioStr.startsWith(prefixYear)) {
        const parts = folioStr.split('-');
        if (parts.length === 3) {
          const seq = parseInt(parts[2], 10);
          if (!isNaN(seq) && seq > maxSeq) {
            maxSeq = seq;
          }
        }
      }
    });
  }

  const nextSeq = String(maxSeq + 1).padStart(3, '0');
  return `${prefixYear}${nextSeq}`;
}

// ==========================================
// AUTENTICACIÓN Y SESIÓN
// ==========================================
// Contexto de la ejecución actual. google.script.run ejecuta una sola acción
// por petición, por lo que este valor nunca se comparte entre usuarios ni
// entre peticiones concurrentes.
let TOKEN_SESION_ACTUAL = null;
let ACCIONES_CLIENTE_MAP = null;

/**
 * Punto de entrada único para las llamadas del cliente. Inyecta el token de
 * sesión en el contexto de la ejecución y sólo permite acciones explícitas.
 */
function ejecutarAccion(nombreAccion, args, token) {
  const acciones = obtenerAccionesCliente_();
  if (typeof nombreAccion !== 'string' || !Object.prototype.hasOwnProperty.call(acciones, nombreAccion)) {
    throw new Error('Acción no permitida.');
  }
  TOKEN_SESION_ACTUAL = (typeof token === 'string' && token.trim()) ? token.trim() : null;
  reiniciarCachesEjecucion_();
  try {
    return acciones[nombreAccion].apply(null, Array.isArray(args) ? args : []);
  } finally {
    TOKEN_SESION_ACTUAL = null;
  }
}

/**
 * Cada petición de Apps Script arranca con variables globales nuevas; esta
 * función lo garantiza también si el entorno reutiliza el contexto.
 */
function reiniciarCachesEjecucion_() {
  DIRECTORIO_PERSONAS_CACHE = null;
  CATALOGOS_CACHE = null;
  if (typeof invalidarTodasLasTablas_ === 'function') invalidarTodasLasTablas_();
}

function obtenerAccionesCliente_() {
  if (!ACCIONES_CLIENTE_MAP) {
    ACCIONES_CLIENTE_MAP = {
      login: login_,
      logout: logout_,
      obtenerSesion: obtenerSesion_,
      listarProyectos: listarProyectos_,
      crearProyecto: crearProyecto_,
      actualizarProyecto: actualizarProyecto_,
      cambiarEtapaProyecto: cambiarEtapaProyecto_,
      obtenerCatalogos: obtenerCatalogos_,
      obtenerKPIsDashboard: obtenerKPIsDashboard_,
      obtenerKPIsAdminDashboard: obtenerKPIsAdminDashboard_,
      listarAcuerdos: listarAcuerdos_,
      obtenerAcuerdo: obtenerAcuerdo_,
      crearAcuerdo: crearAcuerdo_,
      actualizarAcuerdo: actualizarAcuerdo_,
      agregarComentario: agregarComentario_,
      enviarRecordatorioManualAcuerdo: enviarRecordatorioManualAcuerdo_,
      listarMinutas: listarMinutas_,
      obtenerMinuta: obtenerMinuta_,
      crearMinuta: crearMinuta_,
      actualizarMinuta: actualizarMinuta_,
      enviarMinutaPorCorreo: enviarMinutaPorCorreo_,
      listarUsuarios: listarUsuarios_,
      guardarUsuario: guardarUsuario_,
      eliminarUsuario: eliminarUsuario_,
      restablecerContrasena: restablecerContrasena_,
      generarCredencialesUsuariosExistentes: generarCredencialesUsuariosExistentes_,
      guardarCatalogoItem: guardarCatalogoItem_,
      eliminarCatalogoItem: eliminarCatalogoItem_,
      // Planner
      listarPlanes: listarPlanes_,
      obtenerPlan: obtenerPlan_,
      crearPlan: crearPlan_,
      actualizarPlan: actualizarPlan_,
      archivarPlan: archivarPlan_,
      actualizarMiembrosPlan: actualizarMiembrosPlan_,
      crearColumna: crearColumna_,
      renombrarColumna: renombrarColumna_,
      reordenarColumnas: reordenarColumnas_,
      eliminarColumna: eliminarColumna_,
      moverTarea: moverTarea_,
      crearTareaEnColumna: crearTareaEnColumna_,
      actualizarAsignados: actualizarAsignados_,
      listarPersonasAsignables: listarPersonasAsignables_,
      listarMisTareas: listarMisTareas_,
      buscarGlobal: buscarGlobal_,
      moverTareaAPlan: moverTareaAPlan_,
      listarPlanesDestino: listarPlanesDestino_,
      agregarItemChecklist: agregarItemChecklist_,
      marcarItemChecklist: marcarItemChecklist_,
      eliminarItemChecklist: eliminarItemChecklist_,
      reordenarChecklist: reordenarChecklist_,
      crearEtiqueta: crearEtiqueta_,
      actualizarEtiqueta: actualizarEtiqueta_,
      eliminarEtiqueta: eliminarEtiqueta_,
      asignarEtiquetas: asignarEtiquetas_,
      subirAdjunto: subirAdjunto_,
      descargarAdjunto: descargarAdjunto_,
      eliminarAdjunto: eliminarAdjunto_
    };
  }
  return ACCIONES_CLIENTE_MAP;
}

// --- Utilidades de sesión ---
function generarTokenSesion_() {
  return (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '');
}

function guardarSesion_(token, sesion) {
  PropertiesService.getScriptProperties().setProperty(SESSION_PREFIX + token, JSON.stringify(sesion));
}

function leerSesionPorToken_(token) {
  if (!token) return null;
  const raw = PropertiesService.getScriptProperties().getProperty(SESSION_PREFIX + token);
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch (e) {
    return null;
  }
}

function eliminarSesionPorToken_(token) {
  if (!token) return;
  PropertiesService.getScriptProperties().deleteProperty(SESSION_PREFIX + token);
}

function eliminarSesionesDeUsuario_(email) {
  const emailNorm = normalizarCorreo_(email);
  if (!emailNorm) return;
  const props = PropertiesService.getScriptProperties();
  const todas = props.getProperties();
  Object.keys(todas).forEach(function (clave) {
    if (clave.indexOf(SESSION_PREFIX) !== 0) return;
    try {
      const sesion = JSON.parse(todas[clave]);
      if (sesion && normalizarCorreo_(sesion.email) === emailNorm) {
        props.deleteProperty(clave);
      }
    } catch (e) {
      props.deleteProperty(clave);
    }
  });
}

function limpiarSesionesExpiradas_() {
  const cache = CacheService.getScriptCache();
  if (cache.get(SESSION_CLEANUP_CACHE_KEY)) return;
  cache.put(SESSION_CLEANUP_CACHE_KEY, '1', 3600);

  const props = PropertiesService.getScriptProperties();
  const todas = props.getProperties();
  const ahora = Date.now();
  Object.keys(todas).forEach(function (clave) {
    if (clave.indexOf(SESSION_PREFIX) !== 0) return;
    let eliminar = false;
    try {
      const sesion = JSON.parse(todas[clave]);
      if (!sesion || !sesion.loginTime || (ahora - Number(sesion.loginTime)) > SESSION_TTL_MS) {
        eliminar = true;
      }
    } catch (e) {
      eliminar = true;
    }
    if (eliminar) props.deleteProperty(clave);
  });
}

// --- Utilidades de usuarios ---
function normalizarCorreo_(email) {
  return String(email || '').trim().toLowerCase();
}

function esUsuarioActivo_(usuario) {
  if (!usuario) return false;
  const estado = String(usuario.Activo || '').trim().toUpperCase();
  return estado === 'SÍ' || estado === 'SI';
}

function obtenerEncabezados_(sheet) {
  const lastCol = sheet.getLastColumn();
  if (lastCol === 0) return [];
  return sheet.getRange(1, 1, 1, lastCol).getValues()[0].map(function (h) {
    return String(h).trim();
  });
}

function indiceEncabezados_(headers) {
  const indice = {};
  headers.forEach(function (h, i) {
    if (h) indice[h] = i;
  });
  return indice;
}

function asegurarEncabezadosUsuarios_(sheet) {
  const headers = ENCABEZADOS[HOJAS.USUARIOS];
  const lastCol = sheet.getLastColumn();
  const actuales = lastCol > 0
    ? sheet.getRange(1, 1, 1, lastCol).getValues()[0].map(function (h) { return String(h).trim(); })
    : [];
  let siguienteCol = lastCol + 1;

  headers.forEach(function (header) {
    if (actuales.indexOf(header) === -1) {
      sheet.getRange(1, siguienteCol).setValue(header).setFontWeight('bold').setBackground('#E0E0E0');
      actuales.push(header);
      siguienteCol++;
    }
  });
}

function obtenerHojaUsuarios_() {
  const sheet = getSpreadsheet_().getSheetByName(HOJAS.USUARIOS);
  if (!sheet) {
    throw new Error('La hoja de Usuarios no existe. Ejecute setup() para inicializar el sistema.');
  }
  asegurarEncabezadosUsuarios_(sheet);
  return sheet;
}

function obtenerUsuarioVigente_(email) {
  const emailNorm = normalizarCorreo_(email);
  if (!emailNorm) return null;

  const cache = CacheService.getScriptCache();
  const cacheKey = 'USER_STATE_' + emailNorm;
  const cached = cache.get(cacheKey);
  if (cached) {
    try {
      return JSON.parse(cached);
    } catch (e) {}
  }

  const usuarios = getSheetData_(HOJAS.USUARIOS);
  const usuario = usuarios.find(function (u) {
    return normalizarCorreo_(u.Correo) === emailNorm;
  }) || null;

  if (usuario) {
    // El hash de contraseña nunca se guarda en la caché.
    const copia = Object.assign({}, usuario);
    delete copia.Contrasena_Hash;
    cache.put(cacheKey, JSON.stringify(copia), USER_STATE_CACHE_TTL);
    return copia;
  }
  return usuario;
}

function invalidarCacheUsuario_(email) {
  CacheService.getScriptCache().remove('USER_STATE_' + normalizarCorreo_(email));
}

// --- Utilidades de contraseñas ---
function generarCadenaHex_(longitud) {
  let salida = '';
  while (salida.length < longitud) {
    salida += Utilities.getUuid().replace(/-/g, '');
  }
  return salida.substring(0, longitud);
}

function bytesAHex_(bytes) {
  let hex = '';
  for (let i = 0; i < bytes.length; i++) {
    const b = (bytes[i] + 256) % 256;
    hex += ('0' + b.toString(16)).slice(-2);
  }
  return hex;
}

function derivarHashContrasena_(contrasena, salt, iteraciones) {
  let bytes = Utilities.newBlob(salt + ':' + contrasena).getBytes();
  for (let i = 0; i < iteraciones; i++) {
    bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, bytes);
  }
  return bytesAHex_(bytes);
}

function generarHashContrasena_(contrasena) {
  const salt = generarCadenaHex_(32);
  const hash = derivarHashContrasena_(contrasena, salt, PASSWORD_HASH_ITERATIONS);
  return PASSWORD_HASH_PREFIX + '$' + PASSWORD_HASH_ITERATIONS + '$' + salt + '$' + hash;
}

function verificarContrasena_(contrasena, hashAlmacenado) {
  if (!contrasena || !hashAlmacenado) return false;
  const partes = String(hashAlmacenado).split('$');
  if (partes.length !== 4 || partes[0] !== PASSWORD_HASH_PREFIX) return false;
  const iteraciones = parseInt(partes[1], 10);
  if (!iteraciones || iteraciones < 1000 || iteraciones > 100000) return false;
  const calculado = derivarHashContrasena_(contrasena, partes[2], iteraciones);
  return compararTiempoConstante_(calculado, partes[3]);
}

function compararTiempoConstante_(a, b) {
  const sa = String(a || '');
  const sb = String(b || '');
  if (sa.length !== sb.length) return false;
  let diferencia = 0;
  for (let i = 0; i < sa.length; i++) {
    diferencia |= sa.charCodeAt(i) ^ sb.charCodeAt(i);
  }
  return diferencia === 0;
}

function aleatorioEntero_(max) {
  if (max <= 0) return 0;
  const hex = Utilities.getUuid().replace(/-/g, '').substring(0, 8);
  return parseInt(hex, 16) % max;
}

function elegirAleatorio_(cadena) {
  return cadena.charAt(aleatorioEntero_(cadena.length));
}

function generarContrasenaTemporal_(longitud) {
  const len = longitud || PASSWORD_GENERATED_LENGTH;
  const mayusculas = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const minusculas = 'abcdefghijkmnopqrstuvwxyz';
  const numeros = '23456789';
  const especiales = '!@#$%&*?-_';
  const todos = mayusculas + minusculas + numeros + especiales;

  const caracteres = [
    elegirAleatorio_(mayusculas),
    elegirAleatorio_(minusculas),
    elegirAleatorio_(numeros),
    elegirAleatorio_(especiales)
  ];
  while (caracteres.length < len) {
    caracteres.push(elegirAleatorio_(todos));
  }
  for (let i = caracteres.length - 1; i > 0; i--) {
    const j = aleatorioEntero_(i + 1);
    const tmp = caracteres[i];
    caracteres[i] = caracteres[j];
    caracteres[j] = tmp;
  }
  return caracteres.join('');
}

// --- Control de intentos de acceso ---
function verificarBloqueoLogin_(emailNorm) {
  const cache = CacheService.getScriptCache();
  const intentos = parseInt(cache.get('LOGIN_FAIL_' + emailNorm) || '0', 10);
  if (intentos >= LOGIN_MAX_INTENTOS) {
    throw new Error('Demasiados intentos fallidos. Intente de nuevo en unos minutos.');
  }
}

function registrarIntentoFallido_(emailNorm) {
  const cache = CacheService.getScriptCache();
  const clave = 'LOGIN_FAIL_' + emailNorm;
  const intentos = parseInt(cache.get(clave) || '0', 10) + 1;
  cache.put(clave, String(intentos), LOGIN_BLOQUEO_SEGUNDOS);
}

function limpiarIntentosFallidos_(emailNorm) {
  CacheService.getScriptCache().remove('LOGIN_FAIL_' + emailNorm);
}

// --- API de autenticación ---
function login_(email, password) {
  if (!email || typeof email !== 'string' || !email.trim()) {
    throw new Error('Ingrese un correo electrónico válido.');
  }
  if (!password || typeof password !== 'string') {
    throw new Error('Ingrese su contraseña.');
  }

  const emailNorm = normalizarCorreo_(email);
  verificarBloqueoLogin_(emailNorm);

  obtenerHojaUsuarios_();
  const usuarios = getSheetData_(HOJAS.USUARIOS);
  const user = usuarios.find(function (u) {
    return normalizarCorreo_(u.Correo) === emailNorm;
  });

  if (!user) {
    registrarIntentoFallido_(emailNorm);
    throw new Error('Usuario o contraseña incorrectos.');
  }

  // Mismo mensaje y mismo conteo de intentos para "sin contraseña" que para
  // "contraseña incorrecta": no se revela qué cuentas existen.
  const hashAlmacenado = String(user.Contrasena_Hash || '').trim();
  if (!hashAlmacenado || !verificarContrasena_(password, hashAlmacenado)) {
    registrarIntentoFallido_(emailNorm);
    throw new Error('Usuario o contraseña incorrectos.');
  }

  if (!esUsuarioActivo_(user)) {
    throw new Error('Usuario inactivo. Contacte al administrador.');
  }

  limpiarIntentosFallidos_(emailNorm);

  // Si el navegador tenía una sesión anterior, se invalida antes de emitir la nueva.
  eliminarSesionPorToken_(TOKEN_SESION_ACTUAL);

  const token = generarTokenSesion_();
  const sesionObj = {
    email: String(user.Correo).trim(),
    nombre: String(user.Nombre).trim(),
    rol: String(user.Rol).trim(),
    subdireccion: String(user.Subdirección).trim(),
    jefaturaDepartamento: String(user.Jefatura_Departamento || '').trim(),
    loginTime: Date.now()
  };

  guardarSesion_(token, sesionObj);
  limpiarSesionesExpiradas_();

  return Object.assign({}, sesionObj, { token: token });
}

function logout_() {
  eliminarSesionPorToken_(TOKEN_SESION_ACTUAL);
  TOKEN_SESION_ACTUAL = null;
  return true;
}

/**
 * Restaura la sesión del navegador actual. Requiere el token que el cliente
 * conserva en sessionStorage; sin token no se adopta ninguna sesión.
 */
function obtenerSesion_() {
  const token = TOKEN_SESION_ACTUAL;
  if (!token) return null;
  try {
    const sesion = validarSesion_();
    return Object.assign({}, sesion, { token: token });
  } catch (e) {
    return null;
  }
}

/**
 * Única fuente de verdad para autorizar una petición. Valida el token contra
 * el registro de sesiones y refresca rol/estado desde la hoja de Usuarios.
 */
function validarSesion_() {
  const token = TOKEN_SESION_ACTUAL;
  if (!token) {
    throw new Error('Sesión no válida o expirada. Por favor inicie sesión.');
  }

  const sesion = leerSesionPorToken_(token);
  if (!sesion || !sesion.email) {
    eliminarSesionPorToken_(token);
    throw new Error('Sesión no válida o expirada. Por favor inicie sesión.');
  }

  const loginTime = Number(sesion.loginTime || 0);
  if (!loginTime || (Date.now() - loginTime) > SESSION_TTL_MS) {
    eliminarSesionPorToken_(token);
    throw new Error('Sesión expirada. Por favor inicie sesión nuevamente.');
  }

  const usuario = obtenerUsuarioVigente_(sesion.email);
  if (!usuario || !esUsuarioActivo_(usuario)) {
    eliminarSesionPorToken_(token);
    throw new Error('Su cuenta ya no está activa. Contacte al administrador.');
  }

  return {
    email: String(usuario.Correo).trim(),
    nombre: String(usuario.Nombre).trim(),
    rol: String(usuario.Rol).trim(),
    subdireccion: String(usuario.Subdirección).trim(),
    jefaturaDepartamento: String(usuario.Jefatura_Departamento || '').trim(),
    loginTime: loginTime
  };
}

// ==========================================
// ROUTING Y RECURSOS WEB
// ==========================================
function doGet(e) {
  const template = HtmlService.createTemplateFromFile('Index');
  // Sin XFrameOptionsMode.ALLOWALL: la app no puede incrustarse en sitios de
  // terceros (protección contra clickjacking). Si se requiere incrustar en un
  // Google Site institucional, habilitarlo conscientemente.
  return template.evaluate()
    .setTitle('Sistema de Acuerdos de Dirección')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

/** Incluye parciales HTML. Sólo se permiten los archivos de la interfaz. */
function include(filename) {
  if (ARCHIVOS_HTML_PERMITIDOS.indexOf(String(filename)) === -1) {
    throw new Error('Recurso no permitido.');
  }
  return HtmlService.createTemplateFromFile(filename).evaluate().getContent();
}

// ==========================================
// FILTROS DE VISIBILIDAD DE INFORMACIÓN
// ==========================================

function esInvolucradoString_(cadenaMultivalor, email) {
  if (!cadenaMultivalor || !email) return false;
  const list = String(cadenaMultivalor).toLowerCase().split(',').map(s => s.trim());
  return list.includes(String(email).toLowerCase());
}

function esInvolucradoMultiVal_(cadenaMultivalor, valorBuscado) {
  if (!cadenaMultivalor || !valorBuscado) return false;
  const list = String(cadenaMultivalor).toLowerCase().split(',').map(s => s.trim());
  return list.includes(String(valorBuscado).toLowerCase().trim());
}

// A. PROYECTOS
function listarProyectos_() {
  const sesion = validarSesion_();
  if (sesion.rol === ROLES.OPERADOR) {
    return [];
  }

  const proyectos = getSheetData_(HOJAS.PROYECTOS);
  if (sesion.rol === ROLES.ADMINISTRADOR) {
    return conPlanDeProyecto_(proyectos, sesion);
  }

  const minutas = getSheetData_(HOJAS.MINUTAS);
  const acuerdos = getSheetData_(HOJAS.ACUERDOS);

  const foliosMinutasVisibles = new Set();
  minutas.forEach(m => {
    if (String(m.Creado_Por).trim().toLowerCase() === sesion.email.toLowerCase()) {
      foliosMinutasVisibles.add(String(m.Folio).trim());
    }
  });

  const asistencia = getSheetData_(HOJAS.ASISTENCIA);
  asistencia.forEach(a => {
    const correoVal = a['Correo Electrónico'] || a.Correo || '';
    if (esInvolucradoString_(a.Nombre, sesion.nombre) || esInvolucradoString_(correoVal, sesion.email)) {
      foliosMinutasVisibles.add(String(a.Folio_Minuta).trim());
    }
  });

  const idsProyectosConMinuta = new Set();
  minutas.forEach(m => {
    if (foliosMinutasVisibles.has(String(m.Folio).trim())) {
      idsProyectosConMinuta.add(String(m.ID_Proyecto).trim());
    }
  });

  const idsProyectosConAcuerdo = new Set();
  acuerdos.forEach(a => {
    const jefMatch = sesion.jefaturaDepartamento ? esInvolucradoMultiVal_(a.Jefaturas_Asignadas, sesion.jefaturaDepartamento) : false;
    if (esAcuerdoVisible_(a, sesion) || jefMatch) {
      const projId = a.ID_Proyecto || (a.Folio_Minuta ? minutas.find(m => String(m.Folio).trim() === String(a.Folio_Minuta).trim())?.ID_Proyecto : '');
      if (projId) idsProyectosConAcuerdo.add(String(projId).trim());
    }
  });

  return conPlanDeProyecto_(proyectos.filter(p => {
    const idP = String(p.ID_Proyecto).trim();
    const esCreador = String(p.Creado_Por).trim().toLowerCase() === sesion.email.toLowerCase();
    return esCreador || idsProyectosConMinuta.has(idP) || idsProyectosConAcuerdo.has(idP);
  }), sesion);
}

/**
 * Agrega a cada proyecto el ID de su plan (para el botón "Abrir plan"), solo si
 * el usuario puede abrir ese plan: ver un proyecto no da acceso a su plan.
 */
function conPlanDeProyecto_(proyectos, sesion) {
  const planes = {};
  const grupos = tareasVisiblesPorPlan_(sesion);
  tabla_(HOJAS.PLANES).filas().forEach(function (p) {
    if (String(p.Origen).trim() === 'Proyecto' && String(p.ID_Proyecto || '').trim() && puedeVerPlan_(p, sesion, grupos)) {
      planes[String(p.ID_Proyecto).trim()] = p.ID_Plan;
    }
  });
  return proyectos.map(function (p) { return Object.assign({}, p, { ID_Plan: planes[String(p.ID_Proyecto).trim()] || '' }); });
}

// B. MINUTAS
function listarMinutas_(filtros) {
  const sesion = validarSesion_();
  if (sesion.rol === ROLES.OPERADOR) {
    return [];
  }

  let minutas = getSheetData_(HOJAS.MINUTAS);
  const asistencia = getSheetData_(HOJAS.ASISTENCIA);

  if (sesion.rol !== ROLES.ADMINISTRADOR) {
    const foliosAsistidos = new Set();
    asistencia.forEach(a => {
      const correoVal = a['Correo Electrónico'] || a.Correo || '';
      if (esInvolucradoString_(a.Nombre, sesion.nombre) || esInvolucradoString_(correoVal, sesion.email)) {
        foliosAsistidos.add(String(a.Folio_Minuta).trim());
      }
    });

    minutas = minutas.filter(m => {
      const creadorMatch = String(m.Creado_Por).trim().toLowerCase() === sesion.email.toLowerCase();
      const asistioMatch = foliosAsistidos.has(String(m.Folio).trim());
      return creadorMatch || asistioMatch;
    });
  }

  if (filtros) {
    if (filtros.idProyecto) {
      minutas = minutas.filter(m => String(m.ID_Proyecto).trim() === String(filtros.idProyecto).trim());
    }
    if (filtros.etapa) {
      minutas = minutas.filter(m => String(m.Etapa).trim() === String(filtros.etapa).trim());
    }
    if (filtros.busqueda) {
      const q = String(filtros.busqueda).toLowerCase();
      minutas = minutas.filter(m =>
        String(m.Folio).toLowerCase().includes(q) ||
        String(m.Nombre_Reunión).toLowerCase().includes(q) ||
        String(m.Lugar).toLowerCase().includes(q) ||
        String(m.Objetivos).toLowerCase().includes(q)
      );
    }
  }

  return minutas;
}

function obtenerMinuta_(folio) {
  const sesion = validarSesion_();
  if (sesion.rol === ROLES.OPERADOR) {
    throw new Error('Acceso no permitido para el rol Operador.');
  }

  const minutas = listarMinutas_();
  const minuta = minutas.find(m => String(m.Folio).trim() === String(folio).trim());
  if (!minuta) return null;

  const asistenciaRaw = getSheetData_(HOJAS.ASISTENCIA).filter(a => String(a.Folio_Minuta).trim() === String(folio).trim());
  const asistencia = asistenciaRaw.map(a => {
    const correoVal = a['Correo Electrónico'] || a.Correo || '';
    const asistioVal = a.Asistencia !== undefined && a.Asistencia !== '' ? a.Asistencia : (a.Assitencia !== undefined && a.Assitencia !== '' ? a.Assitencia : (a.Asistio !== undefined ? a.Asistio : 'Sí'));
    const depVal = a.Dependencia_Area || a.Dependencia || a.Area || '';
    return {
      ID_Asistencia: a.ID_Asistencia || '',
      Folio_Minuta: a.Folio_Minuta || folio,
      Nombre: a.Nombre || '',
      Cargo: a.Cargo || '',
      Correo: correoVal,
      Dependencia_Area: depVal,
      Asistencia: asistioVal,
      Asistio: asistioVal
    };
  });

  const ordenDelDia = getSheetData_(HOJAS.ORDEN_DEL_DIA).filter(o => String(o.Folio_Minuta).trim() === String(folio).trim());
  const acuerdos = listarAcuerdos_().filter(a => String(a.Folio_Minuta).trim() === String(folio).trim());

  return {
    minuta,
    asistencia,
    ordenDelDia,
    acuerdos
  };
}

// C. ACUERDOS

// --- Directorio de personas (nombre -> correo) para resolver responsables ---
let DIRECTORIO_PERSONAS_CACHE = null;

function construirDirectorioPersonas_() {
  if (DIRECTORIO_PERSONAS_CACHE) return DIRECTORIO_PERSONAS_CACHE;
  const mapa = {};
  const agregar = function (nombre, correo) {
    const n = normalizarNombre_(nombre);
    const c = normalizarCorreo_(correo);
    if (n && c && c.indexOf('@') > 0 && !mapa[n]) mapa[n] = c;
  };
  ASISTENTES_PREDETERMINADOS.forEach(function (a) { agregar(a.nombre, a.correo); });
  getSheetData_(HOJAS.USUARIOS).forEach(function (u) { agregar(u.Nombre, u.Correo); });
  getSheetData_(HOJAS.ASISTENCIA).forEach(function (a) { agregar(a.Nombre, a['Correo Electrónico'] || a.Correo); });
  DIRECTORIO_PERSONAS_CACHE = mapa;
  return mapa;
}

/**
 * Convierte una lista "correo, Nombre, ..." en correos únicos. Los nombres
 * se resuelven con el directorio (usuarios, asistentes y lista de asistencia).
 */
function correosDeLista_(cadena) {
  return resolverLista_(cadena).correos;
}

/**
 * Resuelve una lista "correo, Nombre, ..." a correos. Devuelve también los
 * textos que no pudieron resolverse. Los nombres que contienen coma
 * (p. ej. "…Cervera, Mtra.") se reconocen uniendo con el siguiente texto.
 */
function resolverLista_(cadena) {
  const correos = [];
  const sinResolver = [];
  if (!cadena) return { correos: correos, sinResolver: sinResolver };
  const directorio = construirDirectorioPersonas_();
  const tokens = String(cadena).split(',').map(function (t) { return String(t).trim(); });
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (!t) continue;
    let correo = t.indexOf('@') > 0 ? normalizarCorreo_(t) : directorio[normalizarNombre_(t)];
    if (!correo && i + 1 < tokens.length && tokens[i + 1].indexOf('@') === -1) {
      const unido = directorio[normalizarNombre_(t + ', ' + tokens[i + 1])];
      if (unido) { correo = unido; i++; }
    }
    if (correo) {
      if (correos.indexOf(correo) === -1) correos.push(correo);
    } else if (sinResolver.indexOf(t) === -1) {
      sinResolver.push(t);
    }
  }
  return { correos: correos, sinResolver: sinResolver };
}

function esAcuerdoVisible_(a, sesion) {
  if (sesion.rol === ROLES.ADMINISTRADOR) return true;
  const email = normalizarCorreo_(sesion.email);
  const creadorMatch = normalizarCorreo_(a.Creado_Por) === email;
  const respMatch = correosDeLista_(a.Responsables).indexOf(email) !== -1;
  const asignado = function () { return asignadosDe_(a.ID_Acuerdo).indexOf(email) !== -1; };

  if (sesion.rol === ROLES.JEFATURA) {
    const jefMatch = sesion.jefaturaDepartamento ? esInvolucradoMultiVal_(a.Jefaturas_Asignadas, sesion.jefaturaDepartamento) : false;
    return jefMatch || respMatch || creadorMatch || asignado();
  }
  const subMatch = esInvolucradoMultiVal_(a.Subdirección_Asignada, sesion.subdireccion);
  const solMatch = correosDeLista_(a.Solicitantes).indexOf(email) !== -1;
  return subMatch || creadorMatch || respMatch || solMatch || asignado();
}

/** Normaliza un acuerdo para el cliente: fechas sin hora, avance numérico y versión. */
function presentarAcuerdo_(a) {
  const o = Object.assign({}, a);
  o.Fecha_Límite = formatDateShort_(a.Fecha_Límite);
  o.Fecha_Inicio = formatDateShort_(a.Fecha_Inicio);
  o.Fecha_Límite_Original = formatDateShort_(a.Fecha_Límite_Original);
  const avance = parseInt(a.Avance, 10);
  o.Avance = isNaN(avance) ? (String(a.Estatus).trim() === ESTATUS.CUMPLIDO ? 100 : 0) : avance;
  o.Version = String(a.Fecha_Modificación || '');
  o.Título = String(a.Título || '').trim() || derivarTitulo_(a.Descripción_Acuerdo);
  o.ID_Plan = String(a.ID_Plan || '');
  o.ID_Columna = String(a.ID_Columna || '');
  o.Orden_Columna = Number(a.Orden_Columna) || 0;
  return o;
}

/** Devuelve el acuerdo si existe y la sesión tiene acceso; si no, lanza error. */
function obtenerAcuerdoAutorizado_(sesion, idAcuerdo) {
  const id = String(idAcuerdo || '').trim();
  if (!id) throw new Error('Acuerdo no especificado.');
  const acuerdo = getSheetData_(HOJAS.ACUERDOS).find(function (a) { return String(a.ID_Acuerdo).trim() === id; });
  if (!acuerdo || !esAcuerdoVisible_(acuerdo, sesion)) {
    throw new Error('Acuerdo no encontrado o sin acceso.');
  }
  return acuerdo;
}

/**
 * Agrega a cada acuerdo (ya visible) los datos del planner para la vista global:
 * nombre y color del plan, columna, proyecto y personas asignadas.
 */
function conDatosPlanner_(acuerdos) {
  const planes = {}, columnas = {}, proyectos = {};
  tabla_(HOJAS.PLANES).filas().forEach(function (p) { planes[String(p.ID_Plan).trim()] = p; });
  tabla_(HOJAS.COLUMNAS).filas().forEach(function (c) { columnas[String(c.ID_Columna).trim()] = c; });
  tabla_(HOJAS.PROYECTOS).filas().forEach(function (p) { proyectos[String(p.ID_Proyecto).trim()] = p; });
  return acuerdos.map(function (a) {
    const plan = planes[String(a.ID_Plan || '').trim()];
    const col = columnas[String(a.ID_Columna || '').trim()];
    const pr = proyectos[String(a.ID_Proyecto || '').trim()];
    return Object.assign(a, {
      NombrePlan: plan ? String(plan.Nombre) : '',
      ColorPlan: plan ? plan.Color : '',
      NombreColumna: col ? String(col.Nombre) : '',
      NombreProyecto: pr ? String(pr.Nombre_Proyecto || '') : '',
      Asignados: asignadosDe_(a.ID_Acuerdo)
    });
  });
}

function listarAcuerdos_(filtros) {
  const sesion = validarSesion_();
  let acuerdos = conDatosPlanner_(getSheetData_(HOJAS.ACUERDOS).filter(function (a) {
    return String(a.ID_Acuerdo || '').trim() && esAcuerdoVisible_(a, sesion);
  }).map(presentarAcuerdo_));

  if (filtros) {
    if (filtros.estatus) {
      acuerdos = acuerdos.filter(a => String(a.Estatus).trim() === String(filtros.estatus).trim());
    }
    if (filtros.prioridad) {
      acuerdos = acuerdos.filter(a => String(a.Prioridad).trim() === String(filtros.prioridad).trim());
    }
    if (filtros.subdireccion) {
      acuerdos = acuerdos.filter(a => esInvolucradoMultiVal_(a.Subdirección_Asignada, filtros.subdireccion));
    }
    if (filtros.jefatura) {
      acuerdos = acuerdos.filter(a => esInvolucradoMultiVal_(a.Jefaturas_Asignadas, filtros.jefatura));
    }
    if (filtros.idProyecto) {
      acuerdos = acuerdos.filter(a => String(a.ID_Proyecto).trim() === String(filtros.idProyecto).trim());
    }
    if (filtros.origen) {
      acuerdos = acuerdos.filter(a => String(a.Origen).trim() === String(filtros.origen).trim());
    }
    if (filtros.folioMinuta) {
      acuerdos = acuerdos.filter(a => String(a.Folio_Minuta).trim() === String(filtros.folioMinuta).trim());
    }
    if (filtros.busqueda) {
      const q = String(filtros.busqueda).toLowerCase();
      acuerdos = acuerdos.filter(a =>
        String(a.ID_Acuerdo).toLowerCase().includes(q) ||
        String(a.Descripción_Acuerdo).toLowerCase().includes(q) ||
        String(a.Responsables).toLowerCase().includes(q) ||
        String(a.Solicitantes).toLowerCase().includes(q)
      );
    }
    if (filtros.fechaDesde) {
      acuerdos = acuerdos.filter(a => a.Fecha_Límite >= filtros.fechaDesde);
    }
    if (filtros.fechaHasta) {
      acuerdos = acuerdos.filter(a => a.Fecha_Límite <= filtros.fechaHasta);
    }
  }

  return acuerdos;
}

function obtenerAcuerdo_(idAcuerdo) {
  const sesion = validarSesion_();
  let acuerdo;
  try {
    acuerdo = obtenerAcuerdoAutorizado_(sesion, idAcuerdo);
  } catch (e) {
    return null;
  }
  const id = String(acuerdo.ID_Acuerdo).trim();
  const comentarios = getSheetData_(HOJAS.COMENTARIOS_SEGUIMIENTO)
    .filter(c => String(c.ID_Acuerdo).trim() === id)
    .map(function (c) {
      return {
        ID_Comentario: c.ID_Comentario,
        Usuario: c.Usuario,
        Fecha_Hora: c.Fecha_Hora,
        Comentario: c.Comentario,
        Tipo: tipoDeComentario_(c)
      };
    });
  const notificaciones = getSheetData_(HOJAS.LOG_NOTIFICACIONES).filter(l => String(l.ID_Acuerdo).trim() === id);

  return Object.assign(datosPlannerDeTarea_(acuerdo, sesion), {
    acuerdo: presentarAcuerdo_(acuerdo),
    checklist: checklistDe_(id),
    etiquetas: etiquetasDeTarea_(id),
    adjuntos: adjuntosDe_(id),
    comentarios,
    notificaciones,
    transicionesPermitidas: transicionesPermitidas_(String(acuerdo.Estatus).trim(), sesion)
  });
}

/**
 * Tipo de un registro de seguimiento. Los registros nuevos traen columna Tipo.
 * Para los anteriores (sin Tipo) se reconoce el prefijo histórico.
 */
function tipoDeComentario_(c) {
  const tipo = String(c.Tipo || '').trim();
  if (tipo) return tipo;
  const texto = String(c.Comentario || '');
  if (texto.indexOf('[EVENTO_ESTATUS]') === 0) return TIPOS_COMENTARIO.ESTATUS;
  if (texto.indexOf('[EVENTO_RECORDATORIO]') === 0) return TIPOS_COMENTARIO.RECORDATORIO;
  return TIPOS_COMENTARIO.COMENTARIO;
}

// ==========================================
// OPERACIONES CRUD DE NEGOCIO
// ==========================================

// --- PROYECTOS ---
function crearProyecto_(data) {
  const sesion = validarSesion_();
  if (sesion.rol !== ROLES.ADMINISTRADOR) {
    throw new Error('Acción no permitida para su rol.');
  }

  return conBloqueo_(function () {
    const ss = getSpreadsheet_();
    const sheet = ss.getSheetByName(HOJAS.PROYECTOS);
    const idP = generarIDUnico_(HOJAS.PROYECTOS, 'PRY');
    const now = formatDate_(new Date());

    const headers = sheet.getLastColumn() > 0 ? sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0].map(h => String(h).trim()) : ENCABEZADOS[HOJAS.PROYECTOS];
    let etapaIdx = headers.indexOf('Etapa');
    if (etapaIdx === -1) {
      sheet.getRange(1, sheet.getLastColumn() + 1).setValue('Etapa').setFontWeight('bold').setBackground('#E0E0E0');
    }

    const newRow = [
      idP,
      data.nombreProyecto || '',
      data.descripcion || '',
      data.estatus || 'Activo',
      now,
      sesion.email,
      data.etapa || 'Planeación'
    ];

    sheet.appendRow(sanearFila_(newRow));
    invalidarTabla_(HOJAS.PROYECTOS);
    asegurarPlanParaProyecto_(idP, sesion.email);
    return { success: true, idProyecto: idP, message: 'Proyecto creado correctamente.' };
  }, 10000);
}

function actualizarProyecto_(idProyecto, data) {
  const sesion = validarSesion_();
  if (sesion.rol !== ROLES.ADMINISTRADOR) {
    throw new Error('Acción no permitida para su rol.');
  }

  return conBloqueo_(function () {
    const ss = getSpreadsheet_();
    const sheet = ss.getSheetByName(HOJAS.PROYECTOS);
    const rows = sheet.getDataRange().getValues();
    const headers = rows[0].map(h => String(h).trim());

    let rowIndex = -1;
    for (let i = 1; i < rows.length; i++) {
      if (String(rows[i][0]).trim() === String(idProyecto).trim()) {
        rowIndex = i + 1;
        break;
      }
    }

    if (rowIndex === -1) {
      throw new Error('Proyecto no encontrado.');
    }

    let etapaIdx = headers.indexOf('Etapa');
    if (etapaIdx === -1 && data.etapa !== undefined) {
      sheet.getRange(1, sheet.getLastColumn() + 1).setValue('Etapa').setFontWeight('bold').setBackground('#E0E0E0');
      etapaIdx = sheet.getLastColumn() - 1;
    }

    const setColVal = (colName, val) => {
      let idx = headers.indexOf(colName);
      if (idx !== -1) {
        sheet.getRange(rowIndex, idx + 1).setValue(sanearCelda_(val));
      }
    };

    if (data.nombreProyecto !== undefined) setColVal('Nombre_Proyecto', data.nombreProyecto);
    if (data.descripcion !== undefined) setColVal('Descripción', data.descripcion);
    if (data.estatus !== undefined) setColVal('Estatus', data.estatus);
    if (data.etapa !== undefined) {
      if (etapaIdx !== -1) {
        sheet.getRange(rowIndex, etapaIdx + 1).setValue(sanearCelda_(data.etapa));
      }
    }

    invalidarTabla_(HOJAS.PROYECTOS);
    sincronizarPlanDeProyecto_(idProyecto, data.nombreProyecto, data.descripcion);
    return { success: true, message: 'Proyecto actualizado correctamente.' };
  }, 10000);
}

function cambiarEtapaProyecto_(idProyecto, nuevaEtapa) {
  const sesion = validarSesion_();
  if (sesion.rol !== ROLES.ADMINISTRADOR) {
    throw new Error('Solo el Administrador puede modificar la etapa del proyecto.');
  }
  if (!nuevaEtapa || !nuevaEtapa.trim()) {
    throw new Error('Debe especificar una etapa válida.');
  }
  return actualizarProyecto_(idProyecto, { etapa: nuevaEtapa.trim() });
}

// --- MINUTAS Y SUS COMPONENTES ---
function crearMinuta_(data) {
  const sesion = validarSesion_();
  if (sesion.rol !== ROLES.ADMINISTRADOR) {
    throw new Error('Acción no permitida para su rol.');
  }

  return conBloqueo_(function () {
    // El destino se valida antes de escribir nada.
    const destino = ubicacionDestinoMinuta_(data.idPlanDestino, data.idColumnaDestino);
    const ss = getSpreadsheet_();
    const minSheet = ss.getSheetByName(HOJAS.MINUTAS);
    const folio = generarFolioMinutaAnual_();
    const now = formatDate_(new Date());

    const newMinutaRow = [
      folio,
      data.idProyecto || '',
      data.etapa || 'Planeación',
      data.nombreReunion || '',
      data.fecha || formatDateShort_(new Date()),
      data.lugar || '',
      data.objetivos || '',
      sesion.email,
      now
    ];
    minSheet.appendRow(sanearFila_(newMinutaRow));

    guardarAsistenciaMinuta_(ss, folio, data.asistencia);

    if (Array.isArray(data.ordenDelDia) && data.ordenDelDia.length > 0) {
      const oddSheet = ss.getSheetByName(HOJAS.ORDEN_DEL_DIA);
      data.ordenDelDia.forEach((odd, idx) => {
        const idOdd = generarIDUnico_(HOJAS.ORDEN_DEL_DIA, 'ODD');
        const numPunto = odd.numeroPunto || (idx + 1).toFixed(1);
        oddSheet.appendRow(sanearFila_([idOdd, folio, String(numPunto), odd.descripcionPunto || '']));
      });
    }

    if (Array.isArray(data.acuerdos) && data.acuerdos.length > 0) {
      data.acuerdos.forEach(acu => {
        acu.folioMinuta = folio;
        acu.origen = 'Minuta';
        if (!acu.idProyecto) acu.idProyecto = data.idProyecto || '';
        crearAcuerdoInterno_(acu, sesion, ss, ubicacionParaAcuerdoDeMinuta_(destino));
      });
    }

    return { success: true, folio: folio, message: 'Minuta guardada con éxito.' };
  }, 15000);
}

function actualizarMinuta_(folio, data) {
  const sesion = validarSesion_();
  if (sesion.rol !== ROLES.ADMINISTRADOR) {
    throw new Error('Acción no permitida para su rol.');
  }

  return conBloqueo_(function () {
    const destino = ubicacionDestinoMinuta_(data.idPlanDestino, data.idColumnaDestino);
    const ss = getSpreadsheet_();
    const minSheet = ss.getSheetByName(HOJAS.MINUTAS);
    const rows = minSheet.getDataRange().getValues();

    let rowIndex = -1;
    for (let i = 1; i < rows.length; i++) {
      if (String(rows[i][0]).trim() === String(folio).trim()) {
        rowIndex = i + 1;
        break;
      }
    }

    if (rowIndex === -1) {
      throw new Error('Minuta no encontrada.');
    }

    if (data.idProyecto !== undefined) minSheet.getRange(rowIndex, 2).setValue(sanearCelda_(data.idProyecto));
    if (data.etapa !== undefined) minSheet.getRange(rowIndex, 3).setValue(sanearCelda_(data.etapa));
    if (data.nombreReunion !== undefined) minSheet.getRange(rowIndex, 4).setValue(sanearCelda_(data.nombreReunion));
    if (data.fecha !== undefined) minSheet.getRange(rowIndex, 5).setValue(sanearCelda_(data.fecha));
    if (data.lugar !== undefined) minSheet.getRange(rowIndex, 6).setValue(sanearCelda_(data.lugar));
    if (data.objetivos !== undefined) minSheet.getRange(rowIndex, 7).setValue(sanearCelda_(data.objetivos));

    if (Array.isArray(data.asistencia)) {
      eliminarRegistrosHijo_(HOJAS.ASISTENCIA, 2, folio);
      guardarAsistenciaMinuta_(ss, folio, data.asistencia);
    }

    if (Array.isArray(data.ordenDelDia)) {
      eliminarRegistrosHijo_(HOJAS.ORDEN_DEL_DIA, 2, folio);
      const oddSheet = ss.getSheetByName(HOJAS.ORDEN_DEL_DIA);
      data.ordenDelDia.forEach((odd, idx) => {
        const idOdd = generarIDUnico_(HOJAS.ORDEN_DEL_DIA, 'ODD');
        const numPunto = odd.numeroPunto || (idx + 1).toFixed(1);
        oddSheet.appendRow(sanearFila_([idOdd, folio, String(numPunto), odd.descripcionPunto || '']));
      });
    }

    // Sincronizar acuerdos derivados si fueron provistos en data
    if (Array.isArray(data.acuerdos)) {
      const existingAcuerdos = getSheetData_(HOJAS.ACUERDOS).filter(a => String(a.Folio_Minuta).trim() === String(folio).trim());
      const existingIds = new Set(existingAcuerdos.map(a => String(a.ID_Acuerdo).trim()));

      data.acuerdos.forEach(acu => {
        if (acu.idAcuerdo && existingIds.has(String(acu.idAcuerdo).trim())) {
          // La edición de la minuta no modifica el estatus de los acuerdos ya
          // existentes (antes los regresaba todos a "Pendiente").
          const datos = Object.assign({}, acu);
          delete datos.estatus;
          actualizarAcuerdo_(acu.idAcuerdo, datos);
        } else {
          acu.folioMinuta = folio;
          acu.origen = 'Minuta';
          if (!acu.idProyecto) acu.idProyecto = data.idProyecto || '';
          crearAcuerdoInterno_(acu, sesion, ss, ubicacionParaAcuerdoDeMinuta_(destino));
        }
      });
    }

    return { success: true, message: 'Minuta actualizada correctamente.' };
  }, 15000);
}

function guardarAsistenciaMinuta_(ss, folio, asistenciaArray) {
  if (!Array.isArray(asistenciaArray) || asistenciaArray.length === 0) return;
  const astSheet = ss.getSheetByName(HOJAS.ASISTENCIA);
  const headers = astSheet.getLastColumn() > 0 ? astSheet.getRange(1, 1, 1, astSheet.getLastColumn()).getValues()[0] : ENCABEZADOS[HOJAS.ASISTENCIA];

  asistenciaArray.forEach(ast => {
    const idAst = ast.idAsistencia || generarIDUnico_(HOJAS.ASISTENCIA, 'AST');
    const row = [];
    headers.forEach(h => {
      const hNorm = String(h).trim().toLowerCase();
      if (hNorm === 'id_asistencia') {
        row.push(idAst);
      } else if (hNorm === 'folio_minuta') {
        row.push(folio);
      } else if (hNorm === 'nombre') {
        row.push(ast.nombre || '');
      } else if (hNorm === 'cargo') {
        row.push(ast.cargo || '');
      } else if (hNorm === 'dependencia_area' || hNorm === 'dependencia' || hNorm === 'area') {
        row.push(ast.dependenciaArea || ast.dependencia || '');
      } else if (hNorm.includes('correo')) {
        row.push(ast.correo || ast['correo electrónico'] || '');
      } else if (hNorm.includes('asist')) {
        row.push(ast.asistio ? 'Sí' : 'No');
      } else {
        row.push('');
      }
    });
    astSheet.appendRow(sanearFila_(row));
  });
}

function eliminarRegistrosHijo_(nombreHoja, colFolioIndex, folioMinuta) {
  const ss = getSpreadsheet_();
  const sheet = ss.getSheetByName(nombreHoja);
  if (sheet.getLastRow() <= 1) return;
  const data = sheet.getDataRange().getValues();
  for (let i = data.length - 1; i >= 1; i--) {
    if (String(data[i][colFolioIndex - 1]).trim() === String(folioMinuta).trim()) {
      sheet.deleteRow(i + 1);
    }
  }
}

// ==========================================
// CENTRALIZADOR ÚNICO DE ENVÍO DE CORREO
// ==========================================
function enviarCorreoCentralizado_({ to, subject, body, idAcuerdo = '', attachments = [] }) {
  const ss = getSpreadsheet_();
  const logSheet = ss.getSheetByName(HOJAS.LOG_NOTIFICACIONES);
  const idLog = generarIDUnico_(HOJAS.LOG_NOTIFICACIONES, 'LOG');
  const now = formatDate_(new Date());
  const registrar = function (destino, estado) {
    logSheet.appendRow(sanearFila_([idLog, idAcuerdo || 'GENERAL', destino, subject, now, estado]));
  };

  if (!to || typeof to !== 'string' || !to.trim()) {
    registrar('SIN_DESTINATARIOS', 'Fallido: Sin destinatarios especificados');
    return { success: false, reason: 'Sin destinatarios' };
  }

  const mailOptions = {
    to: to.trim(),
    subject: subject,
    body: body
  };
  if (attachments && attachments.length > 0) {
    mailOptions.attachments = attachments;
  }

  try {
    MailApp.sendEmail(mailOptions);
    registrar(to.trim(), 'Enviado');
    return { success: true, destinatarios: to.trim() };
  } catch (err) {
    registrar(to.trim(), `Fallido: ${err.message}`);
    return { success: false, error: err.message };
  }
}

// --- ACCIÓN (a): ENVIAR MINUTA POR CORREO (PDF) ---
function enviarMinutaPorCorreo_(folio) {
  const sesion = validarSesion_();
  if (sesion.rol === ROLES.OPERADOR || sesion.rol === ROLES.JEFATURA) {
    throw new Error('Acción no permitida para su rol.');
  }

  const ss = getSpreadsheet_();
  const det = obtenerMinuta_(folio);
  if (!det || !det.minuta) {
    throw new Error('No se encontró la minuta especificada.');
  }

  const m = det.minuta;
  const asistencia = det.asistencia || [];
  const ordenDelDia = det.ordenDelDia || [];
  const acuerdos = det.acuerdos || [];

  const correosSet = new Set();
  asistencia.forEach(a => {
    const asistioVal = a.Asistencia !== undefined ? a.Asistencia : (a.Asistio !== undefined ? a.Asistio : 'Sí');
    const esPresente = (asistioVal === 'Sí' || asistioVal === 'SI' || asistioVal === true || asistioVal === 'VERDADERO' || asistioVal === '1');
    const emailVal = a.Correo || a['Correo Electrónico'] || '';
    if (esPresente && emailVal && String(emailVal).includes('@')) {
      correosSet.add(String(emailVal).trim());
    }
  });

  if (correosSet.size === 0) {
    throw new Error('No hay asistentes confirmados (con Asistencia = "Sí") que tengan correo registrado en esta minuta.');
  }

  const destinatariosStr = Array.from(correosSet).join(', ');

  let htmlAsistientes = '';
  asistencia.forEach(a => {
    const asistioVal = a.Asistencia !== undefined ? a.Asistencia : (a.Asistio !== undefined ? a.Asistio : 'Sí');
    const correoVal = a.Correo || a['Correo Electrónico'] || '';
    htmlAsistientes += `<tr>
      <td style="padding: 6px; border: 1px solid #ccc;">${escaparHtml_(a.Nombre)}</td>
      <td style="padding: 6px; border: 1px solid #ccc;">${escaparHtml_(a.Cargo)}</td>
      <td style="padding: 6px; border: 1px solid #ccc;">${escaparHtml_(correoVal)}</td>
      <td style="padding: 6px; border: 1px solid #ccc; text-align: center;">${escaparHtml_(asistioVal)}</td>
    </tr>`;
  });

  let htmlODD = '';
  ordenDelDia.forEach(o => {
    htmlODD += `<tr>
      <td style="padding: 6px; border: 1px solid #ccc; text-align: center;">${escaparHtml_(o.Número_Punto)}</td>
      <td style="padding: 6px; border: 1px solid #ccc;">${escaparHtml_(o.Descripción_Punto)}</td>
    </tr>`;
  });

  let htmlAcuerdos = '';
  acuerdos.forEach(a => {
    htmlAcuerdos += `<tr>
      <td style="padding: 6px; border: 1px solid #ccc;">${escaparHtml_(a.ID_Acuerdo)}</td>
      <td style="padding: 6px; border: 1px solid #ccc;">${escaparHtml_(a.Tipo)}</td>
      <td style="padding: 6px; border: 1px solid #ccc;">${escaparHtml_(a.Descripción_Acuerdo)}</td>
      <td style="padding: 6px; border: 1px solid #ccc;">${escaparHtml_(a.Subdirección_Asignada)}</td>
      <td style="padding: 6px; border: 1px solid #ccc;">${escaparHtml_(a.Responsables)}</td>
      <td style="padding: 6px; border: 1px solid #ccc;">${escaparHtml_(formatDateShort_(a.Fecha_Límite))}</td>
    </tr>`;
  });

  const htmlBody = `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8">
      <style>
        body { font-family: Arial, sans-serif; font-size: 12px; color: #333; margin: 20px; }
        h2 { color: #2b4c7e; border-bottom: 2px solid #2b4c7e; padding-bottom: 5px; }
        h4 { color: #2b4c7e; margin-top: 20px; margin-bottom: 5px; }
        table { width: 100%; border-collapse: collapse; margin-top: 8px; font-size: 11px; }
        th { background-color: #f2f2f2; color: #333; padding: 6px; border: 1px solid #ccc; text-align: left; }
        .info-table td { padding: 4px 8px; }
      </style>
    </head>
    <body>
      <h2>Minuta de Reunión: ${escaparHtml_(m.Folio)}</h2>
      <table class="info-table" style="margin-bottom: 15px;">
        <tr><td><strong>Nombre de Reunión:</strong> ${escaparHtml_(m.Nombre_Reunión)}</td><td><strong>Etapa:</strong> ${escaparHtml_(m.Etapa)}</td></tr>
        <tr><td><strong>Fecha:</strong> ${escaparHtml_(m.Fecha)}</td><td><strong>Lugar:</strong> ${escaparHtml_(m.Lugar)}</td></tr>
        <tr><td colspan="2"><strong>Objetivos:</strong> ${escaparHtml_(m.Objetivos || 'N/A')}</td></tr>
      </table>

      <h4>1. Lista de Asistencia</h4>
      <table>
        <thead>
          <tr><th>Nombre</th><th>Cargo</th><th>Correo</th><th>Asistió</th></tr>
        </thead>
        <tbody>
          ${htmlAsistientes || '<tr><td colspan="4">Sin asistentes registrados</td></tr>'}
        </tbody>
      </table>

      <h4>2. Orden del Día</h4>
      <table>
        <thead>
          <tr><th style="width: 80px;">Punto</th><th>Descripción</th></tr>
        </thead>
        <tbody>
          ${htmlODD || '<tr><td colspan="2">Sin puntos del orden del día</td></tr>'}
        </tbody>
      </table>

      <h4>3. Acuerdos Derivados</h4>
      <table>
        <thead>
          <tr><th>ID</th><th>Tipo</th><th>Descripción</th><th>Subdirección</th><th>Responsables</th><th>Fecha Límite</th></tr>
        </thead>
        <tbody>
          ${htmlAcuerdos || '<tr><td colspan="6">Sin acuerdos derivados</td></tr>'}
        </tbody>
      </table>

      <br><br>
      <div style="font-size: 10px; color: #777; text-align: center;">
        Generado por el Sistema de Acuerdos de Dirección — H. Ayuntamiento de Mérida
      </div>
    </body>
    </html>
  `;

  const pdfBlob = Utilities.newBlob(htmlBody, 'text/html', `Minuta_${m.Folio}.html`).getAs('application/pdf').setName(`Minuta_${m.Folio}.pdf`);

  const asunto = `Minuta de Reunión – ${m.Folio} – ${m.Nombre_Reunión}`;
  const cuerpoTexto = `Estimado(a),\n\nAdjunto encontrará la Minuta de Reunión ${m.Folio} ("${m.Nombre_Reunión}") en formato PDF para su consulta y archivo.\n\nAtentamente,\nSistema de Acuerdos de Dirección`;

  // Invocar ÚNICAMENTE a través del centralizador
  const res = enviarCorreoCentralizado_({
    to: destinatariosStr,
    subject: asunto,
    body: cuerpoTexto,
    idAcuerdo: m.Folio,
    attachments: [pdfBlob]
  });

  if (!res.success) {
    throw new Error(res.error || 'Error al enviar correo de minuta');
  }

  return { success: true, destinatarios: destinatariosStr, message: `Minuta ${m.Folio} enviada exitosamente a asistentes confirmados: ${destinatariosStr}` };
}

// --- ACUERDOS ---

let CATALOGOS_CACHE = null;

function catalogoValores_(tipo) {
  if (!CATALOGOS_CACHE) CATALOGOS_CACHE = getSheetData_(HOJAS.CATALOGOS);
  return CATALOGOS_CACHE
    .filter(function (c) { return String(c.Tipo).trim() === tipo; })
    .map(function (c) { return String(c.Valor).trim(); })
    .filter(Boolean);
}

function listaDesdeEntrada_(valor) {
  const arr = Array.isArray(valor) ? valor : (valor ? String(valor).split(',') : []);
  const salida = [];
  arr.forEach(function (v) {
    const t = String(v === undefined || v === null ? '' : v).trim();
    if (t && salida.indexOf(t) === -1) salida.push(t);
  });
  return salida;
}

function estatusValidos_() {
  const lista = catalogoValores_('Estatus');
  return lista.length ? lista : Object.keys(ESTATUS).map(function (k) { return ESTATUS[k]; });
}

function validarEstatus_(estatus) {
  if (estatusValidos_().indexOf(estatus) === -1) {
    throw new Error('Estatus no válido: "' + estatus + '".');
  }
}

function validarPrioridad_(prioridad) {
  const lista = catalogoValores_('Prioridad');
  const validas = lista.length ? lista : ['Alta', 'Media', 'Baja'];
  if (validas.indexOf(prioridad) === -1) {
    throw new Error('Prioridad no válida: "' + prioridad + '".');
  }
}

function validarTipoAcuerdo_(tipo) {
  if (TIPOS_ACUERDO.indexOf(tipo) === -1) {
    throw new Error('Tipo de acuerdo no válido: "' + tipo + '".');
  }
}

function validarFechaISO_(valor, etiqueta) {
  if (!esFechaISO_(valor)) {
    throw new Error('La ' + etiqueta + ' debe tener el formato AAAA-MM-DD.');
  }
  return String(valor).trim();
}

function normalizarAvance_(valor) {
  if (valor === undefined || valor === null || valor === '') return 0;
  const n = Number(valor);
  if (!isFinite(n) || n < 0 || n > 100) {
    throw new Error('El avance debe ser un número entre 0 y 100.');
  }
  return Math.round(n);
}

function validarDescripcion_(texto) {
  const t = String(texto || '').trim();
  if (!t) throw new Error('La descripción del acuerdo es obligatoria.');
  if (t.length > COMENTARIO_MAX_LONGITUD) throw new Error('La descripción excede ' + COMENTARIO_MAX_LONGITUD + ' caracteres.');
  return t;
}

/** Estatus a los que puede pasar un acuerdo desde su estatus actual, según el rol. */
function transicionesPermitidas_(actual, sesion) {
  const validos = estatusValidos_();
  const base = Object.keys(ESTATUS).map(function (k) { return ESTATUS[k]; });
  const cerrado = ESTATUS_CERRADOS.indexOf(actual) !== -1;
  if (cerrado && sesion.rol !== ROLES.ADMINISTRADOR) return [];

  let destinos;
  if (TRANSICIONES_ESTATUS[actual]) {
    destinos = TRANSICIONES_ESTATUS[actual].slice();
  } else {
    // Estatus vacío o personalizado: puede pasar a cualquier otro.
    destinos = validos.filter(function (e) { return e !== actual; });
  }
  // Estatus personalizados del catálogo: disponibles desde cualquier estatus abierto.
  if (!cerrado) {
    validos.forEach(function (e) {
      if (base.indexOf(e) === -1 && e !== actual && destinos.indexOf(e) === -1) destinos.push(e);
    });
  }
  return destinos.filter(function (e) { return validos.indexOf(e) !== -1; });
}

function validarTransicion_(actual, nuevo, sesion, motivo) {
  if (nuevo === actual) return;
  validarEstatus_(nuevo);
  if (transicionesPermitidas_(actual, sesion).indexOf(nuevo) === -1) {
    if (ESTATUS_CERRADOS.indexOf(actual) !== -1 && sesion.rol !== ROLES.ADMINISTRADOR) {
      throw new Error('El acuerdo está "' + actual + '". Sólo un Administrador puede reabrirlo.');
    }
    throw new Error('No se permite cambiar el estatus de "' + (actual || 'Sin estatus') + '" a "' + nuevo + '".');
  }
  const cierraOReabre = ESTATUS_CERRADOS.indexOf(nuevo) !== -1 || ESTATUS_CERRADOS.indexOf(actual) !== -1;
  if (cierraOReabre && !String(motivo || '').trim()) {
    throw new Error('Indique un comentario o motivo para cerrar, cancelar o reabrir el acuerdo.');
  }
}

function subdireccionesValidas_(valor) {
  const catalogo = catalogoValores_('Subdirección');
  return listaDesdeEntrada_(valor).filter(function (s) { return catalogo.indexOf(s) !== -1; });
}

function jefaturasValidas_(valor, subdireccionesCadena) {
  const permitidas = obtenerJefaturasPermitidasParaSubdirecciones_(subdireccionesCadena);
  return listaDesdeEntrada_(valor).filter(function (j) { return permitidas.indexOf(j) !== -1; });
}

function crearAcuerdo_(data) {
  const sesion = validarSesion_();
  if (sesion.rol === ROLES.LECTOR || sesion.rol === ROLES.JEFATURA) {
    throw new Error('No tiene permisos para crear acuerdos.');
  }
  // Desde la interfaz sólo se crean acuerdos individuales; los derivados de
  // minuta se crean exclusivamente al guardar una minuta.
  const datos = Object.assign({}, data || {}, { origen: 'Individual', folioMinuta: '' });

  return conBloqueo_(function () {
    const ss = getSpreadsheet_();
    return crearAcuerdoInterno_(datos, sesion, ss);
  }, 10000);
}

function obtenerJefaturasPermitidasParaSubdirecciones_(subdireccionesCadena) {
  if (!subdireccionesCadena) return [];
  const subsArray = String(subdireccionesCadena).split(',').map(s => s.trim().toLowerCase());
  const catData = getSheetData_(HOJAS.CATALOGOS);
  const jefs = [];
  catData.forEach(item => {
    if (String(item.Tipo).trim() === 'Jefatura') {
      const padreNorm = String(item.Padre || '').trim().toLowerCase();
      if (subsArray.includes(padreNorm)) {
        jefs.push(String(item.Valor).trim());
      }
    }
  });
  return jefs;
}

/**
 * @param ubicacionForzada opcional {idPlan, idColumna, orden}: sólo la usan
 *   llamadas internas (crear tarea desde el tablero); nunca viene del cliente.
 */
function crearAcuerdoInterno_(data, sesion, ss, ubicacionForzada) {
  const hoja = obtenerHoja_(ss, HOJAS.ACUERDOS);
  const origen = data.origen === 'Minuta' ? 'Minuta' : 'Individual';
  const prefijo = origen === 'Minuta' ? 'ACU' : 'ACU-IND';
  const idAcuerdo = generarIDUnico_(HOJAS.ACUERDOS, prefijo);
  const now = formatDate_(new Date());

  const descripcion = validarDescripcion_(data.descripcionAcuerdo);
  // Sólo se guarda un título escrito por el usuario; si no, se deriva al presentar.
  const titulo = validarTitulo_(data.titulo);
  const tipo = String(data.tipo || 'Acuerdo').trim();
  validarTipoAcuerdo_(tipo);
  const prioridad = String(data.prioridad || 'Media').trim();
  validarPrioridad_(prioridad);
  const fechaLimite = data.fechaLimite ? validarFechaISO_(data.fechaLimite, 'fecha límite') : hoyISO_();
  const fechaInicio = data.fechaInicio ? validarFechaISO_(data.fechaInicio, 'fecha de inicio') : hoyISO_();
  if (fechaInicio > fechaLimite) {
    throw new Error('La fecha de inicio no puede ser posterior a la fecha límite.');
  }

  const estatus = String(data.estatus || ESTATUS.PENDIENTE).trim();
  validarEstatus_(estatus);
  const cerrado = ESTATUS_CERRADOS.indexOf(estatus) !== -1;
  if (cerrado && sesion.rol !== ROLES.ADMINISTRADOR) {
    throw new Error('Sólo un Administrador puede registrar un acuerdo ya cerrado.');
  }
  let avance = normalizarAvance_(data.avance);
  if (estatus === ESTATUS.CUMPLIDO) avance = 100;

  let subAsignadaStr = '';
  let jefAsignadasStr = '';
  if (sesion.rol === ROLES.ADMINISTRADOR) {
    subAsignadaStr = subdireccionesValidas_(data.subdireccionAsignada).join(', ');
    jefAsignadasStr = jefaturasValidas_(data.jefaturasAsignadas, subAsignadaStr).join(', ');
  } else if (sesion.rol === ROLES.OPERADOR) {
    // El Operador puede asignar subdirecciones del catálogo; si no selecciona ninguna se usa la suya.
    const subs = subdireccionesValidas_(data.subdireccionAsignada);
    subAsignadaStr = subs.length > 0 ? subs.join(', ') : (sesion.subdireccion || '');
    jefAsignadasStr = jefaturasValidas_(data.jefaturasAsignadas, subAsignadaStr).join(', ');
  }

  const ubicacion = ubicacionForzada || ubicacionPorDefecto_(data.idProyecto, origen, sesion.email);

  const fila = construirFila_(hoja.headers, {
    'ID_Plan': ubicacion.idPlan,
    'ID_Columna': ubicacion.idColumna,
    'Orden_Columna': ubicacion.orden,
    'Título': titulo,
    'ID_Acuerdo': idAcuerdo,
    'Folio_Minuta': origen === 'Minuta' ? (data.folioMinuta || '') : '',
    'Tipo': tipo,
    'Descripción_Acuerdo': descripcion,
    'Prioridad': prioridad,
    'Solicitantes': listaDesdeEntrada_(data.solicitantes).join(', '),
    'Responsables': listaDesdeEntrada_(data.responsables).join(', '),
    'Fecha_Límite': fechaLimite,
    'Subdirección_Asignada': subAsignadaStr,
    'Estatus': estatus,
    'Origen': origen,
    'Creado_Por': sesion.email,
    'Fecha_Creación': now,
    'Fecha_Modificación': now,
    'ID_Proyecto': String(data.idProyecto || '').trim(),
    'Jefaturas_Asignadas': jefAsignadasStr,
    'Fecha_Inicio': fechaInicio,
    'Avance': avance,
    'Fecha_Límite_Original': '',
    'Fecha_Cierre': cerrado ? now : '',
    'Cerrado_Por': cerrado ? sesion.email : '',
    'Último_Recordatorio': ''
  });
  hoja.sheet.appendRow(fila);
  invalidarTabla_(HOJAS.ACUERDOS);
  sincronizarAsignaciones_(idAcuerdo, correosDeLista_(listaDesdeEntrada_(data.responsables).join(', ')), sesion.email);

  // No se envían correos al crear (sólo al cumplir, recordatorios y minutas).
  return { success: true, idAcuerdo: idAcuerdo, message: 'Acuerdo creado correctamente.' };
}

function actualizarAcuerdo_(idAcuerdo, data) {
  const sesion = validarSesion_();
  if (sesion.rol === ROLES.LECTOR) {
    throw new Error('No tiene permisos para modificar acuerdos.');
  }
  return conBloqueo_(function () {
    return actualizarAcuerdoInterno_(sesion, idAcuerdo, data || {});
  }, 10000);
}

function valorCeldaComoTexto_(v) {
  return v instanceof Date ? formatDate_(v) : String(v === undefined || v === null ? '' : v).trim();
}

function actualizarAcuerdoInterno_(sesion, idAcuerdo, datosEntrada) {
  // Los valores null/undefined se tratan como "sin cambio".
  const data = {};
  Object.keys(datosEntrada || {}).forEach(function (k) {
    if (datosEntrada[k] !== null && datosEntrada[k] !== undefined) data[k] = datosEntrada[k];
  });

  // Autorización a nivel de objeto: el acuerdo debe ser visible para el usuario.
  obtenerAcuerdoAutorizado_(sesion, idAcuerdo);

  const ss = getSpreadsheet_();
  const hoja = obtenerHoja_(ss, HOJAS.ACUERDOS);
  const sheet = hoja.sheet;
  const rows = sheet.getDataRange().getValues();
  const headers = rows[0].map(h => String(h).trim());
  const col = function (nombre) { return headers.indexOf(nombre); };

  let rowIndex = -1;
  for (let i = 1; i < rows.length; i++) {
    if (String(rows[i][0]).trim() === String(idAcuerdo).trim()) {
      rowIndex = i + 1;
      break;
    }
  }
  if (rowIndex === -1) {
    throw new Error('Acuerdo no encontrado.');
  }
  const fila = rows[rowIndex - 1];
  const actual = function (nombre) { const i = col(nombre); return i === -1 ? '' : fila[i]; };

  // Control de concurrencia optimista.
  if (data.versionEsperada !== undefined && data.versionEsperada !== null && String(data.versionEsperada) !== '') {
    if (valorCeldaComoTexto_(actual('Fecha_Modificación')) !== String(data.versionEsperada).trim()) {
      throw new Error('Otra persona modificó este acuerdo mientras usted lo editaba. Recargue el acuerdo e intente de nuevo.');
    }
  }

  const now = formatDate_(new Date());
  const motivo = String(data.comentarioCambio || '').trim();
  if (motivo.length > COMENTARIO_MAX_LONGITUD) throw new Error('El comentario excede ' + COMENTARIO_MAX_LONGITUD + ' caracteres.');
  const cambios = {};
  const eventos = [];

  // --- Campos según rol ---
  if (sesion.rol === ROLES.ADMINISTRADOR) {
    if (data.tipo !== undefined) { validarTipoAcuerdo_(String(data.tipo).trim()); cambios['Tipo'] = String(data.tipo).trim(); }
    if (data.descripcionAcuerdo !== undefined) cambios['Descripción_Acuerdo'] = validarDescripcion_(data.descripcionAcuerdo);
    if (data.prioridad !== undefined) { validarPrioridad_(String(data.prioridad).trim()); cambios['Prioridad'] = String(data.prioridad).trim(); }
    if (data.solicitantes !== undefined) cambios['Solicitantes'] = listaDesdeEntrada_(data.solicitantes).join(', ');
    if (data.responsables !== undefined) {
      const nuevos = listaDesdeEntrada_(data.responsables).join(', ');
      // Sólo cuenta como cambio si el texto cambió: así editar una minuta no
      // borra las asignaciones hechas desde el tablero.
      if (nuevos !== valorCeldaComoTexto_(actual('Responsables'))) cambios['Responsables'] = nuevos;
    }
    if (data.idProyecto !== undefined) {
      const nuevoProyecto = String(data.idProyecto || '').trim();
      if (nuevoProyecto !== valorCeldaComoTexto_(actual('ID_Proyecto'))) {
        cambios['ID_Proyecto'] = nuevoProyecto;
        const ubicacion = ubicacionPorDefecto_(nuevoProyecto, valorCeldaComoTexto_(actual('Origen')), sesion.email);
        cambios['ID_Plan'] = ubicacion.idPlan;
        cambios['ID_Columna'] = ubicacion.idColumna;
        cambios['Orden_Columna'] = ubicacion.orden;
      }
    }
    if (data.titulo !== undefined) cambios['Título'] = validarTitulo_(data.titulo);
    if (data.fechaInicio !== undefined && data.fechaInicio !== '') cambios['Fecha_Inicio'] = validarFechaISO_(data.fechaInicio, 'fecha de inicio');

    if (data.fechaLimite !== undefined && data.fechaLimite !== '') {
      const nueva = validarFechaISO_(data.fechaLimite, 'fecha límite');
      const anterior = formatDateShort_(actual('Fecha_Límite'));
      if (nueva !== anterior) {
        cambios['Fecha_Límite'] = nueva;
        if (anterior && !formatDateShort_(actual('Fecha_Límite_Original'))) {
          cambios['Fecha_Límite_Original'] = anterior;
        }
        eventos.push({
          tipo: TIPOS_COMENTARIO.PRORROGA,
          texto: 'Fecha límite modificada: ' + (anterior || 'Sin fecha') + ' ➔ ' + nueva + (motivo ? '. Motivo: ' + motivo : '')
        });
      }
    }

    let subsFinal = valorCeldaComoTexto_(actual('Subdirección_Asignada'));
    if (data.subdireccionAsignada !== undefined) {
      subsFinal = subdireccionesValidas_(data.subdireccionAsignada).join(', ');
      cambios['Subdirección_Asignada'] = subsFinal;
    }
    if (data.jefaturasAsignadas !== undefined) {
      cambios['Jefaturas_Asignadas'] = jefaturasValidas_(data.jefaturasAsignadas, subsFinal).join(', ');
    }
  } else if (sesion.rol === ROLES.OPERADOR) {
    let subsFinal = valorCeldaComoTexto_(actual('Subdirección_Asignada'));
    if (data.subdireccionAsignada !== undefined) {
      const subs = subdireccionesValidas_(data.subdireccionAsignada);
      if (subs.length > 0) {
        subsFinal = subs.join(', ');
        cambios['Subdirección_Asignada'] = subsFinal;
      }
    }
    if (data.jefaturasAsignadas !== undefined) {
      cambios['Jefaturas_Asignadas'] = jefaturasValidas_(data.jefaturasAsignadas, subsFinal || sesion.subdireccion).join(', ');
    }
  }
  // Operador y Jefatura: sólo estatus, avance y (Operador) asignación.

  if (data.avance !== undefined && data.avance !== '') {
    cambios['Avance'] = normalizarAvance_(data.avance);
  }

  // --- Estatus con reglas de transición ---
  const estatusAnterior = valorCeldaComoTexto_(actual('Estatus'));
  let estatusNuevo = estatusAnterior;
  if (data.estatus !== undefined && String(data.estatus).trim() !== '' && String(data.estatus).trim() !== estatusAnterior) {
    estatusNuevo = String(data.estatus).trim();
    validarTransicion_(estatusAnterior, estatusNuevo, sesion, motivo);
    cambios['Estatus'] = estatusNuevo;

    if (ESTATUS_CERRADOS.indexOf(estatusNuevo) !== -1) {
      cambios['Fecha_Cierre'] = now;
      cambios['Cerrado_Por'] = sesion.email;
      if (estatusNuevo === ESTATUS.CUMPLIDO) cambios['Avance'] = 100;
    } else if (ESTATUS_CERRADOS.indexOf(estatusAnterior) !== -1) {
      // Reapertura
      cambios['Fecha_Cierre'] = '';
      cambios['Cerrado_Por'] = '';
    }
    eventos.unshift({
      tipo: TIPOS_COMENTARIO.ESTATUS,
      texto: 'Cambio de estatus: "' + (estatusAnterior || 'Sin estatus') + '" ➔ "' + estatusNuevo + '"' + (motivo ? '. Motivo: ' + motivo : '')
    });
  } else if (motivo && !eventos.length) {
    // Un comentario sin cambio de estatus ni de fecha se registra como comentario normal.
    eventos.push({ tipo: TIPOS_COMENTARIO.COMENTARIO, texto: motivo });
  }

  // --- Escritura ---
  Object.keys(cambios).forEach(function (nombre) {
    const i = col(nombre);
    if (i !== -1) sheet.getRange(rowIndex, i + 1).setValue(sanearCelda_(cambios[nombre]));
  });
  const iMod = col('Fecha_Modificación');
  if (iMod !== -1) sheet.getRange(rowIndex, iMod + 1).setValue(now);

  if (Object.prototype.hasOwnProperty.call(cambios, 'Responsables')) {
    sincronizarAsignaciones_(idAcuerdo, correosDeLista_(cambios['Responsables']), sesion.email);
  }

  eventos.forEach(function (ev) {
    registrarComentario_(ss, idAcuerdo, sesion.email, ev.texto, ev.tipo);
  });

  if (estatusNuevo !== estatusAnterior && estatusNuevo === ESTATUS.CUMPLIDO) {
    notificarAcuerdoCumplido_(idAcuerdo);
  }

  return { success: true, message: 'Acuerdo actualizado correctamente.' };
}

/** Registra un comentario o evento en la línea de tiempo del acuerdo. */
function registrarComentario_(ss, idAcuerdo, usuario, texto, tipo) {
  const hoja = obtenerHoja_(ss, HOJAS.COMENTARIOS_SEGUIMIENTO);
  const idCom = generarIDUnico_(HOJAS.COMENTARIOS_SEGUIMIENTO, 'COM');
  hoja.sheet.appendRow(construirFila_(hoja.headers, {
    'ID_Comentario': idCom,
    'ID_Acuerdo': String(idAcuerdo).trim(),
    'Usuario': usuario,
    'Fecha_Hora': formatDate_(new Date()),
    'Comentario': texto,
    'Tipo': tipo || TIPOS_COMENTARIO.COMENTARIO
  }));
  return idCom;
}

/** Correos de quienes deben enterarse de un acuerdo: subdirecciones/jefaturas asignadas y responsables. */
function destinatariosAcuerdo_(acuerdo, incluirCreador) {
  const usuarios = getSheetData_(HOJAS.USUARIOS);
  const subAsignadas = String(acuerdo.Subdirección_Asignada || '').split(',').map(s => s.trim()).filter(Boolean);
  const jefAsignadas = String(acuerdo.Jefaturas_Asignadas || '').split(',').map(s => s.trim()).filter(Boolean);
  const correos = [];
  const agregar = function (c) { const n = normalizarCorreo_(c); if (n && n.indexOf('@') > 0 && correos.indexOf(n) === -1) correos.push(n); };

  usuarios.forEach(u => {
    const matchSub = subAsignadas.indexOf(String(u.Subdirección).trim()) !== -1;
    const matchJef = u.Jefatura_Departamento && jefAsignadas.indexOf(String(u.Jefatura_Departamento).trim()) !== -1;
    if ((matchSub || matchJef) && esUsuarioActivo_(u)) agregar(u.Correo);
  });
  correosDeLista_(acuerdo.Responsables).forEach(agregar);
  asignadosDe_(acuerdo.ID_Acuerdo).forEach(agregar);
  if (incluirCreador) agregar(acuerdo.Creado_Por);
  return correos;
}

// --- ACCIÓN (b): Notificar únicamente cuando el estatus cambia a "Cumplido" ---
function notificarAcuerdoCumplido_(idAcuerdo) {
  const acuerdo = getSheetData_(HOJAS.ACUERDOS).find(a => String(a.ID_Acuerdo).trim() === String(idAcuerdo).trim());
  if (!acuerdo) return;

  const correos = destinatariosAcuerdo_(acuerdo, true);
  if (correos.length === 0) return;

  const asunto = `✅ Acuerdo Cumplido – ${acuerdo.ID_Acuerdo} – [${acuerdo.Prioridad}]`;
  const cuerpo = `
Estimado(a) equipo,

El siguiente acuerdo ha sido marcado como CUMPLIDO:

• ID / Folio: ${acuerdo.ID_Acuerdo} ${acuerdo.Folio_Minuta ? '(' + acuerdo.Folio_Minuta + ')' : ''}
• Descripción: ${acuerdo.Descripción_Acuerdo}
• Subdirección(es): ${acuerdo.Subdirección_Asignada}
• Jefatura(s): ${acuerdo.Jefaturas_Asignadas || 'Ninguna'}
• Responsables: ${acuerdo.Responsables}
• Fecha de Cierre: ${formatDateShort_(new Date())}

Atentamente,
Sistema de Acuerdos de Dirección
  `.trim();

  enviarCorreoCentralizado_({
    to: correos.join(', '),
    subject: asunto,
    body: cuerpo,
    idAcuerdo: idAcuerdo
  });
}

// --- COMENTARIOS DE SEGUIMIENTO ---
function agregarComentario_(idAcuerdo, comentario) {
  const sesion = validarSesion_();
  if (sesion.rol === ROLES.LECTOR) {
    throw new Error('Los usuarios Lectores no pueden añadir comentarios.');
  }
  if (typeof comentario !== 'string' || !comentario.trim()) {
    throw new Error('El comentario no puede estar vacío.');
  }
  const texto = comentario.trim();
  if (texto.length > COMENTARIO_MAX_LONGITUD) {
    throw new Error('El comentario excede ' + COMENTARIO_MAX_LONGITUD + ' caracteres.');
  }
  const acuerdo = obtenerAcuerdoAutorizado_(sesion, idAcuerdo);

  return conBloqueo_(function () {
    const ss = getSpreadsheet_();
    const idCom = registrarComentario_(ss, acuerdo.ID_Acuerdo, sesion.email, texto, TIPOS_COMENTARIO.COMENTARIO);
    return { success: true, idComentario: idCom, message: 'Comentario agregado.' };
  }, 10000);
}

function cuerpoRecordatorio_(acuerdo, encabezado) {
  return `
${encabezado}

• ID Acuerdo: ${acuerdo.ID_Acuerdo}
• Folio Minuta: ${acuerdo.Folio_Minuta || 'Individual'}
• Descripción: ${acuerdo.Descripción_Acuerdo}
• Subdirección Asignada: ${acuerdo.Subdirección_Asignada}
• Jefaturas Asignadas: ${acuerdo.Jefaturas_Asignadas || 'Ninguna'}
• Responsables: ${acuerdo.Responsables}
• Prioridad: ${acuerdo.Prioridad}
• Estatus Actual: ${acuerdo.Estatus}
• Avance: ${presentarAcuerdo_(acuerdo).Avance}%
• Fecha Límite: ${formatDateShort_(acuerdo.Fecha_Límite)}

Estimados responsables, se les solicita atentamente revisar el avance de este acuerdo.

Atentamente,
Sistema de Acuerdos de Dirección
  `.trim();
}

function marcarUltimoRecordatorio_(ss, idAcuerdo) {
  const hoja = obtenerHoja_(ss, HOJAS.ACUERDOS);
  const col = hoja.headers.indexOf('Último_Recordatorio');
  if (col === -1) return;
  const ids = hoja.sheet.getRange(2, 1, Math.max(hoja.sheet.getLastRow() - 1, 1), 1).getValues();
  for (let i = 0; i < ids.length; i++) {
    if (String(ids[i][0]).trim() === String(idAcuerdo).trim()) {
      hoja.sheet.getRange(i + 2, col + 1).setValue(hoyISO_());
      return;
    }
  }
}

// --- ACCIÓN (c): ENVIAR RECORDATORIO MANUAL DESDE DETALLE DE ACUERDO ---
function enviarRecordatorioManualAcuerdo_(idAcuerdo) {
  const sesion = validarSesion_();
  if (sesion.rol === ROLES.JEFATURA || sesion.rol === ROLES.LECTOR) {
    throw new Error('No tiene permisos para enviar recordatorios de acuerdos.');
  }
  const acuerdo = obtenerAcuerdoAutorizado_(sesion, idAcuerdo);
  if (ESTATUS_CERRADOS.indexOf(String(acuerdo.Estatus).trim()) !== -1) {
    throw new Error('El acuerdo ya está cerrado; no se envían recordatorios.');
  }

  const cache = CacheService.getScriptCache();
  const claveEspera = 'RECORDATORIO_MANUAL_' + String(acuerdo.ID_Acuerdo).trim();
  if (cache.get(claveEspera)) {
    throw new Error('Ya se envió un recordatorio de este acuerdo hace poco. Espere unos minutos antes de reenviarlo.');
  }

  const correos = destinatariosAcuerdo_(acuerdo, false);
  if (correos.length === 0) {
    throw new Error('No hay usuarios activos registrados en las subdirecciones/jefaturas asignadas ni responsables con correo.');
  }
  const destinatariosStr = correos.join(', ');

  const res = enviarCorreoCentralizado_({
    to: destinatariosStr,
    subject: `⚠️ RECORDATORIO DE ACUERDO: ${acuerdo.ID_Acuerdo} – [${acuerdo.Prioridad}]`,
    body: cuerpoRecordatorio_(acuerdo, '⚠️ RECORDATORIO MANUAL DE SEGUIMIENTO DE ACUERDO'),
    idAcuerdo: acuerdo.ID_Acuerdo
  });
  if (!res.success) {
    throw new Error(res.error || 'Error al enviar recordatorio');
  }
  cache.put(claveEspera, '1', RECORDATORIO_MANUAL_ESPERA_SEG);

  conBloqueo_(function () {
    const ss = getSpreadsheet_();
    registrarComentario_(ss, acuerdo.ID_Acuerdo, sesion.email, 'Recordatorio enviado a responsables: ' + destinatariosStr, TIPOS_COMENTARIO.RECORDATORIO);
    marcarUltimoRecordatorio_(ss, acuerdo.ID_Acuerdo);
  }, 10000);

  return { success: true, message: `Recordatorio enviado a los responsables (${destinatariosStr}).` };
}

// --- RECORDATORIOS AUTOMÁTICOS (activador diario opcional) ---

function diasHasta_(fechaISO) {
  if (!esFechaISO_(fechaISO)) return null;
  const p = String(fechaISO).split('-').map(Number);
  const h = hoyISO_().split('-').map(Number);
  const objetivo = Date.UTC(p[0], p[1] - 1, p[2]);
  const hoy = Date.UTC(h[0], h[1] - 1, h[2]);
  return Math.round((objetivo - hoy) / 86400000);
}

/**
 * Manejador del activador diario. Es pública porque los activadores sólo
 * pueden invocar funciones públicas, pero sólo se ejecuta si la llama un
 * activador real del proyecto o la cuenta propietaria desde el editor.
 */
function procesarRecordatorios(e) {
  let autorizado = false;
  if (e && e.triggerUid) {
    autorizado = ScriptApp.getProjectTriggers().some(function (t) {
      return t.getUniqueId() === String(e.triggerUid) && t.getHandlerFunction() === 'procesarRecordatorios';
    });
  }
  if (!autorizado) exigirEjecucionDesdeEditor_();
  return conBloqueo_(procesarRecordatoriosInterno_, 30000);
}

function procesarRecordatoriosInterno_() {
  const ss = getSpreadsheet_();
  const hoy = hoyISO_();
  const acuerdos = getSheetData_(HOJAS.ACUERDOS);
  let enviados = 0;
  let omitidos = 0;

  for (let i = 0; i < acuerdos.length; i++) {
    if (enviados >= RECORDATORIO_MAX_POR_EJECUCION) break;
    const a = acuerdos[i];
    if (!String(a.ID_Acuerdo || '').trim()) continue;
    if (ESTATUS_CERRADOS.indexOf(String(a.Estatus).trim()) !== -1) continue;
    const dias = diasHasta_(formatDateShort_(a.Fecha_Límite));
    if (dias === null || dias > RECORDATORIO_DIAS_ANTICIPACION) continue;
    if (formatDateShort_(a.Último_Recordatorio) === hoy) continue;

    const correos = destinatariosAcuerdo_(a, false);
    if (correos.length === 0) { omitidos++; continue; }

    const situacion = dias < 0 ? `VENCIDO hace ${Math.abs(dias)} día(s)` : (dias === 0 ? 'VENCE HOY' : `vence en ${dias} día(s)`);
    const res = enviarCorreoCentralizado_({
      to: correos.join(', '),
      subject: `⏰ Acuerdo ${a.ID_Acuerdo} – ${situacion} – [${a.Prioridad}]`,
      body: cuerpoRecordatorio_(a, `⏰ RECORDATORIO AUTOMÁTICO: el acuerdo ${situacion}.`),
      idAcuerdo: a.ID_Acuerdo
    });
    if (res.success) {
      registrarComentario_(ss, a.ID_Acuerdo, 'Sistema (automático)', 'Recordatorio automático enviado (' + situacion + ') a: ' + correos.join(', '), TIPOS_COMENTARIO.RECORDATORIO);
      marcarUltimoRecordatorio_(ss, a.ID_Acuerdo);
      enviados++;
    }
  }
  const resumen = 'Recordatorios enviados: ' + enviados + '. Sin destinatarios: ' + omitidos + '.';
  console.log(resumen);
  return resumen;
}

/** Ejecutar desde el editor para activar el envío diario (8:00 h). */
function activarRecordatoriosAutomaticos() {
  exigirEjecucionDesdeEditor_();
  eliminarTriggersRecordatorios_();
  ScriptApp.newTrigger('procesarRecordatorios').timeBased().everyDays(1).atHour(8).create();
  return 'Recordatorios automáticos activados (diario, 8:00 h).';
}

/** Ejecutar desde el editor para desactivar el envío diario. */
function desactivarRecordatoriosAutomaticos() {
  exigirEjecucionDesdeEditor_();
  eliminarTriggersRecordatorios_();
  return 'Recordatorios automáticos desactivados.';
}

// ==========================================
// GESTIÓN DE USUARIOS Y CATÁLOGOS (ADMIN)
// ==========================================

function publicoDeUsuario_(usuario) {
  return {
    Correo: String(usuario.Correo || '').trim(),
    Nombre: String(usuario.Nombre || '').trim(),
    Rol: String(usuario.Rol || '').trim(),
    Subdirección: String(usuario.Subdirección || '').trim(),
    Activo: String(usuario.Activo || '').trim(),
    Jefatura_Departamento: String(usuario.Jefatura_Departamento || '').trim(),
    TieneContrasena: !!String(usuario.Contrasena_Hash || '').trim()
  };
}

function listarUsuarios_() {
  const sesion = validarSesion_();
  const usuarios = getSheetData_(HOJAS.USUARIOS).map(publicoDeUsuario_);
  if (sesion.rol === ROLES.ADMINISTRADOR) {
    return usuarios;
  }
  return usuarios.filter(function (u) {
    return normalizarCorreo_(u.Correo) === normalizarCorreo_(sesion.email);
  });
}

function guardarUsuario_(data) {
  const sesion = validarSesion_();
  if (sesion.rol !== ROLES.ADMINISTRADOR) {
    throw new Error('Solo los Administradores pueden gestionar usuarios.');
  }
  if (!data || !data.correo || !String(data.correo).trim()) {
    throw new Error('El correo electrónico es obligatorio.');
  }

  const correoNorm = normalizarCorreo_(data.correo);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correoNorm)) {
    throw new Error('Ingrese un correo electrónico válido.');
  }

  const rol = String(data.rol || ROLES.OPERADOR).trim();
  if (Object.values(ROLES).indexOf(rol) === -1) {
    throw new Error('Rol no válido.');
  }
  const activo = String(data.activo || 'Sí').trim();
  if (['Sí', 'No'].indexOf(activo) === -1) {
    throw new Error('El estado debe ser "Sí" o "No".');
  }
  if (normalizarCorreo_(data.correo) === normalizarCorreo_(sesion.email) && (activo === 'No' || rol !== ROLES.ADMINISTRADOR)) {
    throw new Error('No puede desactivar ni quitar el rol de Administrador a su propia cuenta.');
  }

  return conBloqueo_(function () {
    const sheet = obtenerHojaUsuarios_();
    const headers = obtenerEncabezados_(sheet);
    const idx = indiceEncabezados_(headers);
    const rows = sheet.getDataRange().getValues();

    let rowIndex = -1;
    for (let i = 1; i < rows.length; i++) {
      if (normalizarCorreo_(rows[i][idx.Correo]) === correoNorm) {
        rowIndex = i + 1;
        break;
      }
    }

    if (rowIndex !== -1) {
      // Al editar nunca se tocan las columnas de contraseña.
      sheet.getRange(rowIndex, idx.Nombre + 1).setValue(sanearCelda_(String(data.nombre || '')));
      sheet.getRange(rowIndex, idx.Rol + 1).setValue(rol);
      sheet.getRange(rowIndex, idx.Subdirección + 1).setValue(sanearCelda_(String(data.subdireccion || '')));
      sheet.getRange(rowIndex, idx.Activo + 1).setValue(activo);
      sheet.getRange(rowIndex, idx.Jefatura_Departamento + 1).setValue(sanearCelda_(String(data.jefaturaDepartamento || '')));
      invalidarCacheUsuario_(correoNorm);

      if (activo === 'No') {
        eliminarSesionesDeUsuario_(correoNorm);
      }
      return { success: true, message: 'Usuario actualizado correctamente.' };
    }

    const contrasenaTemporal = generarContrasenaTemporal_();
    const fila = new Array(headers.length).fill('');
    fila[idx.Correo] = String(data.correo).trim();
    fila[idx.Nombre] = data.nombre || '';
    fila[idx.Rol] = rol;
    fila[idx.Subdirección] = data.subdireccion || '';
    fila[idx.Activo] = activo;
    fila[idx.Jefatura_Departamento] = data.jefaturaDepartamento || '';
    fila[idx.Contrasena_Hash] = generarHashContrasena_(contrasenaTemporal);
    fila[idx.Contrasena_Actualizada] = ahoraTexto_();
    sheet.appendRow(sanearFila_(fila));
    invalidarCacheUsuario_(correoNorm);

    return {
      success: true,
      message: 'Usuario registrado correctamente. Comparta la contraseña temporal por un canal seguro.',
      correo: String(data.correo).trim(),
      contrasenaTemporal: contrasenaTemporal
    };
  }, 10000);
}

function eliminarUsuario_(email) {
  const sesion = validarSesion_();
  if (sesion.rol !== ROLES.ADMINISTRADOR) {
    throw new Error('Solo los Administradores pueden eliminar usuarios.');
  }

  const correoNorm = normalizarCorreo_(email);
  if (correoNorm === normalizarCorreo_(sesion.email)) {
    throw new Error('No puede eliminar su propia cuenta activa.');
  }

  return conBloqueo_(function () {
    const sheet = obtenerHojaUsuarios_();
    const headers = obtenerEncabezados_(sheet);
    const idx = indiceEncabezados_(headers);
    const rows = sheet.getDataRange().getValues();

    for (let i = 1; i < rows.length; i++) {
      if (normalizarCorreo_(rows[i][idx.Correo]) === correoNorm) {
        sheet.deleteRow(i + 1);
        invalidarCacheUsuario_(correoNorm);
        eliminarSesionesDeUsuario_(correoNorm);
        return { success: true, message: 'Usuario eliminado.' };
      }
    }
    throw new Error('Usuario no encontrado.');
  }, 10000);
}

function restablecerContrasena_(email) {
  const sesion = validarSesion_();
  if (sesion.rol !== ROLES.ADMINISTRADOR) {
    throw new Error('Solo los Administradores pueden restablecer contraseñas.');
  }

  const correoNorm = normalizarCorreo_(email);
  if (!correoNorm) {
    throw new Error('Correo electrónico no válido.');
  }

  return conBloqueo_(function () {
    const sheet = obtenerHojaUsuarios_();
    const headers = obtenerEncabezados_(sheet);
    const idx = indiceEncabezados_(headers);
    const rows = sheet.getDataRange().getValues();

    let rowIndex = -1;
    for (let i = 1; i < rows.length; i++) {
      if (normalizarCorreo_(rows[i][idx.Correo]) === correoNorm) {
        rowIndex = i + 1;
        break;
      }
    }
    if (rowIndex === -1) {
      throw new Error('Usuario no encontrado.');
    }

    const contrasenaTemporal = generarContrasenaTemporal_();
    sheet.getRange(rowIndex, idx.Contrasena_Hash + 1).setValue(generarHashContrasena_(contrasenaTemporal));
    sheet.getRange(rowIndex, idx.Contrasena_Actualizada + 1).setValue(ahoraTexto_());

    invalidarCacheUsuario_(correoNorm);
    // Un restablecimiento invalida cualquier sesión abierta de ese usuario.
    eliminarSesionesDeUsuario_(correoNorm);

    return {
      success: true,
      message: 'Contraseña restablecida. Comparta la contraseña temporal por un canal seguro.',
      correo: String(rows[rowIndex - 1][idx.Correo]).trim(),
      contrasenaTemporal: contrasenaTemporal
    };
  }, 10000);
}

/**
 * Genera contraseñas para los usuarios que aún no tienen una. Desde la Web
 * App sólo puede invocarla un Administrador con sesión válida.
 */
function generarCredencialesUsuariosExistentes_() {
  const sesion = validarSesion_();
  if (sesion.rol !== ROLES.ADMINISTRADOR) {
    throw new Error('Solo los Administradores pueden generar credenciales.');
  }
  return generarCredencialesPendientes_();
}

function generarCredencialesPendientes_() {
  return conBloqueo_(function () {
    const sheet = obtenerHojaUsuarios_();
    const headers = obtenerEncabezados_(sheet);
    const idx = indiceEncabezados_(headers);
    const lastRow = sheet.getLastRow();
    if (lastRow <= 1) {
      return { success: true, message: 'No hay usuarios registrados.', credenciales: [] };
    }

    const rows = sheet.getRange(2, 1, lastRow - 1, headers.length).getValues();
    const credenciales = [];

    for (let i = 0; i < rows.length; i++) {
      const correo = String(rows[i][idx.Correo] || '').trim();
      if (!correo) continue;
      if (String(rows[i][idx.Contrasena_Hash] || '').trim()) continue;

      const contrasenaTemporal = generarContrasenaTemporal_();
      const fila = i + 2;
      sheet.getRange(fila, idx.Contrasena_Hash + 1).setValue(generarHashContrasena_(contrasenaTemporal));
      sheet.getRange(fila, idx.Contrasena_Actualizada + 1).setValue(ahoraTexto_());

      credenciales.push({
        correo: correo,
        nombre: String(rows[i][idx.Nombre] || '').trim(),
        contrasena: contrasenaTemporal
      });
      invalidarCacheUsuario_(correo);
    }

    if (credenciales.length === 0) {
      return { success: true, message: 'Todos los usuarios ya tienen una contraseña configurada.', credenciales: [] };
    }

    return {
      success: true,
      message: 'Se generaron ' + credenciales.length + ' credenciales temporales. Compártalas por un canal seguro.',
      credenciales: credenciales
    };
  }, 10000);
}

/**
 * Acceso inicial / recuperación del Administrador principal. Ejecutar desde
 * el editor de Apps Script (bloqueada para la Web App). Garantiza que el
 * Administrador principal exista y esté activo, le asigna una contraseña
 * ALEATORIA nueva y genera las contraseñas pendientes del resto de usuarios.
 * Todas se muestran únicamente en el registro de ejecución.
 */
function ingresoInicialAdministrador() {
  exigirEjecucionDesdeEditor_();
  const admin = obtenerDatosAdministradorInicial_();
  const contrasenaAdmin = generarContrasenaTemporal_();
  asegurarAdministradorInicial_(admin, contrasenaAdmin);

  const resultado = generarCredencialesPendientes_();
  const credenciales = (resultado.credenciales || []).slice();

  console.log('=== ACCESO INICIAL AL SISTEMA ===');
  console.log('Administrador principal: ' + admin.correo + ' | ' + contrasenaAdmin);
  console.log('Cámbiela desde Usuarios → Restablecer contraseña si lo desea.');
  if (credenciales.length > 0) {
    console.log('=== CREDENCIALES TEMPORALES DEL RESTO DE USUARIOS ===');
    credenciales.forEach(function (credencial) {
      console.log(credencial.correo + ' | ' + credencial.contrasena);
    });
  }
  return 'Acceso inicial generado. Revise el registro de ejecución.';
}

function asegurarAdministradorInicial_(admin, contrasena) {
  return conBloqueo_(function () {
    const sheet = obtenerHojaUsuarios_();
    const headers = obtenerEncabezados_(sheet);
    const idx = indiceEncabezados_(headers);
    const rows = sheet.getDataRange().getValues();
    const hash = generarHashContrasena_(contrasena);

    let rowIndex = -1;
    for (let i = 1; i < rows.length; i++) {
      if (normalizarCorreo_(rows[i][idx.Correo]) === admin.correo) {
        rowIndex = i + 1;
        break;
      }
    }

    if (rowIndex === -1) {
      const fila = new Array(headers.length).fill('');
      fila[idx.Correo] = admin.correo;
      fila[idx.Nombre] = admin.nombre;
      fila[idx.Rol] = ROLES.ADMINISTRADOR;
      fila[idx.Subdirección] = ADMIN_INICIAL_SUBDIRECCION;
      fila[idx.Activo] = 'Sí';
      fila[idx.Jefatura_Departamento] = '';
      fila[idx.Contrasena_Hash] = hash;
      fila[idx.Contrasena_Actualizada] = ahoraTexto_();
      sheet.appendRow(sanearFila_(fila));
    } else {
      // Se conservan nombre y subdirección; se garantiza rol, estado y nueva contraseña.
      sheet.getRange(rowIndex, idx.Rol + 1).setValue(ROLES.ADMINISTRADOR);
      sheet.getRange(rowIndex, idx.Activo + 1).setValue('Sí');
      sheet.getRange(rowIndex, idx.Contrasena_Hash + 1).setValue(hash);
      sheet.getRange(rowIndex, idx.Contrasena_Actualizada + 1).setValue(ahoraTexto_());
    }

    invalidarCacheUsuario_(admin.correo);
    eliminarSesionesDeUsuario_(admin.correo);
    return true;
  }, 10000);
}

// --- CATÁLOGOS ---
function obtenerCatalogos_() {
  validarSesion_();
  const catData = getSheetData_(HOJAS.CATALOGOS);
  const result = {
    Dependencia: [],
    Subdirección: [],
    Jefatura: [],
    Etapa: [],
    Prioridad: [],
    Estatus: [],
    Organigrama: []
  };

  catData.forEach(item => {
    const tipo = String(item.Tipo).trim();
    const valor = String(item.Valor).trim();
    const padre = String(item.Padre || '').trim();

    if (result[tipo] && valor) {
      if (!result[tipo].includes(valor)) {
        result[tipo].push(valor);
      }
    }

    if (tipo === 'Jefatura' && valor) {
      result.Organigrama.push({ jefatura: valor, subdireccion: padre });
    }
  });

  return result;
}

function guardarCatalogoItem_(tipo, valor, padre = '') {
  const sesion = validarSesion_();
  if (sesion.rol !== ROLES.ADMINISTRADOR) {
    throw new Error('Solo los Administradores pueden modificar catálogos.');
  }

  if (!tipo || typeof valor !== 'string' || !valor.trim()) {
    throw new Error('Tipo y valor son obligatorios.');
  }
  if (TIPOS_CATALOGO.indexOf(tipo) === -1) {
    throw new Error('Tipo de catálogo no válido.');
  }
  if (tipo === 'Jefatura') {
    const padreNorm = String(padre || '').trim();
    const subs = getSheetData_(HOJAS.CATALOGOS)
      .filter(function (c) { return String(c.Tipo).trim() === 'Subdirección'; })
      .map(function (c) { return String(c.Valor).trim(); });
    if (subs.indexOf(padreNorm) === -1) {
      throw new Error('Una Jefatura debe depender de una Subdirección existente.');
    }
  }

  return conBloqueo_(function () {
    const ss = getSpreadsheet_();
    const sheet = ss.getSheetByName(HOJAS.CATALOGOS);
    const rows = sheet.getDataRange().getValues();

    const valorNorm = valor.trim().toLowerCase();
    for (let i = 1; i < rows.length; i++) {
      if (String(rows[i][0]).trim() === tipo && String(rows[i][1]).trim().toLowerCase() === valorNorm) {
        throw new Error('Ese valor ya existe en el catálogo.');
      }
    }

    sheet.appendRow(sanearFila_([tipo, valor.trim(), padre ? String(padre).trim() : '']));
    return { success: true, message: 'Item agregado al catálogo.' };
  }, 10000);
}

function eliminarCatalogoItem_(tipo, valor) {
  const sesion = validarSesion_();
  if (sesion.rol !== ROLES.ADMINISTRADOR) {
    throw new Error('Solo los Administradores pueden modificar catálogos.');
  }
  if (tipo === 'Estatus' && Object.keys(ESTATUS).map(function (k) { return ESTATUS[k]; }).indexOf(valor) !== -1) {
    throw new Error('Los estatus base (Pendiente, En Proceso, Cumplido, Cancelado) no pueden eliminarse.');
  }

  return conBloqueo_(function () {
    const ss = getSpreadsheet_();
    const sheet = ss.getSheetByName(HOJAS.CATALOGOS);
    const rows = sheet.getDataRange().getValues();

    for (let i = 1; i < rows.length; i++) {
      if (String(rows[i][0]).trim() === tipo && String(rows[i][1]).trim() === valor) {
        sheet.deleteRow(i + 1);
        return { success: true, message: 'Item eliminado del catálogo.' };
      }
    }
    throw new Error('Item no encontrado en el catálogo.');
  }, 10000);
}

// ==========================================
// DASHBOARD & KPIS
// ==========================================
function obtenerKPIsDashboard_() {
  const sesion = validarSesion_();
  const acuerdos = listarAcuerdos_();
  const proyectos = listarProyectos_();
  const minutas = listarMinutas_();
  const resumen = resumenPlanesKPIs_(sesion);

  const totalProyectos = proyectos.length;
  const totalMinutas = minutas.length;
  const totalAcuerdos = acuerdos.length;

  let pendientes = 0;
  let enProceso = 0;
  let cumplidos = 0;
  let cancelados = 0;
  let porVencer = 0;
  let vencidos = 0;

  const porSubdireccion = {};
  const desglosePorSubdireccion = {};

  acuerdos.forEach(a => {
    const est = String(a.Estatus).trim();
    if (est === 'Pendiente') pendientes++;
    else if (est === 'En Proceso') enProceso++;
    else if (est === 'Cumplido') cumplidos++;
    else if (est === 'Cancelado') cancelados++;

    const subs = String(a.Subdirección_Asignada || 'Sin Asignar').split(',').map(s => s.trim()).filter(Boolean);
    const subsArray = subs.length > 0 ? subs : ['Sin Asignar'];

    subsArray.forEach(sub => {
      porSubdireccion[sub] = (porSubdireccion[sub] || 0) + 1;

      if (!desglosePorSubdireccion[sub]) {
        desglosePorSubdireccion[sub] = {
          subdireccion: sub,
          total: 0,
          atendidos: 0,
          enProceso: 0,
          pendientes: 0,
          cancelados: 0
        };
      }
      desglosePorSubdireccion[sub].total++;
      if (est === 'Cumplido') {
        desglosePorSubdireccion[sub].atendidos++;
      } else if (est === 'En Proceso') {
        desglosePorSubdireccion[sub].enProceso++;
      } else if (est === 'Pendiente') {
        desglosePorSubdireccion[sub].pendientes++;
      } else if (est === 'Cancelado') {
        desglosePorSubdireccion[sub].cancelados++;
      }
    });

    if (ESTATUS_CERRADOS.indexOf(est) === -1) {
      const diffDias = diasHasta_(formatDateShort_(a.Fecha_Límite));
      if (diffDias !== null) {
        if (diffDias < 0) {
          vencidos++;
        } else if (diffDias <= RECORDATORIO_DIAS_ANTICIPACION) {
          porVencer++;
        }
      }
    }
  });

  return {
    totalProyectos,
    totalMinutas,
    totalAcuerdos,
    pendientes,
    enProceso,
    cumplidos,
    cancelados,
    porVencer,
    vencidos,
    porSubdireccion,
    desglosePorSubdireccion,
    planesActivos: resumen.planesActivos,
    porPlan: resumen.porPlan
  };
}

/**
 * Tareas visibles por plan activo (máximo 10, ordenado por abiertas) y número de
 * planes activos que el usuario puede ver. Misma visibilidad que listarPlanes_.
 */
function resumenPlanesKPIs_(sesion) {
  const grupos = tareasVisiblesPorPlan_(sesion);
  const planes = tabla_(HOJAS.PLANES).filas()
    .filter(function (p) { return String(p.Estatus).trim() !== 'Archivado'; })
    .filter(function (p) { return puedeVerPlan_(p, sesion, grupos); });
  const porPlan = planes.map(function (p) {
    const tareas = grupos[p.ID_Plan] || [];
    const abiertas = tareas.filter(function (a) { return ESTATUS_CERRADOS.indexOf(String(a.Estatus).trim()) === -1; });
    return {
      ID_Plan: p.ID_Plan, Nombre: String(p.Nombre), Color: p.Color,
      abiertas: abiertas.length,
      vencidas: abiertas.filter(function (a) { const d = diasHasta_(formatDateShort_(a.Fecha_Límite)); return d !== null && d < 0; }).length,
      cumplidas: tareas.filter(function (a) { return String(a.Estatus).trim() === ESTATUS.CUMPLIDO; }).length
    };
  })
    .filter(function (p) { return p.abiertas + p.vencidas + p.cumplidas > 0; })
    .sort(function (a, b) { return (b.abiertas - a.abiertas) || String(a.Nombre).localeCompare(String(b.Nombre), 'es'); })
    .slice(0, 10);
  return { planesActivos: planes.length, porPlan: porPlan };
}

function obtenerKPIsAdminDashboard_() {
  const sesion = validarSesion_();
  if (sesion.rol !== ROLES.ADMINISTRADOR) {
    throw new Error('El Dashboard de Administración es exclusivo para el rol Administrador.');
  }

  const acuerdos = getSheetData_(HOJAS.ACUERDOS);

  const respStats = {};

  acuerdos.forEach(a => {
    const est = String(a.Estatus).trim();
    const resps = String(a.Responsables || 'Sin Asignar').split(',').map(r => r.trim());

    resps.forEach(r => {
      if (!r) return;
      if (!respStats[r]) {
        respStats[r] = {
          responsable: r,
          totalAsignados: 0,
          cerrados: 0,
          pendientesEnProceso: 0,
          tiempoCumplimientoDiasSum: 0,
          tiempoCumplimientoCount: 0
        };
      }

      respStats[r].totalAsignados++;
      if (est === 'Cumplido') {
        respStats[r].cerrados++;

        const fechaCierre = a.Fecha_Cierre || a.Fecha_Modificación; // registros previos sin Fecha_Cierre
        if (a.Fecha_Creación && fechaCierre) {
          const fCrea = new Date(String(a.Fecha_Creación).replace(' ', 'T'));
          const fMod = new Date(String(fechaCierre).replace(' ', 'T'));
          if (!isNaN(fCrea.getTime()) && !isNaN(fMod.getTime()) && fMod >= fCrea) {
            const diffDias = (fMod.getTime() - fCrea.getTime()) / (1000 * 60 * 60 * 24);
            respStats[r].tiempoCumplimientoDiasSum += diffDias;
            respStats[r].tiempoCumplimientoCount++;
          }
        }
      } else if (est === 'Pendiente' || est === 'En Proceso') {
        respStats[r].pendientesEnProceso++;
      }
    });
  });

  const tablaProductividad = Object.values(respStats).map(st => {
    const eficiencia = st.totalAsignados > 0 ? Math.round((st.cerrados / st.totalAsignados) * 100) : 0;
    const tiempoPromedioDias = st.tiempoCumplimientoCount > 0 ? (st.tiempoCumplimientoDiasSum / st.tiempoCumplimientoCount).toFixed(1) : 'N/A';
    return {
      responsable: st.responsable,
      totalAsignados: st.totalAsignados,
      cerrados: st.cerrados,
      cargaActual: st.pendientesEnProceso,
      eficiencia: eficiencia,
      tiempoPromedioDias: tiempoPromedioDias
    };
  });

  const atendidosPorMes = {};
  acuerdos.forEach(a => {
    if (String(a.Estatus).trim() === 'Cumplido') {
      const fechaRef = a.Fecha_Cierre || a.Fecha_Modificación || a.Fecha_Creación;
      if (fechaRef) {
        let mesClave = 'S/F';
        if (typeof fechaRef === 'string') {
          mesClave = fechaRef.substring(0, 7);
        } else if (fechaRef instanceof Date) {
          mesClave = formatDateShort_(fechaRef).substring(0, 7);
        }
        atendidosPorMes[mesClave] = (atendidosPorMes[mesClave] || 0) + 1;
      }
    }
  });

  const totalCerradosGeneral = acuerdos.filter(a => String(a.Estatus).trim() === 'Cumplido').length;
  const eficienciaGeneral = acuerdos.length > 0 ? Math.round((totalCerradosGeneral / acuerdos.length) * 100) : 0;

  return {
    tablaProductividad,
    atendidosPorMes,
    eficienciaGeneral,
    totalAcuerdosGeneral: acuerdos.length,
    totalCerradosGeneral
  };
}
