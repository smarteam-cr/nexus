-- 2026-12-14 · Plan «Finanzas para 2027», tanda 1 («Que el servicio de 2026 sea verdad»): lo que una persona decide en
-- dos listas nuevas, con un clic.
--
--   1. «Cuenta dos veces» (Finanzas › Pendientes): dos registros que parecen la misma plata cargada dos veces. Una
--      comisión de aliado y un ingreso variable con el mismo número de factura (Insider, INV-26 e INV-27), dos comisiones
--      del mismo aliado por el mismo monto en el mismo mes (Fruitpoint, marzo), o una cuota programada cuya factura ya
--      existe con otro número. La persona elige cuál queda (el otro se borra, y su copia queda acá) o dice que son
--      distintas. Va en "RevisionDeFinanzas", con el «No es esta factura» de una cuota programada (Cobros sin factura) y
--      el «No es licencia» de un contrato que propone Nexus (Fundauna, Punto de equilibrio).
--   2. Los pagos a HubSpot (Finanzas › Punto de equilibrio, tarjeta de licencias): a qué cliente corresponde cada pago
--      que Nexus ve en Mercury y en la copia del banco de Odoo. Nexus propone; la persona confirma o elige «Sin asignar».
--      Va en "PagoAHubspotAsignado".
--
-- QUÉ ENTRA (ADITIVO; se puede correr dos veces):
--   · La tabla "RevisionDeFinanzas", APPEND-ONLY (cada clic, una fila), con RLS y sin políticas.
--   · La tabla "PagoAHubspotAsignado", APPEND-ONLY (vale la más nueva de cada pago), con RLS y sin políticas.
--   Ninguna fila existente cambia.
--
-- ⛔ ORDEN: ANTES del deploy del código que lo usa. Sin las tablas, las dos listas salen igual (sin nada decidido) y el
--   clic responde 503 con el nombre de este archivo.
--
-- Volver atrás (mirar antes cuántas filas tienen: se pierden los clics y la copia de lo borrado):
--   DROP TABLE IF EXISTS "RevisionDeFinanzas"; DROP TABLE IF EXISTS "PagoAHubspotAsignado";
--
-- Correr: npm run db:sql -- scripts/sql/2026-12-14-cuenta-dos-veces-y-pagos-a-hubspot.sql   (simulacro; con --apply y
--   ALLOW_PROD_WRITE=1 aplica y anota)
-- Después: npx prisma generate + reiniciar el dev server · npm run check:esquema.
-- ⛔ NUNCA `prisma db push`.

-- 1. Lo que una persona revisó en las listas de la tanda 1.
CREATE TABLE IF NOT EXISTS "RevisionDeFinanzas" (
  "id"          TEXT NOT NULL,
  "tipo"        TEXT NOT NULL,
  "clave"       TEXT NOT NULL,
  "decision"    TEXT NOT NULL,
  "borrado"     JSONB,
  "nota"        TEXT,
  "decididoPor" TEXT NOT NULL,
  "decididoEn"  TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "RevisionDeFinanzas_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "RevisionDeFinanzas_clave_decididoEn_idx" ON "RevisionDeFinanzas" ("clave", "decididoEn");
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'RevisionDeFinanzas_tipo') THEN
    ALTER TABLE "RevisionDeFinanzas" ADD CONSTRAINT "RevisionDeFinanzas_tipo" CHECK ("tipo" IN ('COMISION_E_INGRESO', 'DOS_COMISIONES', 'CUOTA_Y_FACTURA', 'LICENCIA_PROPUESTA'));
  END IF;
  -- QUEDA_LA_COMISION / QUEDA_EL_INGRESO / SE_ANULA: se borró uno de los dos (su copia va en "borrado").
  -- SON_DISTINTAS: no es la misma plata (o no es esa factura); el par no se vuelve a mostrar.
  -- NO_ES_LICENCIA: el servicio no es reventa de licencias; Nexus no vuelve a proponer su contrato.
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'RevisionDeFinanzas_decision') THEN
    ALTER TABLE "RevisionDeFinanzas" ADD CONSTRAINT "RevisionDeFinanzas_decision" CHECK ("decision" IN ('QUEDA_LA_COMISION', 'QUEDA_EL_INGRESO', 'SE_ANULA', 'SON_DISTINTAS', 'NO_ES_LICENCIA'));
  END IF;
END $$;
ALTER TABLE "RevisionDeFinanzas" ENABLE ROW LEVEL SECURITY;

-- 2. A qué cliente corresponde cada pago a HubSpot.
CREATE TABLE IF NOT EXISTS "PagoAHubspotAsignado" (
  "id"           TEXT NOT NULL,
  "fuente"       TEXT NOT NULL,
  "movimientoId" TEXT NOT NULL,
  "cuentaId"     TEXT,
  "asignadoPor"  TEXT NOT NULL,
  "asignadoEn"   TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "PagoAHubspotAsignado_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "PagoAHubspotAsignado_movimientoId_asignadoEn_idx" ON "PagoAHubspotAsignado" ("movimientoId", "asignadoEn");
DO $$
BEGIN
  -- Sin la cuenta (se borró el cliente), el pago vuelve a «Sin asignar»: el clic queda.
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'PagoAHubspotAsignado_cuentaId_fkey') THEN
    ALTER TABLE "PagoAHubspotAsignado" ADD CONSTRAINT "PagoAHubspotAsignado_cuentaId_fkey" FOREIGN KEY ("cuentaId") REFERENCES "CuentaFinanciera"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'PagoAHubspotAsignado_fuente') THEN
    ALTER TABLE "PagoAHubspotAsignado" ADD CONSTRAINT "PagoAHubspotAsignado_fuente" CHECK ("fuente" IN ('MERCURY', 'BANCO_ODOO'));
  END IF;
END $$;
ALTER TABLE "PagoAHubspotAsignado" ENABLE ROW LEVEL SECURITY;
