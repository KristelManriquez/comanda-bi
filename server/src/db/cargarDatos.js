import { readFile } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { categorias, mesas, productos } from '../../../client/src/data/datosIniciales.js';
import { usuarios } from './personalInicial.js';
import { tokenQr } from '../services/admin.js';
import { COSTO_BCRYPT } from '../services/auth.js';

/**
 * Crea las tablas (schema.sql) y carga los datos iniciales de El 10 dentro de
 * una transacción. Lo usan `npm run db:init` y las pruebas de integración.
 * OJO: borra los datos que hubiera.
 *
 * Seguridad (H-03, H-06):
 * - los tokens de los QR se generan al azar en cada instalación (no se publican en el repositorio);
 * - la contraseña inicial del personal se toma de CLAVE_INICIAL_PERSONAL o, si no existe,
 *   se genera al azar y se muestra una sola vez en la terminal. Debe cambiarse al ingresar.
 */
export async function cargarDatosIniciales(pool) {
  const claveInicial = process.env.CLAVE_INICIAL_PERSONAL || randomBytes(9).toString('base64url');
  if (claveInicial.length < 8) throw new Error('CLAVE_INICIAL_PERSONAL debe tener al menos 8 caracteres');
  const schema = await readFile(new URL('./schema.sql', import.meta.url), 'utf8');
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(schema);
    for (const c of categorias) {
      await client.query('INSERT INTO categoria (id, nombre, orden, icono) VALUES ($1, $2, $3, $4)', [c.id, c.nombre, c.orden, c.icono]);
    }
    for (const p of productos) {
      await client.query(
        `INSERT INTO producto (id, categoria_id, nombre, descripcion, precio, costo, imagen_url, disponible, destacado,
           opcion_titulo, opciones)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
        [p.id, p.categoria_id, p.nombre, p.descripcion, p.precio, p.costo, p.imagen_url, p.disponible, p.destacado,
         p.opcion_titulo ?? '', p.opciones ?? []]
      );
    }
    for (const m of mesas) {
      await client.query('INSERT INTO mesa (id, numero, token_qr, activa) VALUES ($1, $2, $3, $4)', [m.id, m.numero, tokenQr(), m.activa]);
    }
    const hash = await bcrypt.hash(claveInicial, COSTO_BCRYPT);
    for (const u of usuarios) {
      await client.query(
        'INSERT INTO usuario (id, nombre, correo, contrasena_hash, rol, activo) VALUES ($1, $2, $3, $4, $5, $6)',
        [u.id, u.nombre, u.correo, hash, u.rol, u.activo]
      );
    }
    // Los ids se insertaron a mano: se ajustan las secuencias para que los próximos sigan desde ahí
    for (const tabla of ['categoria', 'producto', 'mesa', 'usuario']) {
      await client.query(`SELECT setval(pg_get_serial_sequence('${tabla}', 'id'), (SELECT MAX(id) FROM ${tabla}))`);
    }
    await client.query('COMMIT');
    return {
      categorias: categorias.length,
      productos: productos.length,
      mesas: mesas.length,
      usuarios: usuarios.length,
      claveGenerada: process.env.CLAVE_INICIAL_PERSONAL ? null : claveInicial,
    };
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}
