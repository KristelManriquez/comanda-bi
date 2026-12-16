/**
 * Crea las tablas y carga los datos iniciales de El 10.
 * Uso: npm run db:init   (OJO: borra los datos que hubiera)
 *
 * La carta, las mesas y los usuarios se toman de client/src/data/datosIniciales.js.
 * Los tokens de los QR se generan al azar y la contraseña inicial del personal se
 * toma de CLAVE_INICIAL_PERSONAL (o se genera y se muestra una sola vez).
 */
import '../env.js';
import { pool } from './pool.js';
import { cargarDatosIniciales } from './cargarDatos.js';

try {
  const n = await cargarDatosIniciales(pool);
  console.log(`Base de datos lista: ${n.categorias} categorías, ${n.productos} productos, ${n.mesas} mesas y ${n.usuarios} usuarios.`);
  if (n.claveGenerada) {
    console.log(`\nContraseña inicial del personal (se muestra solo esta vez): ${n.claveGenerada}`);
    console.log('Cámbiala al ingresar, en Administración › Usuarios.');
  }
} catch (error) {
  console.error('No se pudo inicializar la base de datos:', error.message);
  process.exitCode = 1;
} finally {
  await pool.end();
}
