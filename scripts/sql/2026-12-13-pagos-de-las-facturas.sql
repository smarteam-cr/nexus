-- 2026-12-13 · Finanzas sin diferencias, paso 2: los pagos de las facturas, con su día y su monto.
-- (docs/plan-finanzas-sin-diferencias.md › «Los pasos de construcción» › 2.)
--
-- Por qué: hoy Nexus sabe SI una factura está pagada (el estado de Odoo o de Mercury), pero no CUÁNDO ni CUÁNTO entró
-- en cada pago. La copia de Odoo solo pedía el último día, y solo para las cuotas por fechar. Para que lo cobrado salga
-- de las facturas (paso 5) hace falta cada pago: una factura pagada en dos partes cuenta en dos meses, y una de 2025
-- pagada en 2026 es cobrado de 2026.
--
-- QUÉ ENTRA (ADITIVO; se puede correr dos veces):
--   1. La tabla "PagoDeFactura", con RLS y sin políticas (la lee solo el servidor). La llenan solas las copias horarias
--      de Odoo y de Mercury: la primera carga (de octubre de 2025 a hoy) la hace la primera copia después del deploy.
--   2. La columna "FacturaOdoo"."pagosLeidosEn" (nullable): cuándo la copia leyó los pagos de esa factura. Con ella la
--      copia horaria relee solo las facturas que cambiaron.
--   Ninguna fila existente cambia.
--
-- ⛔ ORDEN: ANTES del deploy del código que la usa (sin la tabla, /api/health responde 503 y el deploy se revierte).
--
-- Volver atrás: DROP TABLE IF EXISTS "PagoDeFactura"; ALTER TABLE "FacturaOdoo" DROP COLUMN IF EXISTS "pagosLeidosEn";
--   (las filas se vuelven a llenar solas con la copia: no hay nada escrito a mano en ellas)
--
-- Correr: npm run db:sql -- scripts/sql/2026-12-13-pagos-de-las-facturas.sql   (simulacro; con --apply y ALLOW_PROD_WRITE=1 aplica y anota)
-- Después: npx prisma generate + reiniciar el dev server · npm run check:esquema.
-- ⛔ NUNCA `prisma db push`.

CREATE TABLE IF NOT EXISTS "PagoDeFactura" (
  "id"               TEXT NOT NULL,
  "fuente"           TEXT NOT NULL,
  "facturaOdooId"    TEXT,
  "facturaMercuryId" TEXT,
  "idExterno"        TEXT NOT NULL,
  "pagoExterno"      TEXT,
  "fecha"            DATE NOT NULL,
  "monto"            DECIMAL(14,2) NOT NULL,
  "moneda"           TEXT NOT NULL,
  "tipo"             TEXT NOT NULL,
  "origen"           TEXT NOT NULL,
  "diario"           TEXT,
  "estadoEspejo"     TEXT NOT NULL DEFAULT 'VIGENTE',
  "deshechoEn"       TIMESTAMP(3),
  "sincronizadoEn"   TIMESTAMP(3) NOT NULL,
  "createdAt"        TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt"        TIMESTAMP(3) NOT NULL,
  CONSTRAINT "PagoDeFactura_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "PagoDeFactura_fuente_idExterno_key" ON "PagoDeFactura" ("fuente", "idExterno");
CREATE INDEX IF NOT EXISTS "PagoDeFactura_facturaOdooId_idx" ON "PagoDeFactura" ("facturaOdooId");
CREATE INDEX IF NOT EXISTS "PagoDeFactura_facturaMercuryId_idx" ON "PagoDeFactura" ("facturaMercuryId");
CREATE INDEX IF NOT EXISTS "PagoDeFactura_fecha_idx" ON "PagoDeFactura" ("fecha");
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'PagoDeFactura_facturaOdooId_fkey') THEN
    ALTER TABLE "PagoDeFactura" ADD CONSTRAINT "PagoDeFactura_facturaOdooId_fkey" FOREIGN KEY ("facturaOdooId") REFERENCES "FacturaOdoo"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'PagoDeFactura_facturaMercuryId_fkey') THEN
    ALTER TABLE "PagoDeFactura" ADD CONSTRAINT "PagoDeFactura_facturaMercuryId_fkey" FOREIGN KEY ("facturaMercuryId") REFERENCES "FacturaMercury"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  -- La fuente y su factura van juntas: una fila de Odoo apunta a una factura de Odoo y a ninguna de Mercury, y al revés.
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'PagoDeFactura_una_factura') THEN
    ALTER TABLE "PagoDeFactura" ADD CONSTRAINT "PagoDeFactura_una_factura" CHECK (
      ("fuente" = 'ODOO' AND "facturaOdooId" IS NOT NULL AND "facturaMercuryId" IS NULL)
      OR ("fuente" = 'MERCURY' AND "facturaMercuryId" IS NOT NULL AND "facturaOdooId" IS NULL)
    );
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'PagoDeFactura_tipo') THEN
    ALTER TABLE "PagoDeFactura" ADD CONSTRAINT "PagoDeFactura_tipo" CHECK ("tipo" IN ('PAGO', 'NOTA_DE_CREDITO', 'OTRO'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'PagoDeFactura_origen') THEN
    ALTER TABLE "PagoDeFactura" ADD CONSTRAINT "PagoDeFactura_origen" CHECK ("origen" IN ('CONCILIACION', 'DEPOSITO_POR_NOMBRE', 'DEPOSITO_POR_MONTO', 'VISTA_PAGADA'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'PagoDeFactura_estadoEspejo') THEN
    ALTER TABLE "PagoDeFactura" ADD CONSTRAINT "PagoDeFactura_estadoEspejo" CHECK ("estadoEspejo" IN ('VIGENTE', 'DESHECHO'));
  END IF;
END $$;
ALTER TABLE "PagoDeFactura" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "FacturaOdoo" ADD COLUMN IF NOT EXISTS "pagosLeidosEn" TIMESTAMP(3);
