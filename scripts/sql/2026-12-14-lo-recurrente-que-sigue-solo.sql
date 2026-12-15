-- 2026-12-14 · Plan «Finanzas para 2027», tanda 3 («Lo recurrente que sigue solo»).
--
--   1. El tipo de cada servicio para Finanzas (3.1): implementación recurrente, hosting, smartflow, proyecto o licencia.
--      Nexus lo propone (lib/finanzas/tipo-de-servicio.ts) y una persona lo confirma en Finanzas › Pendientes. Son tres
--      columnas de "ServicioContratado" que van juntas: el tipo, quién lo confirmó y cuándo. El tipo de cobranza
--      ("tipoServicio") NO se toca: sigue siendo el que usan los cobros, las comisiones y las alertas.
--   2. Lo mensual sigue solo (3.2): una suscripción que se confirma después de que el servicio ya tuvo cuotas o facturas
--      por fuera de Cobranza arranca en un mes, no desde el inicio del servicio. "PlanDePago"."desdePeriodo" es ese mes:
--      antes de él la suscripción no genera cuotas nuevas (las que ya estaban se quedan). Lo lee el motor
--      (lib/cobranza/engine.ts, caso SUSCRIPCION). Sin el mes, igual que siempre.
--      "DecisionDeSuscripcion" guarda cada clic sobre la lista («que siga sola», «no es mensual») y lo que contesta
--      dirección cuando la propuesta espera a Alex («¿sigue después de marzo?»). APPEND-ONLY: vale la más nueva.
--   3. Lo recurrente vendido (3.3): "LineaDeVenta" copia las líneas de cada venta ganada de HubSpot (lo hace la
--      sincronización de ventas ganadas). "DecisionDeRecurrenteVendido" guarda lo que decide una persona sobre cada línea
--      recurrente que no se factura: «Facturar desde…» (con el servicio que creó) o «No se factura» (con la razón).
--      APPEND-ONLY: vale la más nueva de cada línea.
--
-- QUÉ ENTRA (ADITIVO; se puede correr dos veces):
--   · Columnas nullable en "ServicioContratado" ("tipoFinanzas", "tipoFinanzasPor", "tipoFinanzasEn") y en "PlanDePago"
--     ("desdePeriodo"), con sus CHECK. Ninguna fila existente cambia: todas quedan en null.
--   · Las tablas "LineaDeVenta" (cuelga de la venta; se borra con ella), "DecisionDeSuscripcion" y
--     "DecisionDeRecurrenteVendido", con RLS y sin políticas.
--
-- ⛔ ORDEN: ANTES del deploy del código que lo usa. Las columnas nuevas las lee todo lo que lee un servicio o un plan: sin
--   ellas, /api/health responde 503 y el deploy se revierte solo.
--
-- Volver atrás (mirar antes cuántas filas tienen: se pierden los tipos confirmados, las decisiones y las líneas copiadas):
--   DROP TABLE IF EXISTS "LineaDeVenta"; DROP TABLE IF EXISTS "DecisionDeSuscripcion"; DROP TABLE IF EXISTS "DecisionDeRecurrenteVendido";
--   ALTER TABLE "ServicioContratado" DROP COLUMN IF EXISTS "tipoFinanzas", DROP COLUMN IF EXISTS "tipoFinanzasPor", DROP COLUMN IF EXISTS "tipoFinanzasEn";
--   ALTER TABLE "PlanDePago" DROP COLUMN IF EXISTS "desdePeriodo";
--   ⚠ Con suscripciones ya confirmadas desde un mes: sin "desdePeriodo" el motor rellenaría los meses de antes (cuotas que
--   ya se facturaron por fuera). Antes de quitar la columna, desactivar esos planes.
--
-- Correr: npm run db:sql -- scripts/sql/2026-12-14-lo-recurrente-que-sigue-solo.sql   (simulacro; con --apply
--   y ALLOW_PROD_WRITE=1 aplica y anota)
-- Después: npx prisma generate + reiniciar el dev server · npm run check:esquema.
-- ⛔ NUNCA `prisma db push`.

-- 1. El tipo de cada servicio para Finanzas.
ALTER TABLE "ServicioContratado" ADD COLUMN IF NOT EXISTS "tipoFinanzas" TEXT;
ALTER TABLE "ServicioContratado" ADD COLUMN IF NOT EXISTS "tipoFinanzasPor" TEXT;
ALTER TABLE "ServicioContratado" ADD COLUMN IF NOT EXISTS "tipoFinanzasEn" TIMESTAMP(3);
DO $$
BEGIN
  -- Texto con CHECK y no enum, para no pedir `ALTER TYPE … ADD VALUE` si mañana hay un tipo más.
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ServicioContratado_tipoFinanzas_check') THEN
    ALTER TABLE "ServicioContratado" ADD CONSTRAINT "ServicioContratado_tipoFinanzas_check" CHECK (
      "tipoFinanzas" IS NULL OR "tipoFinanzas" IN ('IMPLEMENTACION_RECURRENTE', 'HOSTING', 'SMARTFLOW', 'PROYECTO', 'LICENCIA')
    );
  END IF;
  -- Los tres van juntos: un tipo confirmado dice quién y cuándo.
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ServicioContratado_tipoFinanzas_juntos') THEN
    ALTER TABLE "ServicioContratado" ADD CONSTRAINT "ServicioContratado_tipoFinanzas_juntos" CHECK (
      ("tipoFinanzas" IS NULL AND "tipoFinanzasPor" IS NULL AND "tipoFinanzasEn" IS NULL)
      OR ("tipoFinanzas" IS NOT NULL AND "tipoFinanzasPor" IS NOT NULL AND "tipoFinanzasEn" IS NOT NULL)
    );
  END IF;
