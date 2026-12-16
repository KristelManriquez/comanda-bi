import { rateLimit, ipKeyGenerator } from 'express-rate-limit';
import { LIMITES } from '../config.js';

/**
 * Límites de tasa (H-09 del informe de seguridad). Al superarlos, la API responde
 * 429 con la cabecera Retry-After. Se guardan en memoria: si algún día la API corre
 * en varias instancias, hay que pasarlos a un almacén compartido (por ejemplo, Redis).
 */
function limite({ max, ventanaMs }, mensaje, opciones = {}) {
  return rateLimit({
    windowMs: ventanaMs,
    limit: max,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (req, res, _next, op) => {
      res.setHeader('Retry-After', Math.ceil(op.windowMs / 1000));
      res.status(429).json({ error: mensaje });
    },
    ...opciones,
  });
}

const ip = (req) => ipKeyGenerator(req.ip ?? '');

/** Todas las rutas de la API, por IP. */
export const limiteGeneral = limite(LIMITES.general, 'Demasiadas solicitudes. Espera un momento e inténtalo de nuevo.');

/** Inicio de sesión: intentos FALLIDOS por IP y correo (fuerza bruta). */
export const limiteLogin = limite(LIMITES.login, 'Demasiados intentos fallidos. Espera unos minutos e inténtalo de nuevo.', {
  skipSuccessfulRequests: true,
  keyGenerator: (req) => `${ip(req)}|${String(req.body?.correo ?? '').trim().toLowerCase()}`,
});

/** Envío de pedidos: por IP y por mesa (una ráfaga desde una mesa no satura la cocina). */
export const limitePedidosIp = limite(LIMITES.pedidosIp, 'Estás enviando pedidos muy seguido. Espera un momento.', {
  keyGenerator: ip,
});
export const limitePedidosMesa = limite(LIMITES.pedidosMesa, 'Esta mesa envió muchos pedidos seguidos. Espera un momento.', {
  keyGenerator: (req) => `mesa:${String(req.body?.token_mesa ?? '').slice(0, 64)}`,
});

/** Eventos de navegación anónima: por IP. */
export const limiteEventos = limite(LIMITES.eventos, 'Demasiados eventos.', { keyGenerator: ip });
