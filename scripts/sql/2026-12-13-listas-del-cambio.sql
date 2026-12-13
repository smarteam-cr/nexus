-- 2026-12-13 · Finanzas sin diferencias, paso 7: las listas que preparan el cambio de fuente.
-- (docs/plan-finanzas-sin-diferencias.md › «Qué pasa con lo que hoy depende de la cuota», «Los meses cerrados» y
-- «Los pasos de construcción» › 7.)
--
-- Por qué: antes de que lo facturado y lo cobrado salgan de las facturas (paso 8), una persona revisa tres cosas con un
-- clic y queda guardado quién y cuándo:
--   1. «Cobros sin factura» (Finanzas › Pendientes): una cuota que cuenta hoy y no tiene factura en Odoo ni en Mercury se
--      amarra a su factura (eso escribe el número en la cuota, por el camino de siempre) o se marca «no tiene factura».
--      La marca va en "CuotaSinFactura": con el cambio, esa cuota queda como cobrado sin factura en una línea aparte.
--   2. «Pagos retenidos» (Finanzas › Pendientes): cuando el freno de la copia de los pagos retiene un lote, dirección
--      decide «deshacer estos pagos» o «dejarlos vigentes». La copia marca lo retenido en "PagoDeFactura"."retenidoEn";
--      «dejarlos vigentes» pone "mantenerVigente": la copia no deshace ese pago mientras su factura no traiga ningún
--      pago (si trae otro, la conciliación rehecha, se deshace como siempre). La marca se apaga cuando la fuente lo
--      vuelve a dar o cuando se deshace. Cada decisión queda en "DecisionDePagoRetenido", append-only: deshacer después
--      un «dejarlos vigentes» equivocado no borra quién los había dejado vigentes.
--   3. La reexpresión de un mes cerrado (Finanzas › Cierre del mes): el número del mes con la fuente nueva, confirmado
--      por Alex, en "ReexpresionDelMes". "CierreMes"."numeros" no se toca nunca.
--
-- QUÉ ENTRA (ADITIVO; se puede correr dos veces):
--   · La tabla "CuotaSinFactura", APPEND-ONLY (vale la fila más nueva de cada cuota), con RLS y sin políticas.
--   · La tabla "ReexpresionDelMes", APPEND-ONLY (vale la más nueva de cada mes), con RLS y sin políticas.
--   · La tabla "DecisionDePagoRetenido", APPEND-ONLY (una fila por pago y decisión), con RLS y sin políticas.
--   · Dos columnas en "PagoDeFactura" ("retenidoEn" nullable, "mantenerVigente" con default false). Ninguna fila existente
--     cambia de valor.
--
-- ⛔ ORDEN: ANTES del deploy del código que lo usa. La copia de los pagos lee "mantenerVigente": sin la columna, la copia
--   falla (y /api/health responde 503, el deploy se revierte solo).
--
-- Volver atrás (mirar antes cuántas filas tienen: se pierden los clics):
--   DROP TABLE IF EXISTS "CuotaSinFactura"; DROP TABLE IF EXISTS "ReexpresionDelMes"; DROP TABLE IF EXISTS "DecisionDePagoRetenido";
--   ALTER TABLE "PagoDeFactura" DROP COLUMN IF EXISTS "retenidoEn", DROP COLUMN IF EXISTS "mantenerVigente";
--
-- Correr: npm run db:sql -- scripts/sql/2026-12-13-listas-del-cambio.sql   (simulacro; con --apply y ALLOW_PROD_WRITE=1 aplica y anota)
-- Después: npx prisma generate + reiniciar el dev server · npm run check:esquema.
-- ⛔ NUNCA `prisma db push`.

