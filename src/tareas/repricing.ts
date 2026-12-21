import type { Config } from '../config.js';
import type { ClienteBinance, MiAnuncio } from '../binance/cliente.js';
import type { Lado } from '../binance/mercado.js';
import { leerAjustes, type Ajustes } from '../control/ajustes.js';
import { pool } from '../db/pool.js';
import { decidirCambio } from '../repricing/decision.js';
import type { Sugerencia } from '../repricing/repricer.js';

/**
 * Aplica (o simula) el precio sugerido a tus anuncios en línea.
 * Nada se escribe en Binance salvo que: modo = REAL, sin pausa y el anuncio tenga el automático encendido.
 */

export interface EstadoAnuncio {
  numero: string;
  lado: Lado;
  enLinea: boolean;
  precioFijo: boolean;
  precioActual: number;
  precioSugerido: number | null;
  disponible: number | null;
  auto: boolean;
  decision: string;
}

/** Último estado de tus anuncios, para el panel */
export let estadoAnuncios: { en: string | null; anuncios: EstadoAnuncio[] } = { en: null, anuncios: [] };
const ultimoCambio = new Map<string, number>();

async function registrarCambio(c: {
  numero: string;
  lado: Lado;
  anterior: number;
  nuevo: number;
  modo: Ajustes['modo'];
  resultado: 'SIMULADO' | 'OK' | 'ERROR';
  motivo: string;
  error?: string;
}) {
  await pool.query(
    `INSERT INTO repricing_cambios (numero_anuncio, lado, precio_anterior, precio_nuevo, modo, resultado, motivo, error)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
    [c.numero, c.lado, c.anterior, c.nuevo, c.modo, c.resultado, c.motivo, c.error ?? null],
  );
}

export async function cicloRepricing(cfg: Config, cliente: ClienteBinance, sugerencias: Sugerencia[]) {
  const ajustes = await leerAjustes();
  const propios = (await cliente.misAnuncios()).filter((a) => a.asset === cfg.ACTIVO && a.fiatUnit === cfg.FIAT);
  const porLado = new Map(sugerencias.map((s) => [s.lado, s]));
  const eventos: string[] = [];
  const estado: EstadoAnuncio[] = [];

  for (const a of propios) {
    const fila = await procesarAnuncio(cfg, cliente, a, porLado.get(a.tradeType), ajustes, eventos);
    estado.push(fila);
  }
  estadoAnuncios = { en: new Date().toISOString(), anuncios: estado };
  return eventos;
}

async function procesarAnuncio(
  cfg: Config,
  cliente: ClienteBinance,
  a: MiAnuncio,
  sugerencia: Sugerencia | undefined,
  ajustes: Ajustes,
  eventos: string[],
): Promise<EstadoAnuncio> {
  const precioActual = Number(a.price);
  const fila: EstadoAnuncio = {
    numero: a.advNo,
    lado: a.tradeType,
    enLinea: a.advStatus === 1,
    precioFijo: a.priceType === 1,
    precioActual,
    precioSugerido: sugerencia?.precioSugerido ?? null,
    disponible: a.surplusAmount != null ? Number(a.surplusAmount) : null,
    auto: ajustes.anunciosAuto.includes(a.advNo),
    decision: '',
  };

  if (!fila.enLinea) return { ...fila, decision: 'Fuera de línea: no se toca' };
  if (!fila.precioFijo) return { ...fila, decision: 'Precio flotante: cámbialo a fijo en Binance' };

  const d = decidirCambio({
    precioActual,
    precioSugerido: fila.precioSugerido,
    ahora: Date.now(),
    ultimoCambioEn: ultimoCambio.get(a.advNo),
    minSegEntreCambios: cfg.REPRICING_MIN_SEG_ENTRE_CAMBIOS,
    cambioMaxPct: cfg.REPRICING_CAMBIO_MAX_PCT,
  });
  if (!d.cambiar || d.precioNuevo == null) return { ...fila, decision: d.motivo };

  if (ajustes.pausa) return { ...fila, decision: `PAUSADO · habría puesto ${d.precioNuevo}` };
  if (!fila.auto) return { ...fila, decision: `Automático apagado · pondría ${d.precioNuevo}` };

  ultimoCambio.set(a.advNo, Date.now());
  const lado = a.tradeType === 'SELL' ? 'VENTA' : 'COMPRA';

  if (ajustes.modo === 'SIMULACION') {
    await registrarCambio({ numero: a.advNo, lado: a.tradeType, anterior: precioActual, nuevo: d.precioNuevo, modo: 'SIMULACION', resultado: 'SIMULADO', motivo: d.motivo });
    eventos.push(`[SIMULACIÓN] ${lado} ${a.advNo}: ${precioActual} → ${d.precioNuevo}`);
    return { ...fila, decision: `Simulado: ${precioActual} → ${d.precioNuevo}` };
  }

  try {
    await cliente.actualizarPrecio(a.advNo, d.precioNuevo);
    await registrarCambio({ numero: a.advNo, lado: a.tradeType, anterior: precioActual, nuevo: d.precioNuevo, modo: 'REAL', resultado: 'OK', motivo: d.motivo });
    eventos.push(`[REAL] ${lado} ${a.advNo}: ${precioActual} → ${d.precioNuevo}`);
    return { ...fila, precioActual: d.precioNuevo, decision: `Cambiado: ${precioActual} → ${d.precioNuevo}` };
  } catch (err) {
    const msg = (err as Error).message;
    await registrarCambio({ numero: a.advNo, lado: a.tradeType, anterior: precioActual, nuevo: d.precioNuevo, modo: 'REAL', resultado: 'ERROR', motivo: d.motivo, error: msg });
    eventos.push(`[ERROR] ${lado} ${a.advNo}: ${msg}`);
    return { ...fila, decision: `Error al cambiar: ${msg}` };
  }
}

/** Pausa de emergencia: en modo REAL pone fuera de línea todos tus anuncios en línea. */
export async function pausaEmergencia(cfg: Config, cliente: ClienteBinance | null, modo: Ajustes['modo']) {
  if (modo !== 'REAL' || !cliente) return 'Pausa activada (modo simulación: no se tocan los anuncios)';
  const enLinea = (await cliente.misAnuncios())
    .filter((a) => a.asset === cfg.ACTIVO && a.fiatUnit === cfg.FIAT && a.advStatus === 1)
    .map((a) => a.advNo);
  await cliente.ponerFueraDeLinea(enLinea);
  return `Pausa activada · ${enLinea.length} anuncio(s) puestos fuera de línea`;
}
