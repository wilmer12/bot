/**
 * Libro de anuncios público de Binance P2P (el mismo que ve la web).
 * No requiere API Key. Es solo lectura.
 *
 * Ojo con el sentido de "tradeType" en esta búsqueda: es lo que quiere hacer QUIEN BUSCA.
 * - Para ver los anuncios de VENTA (competencia de nuestro anuncio de venta) se pide tradeType=BUY.
 * - Para ver los anuncios de COMPRA (competencia de nuestro anuncio de compra) se pide tradeType=SELL.
 */

export type Lado = 'BUY' | 'SELL';

export interface Anuncio {
  numeroAnuncio: string;
  precio: number;
  montoMinimo: number;
  montoMaximo: number;
  disponible: number;
  metodosPago: string[];
  apodo: string;
  ordenesMes: number;
  tasaCompletadas: number;
}

interface RespuestaBusqueda {
  code: string;
  message?: string | null;
  success?: boolean;
  data?: Array<{
    adv: {
      advNo: string;
      price: string;
      minSingleTransAmount: string;
      maxSingleTransAmount: string;
      dynamicMaxSingleTransAmount?: string;
      surplusAmount: string;
      tradeMethods?: Array<{ identifier?: string; tradeMethodName?: string }>;
    };
    advertiser: {
      nickName: string;
      monthOrderCount?: number;
      monthFinishRate?: number;
    };
  }>;
}

const URL_BUSQUEDA = 'https://p2p.binance.com/bapi/c2c/v2/friendly/c2c/adv/search';

export interface OpcionesBusqueda {
  activo: string;
  fiat: string;
  /** Lado de NUESTRO anuncio cuya competencia queremos ver */
  ladoNuestro: Lado;
  metodosPago?: string[];
  filas?: number;
}

export async function buscarAnuncios(op: OpcionesBusqueda): Promise<Anuncio[]> {
  const cuerpo = {
    asset: op.activo,
    fiat: op.fiat,
    tradeType: op.ladoNuestro === 'SELL' ? 'BUY' : 'SELL',
    page: 1,
    rows: op.filas ?? 20,
    payTypes: op.metodosPago ?? [],
    publisherType: null,
  };

  const res = await fetch(URL_BUSQUEDA, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(cuerpo),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`Binance P2P respondió HTTP ${res.status}`);

  const json = (await res.json()) as RespuestaBusqueda;
  if (json.code !== '000000' || !json.data) {
    throw new Error(`Binance P2P error ${json.code}: ${json.message ?? 'sin mensaje'}`);
  }

  return json.data.map(({ adv, advertiser }) => ({
    numeroAnuncio: adv.advNo,
    precio: Number(adv.price),
    montoMinimo: Number(adv.minSingleTransAmount),
    montoMaximo: Number(adv.dynamicMaxSingleTransAmount ?? adv.maxSingleTransAmount),
    disponible: Number(adv.surplusAmount),
    metodosPago: (adv.tradeMethods ?? []).map((m) => m.identifier ?? m.tradeMethodName ?? '?'),
    apodo: advertiser.nickName,
    ordenesMes: advertiser.monthOrderCount ?? 0,
    tasaCompletadas: advertiser.monthFinishRate ?? 0,
  }));
}
