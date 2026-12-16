import { fileURLToPath } from 'node:url'
import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig(({ command, mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_')
  const conApi = Boolean(env.VITE_API_URL)
  const demoPermitido = env.VITE_MODO_DEMO === 'true'

  // H-07 del informe de seguridad: un build de producción sin servidor sería la demo
  // en el navegador (sin seguridad real). Solo se permite si se pide explícitamente.
  if (command === 'build' && mode === 'production' && !conApi && !demoPermitido) {
    throw new Error(
      'Falta VITE_API_URL: el build de producción debe apuntar a la API. ' +
        'Para publicar solo la demo sin servidor, define VITE_MODO_DEMO=true.'
    )
  }

  return {
    plugins: [react()],
    resolve: {
      // H-02 y H-03: con servidor, las cuentas de la demo no se incluyen en el bundle
      alias: conApi
        ? [{ find: /^\.\.\/data\/demoPersonal$/, replacement: fileURLToPath(new URL('./src/data/demoPersonal.vacio.js', import.meta.url)) }]
        : [],
    },
    server: {
      // host: true permite abrir la app desde tu teléfono en la misma red Wi-Fi
      // (Vite muestra la dirección "Network" al iniciar, ej. http://192.168.1.20:5173)
      host: true,
      port: 5173,
    },
    build: {
      // Sin mapas de código fuente en producción
      sourcemap: false,
    },
    // Vitest: pruebas unitarias en src (las de sistema, en e2e/, las ejecuta Playwright)
    test: {
      include: ['src/**/*.test.js'],
    },
  }
})
