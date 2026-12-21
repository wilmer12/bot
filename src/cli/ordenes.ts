/**
 * Prueba de la API Key sin base de datos:
 *   npm run ordenes
 * Lista tus órdenes P2P de las últimas 24 horas.
 */
import { ClienteBinance } from '../binance/cliente.js';
import { estadoDesdeBinance } from '../ordenes/estados.js';

const { ordenes, total } = await new ClienteBinance().historialOrdenes({ desde: Date.now() - 24 * 60 * 60 * 1000 });
console.log(`Órdenes en las últimas 24 h: ${total}`);
console.table(
  ordenes.map((o) => ({
    orden: o.orderNumber,
    tipo: o.tradeType,
    usdt: o.amount,
    precio: o.unitPrice,
    ves: o.totalPrice,
    binance: o.orderStatus,
    estado: estadoDesdeBinance(o.orderStatus),
    contraparte: o.counterPartNickName,
  })),
);
