import pg from 'pg';
import { config } from '../config.js';

// NUMERIC llega como texto para no perder precisión; lo convertimos donde haga falta.
export const pool = new pg.Pool({ connectionString: config.DATABASE_URL, max: 5 });

// Si PostgreSQL se reinicia (Docker cerrado, PC en reposo), una conexión inactiva emite
// 'error'. Sin este manejador el proceso entero se cae; con él, el pool la descarta y el
// siguiente ciclo vuelve a conectar solo.
pool.on('error', (err) => {
  console.error(`[db] Conexión perdida con PostgreSQL (${err.message}). Se reintentará en el próximo ciclo.`);
});
