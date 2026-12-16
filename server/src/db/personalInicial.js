/**
 * Cuentas iniciales del personal de El 10. La contraseña NO está aquí: se toma de
 * CLAVE_INICIAL_PERSONAL al crear la base de datos (o se genera al azar) y se guarda
 * solo como hash bcrypt. Debe cambiarse al ingresar, en Administración › Usuarios.
 *
 * El equipo es de tres personas: dos en la cocina del carro, que comparten la pantalla
 * de cocina, y el administrador, que además atiende las mesas como garzón.
 */
export const usuarios = [
  { id: 1, nombre: 'Diego', correo: 'admin@el10.cl', rol: 'administrador', activo: true },
  { id: 2, nombre: 'Cocina El 10', correo: 'cocina@el10.cl', rol: 'cocina', activo: true },
];
