-- 2026-12-14 · «Ventas sin servicio que las cobre»: la licencia de cada venta (pedido de Elías, después de la tanda 3 del
-- plan «Finanzas para 2027»).
--
-- Nexus separa cada venta ganada en servicio, licencia que revendemos (Smarteam la factura) y licencia que el cliente le
-- paga a HubSpot (Smarteam solo cobra la comisión, que entra por "ComisionPartner"). Lo calcula con las líneas de la
-- venta ("LineaDeVenta") o, sin ellas, con el nombre y el pipeline (lib/ventas/licencia-de-la-venta.ts); eso no se
-- guarda. Lo que se guarda es la corrección de una persona: «Es servicio», «La paga el cliente a HubSpot» o «La
-- revendemos».
--
-- QUÉ ENTRA (ADITIVO; se puede correr dos veces):
--   · La tabla "DecisionDeLicenciaDeVenta", APPEND-ONLY (vale la más nueva de cada venta), con RLS y sin políticas. Se
--     borra con la venta.
--   Ninguna fila existente cambia.
--
-- ⛔ ORDEN: ANTES del deploy del código que la usa. En producción, sin la tabla /api/health responde 503 (el código la
--   usa) y deploy.sh revierte el deploy solo. Donde el código corre igual sin ella (una base local atrasada), la lista y
--   las cuentas salen con lo que propone Nexus, sin nada decidido, y cada clic responde 503 con el nombre de este archivo.
--
-- Volver atrás (mirar antes cuántas filas tiene: se pierden las correcciones):
--   DROP TABLE IF EXISTS "DecisionDeLicenciaDeVenta";
--
-- Correr: npm run db:sql -- scripts/sql/2026-12-14-licencia-de-cada-venta.sql   (simulacro; con --apply y
--   ALLOW_PROD_WRITE=1 aplica y anota)
-- Después: npx prisma generate + reiniciar el dev server · npm run check:esquema.
-- ⛔ NUNCA `prisma db push`.

CREATE TABLE IF NOT EXISTS "DecisionDeLicenciaDeVenta" (
  "id"          TEXT NOT NULL,
  "ventaId"     TEXT NOT NULL,
  "decision"    TEXT NOT NULL,
  "nota"        TEXT,
  "decididoPor" TEXT NOT NULL,
  "decididoEn"  TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "DecisionDeLicenciaDeVenta_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "DecisionDeLicenciaDeVenta_ventaId_decididoEn_idx" ON "DecisionDeLicenciaDeVenta" ("ventaId", "decididoEn");
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'DecisionDeLicenciaDeVenta_ventaId_fkey') THEN
    ALTER TABLE "DecisionDeLicenciaDeVenta" ADD CONSTRAINT "DecisionDeLicenciaDeVenta_ventaId_fkey" FOREIGN KEY ("ventaId") REFERENCES "VentaGanada"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  -- SERVICIO: nada es licencia. LICENCIA_DIRECTA: la licencia la paga el cliente a HubSpot. LICENCIA_REVENTA: la
  -- revendemos. Con líneas de licencia, dice de quién son esas líneas; sin ellas, la venta entera.
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'DecisionDeLicenciaDeVenta_decision') THEN
    ALTER TABLE "DecisionDeLicenciaDeVenta" ADD CONSTRAINT "DecisionDeLicenciaDeVenta_decision" CHECK ("decision" IN ('SERVICIO', 'LICENCIA_DIRECTA', 'LICENCIA_REVENTA'));
  END IF;
END $$;
ALTER TABLE "DecisionDeLicenciaDeVenta" ENABLE ROW LEVEL SECURITY;
