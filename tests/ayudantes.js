/**
 * Ayudantes compartidos por las pruebas: sistema inicializado con usuarios
 * de cada rol y creación rápida de acuerdos.
 */
'use strict';
const { crearSimulador } = require('./simulador-gas');

/** Crea un sistema inicializado con usuarios de cada rol y devuelve sus tokens. */
function sistemaConUsuarios() {
  const sim = crearSimulador();
  sim.comoEditor();
  sim.ctx.setup();
  sim.ctx.ingresoInicialAdministrador();
  sim.comoVisitante();

  const linea = sim.logs.find(l => l.startsWith('Administrador principal: '));
  const passAdmin = linea.split(' | ')[1];
  const admin = sim.llamar('login', [sim.propietario, passAdmin]);

  const crear = (correo, nombre, rol, subdireccion, jefatura) => {
    const r = sim.llamar('guardarUsuario', [{ correo, nombre, rol, subdireccion, activo: 'Sí', jefaturaDepartamento: jefatura || '' }], admin.token);
    return sim.llamar('login', [correo, r.contrasenaTemporal]).token;
  };
  const tokens = {
    admin: admin.token,
    operadorA: crear('op.a@ejemplo.com', 'Operador A', 'Operador', 'Subdirección de Recursos Humanos'),
    operadorB: crear('op.b@ejemplo.com', 'Operador B', 'Operador', 'Subdirección de Servicios Internos'),
    jefatura: crear('jef@ejemplo.com', 'Jefa Prestaciones', 'Jefatura', 'Subdirección de Recursos Humanos', 'Jefa de Prestaciones'),
    lector: crear('lector@ejemplo.com', 'Lector', 'Lector', 'Subdirección de Recursos Humanos')
  };
  // ana.hidalgo ya existe desde setup(); se le asigna contraseña para las pruebas por nombre.
  const ana = sim.llamar('restablecerContrasena', ['ana.hidalgo@merida.gob.mx'], admin.token);
  tokens.ana = sim.llamar('login', ['ana.hidalgo@merida.gob.mx', ana.contrasenaTemporal]).token;
  return { sim, tokens };
}

function crearAcuerdoAdmin(sim, tokens, extra) {
  const r = sim.llamar('crearAcuerdo', [Object.assign({
    tipo: 'Acuerdo', prioridad: 'Alta', descripcionAcuerdo: 'Revisar contratos',
    responsables: 'op.b@ejemplo.com', fechaLimite: '2030-01-15',
    subdireccionAsignada: ['Subdirección de Servicios Internos'], estatus: 'Pendiente'
  }, extra || {})], tokens.admin);
  return r.idAcuerdo;
}

module.exports = { sistemaConUsuarios, crearAcuerdoAdmin };
