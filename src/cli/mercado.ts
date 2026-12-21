/**
 * Prueba rápida sin base de datos ni API Key:
 *   npm run mercado
 * Muestra los primeros anuncios de cada lado y el precio que sugeriría el repricer.
 */
import { config } from '../config.js';
import { analizarLado } from '../tareas/vigilarMercado.js';

for (const lado of ['SELL', 'BUY'] as const) {
  const { anuncios, sugerencia } = await analizarLado(config, lado);
  console.log(`\n=== Competencia de tu anuncio de ${lado === 'SELL' ? 'VENTA' : 'COMPRA'} (${config.ACTIVO}/${config.FIAT}) ===`);
  console.table(
    anuncios.slice(0, 5).map((a) => ({
      apodo: a.apodo,
      precio: a.precio,
      min: a.montoMinimo,
      max: a.montoMaximo,
      ordenesMes: a.ordenesMes,
      pagos: a.metodosPago.join(','),
    })),
  );
  console.log('Sugerencia:', sugerencia);
}
