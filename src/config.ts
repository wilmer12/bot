import 'dotenv/config';
import { z } from 'zod';

const numeroOpcional = z
  .string()
  .optional()
  .transform((v) => (v === undefined || v.trim() === '' ? undefined : Number(v)))
  .refine((v) => v === undefined || Number.isFinite(v), 'debe ser un número');

const esquema = z.object({
  BINANCE_API_KEY: z.string().default(''),
  BINANCE_API_SECRET: z.string().default(''),
  BINANCE_BASE_URL: z.string().url().default('https://api.binance.com'),

  DATABASE_URL: z.string().default('postgres://bot:bot@localhost:5432/bot_p2p'),

  ACTIVO: z.string().default('USDT'),
  FIAT: z.string().default('VES'),
  METODOS_PAGO: z
    .string()
    .default('')
    .transform((v) => v.split(',').map((s) => s.trim()).filter(Boolean)),
  MI_APODO: z.string().default(''),

  REPRICING_INTERVALO_SEG: z.coerce.number().positive().default(10),
  REPRICING_DELTA: z.coerce.number().nonnegative().default(0.01),
  VENTA_PRECIO_MINIMO: numeroOpcional,
  COMPRA_PRECIO_MAXIMO: numeroOpcional,
  COMPETIDOR_MONTO_MINIMO: z.coerce.number().nonnegative().default(0),
  REPRICING_MIN_SEG_ENTRE_CAMBIOS: z.coerce.number().nonnegative().default(15),
  REPRICING_CAMBIO_MAX_PCT: z.coerce.number().positive().default(1),

  ORDENES_INTERVALO_SEG: z.coerce.number().positive().default(30),

  PANEL_PUERTO: z.coerce.number().int().positive().default(4700),
});

export type Config = z.infer<typeof esquema>;

export const config: Config = esquema.parse(process.env);

export function tieneCredencialesBinance(c: Config = config): boolean {
  return c.BINANCE_API_KEY !== '' && c.BINANCE_API_SECRET !== '';
}
