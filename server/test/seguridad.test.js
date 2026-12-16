/**
 * Pruebas de seguridad: cada bloque corresponde a un hallazgo del
 * "Informe de evaluación de seguridad · El 10 · Comanda BI" (15 dic. 2026)
 * y verifica en la API la remediación aplicada.
 *
 * Los límites se fijan bajos ANTES de cargar la API, para poder comprobarlos.
 */
import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { io as conectar } from 'socket.io-client';

process.env.LIMITE_LOGIN = '5';
process.env.LIMITE_PEDIDOS_MESA = '4';
process.env.LIMITE_PENDIENTES_MESA = '3';
process.env.LIMITE_UNIDADES_PEDIDO = '60';

const { default: app, ORIGENES } = await import('../src/app.js');
const { iniciarSockets } = await import('../src/sockets/index.js');
const { pool, query } = await import('../src/db/pool.js');
const { cargarDatosIniciales } = await import('../src/db/cargarDatos.js');

const api = () => request(app);
const CLAVE = 'el10-2026';
const mesa = {};
let server;
let url;
let admin;

async function login(correo, password = CLAVE) {
  return api().post('/api/auth/login').send({ correo, password });
}
const bearer = (t) => ({ Authorization: `Bearer ${t}` });
const pedir = (token, items, cabeceras = {}) => api().post('/api/pedidos').set(cabeceras).send({ token_mesa: token, items });
const HAMBURGUESA = [{ producto_id: 101, cantidad: 1 }];

/** Conecta un socket y resuelve 'conectado' o 'desconectado' según lo que haga el servidor. */
function probarSocket(auth) {
  return new Promise((resolve) => {
    const s = conectar(url, { auth, transports: ['websocket'], reconnection: false });
    let estado = 'conectado';
    s.on('disconnect', () => {
      estado = 'desconectado';
    });
    setTimeout(() => {
      const final = estado;
      s.close();
      resolve(final);
    }, 400);
  });
}

beforeAll(async () => {
  await cargarDatosIniciales(pool);
  const { rows } = await query('SELECT numero, token_qr FROM mesa ORDER BY numero');
  for (const r of rows) mesa[r.numero] = r.token_qr;
  server = createServer(app);
  iniciarSockets(server, ORIGENES);
  await new Promise((r) => server.listen(0, r));
  url = `http://localhost:${server.address().port}`;
  admin = (await login('admin@el10.cl')).body.token;
});

afterAll(async () => {
  await new Promise((r) => server.close(r));
  await pool.end();
});

describe('H-01 · Autenticación y autorización en el servidor', () => {
  it('el JWT va firmado con HS256 y no lleva el rol: el rol se lee de la base de datos', () => {
    const decodificado = jwt.decode(admin, { complete: true });
    expect(decodificado.header.alg).toBe('HS256');
    expect(decodificado.payload.rol).toBeUndefined();
    expect(decodificado.payload.exp - decodificado.payload.iat).toBe(8 * 3600);
  });

  it('rechaza tokens sin firma (alg none), firmados con otro secreto o vencidos', async () => {
    const { sub, ver, iss, aud } = jwt.decode(admin);
    const sinFirma = jwt.sign({ ver, rol: 'administrador' }, null, { algorithm: 'none', subject: sub, issuer: iss, audience: aud });
    const otroSecreto = jwt.sign({ ver }, 'secreto-del-atacante-con-mas-de-32-caracteres', { subject: sub, issuer: iss, audience: aud });
    const vencido = jwt.sign({ ver, exp: Math.floor(Date.now() / 1000) - 60 }, process.env.JWT_SECRET, { subject: sub, issuer: iss, audience: aud });
    for (const t of [sinFirma, otroSecreto, vencido, 'no-es-un-jwt']) {
      expect((await api().get('/api/admin/usuarios').set(bearer(t))).status).toBe(401);
    }
  });

  it('un cambio de rol, de contraseña o la desactivación invalida las sesiones abiertas', async () => {
    const nuevo = await api().post('/api/admin/usuarios').set(bearer(admin))
      .send({ nombre: 'Ayudante', correo: 'ayudante@el10.cl', rol: 'garzon', clave: 'clave-segura-1' });
    const token = (await login('ayudante@el10.cl', 'clave-segura-1')).body.token;
    expect((await api().get('/api/pedidos').set(bearer(token))).status).toBe(200);

    // El administrador le cambia el rol a cocina: el token anterior deja de servir
    await api().put(`/api/admin/usuarios/${nuevo.body.id}`).set(bearer(admin))
      .send({ nombre: 'Ayudante', correo: 'ayudante@el10.cl', rol: 'cocina', activo: true });
    expect((await api().get('/api/pedidos').set(bearer(token))).status).toBe(401);

    // Con un login nuevo entra con su rol actual; al desactivarlo, queda fuera
    const token2 = (await login('ayudante@el10.cl', 'clave-segura-1')).body.token;
    expect((await api().patch('/api/pedidos/1').set(bearer(token2)).send({ estado: 'recibido' })).status).toBe(403);
    await api().put(`/api/admin/usuarios/${nuevo.body.id}`).set(bearer(admin))
      .send({ nombre: 'Ayudante', correo: 'ayudante@el10.cl', rol: 'cocina', activo: false });
    expect((await api().get('/api/pedidos').set(bearer(token2))).status).toBe(401);
  });

  it('el canal de tiempo real solo admite al personal con un token válido', async () => {
    expect(await probarSocket({ jwt: admin })).toBe('conectado');
    expect(await probarSocket({ jwt: 'token-falso' })).toBe('desconectado');
    expect(await probarSocket({})).toBe('desconectado');
  });
});

