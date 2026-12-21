import { ClienteBinance } from '../binance/cliente.js';
import { guardarOrden } from '../db/repositorios.js';

const UN_DIA_MS = 24 * 60 * 60 * 1000;

/** Trae las órdenes de las últimas 24 h y las guarda. Devuelve los cambios de estado detectados. */
export async function cicloOrdenes(cliente: ClienteBinance) {
  const { ordenes } = await cliente.historialOrdenes({ desde: Date.now() - UN_DIA_MS, filas: 100 });
  const cambios: Array<{ numero: string; tipo: string; de: string | null; a: string }> = [];
  for (const o of ordenes) {
    const r = await guardarOrden(o);
    if (r.cambioEstado) {
      cambios.push({ numero: o.orderNumber, tipo: o.tradeType, de: r.cambioEstado.de, a: r.cambioEstado.a });
    }
  }
  return { total: ordenes.length, cambios };
}
