import { Router } from 'express';
import * as pedidos from '../services/pedidos.js';
import { limiteEventos, limitePedidosIp, limitePedidosMesa } from '../middlewares/limites.js';
import { FORMATO_TOKEN_MESA, validarId, validarTokenMesa } from './validacion.js';

/**
 * Rutas públicas del comensal: no requieren login, se identifican con el token del QR.
 * Cada operación verifica en el servidor que la mesa exista, esté activa y que el
 * pedido consultado pertenezca a esa mesa (autorización por mesa, H-06).
 */
const router = Router();
router.param('token', validarTokenMesa);
router.param('id', validarId);

// GET /api/mesas/:token -> valida el QR
router.get('/mesas/:token', async (req, res) => {
  res.json(await pedidos.getMesaPorToken(req.params.token));
});

// GET /api/carta -> categorías con sus productos (sin costo)
router.get('/carta', async (req, res) => {
  res.json({ categorias: await pedidos.getCarta() });
});

// GET /api/mesas/:token/pedidos -> pedidos de la cuenta abierta de la mesa
router.get('/mesas/:token/pedidos', async (req, res) => {
  res.json(await pedidos.getPedidosDeMesa(req.params.token));
});

// POST /api/pedidos { token_mesa, items: [{ producto_id, cantidad, opcion, nota }] }
// Cabecera opcional Idempotency-Key (UUID): si el mismo envío llega dos veces, se crea un solo pedido.
// Límites de tasa por IP y por mesa (H-09): al superarlos, 429.
router.post('/pedidos', limitePedidosIp, limitePedidosMesa, async (req, res) => {
  const token = String(req.body?.token_mesa ?? '');
  if (!FORMATO_TOKEN_MESA.test(token)) return res.status(404).json({ error: 'Mesa no encontrada' });
  const { pedido, repetido } = await pedidos.crearPedido({
    tokenMesa: token,
    items: req.body?.items,
    claveIdempotencia: req.get('Idempotency-Key'),
  });
  res.status(repetido ? 200 : 201).json(pedido);
});

// GET /api/mesas/:token/pedidos/:id -> seguimiento de un pedido de esa mesa
router.get('/mesas/:token/pedidos/:id', async (req, res) => {
  res.json(await pedidos.getPedidoDeMesa(Number(req.params.id), req.params.token));
});

// POST /api/eventos { sesion_id, tipo, mesa_id, producto_id } -> navegación anónima
router.post('/eventos', limiteEventos, async (req, res) => {
  const { sesion_id, tipo, mesa_id, producto_id } = req.body ?? {};
  await pedidos.registrarEvento({ sesionId: sesion_id, tipo, mesaId: mesa_id, productoId: producto_id });
  res.status(204).end();
});

export default router;
