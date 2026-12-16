/**
 * Prueba de ráfaga de pedidos, responsable (sección 6 del informe de seguridad).
 *
 * Envía pedidos en escalones crecientes (por defecto 1 → 10 → 100) contra UNA mesa y
 * mide cuántos acepta la API (201), cuántos limita (429) y cuántos rechaza, con su
 * latencia. Se detiene si aparecen errores 5xx o si la latencia supera el umbral.
 *
 * Uso (solo contra un servidor local o de staging, con permiso de su dueño):
 *   node scripts/rafaga.js --url http://localhost:4000/api --mesa <token_qr>
 *   node scripts/rafaga.js --url https://staging.ejemplo.cl/api --mesa <token> --staging
 * Opciones: --escalones 1,10,100   --umbral-ms 2000
 *
 * Resultado esperado con la API endurecida: solo se aceptan los pedidos permitidos
 * (límite por mesa y de pedidos pendientes), el resto recibe 429 y no hay 5xx.
 */
import { randomUUID } from 'node:crypto';

const args = Object.fromEntries(
  process.argv.slice(2).reduce((acc, a, i, arr) => (a.startsWith('--') ? [...acc, [a.slice(2), arr[i + 1]?.startsWith('--') || arr[i + 1] === undefined ? true : arr[i + 1]]] : acc), [])
);
const url = String(args.url ?? '').replace(/\/$/, '');
const mesa = args.mesa;
const escalones = String(args.escalones ?? '1,10,100').split(',').map(Number);
const umbralMs = Number(args['umbral-ms'] ?? 2000);

if (!url || !mesa) {
  console.error('Uso: node scripts/rafaga.js --url <http://localhost:4000/api> --mesa <token_qr> [--staging]');
  process.exit(1);
}
const local = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?\//.test(url + '/');
if (!local && !args.staging) {
  console.error('Por seguridad, solo se ejecuta contra localhost. Para staging (nunca producción) agrega --staging.');
  process.exit(1);
}
if (/vercel\.app|produccion|prod\./i.test(url)) {
  console.error('La URL parece de producción. Esta prueba no se ejecuta contra producción.');
  process.exit(1);
}

const items = [{ producto_id: 101, cantidad: 1 }];

async function enviar() {
  const inicio = performance.now();
  try {
    const r = await fetch(`${url}/pedidos`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Idempotency-Key': randomUUID() },
      body: JSON.stringify({ token_mesa: mesa, items }),
    });
    return { status: r.status, ms: performance.now() - inicio };
  } catch {
    return { status: 0, ms: performance.now() - inicio };
  }
}

const p = (arr, q) => arr.sort((a, b) => a - b)[Math.min(arr.length - 1, Math.floor(q * arr.length))] ?? 0;

console.log(`Ráfaga contra ${url} (mesa ${String(mesa).slice(0, 4)}…), escalones ${escalones.join(' → ')}\n`);
for (const n of escalones) {
  const res = await Promise.all(Array.from({ length: n }, enviar));
  const cuenta = (f) => res.filter(f).length;
  const ms = res.map((r) => r.ms);
  const resumen = {
    solicitudes: n,
    aceptados_201: cuenta((r) => r.status === 201),
    limitados_429: cuenta((r) => r.status === 429),
    rechazados_4xx: cuenta((r) => r.status >= 400 && r.status < 500 && r.status !== 429),
    errores_5xx: cuenta((r) => r.status >= 500),
    sin_respuesta: cuenta((r) => r.status === 0),
    p50_ms: Math.round(p(ms, 0.5)),
    p95_ms: Math.round(p(ms, 0.95)),
  };
  console.table(resumen);
  if (resumen.errores_5xx > 0 || resumen.sin_respuesta > 0 || resumen.p95_ms > umbralMs) {
    console.log('Se detiene la prueba: hubo errores del servidor o la latencia superó el umbral.');
    process.exitCode = 2;
    break;
  }
}
