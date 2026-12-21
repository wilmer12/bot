-- Fase 1: órdenes P2P, historial de estados, mercado y sugerencias de repricing.

CREATE TABLE IF NOT EXISTS ordenes (
  numero_orden        TEXT PRIMARY KEY,           -- orderNumber de Binance
  tipo                TEXT NOT NULL CHECK (tipo IN ('BUY', 'SELL')),
  activo              TEXT NOT NULL,              -- USDT
  fiat                TEXT NOT NULL,              -- VES
  cantidad            NUMERIC(20, 8) NOT NULL,    -- USDT
  precio              NUMERIC(20, 8) NOT NULL,    -- VES por USDT
  total_fiat          NUMERIC(20, 2) NOT NULL,    -- VES
  comision            NUMERIC(20, 8) NOT NULL DEFAULT 0,
  estado_binance      TEXT NOT NULL,              -- estado tal cual lo da Binance
  estado              TEXT NOT NULL,              -- estado interno (máquina de estados)
  contraparte_apodo   TEXT,
  creada_en           TIMESTAMPTZ NOT NULL,
  actualizada_en      TIMESTAMPTZ NOT NULL DEFAULT now(),
  datos_crudos        JSONB NOT NULL              -- respuesta original, para auditoría
);

CREATE INDEX IF NOT EXISTS ordenes_estado_idx ON ordenes (estado);
CREATE INDEX IF NOT EXISTS ordenes_creada_idx ON ordenes (creada_en DESC);

CREATE TABLE IF NOT EXISTS ordenes_historial (
  id               BIGSERIAL PRIMARY KEY,
  numero_orden     TEXT NOT NULL REFERENCES ordenes (numero_orden),
  estado_anterior  TEXT,
  estado_nuevo     TEXT NOT NULL,
  ocurrido_en      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS ordenes_historial_orden_idx ON ordenes_historial (numero_orden);

-- Foto del libro de anuncios en cada consulta (top N competidores)
CREATE TABLE IF NOT EXISTS mercado_snapshots (
  id            BIGSERIAL PRIMARY KEY,
  lado          TEXT NOT NULL CHECK (lado IN ('BUY', 'SELL')),  -- lado de NUESTRO anuncio
  activo        TEXT NOT NULL,
  fiat          TEXT NOT NULL,
  anuncios      JSONB NOT NULL,
  tomado_en     TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS mercado_snapshots_tomado_idx ON mercado_snapshots (tomado_en DESC);

-- Precio que el repricer habría puesto (Fase 1 no modifica anuncios)
CREATE TABLE IF NOT EXISTS repricing_sugerencias (
  id                  BIGSERIAL PRIMARY KEY,
  lado                TEXT NOT NULL CHECK (lado IN ('BUY', 'SELL')),
  mejor_competidor    NUMERIC(20, 8),
  competidor_apodo    TEXT,
  precio_sugerido     NUMERIC(20, 8),
  limitado_por_tope   BOOLEAN NOT NULL,
  motivo              TEXT NOT NULL,
  creado_en           TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS repricing_sugerencias_creado_idx ON repricing_sugerencias (creado_en DESC);

CREATE TABLE IF NOT EXISTS migraciones (
  nombre      TEXT PRIMARY KEY,
  aplicada_en TIMESTAMPTZ NOT NULL DEFAULT now()
);
