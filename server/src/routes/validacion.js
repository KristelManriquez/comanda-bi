/**
 * Validaciones de entrada comunes a las rutas.
 */

/** :id debe ser un entero positivo; si no, 400 (y nunca llega a la base de datos). */
export function validarId(req, res, next, valor) {
  if (!/^[1-9]\d{0,9}$/.test(String(valor))) return res.status(400).json({ error: 'Identificador no válido' });
  next();
}

/**
 * Token del código QR de una mesa: 22 caracteres base64url (128 bits aleatorios).
 * Un token con otro formato no puede existir, así que se responde 404 sin consultar la BD.
 */
export const FORMATO_TOKEN_MESA = /^[A-Za-z0-9_-]{22}$/;

export function validarTokenMesa(req, res, next, valor) {
  if (!FORMATO_TOKEN_MESA.test(String(valor))) return res.status(404).json({ error: 'Mesa no encontrada' });
  next();
}
