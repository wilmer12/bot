import type { Anuncio, Lado } from '../binance/mercado.js';

/**
 * Calcula el precio para quedar de primeros sin pasar nuestro tope.
 *
 * - Anuncio de VENTA (vendemos USDT): gana el precio MÁS BAJO.
 *   Sugerido = mejor competidor - delta, pero nunca por debajo de `precioMinimo`.
 * - Anuncio de COMPRA (compramos USDT): gana el precio MÁS ALTO.
 *   Sugerido = mejor competidor + delta, pero nunca por encima de `precioMaximo`.
 *
 * Es una función pura: no llama a Binance ni a la base de datos.
 */

export interface ParametrosRepricing {
  lado: Lado;
  delta: number;
  /** Tope de VENTA: no vender por debajo de esto */
  precioMinimo?: number;
  /** Tope de COMPRA: no comprar por encima de esto */
  precioMaximo?: number;
  /** Apodo propio, para no competir contra nosotros mismos */
  miApodo?: string;
  /** Ignorar anuncios cuyo máximo por orden (VES) sea menor que esto */
  competidorMontoMinimo?: number;
  /** Decimales del precio en Binance (VES suele usar 2-3) */
  decimales?: number;
}

export interface Sugerencia {
  lado: Lado;
  precioSugerido: number | null;
  mejorCompetidor: number | null;
  competidorApodo: string | null;
  limitadoPorTope: boolean;
  motivo: string;
}

export function calcularPrecio(anuncios: Anuncio[], p: ParametrosRepricing): Sugerencia {
  const decimales = p.decimales ?? 3;
  const montoMin = p.competidorMontoMinimo ?? 0;
  const miApodo = p.miApodo?.trim().toLowerCase();

  const competidores = anuncios.filter(
    (a) =>
      Number.isFinite(a.precio) &&
      a.precio > 0 &&
      a.montoMaximo >= montoMin &&
      (!miApodo || a.apodo.trim().toLowerCase() !== miApodo),
  );

  const base: Omit<Sugerencia, 'precioSugerido' | 'limitadoPorTope' | 'motivo'> = {
    lado: p.lado,
    mejorCompetidor: null,
    competidorApodo: null,
  };

  if (competidores.length === 0) {
    return { ...base, precioSugerido: null, limitadoPorTope: false, motivo: 'Sin competidores válidos' };
  }

  const mejor =
    p.lado === 'SELL'
      ? competidores.reduce((a, b) => (b.precio < a.precio ? b : a))
      : competidores.reduce((a, b) => (b.precio > a.precio ? b : a));

  const conMejor = { ...base, mejorCompetidor: mejor.precio, competidorApodo: mejor.apodo };

  if (p.lado === 'SELL') {
    if (p.precioMinimo === undefined) {
      return { ...conMejor, precioSugerido: null, limitadoPorTope: false, motivo: 'Falta VENTA_PRECIO_MINIMO' };
    }
    const objetivo = redondear(mejor.precio - p.delta, decimales, 'abajo');
    if (objetivo < p.precioMinimo) {
      return {
        ...conMejor,
        precioSugerido: p.precioMinimo,
        limitadoPorTope: true,
        motivo: `El primer puesto exige ${objetivo}, por debajo del mínimo ${p.precioMinimo}`,
      };
    }
    return { ...conMejor, precioSugerido: objetivo, limitadoPorTope: false, motivo: `Mejora a ${mejor.apodo}` };
  }

  if (p.precioMaximo === undefined) {
    return { ...conMejor, precioSugerido: null, limitadoPorTope: false, motivo: 'Falta COMPRA_PRECIO_MAXIMO' };
  }
  const objetivo = redondear(mejor.precio + p.delta, decimales, 'arriba');
  if (objetivo > p.precioMaximo) {
    return {
      ...conMejor,
      precioSugerido: p.precioMaximo,
      limitadoPorTope: true,
      motivo: `El primer puesto exige ${objetivo}, por encima del máximo ${p.precioMaximo}`,
    };
  }
  return { ...conMejor, precioSugerido: objetivo, limitadoPorTope: false, motivo: `Mejora a ${mejor.apodo}` };
}

/**
 * Redondea al número de decimales de Binance. La dirección asegura que el redondeo
 * nunca nos deje empatados o peor que el competidor por culpa de un decimal.
 */
function redondear(valor: number, decimales: number, direccion: 'arriba' | 'abajo'): number {
  const f = 10 ** decimales;
  const escalado = Math.round(valor * f * 1e6) / 1e6; // limpia errores de coma flotante
  const r = direccion === 'arriba' ? Math.ceil(escalado) : Math.floor(escalado);
  return r / f;
}
