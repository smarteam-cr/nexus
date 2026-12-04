-- 2026-12-03 · El conector de Claude, fase 1: la puerta OAuth propia de Nexus y el registro de cada llamada.
-- (docs/plan-conector-claude.md › 2.2 y 2.8; DECISIONS «Nexus como conector de Claude».)
--
-- Por qué: el Claude de una persona (claude.ai, la app de escritorio, el teléfono) entra a /api/mcp con el login de
-- Google de siempre y Nexus le emite sus propios tokens. Se guarda la HUELLA (sha256) de cada token, nunca el token, con
-- su vencimiento, y se puede cortar desde «Conexiones con Claude». Cada llamada a una herramienta deja una fila: quién,
-- qué herramienta, qué cuenta pidió, cuándo y cuánto devolvió (sin el contenido); de ahí salen los topes por persona.
--
-- QUÉ ENTRA (ADITIVO; se puede correr dos veces):
--   1. La tabla "ConexionDeClaude" (una por cada «Permitir»), con RLS y sin políticas: nadie la lee con la clave pública.
--   2. La tabla "LlamadaDelConector" (una por llamada), con RLS y sin políticas.
--   Ninguna fila existente cambia.
--
-- ⛔ ORDEN: este SQL va ANTES del deploy del código del conector. Sin él, /api/mcp responde 401 a todo (no encuentra la
-- conexión) y «Conexiones con Claude» dice que falta el SQL; el resto de Nexus no las lee.
--
-- Volver atrás: DROP TABLE IF EXISTS "LlamadaDelConector"; DROP TABLE IF EXISTS "ConexionDeClaude";
--
-- Correr: npm run db:sql -- scripts/sql/2026-12-03-conector-de-claude.sql   (simulacro; con --apply y ALLOW_PROD_WRITE=1 aplica y anota)
-- Después: npx prisma generate + reiniciar el dev server · npm run check:esquema.
-- ⛔ NUNCA `prisma db push`.

CREATE TABLE IF NOT EXISTS "ConexionDeClaude" (
  "id"                     TEXT NOT NULL,
  "appUserId"              TEXT NOT NULL,
  "clienteOAuth"           TEXT NOT NULL,
  "aplicacion"             TEXT NOT NULL,
  "redirectUri"            TEXT NOT NULL,
  "alcances"               TEXT[],
  "recurso"                TEXT NOT NULL,
  "codigoHuella"           TEXT,
  "codigoVence"            TIMESTAMP(3),
  "codeChallenge"          TEXT,
  "accesoHuella"           TEXT,
  "accesoVence"            TIMESTAMP(3),
  "refrescoHuella"         TEXT,
  "refrescoVence"          TIMESTAMP(3),
  "refrescosUsados"        TEXT[] DEFAULT ARRAY[]::TEXT[],
  "refrescadaEn"           TIMESTAMP(3),
  "ultimoUsoEn"            TIMESTAMP(3),
  "cortadaEn"              TIMESTAMP(3),
  "cortadaPorEmail"        TEXT,
  "createdAt"              TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ConexionDeClaude_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "ConexionDeClaude_codigoHuella_key" ON "ConexionDeClaude" ("codigoHuella");
CREATE UNIQUE INDEX IF NOT EXISTS "ConexionDeClaude_accesoHuella_key" ON "ConexionDeClaude" ("accesoHuella");
CREATE UNIQUE INDEX IF NOT EXISTS "ConexionDeClaude_refrescoHuella_key" ON "ConexionDeClaude" ("refrescoHuella");
CREATE INDEX IF NOT EXISTS "ConexionDeClaude_appUserId_createdAt_idx" ON "ConexionDeClaude" ("appUserId", "createdAt");
-- Para reconocer un refresco ya usado sin recorrer la tabla (el canje es público).
CREATE INDEX IF NOT EXISTS "ConexionDeClaude_refrescosUsados_idx" ON "ConexionDeClaude" USING GIN ("refrescosUsados");
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ConexionDeClaude_appUserId_fkey') THEN
    ALTER TABLE "ConexionDeClaude" ADD CONSTRAINT "ConexionDeClaude_appUserId_fkey" FOREIGN KEY ("appUserId") REFERENCES "AppUser"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
ALTER TABLE "ConexionDeClaude" ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS "LlamadaDelConector" (
  "id"           TEXT NOT NULL,
  "conexionId"   TEXT,
  "appUserId"    TEXT NOT NULL,
  "herramienta"  TEXT NOT NULL,
  "cuentaPedida" TEXT,
  "resultado"    TEXT NOT NULL,
  "caracteres"   INTEGER NOT NULL,
  "ms"           INTEGER NOT NULL,
  "createdAt"    TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "LlamadaDelConector_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "LlamadaDelConector_appUserId_createdAt_idx" ON "LlamadaDelConector" ("appUserId", "createdAt");
CREATE INDEX IF NOT EXISTS "LlamadaDelConector_conexionId_createdAt_idx" ON "LlamadaDelConector" ("conexionId", "createdAt");
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'LlamadaDelConector_conexionId_fkey') THEN
    ALTER TABLE "LlamadaDelConector" ADD CONSTRAINT "LlamadaDelConector_conexionId_fkey" FOREIGN KEY ("conexionId") REFERENCES "ConexionDeClaude"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'LlamadaDelConector_appUserId_fkey') THEN
    ALTER TABLE "LlamadaDelConector" ADD CONSTRAINT "LlamadaDelConector_appUserId_fkey" FOREIGN KEY ("appUserId") REFERENCES "AppUser"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
ALTER TABLE "LlamadaDelConector" ENABLE ROW LEVEL SECURITY;
