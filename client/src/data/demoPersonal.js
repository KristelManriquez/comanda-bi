/**
 * Cuentas del personal SOLO para la demo en el navegador (sin servidor).
 *
 * Seguridad (H-02, H-03): cuando el front se compila con VITE_API_URL, vite.config.js
 * reemplaza este archivo por demoPersonal.vacio.js, de modo que estos correos y esta
 * contraseña no llegan al bundle publicado. Las cuentas reales viven solo en el servidor.
 */
export const usuarios = [
  { id: 1, nombre: 'Diego', correo: 'admin@el10.cl', rol: 'administrador', activo: true },
  { id: 2, nombre: 'Cocina El 10', correo: 'cocina@el10.cl', rol: 'cocina', activo: true },
];

/** Contraseña de las cuentas de la demo (no es la del servidor). */
export const PASSWORD_DEMO = 'el10-2026';
