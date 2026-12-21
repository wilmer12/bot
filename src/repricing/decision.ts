/**
 * Decide si se cambia el precio de un anuncio y a cuánto, con frenos de seguridad:
 *  - no cambia si ya está en el precio sugerido
 *  - respeta un tiempo mínimo entre cambios del mismo anuncio
 *  - limita cada cambio a un % máximo (si el salto es mayor, se acerca por pasos)
 * Los topes de precio del usuario ya vienen aplicados en `precioSugerido`.
 */

export interface EntradaDecision {
  precioActual: number;
  precioSugerido: number | null;
  ahora: number;
  ultimoCambioEn?: number;
  minSegEntreCambios: number;
  cambioMaxPct: number;
  decimales?: number;
}

export interface Decision {
  cambiar: boolean;
  precioNuevo: number | null;
  motivo: string;
}

export function decidirCambio(e: EntradaDecision): Decision {
  if (e.precioSugerido == null) return { cambiar: false, precioNuevo: null, motivo: 'Sin precio sugerido' };

  const f = 10 ** (e.decimales ?? 3);
  const diferencia = e.precioSugerido - e.precioActual;
  if (Math.abs(diferencia) < 0.5 / f) {
    return { cambiar: false, precioNuevo: null, motivo: 'Ya está en el precio óptimo' };
  }

  if (e.ultimoCambioEn !== undefined) {
    const espera = e.minSegEntreCambios * 1000 - (e.ahora - e.ultimoCambioEn);
    if (espera > 0) {
      return { cambiar: false, precioNuevo: null, motivo: `Esperando ${Math.ceil(espera / 1000)} s entre cambios` };
    }
  }

  const maxPaso = (e.precioActual * e.cambioMaxPct) / 100;
  if (Math.abs(diferencia) > maxPaso) {
    const paso = Math.round((e.precioActual + Math.sign(diferencia) * maxPaso) * f) / f;
    return {
      cambiar: true,
      precioNuevo: paso,
      motivo: `Salto grande (${diferencia.toFixed(2)}): se acerca por pasos de máx. ${e.cambioMaxPct}%`,
    };
  }

  return { cambiar: true, precioNuevo: Math.round(e.precioSugerido * f) / f, motivo: 'Ajuste al precio sugerido' };
}
