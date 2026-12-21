-- Fase 2A: repricing real con modo simulación, pausa de emergencia y registro de cambios.

-- Ajustes que se cambian desde el panel y sobreviven a reinicios
CREATE TABLE IF NOT EXISTS ajustes (
  clave           TEXT PRIMARY KEY,
  valor           JSONB NOT NULL,
  actualizado_en  TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO ajustes (clave, valor) VALUES
  ('modo', '"SIMULACION"'),     -- SIMULACION | REAL
  ('pausa', 'false'),           -- pausa global (kill switch)
  ('anuncios_auto', '[]')       -- advNo de los anuncios con repricing automático encendido
ON CONFLICT (clave) DO NOTHING;

-- Cada cambio de precio (simulado o real) que decide el bot
CREATE TABLE IF NOT EXISTS repricing_cambios (
  id               BIGSERIAL PRIMARY KEY,
  numero_anuncio   TEXT NOT NULL,
  lado             TEXT NOT NULL CHECK (lado IN ('BUY', 'SELL')),
  precio_anterior  NUMERIC(20, 8) NOT NULL,
  precio_nuevo     NUMERIC(20, 8) NOT NULL,
  modo             TEXT NOT NULL CHECK (modo IN ('SIMULACION', 'REAL')),
  resultado        TEXT NOT NULL CHECK (resultado IN ('SIMULADO', 'OK', 'ERROR')),
  motivo           TEXT NOT NULL,
  error            TEXT,
  creado_en        TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS repricing_cambios_creado_idx ON repricing_cambios (creado_en DESC);