END $$;

-- 2. Desde qué mes genera cuotas una suscripción.
ALTER TABLE "PlanDePago" ADD COLUMN IF NOT EXISTS "desdePeriodo" TEXT;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'PlanDePago_desdePeriodo_check') THEN
    ALTER TABLE "PlanDePago" ADD CONSTRAINT "PlanDePago_desdePeriodo_check" CHECK (
      "desdePeriodo" IS NULL OR ("desdePeriodo" ~ '^[0-9]{4}-(0[1-9]|1[0-2])$' AND "template" = 'SUSCRIPCION')
    );
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS "DecisionDeSuscripcion" (
  "id"              TEXT NOT NULL,
  "servicioId"      TEXT NOT NULL,
  "decision"        TEXT NOT NULL,
  "desdePeriodo"    TEXT,
  "nuevoServicioId" TEXT,
  "nota"            TEXT,
  "decididoPor"     TEXT NOT NULL,
  "decididoEn"      TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "DecisionDeSuscripcion_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "DecisionDeSuscripcion_servicioId_decididoEn_idx" ON "DecisionDeSuscripcion" ("servicioId", "decididoEn");
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'DecisionDeSuscripcion_decision') THEN
    ALTER TABLE "DecisionDeSuscripcion" ADD CONSTRAINT "DecisionDeSuscripcion_decision" CHECK (
      "decision" IN ('SIGUE_SOLA', 'NO_ES_MENSUAL', 'SIGUE_DESPUES', 'NO_SIGUE')
    );
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'DecisionDeSuscripcion_desdePeriodo') THEN
    ALTER TABLE "DecisionDeSuscripcion" ADD CONSTRAINT "DecisionDeSuscripcion_desdePeriodo" CHECK (
      ("decision" = 'SIGUE_SOLA') = ("desdePeriodo" IS NOT NULL)
      AND ("desdePeriodo" IS NULL OR "desdePeriodo" ~ '^[0-9]{4}-(0[1-9]|1[0-2])$')
    );
  END IF;
END $$;
ALTER TABLE "DecisionDeSuscripcion" ENABLE ROW LEVEL SECURITY;

-- 3. Las líneas de cada venta ganada y lo que se decide sobre las recurrentes.
CREATE TABLE IF NOT EXISTS "LineaDeVenta" (
  "id"                TEXT NOT NULL,
  "ventaId"           TEXT NOT NULL,
  "hubspotLineItemId" TEXT NOT NULL,
  "nombre"            TEXT NOT NULL,
  "descripcion"       TEXT,
  "sku"               TEXT,
  "cantidad"          DECIMAL(14,4),
  "precio"            DECIMAL(14,2),
  "monto"             DECIMAL(14,2),
  "moneda"            TEXT,
  "frecuencia"        TEXT,
  "plazoMeses"        INTEGER,
  "sincronizadoEn"    TIMESTAMP(3) NOT NULL,
  "createdAt"         TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt"         TIMESTAMP(3) NOT NULL,
  CONSTRAINT "LineaDeVenta_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "LineaDeVenta_hubspotLineItemId_key" ON "LineaDeVenta" ("hubspotLineItemId");
CREATE INDEX IF NOT EXISTS "LineaDeVenta_ventaId_idx" ON "LineaDeVenta" ("ventaId");
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'LineaDeVenta_ventaId_fkey') THEN
    ALTER TABLE "LineaDeVenta" ADD CONSTRAINT "LineaDeVenta_ventaId_fkey" FOREIGN KEY ("ventaId") REFERENCES "VentaGanada"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'LineaDeVenta_plazoMeses') THEN
    ALTER TABLE "LineaDeVenta" ADD CONSTRAINT "LineaDeVenta_plazoMeses" CHECK ("plazoMeses" IS NULL OR "plazoMeses" BETWEEN 1 AND 120);
  END IF;
END $$;
ALTER TABLE "LineaDeVenta" ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS "DecisionDeRecurrenteVendido" (
  "id"                TEXT NOT NULL,
  "hubspotLineItemId" TEXT NOT NULL,
  "ventaId"           TEXT NOT NULL,
  "decision"          TEXT NOT NULL,
  "desdePeriodo"      TEXT,
  "servicioId"        TEXT,
  "razon"             TEXT,
  "decididoPor"       TEXT NOT NULL,
  "decididoEn"        TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "DecisionDeRecurrenteVendido_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "DecisionDeRecurrenteVendido_hubspotLineItemId_decididoEn_idx" ON "DecisionDeRecurrenteVendido" ("hubspotLineItemId", "decididoEn");
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'DecisionDeRecurrenteVendido_decision') THEN
    ALTER TABLE "DecisionDeRecurrenteVendido" ADD CONSTRAINT "DecisionDeRecurrenteVendido_decision" CHECK (
      ("decision" = 'FACTURAR' AND "desdePeriodo" IS NOT NULL AND "desdePeriodo" ~ '^[0-9]{4}-(0[1-9]|1[0-2])$')
      OR ("decision" = 'NO_SE_FACTURA' AND length(btrim(coalesce("razon", ''))) > 0)
    );
  END IF;
END $$;
ALTER TABLE "DecisionDeRecurrenteVendido" ENABLE ROW LEVEL SECURITY;
