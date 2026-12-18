import styles from './Spinner.module.css';

/** Spinner sencillo. `chico` es para dentro de un botón. */
export function Spinner({ chico = false }) {
  return <span className={`${styles.spinner} ${chico ? styles.chico : ''}`} aria-hidden="true" />;
}

/**
 * Bloque de carga para una sección o página: spinner + texto.
 * Si la carga falló, muestra el error y un botón para reintentar.
 */
export default function Cargando({ texto = 'Cargando…', error = null, onReintentar }) {
  if (error) {
    return (
      <div className={styles.bloque} role="alert">
        <p className={styles.error}>No se pudieron cargar los datos. Revisa la conexión e inténtalo de nuevo.</p>
        {onReintentar && (
          <button type="button" className="btn-secondary" onClick={onReintentar}>
            Reintentar
          </button>
        )}
      </div>
    );
  }
  return (
    <div className={styles.bloque} role="status" aria-live="polite">
      <Spinner />
      <p>{texto}</p>
    </div>
  );
}
