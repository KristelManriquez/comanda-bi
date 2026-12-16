# Seguridad de Comanda BI: remediación del informe de evaluación

Este documento responde al *Informe de evaluación de seguridad · El 10 · Comanda BI* (prueba de caja gris del 15 de diciembre de 2026). Para cada hallazgo indica qué se cambió y qué prueba automatizada lo verifica.

## Contexto

La prueba se hizo sobre **comanda-bi.vercel.app**, que estaba publicado **sin `VITE_API_URL`**. En ese modo el front funciona como demostración en el navegador: guarda todo en `localStorage` y no usa el servidor. Por eso el informe no encontró un backend. El proyecto sí tiene una API (Express, PostgreSQL en Neon y Socket.IO), que es la que se endureció.

Las dos medidas de fondo son:

- **El servidor es la única fuente de verdad.** El front publicado debe compilarse con `VITE_API_URL`. Un build de producción sin la API falla, salvo que se pida la demo de forma explícita con `VITE_MODO_DEMO=true`.
- **Todas las validaciones y autorizaciones se hacen en la API.** Lo que decide el navegador no cambia los permisos ni los datos.

## Hallazgos y remediación

| ID | Hallazgo | Remediación aplicada | Verificación (prueba) |
|---|---|---|---|
| H-01 | Autenticación y autorización solo en el cliente | **Login verificado en el servidor** con bcrypt (costo 12).<br>**JWT firmado** con HS256, con algoritmo, emisor y audiencia fijos. Dura 8 horas y solo lleva el id del usuario y su versión de sesión.<br>**El rol y el estado se leen de la base de datos en cada solicitud**, nunca del token ni del navegador.<br>Si cambia la contraseña o el rol, o se desactiva la cuenta, la versión de sesión sube y los tokens anteriores dejan de valer.<br>El canal de tiempo real exige el mismo token válido. | `seguridad.test.js` › H-01 (4 pruebas):<br>• tokens `alg: none`, con otro secreto o vencidos → 401<br>• cambio de rol o desactivación → 401<br>• socket sin token válido → desconectado |
| H-02 | Acceso rápido de demostración sin contraseña | **El acceso rápido se muestra solo en la demo sin servidor.** Con `VITE_API_URL` no existe.<br>Además, **el build de producción sin API falla** (`vite.config.js`). | Revisión del build con API (no aparece el acceso rápido) y prueba de sistema del login |
| H-03 | Correos y contraseñas del personal en el cliente | **Las cuentas de la demo** se movieron a `client/src/data/demoPersonal.js`. El build con API lo reemplaza por un archivo vacío, así que **el bundle publicado no contiene correos ni contraseñas**.<br>**Las cuentas reales** se crean en el servidor (`server/src/db/personalInicial.js`) con una contraseña inicial que se define al instalar (`CLAVE_INICIAL_PERSONAL`) o que se genera al azar. Esa contraseña ya no se publica en la documentación.<br>**El login** responde lo mismo si el correo no existe o si la contraseña está mal, y compara con un hash ficticio para que la respuesta tarde lo mismo.<br>**Tras 5 intentos fallidos** por IP y correo, responde 429. | `seguridad.test.js` › H-02 y H-03 (3 pruebas):<br>• mismo error para correo inexistente y contraseña incorrecta<br>• ninguna respuesta entrega hashes<br>• el sexto intento fallido → 429 |
| H-04 | Integridad de los datos de negocio | **Toda escritura pasa por la API**, que valida y guarda en PostgreSQL dentro de transacciones.<br>**El precio y el total se calculan con el catálogo de la base de datos**: los valores que envía el navegador se ignoran. | `api.test.js` › RF04 / RNF04<br>`seguridad.test.js` › H-04 (precio −500 y total −999.999 ignorados) |
| H-09 | Ráfaga de pedidos sin validación ni límite | **Validación de entrada:**<br>• cantidades de 1 a 50 y hasta 60 unidades por pedido<br>• productos válidos y disponibles<br>• notas sin caracteres de control<br>**Límites de tasa con respuesta 429 y `Retry-After`:**<br>• 20 pedidos por minuto por IP<br>• 8 pedidos cada 5 minutos por mesa<br>**Máximo de 5 pedidos sin entregar por mesa.** Los pedidos simultáneos de una mesa se procesan de a uno (bloqueo de fila).<br>**Idempotencia:** cabecera `Idempotency-Key` (UUID) con clave única en la base de datos. El mismo envío repetido no crea otro pedido, y el front la envía en cada pedido. | `seguridad.test.js` › H-04 y H-09 (6 pruebas). Una de ellas lanza una ráfaga de 12 pedidos simultáneos: se aceptan solo los permitidos y la cuenta queda íntegra.<br>Script `server/scripts/rafaga.js` (ver abajo). |
| H-05 | Cabeceras de seguridad ausentes | **En la API (helmet):**<br>• CSP `default-src 'none'; frame-ancestors 'none'`<br>• `X-Content-Type-Options`, HSTS, `Referrer-Policy: no-referrer`<br>• `Cache-Control: no-store`, sin `X-Powered-By`<br>• CORS limitado a los orígenes de `CLIENT_URL`<br>**En el front (`vercel.json`):**<br>• CSP, `X-Frame-Options: DENY`, `nosniff`<br>• `Referrer-Policy`, `Permissions-Policy`, HSTS y COOP | `seguridad.test.js` › H-05 (cabeceras y CORS)<br>Recorrido del build de producción con esas cabeceras: 0 violaciones de CSP |
| H-06 | Tokens de mesa cortos y enumerables | **Tokens de 128 bits aleatorios** en base64url (22 caracteres), sin relación con el número de la mesa.<br>**Se generan en cada instalación**, así que no están en el repositorio. `npm run db:migrar` rota los del formato antiguo.<br>**Formato validado antes de consultar la base de datos.**<br>**Autorización por mesa:** una mesa no puede ver pedidos de otra.<br>**Regenerar un QR** invalida el anterior, también en el tiempo real. | `seguridad.test.js` › H-06 (3 pruebas: formato y entropía, IDOR, rotación) |
| H-07 | Configuración de desarrollo en producción | **Configuración por entorno:** el build de producción exige `VITE_API_URL` y no genera mapas de código.<br>Las cadenas `localhost` que quedan en el bundle son valores por defecto internos de la librería `socket.io-client`, no configuración del proyecto. | Build de verificación (`vite build` sin `VITE_API_URL` → error) |
| H-08 | Catch-all del SPA | **La API responde 404 en JSON** para sus rutas inexistentes, con su propio prefijo `/api`.<br>`vercel.json` ya no reescribe `/api/*` hacia el front. | `seguridad.test.js` › H-08 |