describe('H-02 y H-03 · Sin acceso sin credenciales ni datos de credenciales expuestos', () => {
  it('el login responde igual si el correo no existe o si la contraseña es incorrecta', async () => {
    const a = await login('no-existe@el10.cl', 'cualquier-clave');
    const b = await login('cocina@el10.cl', 'clave-incorrecta');
    expect([a.status, b.status]).toEqual([401, 401]);
    expect(a.body.error).toBe(b.body.error);
  });

  it('ninguna respuesta entrega hashes de contraseñas', async () => {
    const usuarios = await api().get('/api/admin/usuarios').set(bearer(admin));
    const sesion = await login('admin@el10.cl');
    const texto = JSON.stringify([usuarios.body, sesion.body]);
    expect(texto).not.toMatch(/contrasena|\$2[aby]\$/);
  });

  it('bloquea la fuerza bruta: después de 5 intentos fallidos responde 429', async () => {
    const estados = [];
    for (let i = 0; i < 6; i++) estados.push((await login('admin@el10.cl', `clave-mala-${i}`)).status);
    expect(estados).toEqual([401, 401, 401, 401, 401, 429]);
    // Otra cuenta (otro correo) no queda bloqueada por esos intentos
    expect((await login('cocina@el10.cl')).status).toBe(200);
  });
});

describe('H-04 y H-09 · Integridad de los pedidos y ráfagas', () => {
  it('el total lo calcula el servidor: ignora precios y totales del navegador y rechaza cantidades fuera de rango', async () => {
    const res = await api().post('/api/pedidos').send({
      token_mesa: mesa[1],
      total: -999999,
      items: [{ producto_id: 101, cantidad: 1, precio_unitario: -500 }],
    });
    expect(res.status).toBe(201);
    expect(res.body.total).toBe(res.body.detalle[0].precio_unitario);
    expect(res.body.total).toBeGreaterThan(0);
    expect((await pedir(mesa[5], [{ producto_id: 101, cantidad: 9999 }])).status).toBe(400);
    expect((await pedir(mesa[5], [{ producto_id: 'x', cantidad: 1 }])).status).toBe(400);
  });

  it('idempotencia: el mismo envío repetido crea un solo pedido', async () => {
    const clave = randomUUID();
    const a = await pedir(mesa[1], HAMBURGUESA, { 'Idempotency-Key': clave });
    const b = await pedir(mesa[1], HAMBURGUESA, { 'Idempotency-Key': clave });
    expect([a.status, b.status]).toEqual([201, 200]);
    expect(b.body.id).toBe(a.body.id);
    // La misma clave desde otra mesa no devuelve el pedido ajeno
    expect((await pedir(mesa[5], HAMBURGUESA, { 'Idempotency-Key': clave })).status).toBe(409);
    expect((await pedir(mesa[2], HAMBURGUESA, { 'Idempotency-Key': 'no-es-uuid' })).status).toBe(400);
  });

  it('una mesa no puede tener más de 3 pedidos sin entregar (protege a la cocina)', async () => {
    const estados = [];
    for (let i = 0; i < 3; i++) estados.push((await pedir(mesa[2], HAMBURGUESA)).status);
    const cuarto = await pedir(mesa[2], HAMBURGUESA);
    expect(estados).toEqual([201, 201, 201]);
    expect(cuarto.status).toBe(429);
  });

  it('límite de tasa por mesa: el quinto envío en la ventana responde 429 con Retry-After', async () => {
    const estados = [];
    for (let i = 0; i < 4; i++) estados.push((await pedir(mesa[4], [])).status);
    const quinto = await pedir(mesa[4], HAMBURGUESA);
    expect(estados).toEqual([400, 400, 400, 400]);
    expect(quinto.status).toBe(429);
    expect(Number(quinto.headers['retry-after'])).toBeGreaterThan(0);
  });

  it('una ráfaga de 12 pedidos simultáneos solo crea los permitidos y la cuenta queda íntegra', async () => {
    const respuestas = await Promise.all(Array.from({ length: 12 }, () => pedir(mesa[3], HAMBURGUESA)));
    const aceptados = respuestas.filter((r) => r.status === 201);
    expect(aceptados.length).toBe(3);
    expect(respuestas.filter((r) => r.status === 429).length).toBe(9);
    const { rows } = await query(
      `SELECT c.total, (SELECT count(*)::int FROM pedido p WHERE p.cuenta_id = c.id) AS pedidos
       FROM cuenta c JOIN mesa m ON m.id = c.mesa_id WHERE m.numero = 3 AND c.estado = 'abierta'`
    );
    expect(rows[0].pedidos).toBe(3);
    expect(rows[0].total).toBe(aceptados.reduce((s, r) => s + r.body.total, 0));
  });

  it('un pedido puede tener hasta 60 unidades', async () => {
    const items = Array.from({ length: 2 }, () => ({ producto_id: 301, cantidad: 31 }));
    expect((await pedir(mesa[5], items)).status).toBe(400);
  });
});

