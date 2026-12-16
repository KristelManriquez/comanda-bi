import { query } from '../db/pool.js';

/**
 * Registro de auditoría de las acciones del personal (hoja de ruta, punto 7):
 * inicios de sesión, intentos fallidos y cada cambio hecho en la administración
 * o en la operación (entregas y cierres de cuenta). Nunca guarda contraseñas.
 * Si el registro falla, la acción del usuario no se interrumpe: se informa en consola.
 */
const OCULTAR = new Set(['clave', 'password', 'contrasena', 'contrasena_hash', 'token']);

function limpiar(detalle) {
  if (!detalle || typeof detalle !== 'object') return null;
  const copia = {};
  for (const [k, v] of Object.entries(detalle)) {
    copia[k] = OCULTAR.has(k) ? '[oculto]' : typeof v === 'string' ? v.slice(0, 200) : v;
  }
  return copia;
}

export async function auditar({ usuarioId = null, accion, entidad = null, entidadId = null, detalle = null, ip = null }) {
  try {
    await query(
      `INSERT INTO auditoria (usuario_id, accion, entidad, entidad_id, detalle, ip)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [usuarioId, accion, entidad, entidadId, limpiar(detalle), ip]
    );
  } catch (error) {
    console.error('No se pudo registrar la auditoría:', error.message);
  }
}

/**
 * Middleware: registra cada solicitud que modifica datos (POST, PUT, PATCH, DELETE)
 * cuando termina con éxito, con el usuario, la ruta, el id y los datos enviados.
 */
export function auditarCambios(entidadBase) {
  return (req, res, next) => {
    if (req.method === 'GET') return next();
    res.on('finish', () => {
      if (res.statusCode >= 400 || !req.usuario) return;
      const ruta = req.route?.path ?? req.path;
      auditar({
        usuarioId: req.usuario.id,
        accion: `${req.method} ${req.baseUrl}${ruta}`,
        entidad: entidadBase ?? ruta.split('/')[1] ?? null,
        entidadId: Number(req.params?.id) || null,
        detalle: req.body,
        ip: req.ip,
      });
    });
    next();
  };
}

/** Últimos registros, para el administrador. */
export async function getAuditoria({ limite = 200 } = {}) {
  const n = Math.min(Math.max(Number(limite) || 200, 1), 1000);
  const { rows } = await query(
    `SELECT a.id, a.fecha, a.accion, a.entidad, a.entidad_id, a.detalle, a.ip, u.nombre AS usuario
     FROM auditoria a LEFT JOIN usuario u ON u.id = a.usuario_id
     ORDER BY a.id DESC LIMIT $1`,
    [n]
  );
  return rows;
}
