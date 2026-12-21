import { readdir, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { pool } from './pool.js';

const carpeta = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../db/migrations');

export async function migrar(): Promise<string[]> {
  const cliente = await pool.connect();
  const aplicadas: string[] = [];
  try {
    await cliente.query(
      'CREATE TABLE IF NOT EXISTS migraciones (nombre TEXT PRIMARY KEY, aplicada_en TIMESTAMPTZ NOT NULL DEFAULT now())',
    );
    const archivos = (await readdir(carpeta)).filter((f) => f.endsWith('.sql')).sort();
    for (const archivo of archivos) {
      const ya = await cliente.query('SELECT 1 FROM migraciones WHERE nombre = $1', [archivo]);
      if (ya.rowCount) continue;
      const sql = await readFile(path.join(carpeta, archivo), 'utf8');
      await cliente.query('BEGIN');
      try {
        await cliente.query(sql);
        await cliente.query('INSERT INTO migraciones (nombre) VALUES ($1)', [archivo]);
        await cliente.query('COMMIT');
        aplicadas.push(archivo);
      } catch (err) {
        await cliente.query('ROLLBACK');
        throw err;
      }
    }
  } finally {
    cliente.release();
  }
  return aplicadas;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  migrar()
    .then((a) => console.log(a.length ? `Migraciones aplicadas: ${a.join(', ')}` : 'Base de datos al día'))
    .catch((err) => {
      console.error(
        'Error al migrar:',
        err.code === 'ECONNREFUSED' ? 'no se puede conectar a PostgreSQL (¿Docker encendido?)' : err.message,
      );
      process.exitCode = 1;
    })
    .finally(() => pool.end());
}