describe('H-06 · Tokens de mesa y autorización por mesa', () => {
  it('los tokens son de 128 bits, distintos entre mesas y sin el número de la mesa', () => {
    const tokens = Object.values(mesa);
    for (const t of tokens) {
      expect(t).toMatch(/^[A-Za-z0-9_-]{22}$/);
      expect(Buffer.from(t, 'base64url').length).toBe(16);
    }
    expect(new Set(tokens).size).toBe(tokens.length);
  });

  it('una mesa no puede ver los pedidos de otra (IDOR) y un token mal formado no llega a la BD', async () => {
    const { rows } = await query(
      'SELECT p.id FROM pedido p JOIN cuenta c ON c.id = p.cuenta_id JOIN mesa m ON m.id = c.mesa_id WHERE m.numero = 1 LIMIT 1'
    );
    expect((await api().get(`/api/mesas/${mesa[1]}/pedidos/${rows[0].id}`)).status).toBe(200);
    expect((await api().get(`/api/mesas/${mesa[2]}/pedidos/${rows[0].id}`)).status).toBe(404);
    expect((await api().get("/api/mesas/m1-7f3a9c' OR '1'='1")).status).toBe(404);
    expect((await api().get(`/api/mesas/${mesa[1]}/pedidos/abc`)).status).toBe(400);
  });

  it('regenerar el QR invalida el anterior, también en el tiempo real', async () => {
    const { rows } = await query('SELECT id FROM mesa WHERE numero = 5');
    const anterior = mesa[5];
    const res = await api().post(`/api/admin/mesas/${rows[0].id}/regenerar-qr`).set(bearer(admin));
    expect(res.body.token_qr).not.toBe(anterior);
    expect((await api().get(`/api/mesas/${anterior}`)).status).toBe(404);
    expect(await probarSocket({ mesa: anterior })).toBe('desconectado');
    expect(await probarSocket({ mesa: res.body.token_qr })).toBe('conectado');
  });
});

describe('H-05 y H-08 · Cabeceras y respuestas de la API', () => {
  it('la API envía cabeceras de seguridad y no revela su tecnología', async () => {
    const res = await api().get('/api/health');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-frame-options']).toBe('SAMEORIGIN');
    expect(res.headers['content-security-policy']).toContain("default-src 'none'");
    expect(res.headers['content-security-policy']).toContain("frame-ancestors 'none'");
    expect(res.headers['strict-transport-security']).toContain('max-age=');
    expect(res.headers['referrer-policy']).toBe('no-referrer');
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.headers['x-powered-by']).toBeUndefined();
  });

  it('CORS: un origen no autorizado no recibe permiso del navegador', async () => {
    const ajeno = await api().get('/api/carta').set('Origin', 'https://sitio-malicioso.example');
    expect(ajeno.headers['access-control-allow-origin']).toBeUndefined();
    const propio = await api().get('/api/carta').set('Origin', ORIGENES[0]);
    expect(propio.headers['access-control-allow-origin']).toBe(ORIGENES[0]);
  });

  it('las rutas inexistentes responden 404 en JSON, sin caer en el front', async () => {
    for (const ruta of ['/api/no-existe', '/.env', '/api/mesas']) {
      const res = await api().get(ruta);
      expect(res.status).toBe(404);
      expect(res.body.error).toBeTruthy();
    }
  });
});

describe('Auditoría de acciones privilegiadas', () => {
  it('registra inicios de sesión, intentos fallidos y cambios de la administración, sin contraseñas', async () => {
    await api().post('/api/admin/usuarios').set(bearer(admin))
      .send({ nombre: 'Caja', correo: 'caja@el10.cl', rol: 'garzon', clave: 'otra-clave-segura' });
    const res = await api().get('/api/admin/auditoria').set(bearer(admin));
    expect(res.status).toBe(200);
    const acciones = res.body.map((a) => a.accion);
    expect(acciones).toContain('login');
    expect(acciones).toContain('login_fallido');
    expect(acciones).toContain('POST /api/admin/usuarios');
    expect(acciones).toContain('POST /api/admin/mesas/:id/regenerar-qr');
    expect(JSON.stringify(res.body)).not.toContain('otra-clave-segura');
  });

  it('solo el administrador puede leer la auditoría', async () => {
    const cocina = (await login('cocina@el10.cl')).body.token;
    expect((await api().get('/api/admin/auditoria').set(bearer(cocina))).status).toBe(403);
  });
});
