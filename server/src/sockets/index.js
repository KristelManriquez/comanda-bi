import { Server } from 'socket.io';
import { query } from '../db/pool.js';
import { usuarioDeToken } from '../services/auth.js';
import { FORMATO_TOKEN_MESA } from '../routes/validacion.js';

/**
 * Tiempo real con Socket.IO.
 * - El personal se conecta con su JWT y entra a la sala "personal".
 * - El comensal se conecta con el token del QR y entra a la sala de su mesa.
 * Los avisos solo dicen "cambiaron los pedidos": cada pantalla vuelve a pedir
 * sus datos a la API, que es la que controla qué puede ver cada uno.
 */
let io = null;

export function iniciarSockets(httpServer, origenes) {
  io = new Server(httpServer, { cors: { origin: origenes }, maxHttpBufferSize: 10_000 });

  io.on('connection', async (socket) => {
    try {
      const { jwt, mesa } = socket.handshake.auth ?? {};
      // El personal entra solo con un JWT válido de un usuario activo (verificado en la BD)
      if (jwt && (await usuarioDeToken(jwt))) {
        socket.join('personal');
        return;
      }
      // El comensal entra solo a la sala de su mesa, con un token de QR válido
      if (mesa && FORMATO_TOKEN_MESA.test(String(mesa))) {
        const { rows } = await query('SELECT id FROM mesa WHERE token_qr = $1 AND activa', [String(mesa)]);
        if (rows[0]) {
          socket.join(`mesa:${rows[0].id}`);
          return;
        }
      }
      socket.disconnect(true);
    } catch {
      socket.disconnect(true);
    }
  });
}

/** Avisa al personal y a la mesa que sus pedidos cambiaron. */
export function avisarCambioPedidos(mesaId) {
  if (!io) return;
  io.to('personal').to(`mesa:${mesaId}`).emit('pedidos:cambio');
}

/** Avisa a todas las pantallas (personal y mesas) que cambió la carta, las mesas o los usuarios. */
export function avisarCambioGeneral() {
  if (!io) return;
  io.emit('pedidos:cambio');
}
