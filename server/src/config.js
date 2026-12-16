/**
 * Configuración de seguridad del servidor, leída de las variables de entorno.
 * Los valores por defecto son los de producción; las pruebas pueden cambiarlos.
 */
const numero = (nombre, porDefecto) => {
  const v = Number(process.env[nombre]);
  return Number.isFinite(v) && v > 0 ? v : porDefecto;
};

export const EN_PRODUCCION = process.env.NODE_ENV === 'production';

/** Orígenes que pueden llamar a la API (el front local y el publicado en Vercel). */
export const ORIGENES = (process.env.CLIENT_URL || 'http://localhost:5173')
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);

/**
 * Cuántos proxies hay delante del servidor (Render, Railway: 1). Sirve para leer la IP
 * real del cliente en X-Forwarded-For; sin proxy debe quedar en 0, o cualquiera
 * podría inventar su IP y saltarse los límites de tasa.
 */
export const PROXIES = Number(process.env.TRUST_PROXY ?? 0) || 0;

/** Límites de tasa: cantidad de solicitudes permitidas en cada ventana de tiempo. */
export const LIMITES = {
  general: { max: numero('LIMITE_GENERAL', 300), ventanaMs: 60_000 }, // por IP
  login: { max: numero('LIMITE_LOGIN', 5), ventanaMs: 15 * 60_000 }, // intentos fallidos por IP y correo
  pedidosIp: { max: numero('LIMITE_PEDIDOS_IP', 20), ventanaMs: 60_000 },
  pedidosMesa: { max: numero('LIMITE_PEDIDOS_MESA', 8), ventanaMs: 5 * 60_000 },
  eventos: { max: numero('LIMITE_EVENTOS', 120), ventanaMs: 60_000 },
};

/** Pedidos sin entregar que puede tener una mesa al mismo tiempo (protege a la cocina). */
export const MAX_PENDIENTES_MESA = numero('LIMITE_PENDIENTES_MESA', 5);
/** Unidades que puede tener un pedido en total. */
export const MAX_UNIDADES_PEDIDO = numero('LIMITE_UNIDADES_PEDIDO', 60);
