import { Router } from 'express';
import * as pedidos from '../services/pedidos.js';
import { login } from '../services/auth.js';
import { requiereRol } from '../middlewares/auth.js';
import { limiteLogin } from '../middlewares/limites.js';
import { auditarCambios } from '../services/auditoria.js';
import { validarId } from './validacion.js';

/** Rutas del personal: login y operación de garzón y cocina (protegidas con JWT y rol). */
const router = Router();
router.param('id', validarId);

// POST /api/auth/login { correo, password } -> { token, usuario }
// Máximo de intentos fallidos por IP y correo; después, 429 por unos minutos
router.post('/auth/login', limiteLogin, async (req, res) => {
  res.json(await login(req.body?.correo, req.body?.password, { ip: req.ip }));
});

// Entregas y cierres de cuenta quedan en el registro de auditoría
router.use(['/pedidos', '/cuentas'], auditarCambios('pedido'));

// GET /api/pedidos?estado=solicitado -> cocina y garzón
router.get('/pedidos', requiereRol('garzon', 'cocina'), async (req, res) => {
  res.json(await pedidos.getPedidosSolicitados());
});

// PATCH /api/pedidos/:id { estado: 'recibido' } -> solo el garzón
router.patch('/pedidos/:id', requiereRol('garzon'), async (req, res) => {
  if (req.body?.estado !== 'recibido') return res.status(400).json({ error: 'Estado no válido' });
  res.json(await pedidos.marcarRecibido(Number(req.params.id), req.usuario));
});

// GET /api/mesas-estado -> mesas con su cuenta abierta (vista del garzón)
router.get('/mesas-estado', requiereRol('garzon'), async (req, res) => {
  res.json(await pedidos.getMesasConCuenta());
});

// POST /api/cuentas/:id/cerrar -> pago presencial
router.post('/cuentas/:id/cerrar', requiereRol('garzon'), async (req, res) => {
  res.json(await pedidos.cerrarCuenta(Number(req.params.id), req.usuario));
});

export default router;