**Registro de auditoría** (hoja de ruta, punto 7): la tabla `auditoria` guarda:

- los inicios de sesión y los intentos fallidos;
- cada cambio de la administración (carta, mesas, QR y usuarios);
- las entregas y los cierres de cuenta.

Cada registro lleva el usuario, la fecha, la IP y los datos enviados, sin contraseñas. El administrador lo consulta en `GET /api/admin/auditoria`. Se verifica en `seguridad.test.js` › Auditoría (2 pruebas).

## Configuración en producción

| Variable | Dónde | Valor |
|---|---|---|
| `NODE_ENV` | API | `production`: exige un `JWT_SECRET` de 32 caracteres o más |
| `JWT_SECRET` | API | Frase aleatoria de 32 caracteres o más |
| `TRUST_PROXY` | API | `1` en Render o Railway, para que los límites de tasa usen la IP real del cliente |
| `CLIENT_URL` | API | Dirección del front en Vercel |
| `CLAVE_INICIAL_PERSONAL` | Solo al ejecutar `db:init` | Contraseña inicial del personal, que debe cambiarse al ingresar |
| `VITE_API_URL` | Vercel | Dirección pública de la API, terminada en `/api` |

Los límites se pueden ajustar con `LIMITE_LOGIN`, `LIMITE_PEDIDOS_IP`, `LIMITE_PEDIDOS_MESA`, `LIMITE_PENDIENTES_MESA`, `LIMITE_UNIDADES_PEDIDO`, `LIMITE_EVENTOS` y `LIMITE_GENERAL`. Hoy se guardan en memoria. Si la API corre en más de una instancia, deben pasar a un almacén compartido, como Redis.

## Prueba de ráfaga responsable

Este script envía pedidos en escalones de 1, 10 y 100 solicitudes. Se detiene si hay errores 5xx o si el p95 supera 2 segundos. Solo se ejecuta contra `localhost`, o contra staging si se agrega `--staging`, y rechaza direcciones de producción.

```bash
cd server
node scripts/rafaga.js --url http://localhost:4000/api --mesa <token_qr>
```

Resultado en local, el 16 de diciembre de 2026:

| Escalón | 201 aceptados | 429 limitados | 5xx | p95 |
|---|---|---|---|---|
| 1 | 1 | 0 | 0 | 51 ms |
| 10 | 4 | 6 | 0 | 71 ms |
| 100 | 0 | 100 | 0 | 108 ms |

La API aceptó solo los pedidos permitidos, que son los 5 pendientes por mesa. El resto recibió 429, no hubo errores del servidor y la cuenta quedó íntegra.

## Pendiente

- **Publicar la API** en un servidor con HTTPS y conectar a ella el front de Vercel. Hasta entonces, comanda-bi.vercel.app debe publicarse con `VITE_MODO_DEMO=true` y presentarse como demostración.
- **Revisar el registro de auditoría desde el panel.** Hoy solo está disponible por la API.
- **Si se usan varias instancias:** límites de tasa en un almacén compartido.
