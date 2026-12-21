import { config, tieneCredencialesBinance } from './config.js';
import { ClienteBinance } from './binance/cliente.js';
import { migrar } from './db/migrate.js';
import { pool } from './db/pool.js';
import { cicloMercado } from './tareas/vigilarMercado.js';
import { cicloOrdenes } from './tareas/sincronizarOrdenes.js';
import { iniciarPanel } from './panel/servidor.js';
import { registrarError, registrarExito, registrarTarea } from './panel/salud.js';
import { leerAjustes } from './control/ajustes.js';
import { cicloRepricing } from './tareas/repricing.js';

/**
 * - Vigila el mercado y calcula el precio óptimo (Fase 1)
 * - Sincroniza tus órdenes P2P en la base de datos (si hay API Key)
 * - Repricing de tus anuncios (Fase 2A): en SIMULACION solo registra; en REAL cambia precios
 */

const hora = () => new Date().toLocaleTimeString('es-VE');

function repetir(nombre: string, segundos: number, tarea: () => Promise<void>) {
  let activo = true;
  registrarTarea(nombre);
  const bucle = async () => {
    while (activo) {
      const inicio = Date.now();
      try {
        await tarea();
        registrarExito(nombre, Date.now() - inicio);
      } catch (err) {
        const mensaje = explicarError(err);
        registrarError(nombre, mensaje);
        console.error(`[${hora()}] [${nombre}] error:`, mensaje);
      }
      await new Promise((r) => setTimeout(r, segundos * 1000));
    }
  };
  void bucle();
  return () => {
    activo = false;
  };
}

async function main() {
  const aplicadas = await migrar();
  if (aplicadas.length) console.log(`Migraciones aplicadas: ${aplicadas.join(', ')}`);

  const cliente = tieneCredencialesBinance() ? new ClienteBinance() : null;
  const { modo, pausa } = await leerAjustes();
  console.log(`Bot P2P — ${config.ACTIVO}/${config.FIAT} · modo ${modo}${pausa ? ' · PAUSADO' : ''}`);
  const panel = iniciarPanel(config, cliente);
  panel.on('listening', () => console.log(`Panel: http://localhost:${config.PANEL_PUERTO}`));
  panel.on('error', (err) => console.error('No se pudo abrir el panel:', err.message));
  if (cliente) registrarTarea('repricing');

  const paradas = [
    repetir('mercado', config.REPRICING_INTERVALO_SEG, async () => {
      const sugerencias = await cicloMercado(config);
      for (const s of sugerencias) {
        const lado = s.lado === 'SELL' ? 'VENTA ' : 'COMPRA';
        console.log(
          `[${hora()}] ${lado} mejor=${s.mejorCompetidor ?? '-'} (${s.competidorApodo ?? '-'}) ` +
            `sugerido=${s.precioSugerido ?? '-'}${s.limitadoPorTope ? ' [TOPE]' : ''} · ${s.motivo}`,
        );
      }
      if (!cliente) return;
      // El repricing va justo después de leer el mercado, con la sugerencia más fresca
      const inicio = Date.now();
      try {
        for (const e of await cicloRepricing(config, cliente, sugerencias)) console.log(`[${hora()}] ${e}`);
        registrarExito('repricing', Date.now() - inicio);
      } catch (err) {
        const mensaje = explicarError(err);
        registrarError('repricing', mensaje);
        console.error(`[${hora()}] [repricing] error:`, mensaje);
      }
    }),
  ];

  if (cliente) {
    paradas.push(
      repetir('ordenes', config.ORDENES_INTERVALO_SEG, async () => {
        const { total, cambios } = await cicloOrdenes(cliente);
        for (const c of cambios) {
          console.log(`[${hora()}] Orden ${c.numero} (${c.tipo}): ${c.de ?? 'nueva'} → ${c.a}`);
        }
        if (!cambios.length) console.log(`[${hora()}] Órdenes sincronizadas (${total} en 24 h, sin cambios)`);
      }),
    );
  } else {
    console.log('Sin API Key de Binance: solo se vigila el mercado (añade las claves en .env para órdenes y repricing).');
  }

  const salir = async () => {
    console.log('\nDeteniendo…');
    paradas.forEach((p) => p());
    panel.close();
    await pool.end();
    process.exit(0);
  };
  process.on('SIGINT', salir);
  process.on('SIGTERM', salir);
}

function explicarError(err: unknown): string {
  const e = err as Error & { code?: string; errors?: Error[] };
  if (e.code === 'ECONNREFUSED') {
    return 'No se puede conectar a la base de datos PostgreSQL. ¿Está encendido Docker Desktop y ejecutaste "docker compose up -d"?';
  }
  return e.message || e.errors?.map((x) => x.message).join('; ') || String(err);
}

main().catch(async (err) => {
  console.error('Error al arrancar:', explicarError(err));
  await pool.end();
  process.exitCode = 1;
});
