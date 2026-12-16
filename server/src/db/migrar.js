/**
 * Actualiza una base de datos existente sin borrar sus datos.
 * Uso: npm run db:migrar
 *
 * Agrega la opción obligatoria de los productos (marca de la bebida, sabor del
 * jugo) y la opción elegida en cada línea del pedido, y las mejoras de seguridad:
 * versión de sesión del personal, clave de idempotencia de los pedidos, registro de
 * auditoría y tokens de QR de 128 bits. Se puede ejecutar varias veces: solo cambia
 * lo que falta.
 *
 * OJO: los códigos QR con el formato antiguo (m1-7f3a9c) se regeneran, así que hay
 * que volver a imprimirlos desde Administración › Mesas y QR.
 */
import '../env.js';
import bcrypt from 'bcryptjs';
import { pool } from './pool.js';
import { productos } from '../../../client/src/data/datosIniciales.js';
import { tokenQr } from '../services/admin.js';

const client = await pool.connect();
try {
  await client.query('BEGIN');
  await client.query(`ALTER TABLE producto ADD COLUMN IF NOT EXISTS opcion_titulo VARCHAR(30) NOT NULL DEFAULT ''`);
  await client.query(`ALTER TABLE producto ADD COLUMN IF NOT EXISTS opciones TEXT[] NOT NULL DEFAULT '{}'`);
  await client.query(`ALTER TABLE detalle_pedido ADD COLUMN IF NOT EXISTS opcion VARCHAR(30) NOT NULL DEFAULT ''`);

  // Seguridad
  await client.query('ALTER TABLE usuario ADD COLUMN IF NOT EXISTS version_sesion INT NOT NULL DEFAULT 0');
  await client.query('ALTER TABLE pedido ADD COLUMN IF NOT EXISTS clave_idempotencia UUID UNIQUE');
  await client.query(`CREATE TABLE IF NOT EXISTS auditoria (
    id BIGSERIAL PRIMARY KEY, fecha TIMESTAMPTZ NOT NULL DEFAULT now(), usuario_id INT REFERENCES usuario(id),
    accion VARCHAR(80) NOT NULL, entidad VARCHAR(40), entidad_id INT, detalle JSONB, ip VARCHAR(64))`);
  await client.query('CREATE INDEX IF NOT EXISTS auditoria_fecha ON auditoria (fecha DESC)');
  const { rows: debiles } = await client.query(`SELECT id FROM mesa WHERE token_qr !~ '^[A-Za-z0-9_-]{22}$'`);
  for (const m of debiles) await client.query('UPDATE mesa SET token_qr = $1 WHERE id = $2', [tokenQr(), m.id]);

  // Opciones de la carta inicial de El 10, solo en productos que aún no tienen
  let actualizados = 0;
  for (const p of productos.filter((x) => x.opciones?.length)) {
    const { rowCount } = await client.query(
      `UPDATE producto SET opcion_titulo = $2, opciones = $3
       WHERE id = $1 AND cardinality(opciones) = 0`,
      [p.id, p.opcion_titulo, p.opciones]
    );
    actualizados += rowCount;
  }
  await client.query(
    `UPDATE producto SET descripcion = 'Coca-Cola, Coca-Cola Zero, Sprite o Fanta.'
     WHERE descripcion = 'Coca-Cola, Coca-Cola Zero, Sprite o Fanta. Indica cuál en la nota.'`
  );
  await client.query('COMMIT');
  console.log(`Base de datos al día. Productos con opción obligatoria agregada: ${actualizados}.`);
  if (debiles.length) console.log(`Se regeneraron ${debiles.length} códigos QR con el formato antiguo: vuelve a imprimirlos.`);

  // Aviso si alguna cuenta sigue con la contraseña inicial que aparecía en la documentación
  const { rows: usuarios } = await client.query('SELECT correo, contrasena_hash FROM usuario WHERE activo');
  for (const u of usuarios) {
    if (await bcrypt.compare('el10-2026', u.contrasena_hash)) {
      console.log(`ATENCIÓN: ${u.correo} usa la contraseña inicial publicada. Cámbiala en Administración › Usuarios.`);
    }
  }
} catch (error) {
  await client.query('ROLLBACK');
  console.error('No se pudo actualizar la base de datos:', error.message);
  process.exitCode = 1;
} finally {
  client.release();
  await pool.end();
}
