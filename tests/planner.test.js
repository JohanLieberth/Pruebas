/**
 * Pruebas del Planner (Fase 1): esquema, asignaciones, planes y columnas.
 */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { crearSimulador } = require('./simulador-gas');
const { sistemaConUsuarios, crearAcuerdoAdmin } = require('./ayudantes');

const ESQUEMA_PLANNER = {
  Planes: ['ID_Plan', 'Nombre', 'Descripción', 'Color', 'Origen', 'ID_Proyecto', 'Estatus', 'Creado_Por', 'Fecha_Creación'],
  Columnas: ['ID_Columna', 'ID_Plan', 'Nombre', 'Orden'],
  Miembros_Plan: ['ID_Plan', 'Tipo', 'Valor', 'Rol_Plan'],
  Asignaciones: ['ID_Acuerdo', 'Correo', 'Fecha_Asignación', 'Asignado_Por'],
  Checklist: ['ID_Item', 'ID_Acuerdo', 'Texto', 'Completado', 'Orden', 'Completado_Por', 'Fecha_Completado'],
  Etiquetas: ['ID_Etiqueta', 'ID_Plan', 'Nombre', 'Color'],
  Etiquetas_Tarea: ['ID_Acuerdo', 'ID_Etiqueta'],
  Adjuntos: ['ID_Adjunto', 'ID_Acuerdo', 'Nombre', 'ID_Archivo_Drive', 'Tamaño', 'Subido_Por', 'Fecha']
};

// ---------------------------------------------------------------
// Tarea 2: esquema
// ---------------------------------------------------------------
test('setup crea las hojas del planner con sus encabezados', () => {
  const sim = crearSimulador();
  sim.comoEditor();
  sim.ctx.setup();
  for (const [hoja, encabezados] of Object.entries(ESQUEMA_PLANNER)) {
    assert.ok(sim.hoja(hoja), 'falta la hoja ' + hoja);
    assert.deepEqual(Array.from(sim.hoja(hoja).datos[0]), encabezados, hoja);
  }
  const acu = Array.from(sim.hoja('Acuerdos').datos[0]);
  assert.deepEqual(acu.slice(-4), ['ID_Plan', 'ID_Columna', 'Orden_Columna', 'Título']);
});

test('setup sobre una base existente agrega columnas sin perder datos', () => {
  const sim = crearSimulador();
  sim.comoEditor();
  const ss = sim.ctx.SpreadsheetApp.getActiveSpreadsheet();
  const viejos = ['ID_Acuerdo', 'Folio_Minuta', 'Tipo', 'Descripción_Acuerdo'];
  ss.insertSheet('Acuerdos').appendRow(viejos);
  sim.hoja('Acuerdos').appendRow(['ACU-VIEJO-001', '', 'Acuerdo', 'Algo previo']);
  sim.ctx.setup();
  assert.equal(sim.hoja('Acuerdos').datos[1][0], 'ACU-VIEJO-001');
  assert.ok(sim.hoja('Acuerdos').datos[0].includes('Título'));
});
