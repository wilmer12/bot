import { config, tieneCredencialesBinance, type Config } from '../config.js';
import { construirQuery, firmar } from './firma.js';

/**
 * Cliente de la API privada de Binance (SAPI) para C2C/P2P.
 * Lectura: historial de órdenes y anuncios propios. Escritura (solo merchants): precio y
 * estado de anuncios. La API Key NUNCA debe tener permiso de retiro.
 */

export interface OrdenBinance {
  orderNumber: string;
  advNo?: string;
  tradeType: 'BUY' | 'SELL';
  asset: string;
  fiat: string;
  amount: string;
  totalPrice: string;
  unitPrice: string;
  orderStatus: string;
  createTime: number;
  commission?: string;
  counterPartNickName?: string;
  advertisementRole?: string;
}

/** Anuncio propio, tal como lo devuelve /sapi/v1/c2c/agent/ads/getDetailByNo */
export interface MiAnuncio {
  advNo: string;
  tradeType: 'BUY' | 'SELL';
  asset: string;
  fiatUnit: string;
  /** 1 = en línea, 3 = fuera de línea, 4 = cerrado */
  advStatus: number;
  /** 1 = fijo, 2 = flotante */
  priceType: number;
  price: number | string;
  initAmount?: number | string;
  surplusAmount?: number | string;
  maxSingleTransAmount?: number | string;
  minSingleTransAmount?: number | string;
  buyerKycLimit?: number;
  buyerRegDaysLimit?: number;
  buyerBtcPositionLimit?: number | string;
  remarks?: string;
  autoReplyMsg?: string;
  payTimeLimit?: number;
  takerAdditionalKycRequired?: number;
  tradeMethods?: Array<{ payId?: number; identifier?: string; tradeMethodName?: string }>;
}

/**
 * Campos que `ads/update` acepta. Binance exige mandar el anuncio completo (error -9000
 * si solo va el campo cambiado), así que se copian del detalle actual.
 */
const CAMPOS_ACTUALIZABLES = [
  'priceType',
  'initAmount',
  'maxSingleTransAmount',
  'minSingleTransAmount',
  'buyerKycLimit',
  'buyerRegDaysLimit',
  'buyerBtcPositionLimit',
  'remarks',
  'autoReplyMsg',
  'payTimeLimit',
  'advStatus',
  'takerAdditionalKycRequired',
] as const;

interface RespuestaComun<T> {
  code: string;
  message?: string | null;
  data?: T;
  success?: boolean;
}

interface RespuestaHistorial {
  code: string;
  message?: string | null;
  data?: OrdenBinance[];
  total?: number;
  success?: boolean;
}

export class ClienteBinance {
  constructor(private readonly cfg: Config = config) {}

