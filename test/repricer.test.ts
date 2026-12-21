import { describe, expect, it } from 'vitest';
import type { Anuncio } from '../src/binance/mercado.js';
import { calcularPrecio } from '../src/repricing/repricer.js';

const anuncio = (apodo: string, precio: number, montoMaximo = 100_000): Anuncio => ({
  numeroAnuncio: apodo,
  precio,
  montoMinimo: 100,
  montoMaximo,
  disponible: 1000,
  metodosPago: ['PagoMovil'],
  apodo,
  ordenesMes: 100,
  tasaCompletadas: 0.99,
});

describe('repricer VENTA', () => {
  const libro = [anuncio('A', 50.5), anuncio('B', 50.3), anuncio('C', 50.8)];

  it('se pone justo por debajo del más barato', () => {
    const s = calcularPrecio(libro, { lado: 'SELL', delta: 0.01, precioMinimo: 49 });
    expect(s.mejorCompetidor).toBe(50.3);
    expect(s.competidorApodo).toBe('B');
    expect(s.precioSugerido).toBe(50.29);
    expect(s.limitadoPorTope).toBe(false);
  });

  it('nunca baja del precio mínimo', () => {
    const s = calcularPrecio(libro, { lado: 'SELL', delta: 0.01, precioMinimo: 50.4 });
    expect(s.precioSugerido).toBe(50.4);
    expect(s.limitadoPorTope).toBe(true);
  });

  it('se ignora a sí mismo', () => {
    const s = calcularPrecio(libro, { lado: 'SELL', delta: 0.01, precioMinimo: 49, miApodo: 'b' });
    expect(s.competidorApodo).toBe('A');
    expect(s.precioSugerido).toBe(50.49);
  });

  it('ignora anuncios pequeños', () => {
    const s = calcularPrecio([anuncio('chico', 50, 500), anuncio('grande', 51)], {
      lado: 'SELL',
      delta: 0.01,
      precioMinimo: 40,
      competidorMontoMinimo: 1000,
    });
    expect(s.competidorApodo).toBe('grande');
  });

  it('un delta menor que la precisión no deja empate', () => {
    const s = calcularPrecio([anuncio('A', 50.3)], { lado: 'SELL', delta: 0.0001, precioMinimo: 40 });
    expect(s.precioSugerido).toBeLessThan(50.3);
  });

  it('sin precio mínimo no sugiere nada', () => {
    const s = calcularPrecio(libro, { lado: 'SELL', delta: 0.01 });
    expect(s.precioSugerido).toBeNull();
  });
});

describe('repricer COMPRA', () => {
  const libro = [anuncio('A', 49.5), anuncio('B', 49.9), anuncio('C', 49.1)];

  it('se pone justo por encima del que más paga', () => {
    const s = calcularPrecio(libro, { lado: 'BUY', delta: 0.01, precioMaximo: 51 });
    expect(s.precioSugerido).toBe(49.91);
  });

  it('nunca pasa del precio máximo', () => {
    const s = calcularPrecio(libro, { lado: 'BUY', delta: 0.01, precioMaximo: 49.8 });
    expect(s.precioSugerido).toBe(49.8);
    expect(s.limitadoPorTope).toBe(true);
  });

  it('sin competidores no sugiere nada', () => {
    const s = calcularPrecio([], { lado: 'BUY', delta: 0.01, precioMaximo: 51 });
    expect(s.precioSugerido).toBeNull();
  });
});