-- 1. Las cuotas que una persona marcó «no tiene factura».
CREATE TABLE IF NOT EXISTS "CuotaSinFactura" (
  "id"          TEXT NOT NULL,
  "cobroId"     TEXT NOT NULL,
  "decision"    TEXT NOT NULL,
  "nota"        TEXT,
  "decididaPor" TEXT NOT NULL,
  "decididaEn"  TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "CuotaSinFactura_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "CuotaSinFactura_cobroId_decididaEn_idx" ON "CuotaSinFactura" ("cobroId", "decididaEn");
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'CuotaSinFactura_cobroId_fkey') THEN
    ALTER TABLE "CuotaSinFactura" ADD CONSTRAINT "CuotaSinFactura_cobroId_fkey" FOREIGN KEY ("cobroId") REFERENCES "Cobro"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  -- NO_TIENE_FACTURA: la marca. QUITADA: una persona la quitó (se equivocó). Vale la más nueva.
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'CuotaSinFactura_decision') THEN
    ALTER TABLE "CuotaSinFactura" ADD CONSTRAINT "CuotaSinFactura_decision" CHECK ("decision" IN ('NO_TIENE_FACTURA', 'QUITADA'));
  END IF;
END $$;
ALTER TABLE "CuotaSinFactura" ENABLE ROW LEVEL SECURITY;

-- 2. La reexpresión de un mes cerrado con la fuente nueva.
CREATE TABLE IF NOT EXISTS "ReexpresionDelMes" (
  "id"             TEXT NOT NULL,
  "periodo"        TEXT NOT NULL,
  "motivo"         TEXT NOT NULL,
  "antes"          JSONB NOT NULL,
  "despues"        JSONB NOT NULL,
  "huella"         JSONB NOT NULL,
  "reexpresadaPor" TEXT NOT NULL,
  "reexpresadaEn"  TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ReexpresionDelMes_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "ReexpresionDelMes_periodo_reexpresadaEn_idx" ON "ReexpresionDelMes" ("periodo", "reexpresadaEn");
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ReexpresionDelMes_periodo') THEN
    ALTER TABLE "ReexpresionDelMes" ADD CONSTRAINT "ReexpresionDelMes_periodo" CHECK ("periodo" ~ '^\d{4}-(0[1-9]|1[0-2])$');
  END IF;
END $$;
ALTER TABLE "ReexpresionDelMes" ENABLE ROW LEVEL SECURITY;

-- 3. Los pagos retenidos por el freno.
ALTER TABLE "PagoDeFactura" ADD COLUMN IF NOT EXISTS "retenidoEn"      TIMESTAMP(3);
ALTER TABLE "PagoDeFactura" ADD COLUMN IF NOT EXISTS "mantenerVigente" BOOLEAN NOT NULL DEFAULT false;
CREATE INDEX IF NOT EXISTS "PagoDeFactura_retenidoEn_idx" ON "PagoDeFactura" ("retenidoEn");

-- 4. Lo que decidió una persona sobre cada pago retenido.
CREATE TABLE IF NOT EXISTS "DecisionDePagoRetenido" (
  "id"          TEXT NOT NULL,
  "pagoId"      TEXT NOT NULL,
  "decision"    TEXT NOT NULL,
  "decididaPor" TEXT NOT NULL,
  "decididaEn"  TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "DecisionDePagoRetenido_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "DecisionDePagoRetenido_pagoId_idx" ON "DecisionDePagoRetenido" ("pagoId");
CREATE INDEX IF NOT EXISTS "DecisionDePagoRetenido_decididaEn_idx" ON "DecisionDePagoRetenido" ("decididaEn");
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'DecisionDePagoRetenido_pagoId_fkey') THEN
    ALTER TABLE "DecisionDePagoRetenido" ADD CONSTRAINT "DecisionDePagoRetenido_pagoId_fkey" FOREIGN KEY ("pagoId") REFERENCES "PagoDeFactura"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'DecisionDePagoRetenido_decision') THEN
    ALTER TABLE "DecisionDePagoRetenido" ADD CONSTRAINT "DecisionDePagoRetenido_decision" CHECK ("decision" IN ('DESHACER', 'DEJAR_VIGENTE'));
  END IF;
END $$;
ALTER TABLE "DecisionDePagoRetenido" ENABLE ROW LEVEL SECURITY;
