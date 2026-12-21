import type { OrdenBinance } from '../binance/cliente.js';
import type { Anuncio, Lado } from '../binance/mercado.js';
import { estadoDesdeBinance, type Estado } from '../ordenes/estados.js';
import type { Sugerencia } from '../repricing/repricer.js';
import { pool } from './pool.js';

export interface ResultadoGuardado {
  nueva: boolean;
  cambioEstado: { de: Estado | null; a: Estado } | null;
}

/** Inserta o actualiza una orden y registra el cambio de estado en el historial. */
export async function guardarOrden(o: OrdenBinance): Promise<ResultadoGuardado> {
  const estado = estadoDesdeBinance(o.orderStatus);
  const cliente = await pool.connect();
  try {
    await cliente.query('BEGIN');
    const previo = await cliente.query<{ estado: Estado }>(
      'SELECT estado FROM ordenes WHERE numero_orden = $1 FOR UPDATE',
      [o.orderNumber],
    );
    const estadoPrevio = previo.rows[0]?.estado ?? null;

    await cliente.query(
      `INSERT INTO ordenes (numero_orden, tipo, activo, fiat, cantidad, precio, total_fiat, comision,
                            estado_binance, estado, contraparte_apodo, creada_en, datos_crudos)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,to_timestamp($12 / 1000.0),$13)
       ON CONFLICT (numero_orden) DO UPDATE SET
         estado_binance = EXCLUDED.estado_binance,
         estado = EXCLUDED.estado,
         comision = EXCLUDED.comision,
         datos_crudos = EXCLUDED.datos_crudos,
         actualizada_en = now()`,
      [
        o.orderNumber,
        o.tradeType,
        o.asset,
        o.fiat,
        o.amount,
        o.unitPrice,
        o.totalPrice,
        o.commission ?? '0',
        o.orderStatus,
        estado,
        o.counterPartNickName ?? null,
        o.createTime,
        JSON.stringify(o),
      ],
    );

    let cambioEstado: ResultadoGuardado['cambioEstado'] = null;
    if (estadoPrevio !== estado) {
      await cliente.query(
        'INSERT INTO ordenes_historial (numero_orden, estado_anterior, estado_nuevo) VALUES ($1, $2, $3)',
        [o.orderNumber, estadoPrevio, estado],
      );
      cambioEstado = { de: estadoPrevio, a: estado };
    }
    await cliente.query('COMMIT');
    return { nueva: previo.rowCount === 0, cambioEstado };
  } catch (err) {
    await cliente.query('ROLLBACK');
    throw err;
  } finally {
    cliente.release();
  }
}

export async function guardarSnapshot(lado: Lado, activo: string, fiat: string, anuncios: Anuncio[]): Promise<void> {
  await pool.query('INSERT INTO mercado_snapshots (lado, activo, fiat, anuncios) VALUES ($1, $2, $3, $4)', [
    lado,
    activo,
    fiat,
    JSON.stringify(anuncios),
  ]);
}

export async function guardarSugerencia(s: Sugerencia): Promise<void> {
  await pool.query(
    `INSERT INTO repricing_sugerencias (lado, mejor_competidor, competidor_apodo, precio_sugerido, limitado_por_tope, motivo)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [s.lado, s.mejorCompetidor, s.competidorApodo, s.precioSugerido, s.limitadoPorTope, s.motivo],
  );
}
