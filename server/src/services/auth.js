import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { query } from '../db/pool.js';
import { EN_PRODUCCION } from '../config.js';
import { errorHttp } from './pedidos.js';
import { auditar } from './auditoria.js';

/**
 * Autenticación del personal (H-01, H-03 del informe de seguridad).
 *
 * - Las credenciales se verifican solo aquí, en el servidor, con bcrypt.
 * - El JWT va firmado con HS256 (algoritmo fijo: no se acepta "none" ni otro algoritmo),
 *   dura un turno de 8 horas y solo lleva el id del usuario y su versión de sesión.
 * - El rol y el estado NUNCA se leen del token: se consultan en la base de datos en
 *   cada solicitud. Si el administrador cambia el rol, la contraseña o desactiva a
 *   alguien, su versión de sesión sube y sus tokens anteriores dejan de servir.
 */
const ALGORITMO = 'HS256';
const DURACION = '8h';
const EMISOR = 'comanda-bi';
const AUDIENCIA = 'comanda-bi-personal';
export const COSTO_BCRYPT = 12;

// Hash de una contraseña cualquiera: se compara cuando el correo no existe, para que
// la respuesta tarde lo mismo y no revele qué correos están registrados.
const HASH_FICTICIO = bcrypt.hashSync('contraseña-que-no-existe', COSTO_BCRYPT);

export function secreto() {
  const s = process.env.JWT_SECRET;
  if (!s) throw new Error('Falta JWT_SECRET en server/.env');
  if (EN_PRODUCCION && s.length < 32) throw new Error('JWT_SECRET debe tener al menos 32 caracteres en producción');
  return s;
}

/** Valida correo y contraseña y entrega un JWT firmado. El mensaje de error es siempre el mismo. */
export async function login(correo, password, { ip } = {}) {
  const correoLimpio = String(correo ?? '').trim().toLowerCase().slice(0, 120);
  const { rows } = await query(
    'SELECT id, nombre, correo, rol, activo, contrasena_hash, version_sesion FROM usuario WHERE correo = $1',
    [correoLimpio]
  );
  const u = rows[0];
  const coincide = await bcrypt.compare(String(password ?? '').slice(0, 200), u?.contrasena_hash ?? HASH_FICTICIO);
  if (!u || !u.activo || !coincide) {
    await auditar({ accion: 'login_fallido', entidad: 'usuario', entidadId: u?.id ?? null, detalle: { correo: correoLimpio }, ip });
    throw errorHttp(401, 'Correo o contraseña incorrectos');
  }
  await auditar({ usuarioId: u.id, accion: 'login', entidad: 'usuario', entidadId: u.id, ip });
  const usuario = { id: u.id, nombre: u.nombre, correo: u.correo, rol: u.rol, activo: u.activo };
  const token = jwt.sign({ ver: u.version_sesion }, secreto(), {
    algorithm: ALGORITMO,
    expiresIn: DURACION,
    issuer: EMISOR,
    audience: AUDIENCIA,
    subject: String(u.id),
  });
  return { token, usuario };
}

/** Comprueba la firma y la vigencia del token. Devuelve { id, ver } o null. */
export function verificarToken(token) {
  try {
    const datos = jwt.verify(String(token ?? ''), secreto(), { algorithms: [ALGORITMO], issuer: EMISOR, audience: AUDIENCIA });
    const id = Number(datos.sub);
    return Number.isInteger(id) && Number.isInteger(datos.ver) ? { id, ver: datos.ver } : null;
  } catch {
    return null;
  }
}

/**
 * Usuario dueño del token, con el rol y el estado que tiene HOY en la base de datos.
 * Devuelve null si el token no es válido, si el usuario fue desactivado o si su
 * sesión fue invalidada (cambio de contraseña, de rol o desactivación).
 */
export async function usuarioDeToken(token) {
  const datos = verificarToken(token);
  if (!datos) return null;
  const { rows } = await query('SELECT id, nombre, correo, rol, activo, version_sesion FROM usuario WHERE id = $1', [datos.id]);
  const u = rows[0];
  if (!u || !u.activo || u.version_sesion !== datos.ver) return null;
  return { id: u.id, nombre: u.nombre, correo: u.correo, rol: u.rol };
}
