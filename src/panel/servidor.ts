import { createServer, type IncomingMessage } from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import type { Config } from '../config.js';
import type { ClienteBinance } from '../binance/cliente.js';
import { cambiarAnuncioAuto, guardarModo, guardarPausa, leerAjustes } from '../control/ajustes.js';
import { pool } from '../db/pool.js';
import { estadoAnuncios, pausaEmergencia } from '../tareas/repricing.js';
import { iniciadoEn, saludActual } from './salud.js';

/**
 * Panel web. Escucha únicamente en localhost.
 *   GET  /              página del panel
 *   GET  /api/estado    datos en JSON
 *   POST /api/control   cambia modo, pausa o automático por anuncio
 *
 * Los POST exigen la cabecera X-Panel: así el navegador no deja que otra web
 * abierta en tu PC envíe órdenes al panel (requeriría CORS, que no se habilita).
 */

const RUTA_HTML = path.resolve(path.dirname(fileURLToPath(import.meta.url)), 'panel.html');

async function estado(cfg: Config, cliente: ClienteBinance | null) {
  const [sugerencias, snapshots, ordenes, contadores, cambios, ajustes] = await Promise.all([
    pool.query(
      `SELECT lado, mejor_competidor::float8 AS mejor, competidor_apodo AS apodo,
              precio_sugerido::float8 AS sugerido, limitado_por_tope AS tope, motivo, creado_en AS en
         FROM repricing_sugerencias
        WHERE creado_en > now() - interval '2 hours'
        ORDER BY creado_en`,
    ),
    pool.query(
      `SELECT DISTINCT ON (lado) lado, anuncios, tomado_en AS en
         FROM mercado_snapshots ORDER BY lado, tomado_en DESC`,
    ),
    pool.query(
      `SELECT numero_orden AS numero, tipo, cantidad::float8 AS usdt, precio::float8 AS precio,
              total_fiat::float8 AS ves, estado, estado_binance, contraparte_apodo AS contraparte, creada_en AS en
         FROM ordenes ORDER BY creada_en DESC LIMIT 20`,
    ),
    pool.query(
      `SELECT (SELECT count(*) FROM repricing_sugerencias WHERE creado_en > now() - interval '1 hour')::int AS ciclos_hora,
              (SELECT count(*) FROM ordenes WHERE creada_en::date = current_date)::int AS ordenes_hoy`,
    ),
    pool.query(
      `SELECT numero_anuncio AS numero, lado, precio_anterior::float8 AS anterior, precio_nuevo::float8 AS nuevo,
              modo, resultado, motivo, error, creado_en AS en
         FROM repricing_cambios ORDER BY creado_en DESC LIMIT 30`,
    ),
    leerAjustes(),
  ]);

  return {
    ahora: new Date().toISOString(),
    iniciadoEn,
    config: {
      activo: cfg.ACTIVO,
      fiat: cfg.FIAT,
      metodosPago: cfg.METODOS_PAGO,
      miApodo: cfg.MI_APODO,
      delta: cfg.REPRICING_DELTA,
      ventaMinimo: cfg.VENTA_PRECIO_MINIMO ?? null,
      compraMaximo: cfg.COMPRA_PRECIO_MAXIMO ?? null,
      competidorMontoMinimo: cfg.COMPETIDOR_MONTO_MINIMO,
      intervaloSeg: cfg.REPRICING_INTERVALO_SEG,
      minSegEntreCambios: cfg.REPRICING_MIN_SEG_ENTRE_CAMBIOS,
      cambioMaxPct: cfg.REPRICING_CAMBIO_MAX_PCT,
      apiKey: cliente !== null,
    },
    control: ajustes,
    salud: saludActual(),
    sugerencias: sugerencias.rows,
    competencia: Object.fromEntries(snapshots.rows.map((r) => [r.lado, { en: r.en, anuncios: r.anuncios }])),
    misAnuncios: estadoAnuncios,
    cambios: cambios.rows,
    ordenes: ordenes.rows,
    contadores: contadores.rows[0],
  };
}

async function leerCuerpo(req: IncomingMessage): Promise<Record<string, unknown>> {
  let texto = '';
  for await (const trozo of req) {
    texto += trozo;
    if (texto.length > 10_000) throw new Error('Petición demasiado grande');
  }
  return texto ? (JSON.parse(texto) as Record<string, unknown>) : {};
}

async function control(cfg: Config, cliente: ClienteBinance | null, orden: Record<string, unknown>): Promise<string> {
  switch (orden.accion) {
    case 'modo': {
      if (orden.modo !== 'REAL' && orden.modo !== 'SIMULACION') throw new Error('Modo no válido');
      if (orden.modo === 'REAL' && !cliente) throw new Error('Para el modo REAL hace falta la API Key en .env');
      await guardarModo(orden.modo);
      return `Modo cambiado a ${orden.modo}`;
    }
    case 'pausa': {
      await guardarPausa(true);
      return pausaEmergencia(cfg, cliente, (await leerAjustes()).modo);
    }
    case 'reanudar': {
      await guardarPausa(false);
      return 'Bot reanudado. Los anuncios que se pusieron fuera de línea hay que volver a ponerlos en línea en Binance.';
    }
    case 'auto': {
      if (typeof orden.numero !== 'string' || typeof orden.activo !== 'boolean') throw new Error('Datos no válidos');
      await cambiarAnuncioAuto(orden.numero, orden.activo);
      return `Automático ${orden.activo ? 'encendido' : 'apagado'} para el anuncio ${orden.numero}`;
    }
    default:
      throw new Error('Acción desconocida');
  }
}

export function iniciarPanel(cfg: Config, cliente: ClienteBinance | null) {
  const servidor = createServer(async (req, res) => {
    const json = (codigo: number, datos: unknown) => {
      res.writeHead(codigo, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify(datos));
    };
    try {
      if (req.method === 'GET' && (req.url === '/' || req.url === '/index.html')) {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(await readFile(RUTA_HTML));
        return;
      }
      if (req.method === 'GET' && req.url === '/api/estado') {
        json(200, await estado(cfg, cliente));
        return;
      }
      if (req.method === 'POST' && req.url === '/api/control') {
        if (req.headers['x-panel'] !== '1') {
          json(403, { error: 'Prohibido' });
          return;
        }
        const mensaje = await control(cfg, cliente, await leerCuerpo(req));
        console.log(`[panel] ${mensaje}`);
        json(200, { mensaje });
        return;
      }
      res.writeHead(404).end('No encontrado');
    } catch (err) {
      json(500, { error: (err as Error).message });
    }
  });
  servidor.listen(cfg.PANEL_PUERTO, '127.0.0.1');
  return servidor;
}
