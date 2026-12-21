import { pool } from '../db/pool.js';

export type Modo = 'SIMULACION' | 'REAL';

export interface Ajustes {
  modo: Modo;
  pausa: boolean;
  anunciosAuto: string[];
}

export async function leerAjustes(): Promise<Ajustes> {
  const { rows } = await pool.query<{ clave: string; valor: unknown }>('SELECT clave, valor FROM ajustes');
  const m = new Map(rows.map((r) => [r.clave, r.valor]));
  return {
    modo: m.get('modo') === 'REAL' ? 'REAL' : 'SIMULACION',
    pausa: m.get('pausa') === true,
    anunciosAuto: Array.isArray(m.get('anuncios_auto')) ? (m.get('anuncios_auto') as string[]) : [],
  };
}

async function guardar(clave: string, valor: unknown) {
  await pool.query(
    `INSERT INTO ajustes (clave, valor, actualizado_en) VALUES ($1, $2, now())
     ON CONFLICT (clave) DO UPDATE SET valor = EXCLUDED.valor, actualizado_en = now()`,
    [clave, JSON.stringify(valor)],
  );
}

export const guardarModo = (modo: Modo) => guardar('modo', modo);
export const guardarPausa = (pausa: boolean) => guardar('pausa', pausa);

export async function cambiarAnuncioAuto(numeroAnuncio: string, activo: boolean) {
  const { anunciosAuto } = await leerAjustes();
  const set = new Set(anunciosAuto);
  if (activo) set.add(numeroAnuncio);
  else set.delete(numeroAnuncio);
  await guardar('anuncios_auto', [...set]);
}
