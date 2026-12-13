-- 2026-12-13 · Finanzas sin diferencias, paso 4: la clase de cada factura que confirma una persona.
-- (docs/plan-finanzas-sin-diferencias.md › «Cómo se clasifica cada factura» y «Los pasos de construcción» › 4.)
--
-- Por qué: en la copia no hay líneas de producto, así que la clase de una factura (servicio, licencia, comisión o no es
-- venta) la propone Nexus con lo que sabe de la cuenta (`clasificarFactura`, lib/finanzas/clase-de-factura.ts). Lo que
-- no puede decidir solo (una factura sin cuenta en Nexus, una a un aliado sin comisión) queda «por confirmar» y una
-- persona lo confirma con un clic en Finanzas › Pendientes. Esta tabla guarda ese clic, con quién y cuándo.
--
-- QUÉ ENTRA (ADITIVO; se puede correr dos veces):
--   La tabla "ClaseConfirmada", con RLS y sin políticas (la lee solo el servidor). APPEND-ONLY: cambiar de idea es otra
--   fila y vale la más nueva de cada factura. Nace vacía. Ninguna fila existente cambia.
--
-- ⛔ ORDEN: ANTES del deploy del código que la usa (sin la tabla, /api/health responde 503 y el deploy se revierte).
--
-- Volver atrás: DROP TABLE IF EXISTS "ClaseConfirmada";   (se pierden los clics: mirar antes cuántas filas tiene)
--
-- Correr: npm run db:sql -- scripts/sql/2026-12-13-clase-de-las-facturas.sql   (simulacro; con --apply y ALLOW_PROD_WRITE=1 aplica y anota)
-- Después: npx prisma generate + reiniciar el dev server · npm run check:esquema.
-- ⛔ NUNCA `prisma db push`.

CREATE TABLE IF NOT EXISTS "ClaseConfirmada" (
  "id"               TEXT NOT NULL,
  "fuente"           TEXT NOT NULL,
  "facturaOdooId"    TEXT,
  "facturaMercuryId" TEXT,
  "clase"            TEXT NOT NULL,
  "confirmadaPor"    TEXT NOT NULL,
  "confirmadaEn"     TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ClaseConfirmada_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "ClaseConfirmada_facturaOdooId_confirmadaEn_idx" ON "ClaseConfirmada" ("facturaOdooId", "confirmadaEn");
CREATE INDEX IF NOT EXISTS "ClaseConfirmada_facturaMercuryId_confirmadaEn_idx" ON "ClaseConfirmada" ("facturaMercuryId", "confirmadaEn");
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ClaseConfirmada_facturaOdooId_fkey') THEN
    ALTER TABLE "ClaseConfirmada" ADD CONSTRAINT "ClaseConfirmada_facturaOdooId_fkey" FOREIGN KEY ("facturaOdooId") REFERENCES "FacturaOdoo"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ClaseConfirmada_facturaMercuryId_fkey') THEN
    ALTER TABLE "ClaseConfirmada" ADD CONSTRAINT "ClaseConfirmada_facturaMercuryId_fkey" FOREIGN KEY ("facturaMercuryId") REFERENCES "FacturaMercury"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  -- La fuente y su factura van juntas: una fila de Odoo apunta a una factura de Odoo y a ninguna de Mercury, y al revés.
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ClaseConfirmada_una_factura') THEN
    ALTER TABLE "ClaseConfirmada" ADD CONSTRAINT "ClaseConfirmada_una_factura" CHECK (
      ("fuente" = 'ODOO' AND "facturaOdooId" IS NOT NULL AND "facturaMercuryId" IS NULL)
      OR ("fuente" = 'MERCURY' AND "facturaMercuryId" IS NOT NULL AND "facturaOdooId" IS NULL)
    );
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ClaseConfirmada_clase') THEN
    ALTER TABLE "ClaseConfirmada" ADD CONSTRAINT "ClaseConfirmada_clase" CHECK ("clase" IN ('SERVICIO', 'LICENCIA', 'COMISION', 'NO_ES_VENTA'));
  END IF;
END $$;
ALTER TABLE "ClaseConfirmada" ENABLE ROW LEVEL SECURITY;
