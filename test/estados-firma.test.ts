import { describe, expect, it } from 'vitest';
import { construirQuery, firmar } from '../src/binance/firma.js';
import { estadoDesdeBinance, puedeTransicionar } from '../src/ordenes/estados.js';

describe('firma Binance', () => {
  it('coincide con el ejemplo oficial de la documentación de Binance', () => {
    const query =
      'symbol=LTCBTC&side=BUY&type=LIMIT&timeInForce=GTC&quantity=1&price=0.1&recvWindow=5000&timestamp=1499827319559';
    const secreto = 'NhqPtmdSJYdKjVHjA7PZj4Mge3R5YNiP1e3UZjInClVN65XAbvqqM6A7H5fATj0j';
    expect(firmar(query, secreto)).toBe('c8db56825ae71d6d79447849e617115f4a920fa2acdcab2b053c4b2838bd6b71');
  });

  it('omite parámetros vacíos', () => {
    expect(construirQuery({ a: 1, b: undefined, c: 'x' })).toBe('a=1&c=x');
  });
});

describe('estados de orden', () => {
  it('traduce los estados de Binance', () => {
    expect(estadoDesdeBinance('TRADING')).toBe('PENDIENTE_PAGO');
    expect(estadoDesdeBinance('BUYER_PAYED')).toBe('PAGADA');
    expect(estadoDesdeBinance('COMPLETED')).toBe('COMPLETADA');
    expect(estadoDesdeBinance('CANCELLED_BY_SYSTEM')).toBe('CANCELADA');
    expect(estadoDesdeBinance('ALGO_NUEVO')).toBe('DESCONOCIDO');
  });

  it('impide saltos no permitidos', () => {
    expect(puedeTransicionar('PENDIENTE_PAGO', 'PAGADA')).toBe(true);
    expect(puedeTransicionar('PENDIENTE_PAGO', 'LIBERANDO')).toBe(false);
    expect(puedeTransicionar('COMPLETADA', 'PENDIENTE_PAGO')).toBe(false);
  });
});
