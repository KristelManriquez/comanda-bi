import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { ORIGENES, PROXIES } from './config.js';
import { limiteGeneral } from './middlewares/limites.js';
import healthRoutes from './routes/health.routes.js';
import comensalRoutes from './routes/comensal.routes.js';
import personalRoutes from './routes/personal.routes.js';
import adminRoutes from './routes/admin.routes.js';

export { ORIGENES };

const app = express();

// IP real del cliente detrás del proxy de la plataforma (0 = sin proxy)
app.set('trust proxy', PROXIES);
app.disable('x-powered-by');

// Cabeceras de seguridad (H-05). La API solo entrega JSON: su CSP no permite cargar nada.
app.use(
  helmet({
    contentSecurityPolicy: { useDefaults: false, directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] } },
    referrerPolicy: { policy: 'no-referrer' },
  })
);
// Solo el front autorizado puede llamar a la API desde el navegador
app.use(cors({ origin: ORIGENES, methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'], maxAge: 600 }));
app.use(express.json({ limit: '50kb' }));
// Las respuestas de la API cambian con cada pedido: no se guardan en caché
app.use('/api', (req, res, next) => {
  res.setHeader('Cache-Control', 'no-store');
  next();
});
app.use('/api', limiteGeneral);

app.use('/api/health', healthRoutes);
app.use('/api', personalRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api', comensalRoutes);

// 404 propio de la API, en JSON (H-08)
app.use((req, res) => {
  res.status(404).json({ error: 'Ruta no encontrada' });
});

// Manejo centralizado de errores: los esperados traen su código HTTP; el resto es 500 sin detalles
app.use((err, req, res, _next) => {
  if (!err.status || err.status >= 500) console.error(err);
  const status = err.status || (err.type === 'entity.parse.failed' ? 400 : err.type === 'entity.too.large' ? 413 : 500);
  res.status(status).json({ error: status === 500 ? 'Error interno del servidor' : err.message, campo: err.campo });
});

export default app;
