import { describe, expect, it } from 'vitest';
import { decidirCambio } from '../src/repricing/decision.js';

const base = { ahora: 100_000, minSegEntreCambios: 15, cambioMaxPct: 1 };

describe('decidirCambio', () => {
  it('no cambia sin sugerencia', () => {
    expect(decidirCambio({ ...base, precioActual: 1000, precioSugerido: null }).cambiar).toBe(false);
  });

  it('no cambia si ya está en el precio', () => {
    expect(decidirCambio({ ...base, precioActual: 999.99, precioSugerido: 999.99 }).cambiar).toBe(false);
  });

  it('cambia al precio sugerido', () => {
    const d = decidirCambio({ ...base, precioActual: 1001, precioSugerido: 999.99 });
    expect(d).toMatchObject({ cambiar: true, precioNuevo: 999.99 });
  });

  it('respeta el tiempo mínimo entre cambios', () => {
    const d = decidirCambio({ ...base, precioActual: 1001, precioSugerido: 999.99, ultimoCambioEn: 95_000 });
    expect(d.cambiar).toBe(false);
    expect(d.motivo).toContain('10 s');
  });

  it('limita los saltos grandes', () => {
    const d = decidirCambio({ ...base, precioActual: 1000, precioSugerido: 950 });
    expect(d).toMatchObject({ cambiar: true, precioNuevo: 990 });
  });

  it('limita los saltos grandes hacia arriba', () => {
    const d = decidirCambio({ ...base, precioActual: 1000, precioSugerido: 1100 });
    expect(d.precioNuevo).toBe(1010);
  });
});