  /**
   * Petición firmada. La firma cubre solo el query string (timestamp incluido);
   * en los POST el cuerpo va aparte como JSON.
   */
  private async firmado<T>(
    metodo: 'GET' | 'POST',
    ruta: string,
    params: Record<string, string | number | undefined> = {},
    cuerpo?: unknown,
  ): Promise<T> {
    if (!tieneCredencialesBinance(this.cfg)) {
      throw new Error('Faltan BINANCE_API_KEY / BINANCE_API_SECRET en el archivo .env');
    }
    const query = construirQuery({ ...params, recvWindow: 10_000, timestamp: Date.now() });
    const url = `${this.cfg.BINANCE_BASE_URL}${ruta}?${query}&signature=${firmar(query, this.cfg.BINANCE_API_SECRET)}`;

    const res = await fetch(url, {
      method: metodo,
      headers: {
        'X-MBX-APIKEY': this.cfg.BINANCE_API_KEY,
        ...(cuerpo !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      body: cuerpo !== undefined ? JSON.stringify(cuerpo) : undefined,
      signal: AbortSignal.timeout(10_000),
    });
    const texto = await res.text();
    if (!res.ok) throw new Error(`Binance ${ruta} HTTP ${res.status}: ${texto.slice(0, 300)}`);
    return JSON.parse(texto) as T;
  }

  private async c2c<T>(metodo: 'GET' | 'POST', ruta: string, params = {}, cuerpo?: unknown): Promise<T> {
    const json = await this.firmado<RespuestaComun<T>>(metodo, ruta, params, cuerpo);
    if (json.code !== '000000') {
      throw new Error(`Binance ${ruta} error ${json.code}: ${json.message ?? 'sin mensaje'}`);
    }
    return json.data as T;
  }

  /** Tus anuncios (solo merchants). */
  async misAnuncios(): Promise<MiAnuncio[]> {
    const data = await this.c2c<unknown>('POST', '/sapi/v1/c2c/agent/ads/listWithPagination', {}, { page: 1, rows: 20 });
    if (Array.isArray(data)) return data as MiAnuncio[];
    const d = data as { list?: MiAnuncio[]; data?: MiAnuncio[] } | undefined;
    return d?.list ?? d?.data ?? [];
  }

  async detalleAnuncio(advNo: string): Promise<MiAnuncio> {
    return this.c2c<MiAnuncio>('POST', '/sapi/v1/c2c/agent/ads/getDetailByNo', { advNo });
  }

  /** Cambia el precio de un anuncio de precio fijo, conservando el resto de su configuración. */
  async actualizarPrecio(advNo: string, precio: number): Promise<void> {
    const actual = await this.detalleAnuncio(advNo);
    if (actual.priceType !== 1) {
      throw new Error(`El anuncio ${advNo} usa precio flotante; cámbialo a precio fijo en Binance`);
    }
    const cuerpo: Record<string, unknown> = { advNo };
    for (const campo of CAMPOS_ACTUALIZABLES) {
      if (actual[campo] !== undefined && actual[campo] !== null) cuerpo[campo] = actual[campo];
    }
    cuerpo.price = precio;
    cuerpo.tradeMethods = (actual.tradeMethods ?? []).map((m) => ({
      ...(m.payId !== undefined ? { payId: m.payId } : {}),
      identifier: m.identifier,
    }));
    const ok = await this.c2c<boolean>('POST', '/sapi/v1/c2c/agent/ads/update', {}, cuerpo);
    if (ok === false) throw new Error(`Binance rechazó el cambio de precio del anuncio ${advNo}`);
  }

  /** Pone anuncios fuera de línea (pausa de emergencia). */
  async ponerFueraDeLinea(advNos: string[]): Promise<void> {
    if (!advNos.length) return;
    const r = await this.c2c<{ status?: boolean; failList?: Array<{ advNo: string; errorMessage?: string }> }>(
      'POST',
      '/sapi/v1/c2c/agent/ads/updateStatus',
      {},
      { advNos, advStatus: 3 },
    );
    if (r?.failList?.length) {
      throw new Error(`No se pudieron pausar: ${r.failList.map((f) => `${f.advNo} (${f.errorMessage ?? '?'})`).join(', ')}`);
    }
  }

  /** Historial de órdenes P2P del usuario (incluye las activas). */
  async historialOrdenes(op: { tipo?: 'BUY' | 'SELL'; desde?: number; hasta?: number; pagina?: number; filas?: number } = {}) {
    const json = await this.firmado<RespuestaHistorial>('GET', '/sapi/v1/c2c/orderMatch/listUserOrderHistory', {
      tradeType: op.tipo,
      startTimestamp: op.desde,
      endTimestamp: op.hasta,
      page: op.pagina ?? 1,
      rows: op.filas ?? 50,
    });
    if (json.code !== '000000') {
      throw new Error(`Binance error ${json.code}: ${json.message ?? 'sin mensaje'}`);
    }
    return { ordenes: json.data ?? [], total: json.total ?? 0 };
  }
}
