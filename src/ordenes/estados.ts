/**
 * Estados internos de una orden y transiciones permitidas.
 * En la Fase 1 el estado se deduce del que reporta Binance; a partir de la Fase 3
 * el orquestador usará `puedeTransicionar` para impedir saltos no autorizados.
 */

export const ESTADOS = [
  'PENDIENTE_PAGO',
  'PAGADA',
  'VERIFICANDO_BANCO',
  'LIBERANDO',
  'COMPLETADA',
  'CANCELADA',
  'EN_DISPUTA',
  'REVISION_MANUAL',
  'DESCONOCIDO',
] as const;

export type Estado = (typeof ESTADOS)[number];

const TRANSICIONES: Record<Estado, readonly Estado[]> = {
  PENDIENTE_PAGO: ['PAGADA', 'CANCELADA', 'EN_DISPUTA', 'REVISION_MANUAL'],
  PAGADA: ['VERIFICANDO_BANCO', 'LIBERANDO', 'COMPLETADA', 'EN_DISPUTA', 'REVISION_MANUAL', 'CANCELADA'],
  VERIFICANDO_BANCO: ['LIBERANDO', 'REVISION_MANUAL', 'EN_DISPUTA', 'CANCELADA'],
  LIBERANDO: ['COMPLETADA', 'EN_DISPUTA'],
  REVISION_MANUAL: ['LIBERANDO', 'COMPLETADA', 'CANCELADA', 'EN_DISPUTA'],
  EN_DISPUTA: ['COMPLETADA', 'CANCELADA'],
  COMPLETADA: [],
  CANCELADA: [],
  DESCONOCIDO: [...ESTADOS],
};

export function puedeTransicionar(desde: Estado, hacia: Estado): boolean {
  return desde === hacia || TRANSICIONES[desde].includes(hacia);
}

export function esFinal(estado: Estado): boolean {
  return estado === 'COMPLETADA' || estado === 'CANCELADA';
}

/** Traduce el `orderStatus` de Binance a nuestro estado interno. */
export function estadoDesdeBinance(orderStatus: string): Estado {
  switch (orderStatus) {
    case 'PENDING':
    case 'TRADING':
      return 'PENDIENTE_PAGO';
    case 'BUYER_PAYED':
      return 'PAGADA';
    case 'DISTRIBUTING':
      return 'LIBERANDO';
    case 'COMPLETED':
      return 'COMPLETADA';
    case 'IN_APPEAL':
      return 'EN_DISPUTA';
    case 'CANCELLED':
    case 'CANCELLED_BY_SYSTEM':
      return 'CANCELADA';
    default:
      return 'DESCONOCIDO';
  }
}
