import type { Config } from '../config.js';
import { buscarAnuncios, type Lado } from '../binance/mercado.js';
import { guardarSnapshot, guardarSugerencia } from '../db/repositorios.js';
import { calcularPrecio, type Sugerencia } from '../repricing/repricer.js';

/** Consulta la competencia de un lado y calcula el precio sugerido. No guarda nada. */
export async function analizarLado(cfg: Config, lado: Lado) {
  const anuncios = await buscarAnuncios({
    activo: cfg.ACTIVO,
    fiat: cfg.FIAT,
    ladoNuestro: lado,
    metodosPago: cfg.METODOS_PAGO,
  });
  const sugerencia = calcularPrecio(anuncios, {
    lado,
    delta: cfg.REPRICING_DELTA,
    precioMinimo: cfg.VENTA_PRECIO_MINIMO,
    precioMaximo: cfg.COMPRA_PRECIO_MAXIMO,
    miApodo: cfg.MI_APODO,
    competidorMontoMinimo: cfg.COMPETIDOR_MONTO_MINIMO,
  });
  return { anuncios, sugerencia };
}

/** Un ciclo completo: ambos lados, guardando snapshot y sugerencia en la base de datos. */
export async function cicloMercado(cfg: Config): Promise<Sugerencia[]> {
  const resultados: Sugerencia[] = [];
  for (const lado of ['SELL', 'BUY'] as const) {
    const { anuncios, sugerencia } = await analizarLado(cfg, lado);
    await guardarSnapshot(lado, cfg.ACTIVO, cfg.FIAT, anuncios.slice(0, 10));
    await guardarSugerencia(sugerencia);
    resultados.push(sugerencia);
  }
  return resultados;
}
