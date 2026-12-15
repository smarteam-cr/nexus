-- 2026-12-15 · Finanzas: la factura de Mercury pagada sin ningún día lleva su vencimiento, marcado como aproximado.
--
-- Por qué (Elías, 15 dic): 23 facturas de Mercury de 2026 (US$60.375) están pagadas sin depósito en Mercury y la copia
-- nunca las vio sin pagar (ya estaban pagadas cuando empezó a mirar, el 22 oct): no tienen ningún día del pago y no
-- entran en lo cobrado de ningún mes. Se decidió usar el vencimiento de la factura (o su fecha, si no tiene), con el
-- origen «VENCIMIENTO», para que nadie lo lea como un día del banco (lib/cobranza/mercury/pagos.ts). Si el vencimiento
-- es posterior al día en que la copia guardó la factura (ya pagada), va la fecha de la factura.
--
-- QUÉ ENTRA (ADITIVO; se puede correr dos veces):
--   1. El CHECK "PagoDeFactura_origen" acepta un valor más, 'VENCIMIENTO'. Se rehace solo si todavía no lo acepta.
--   Ninguna fila existente cambia. Las filas nuevas las escribe sola la copia horaria de los pagos de Mercury.
--
-- ORDEN: puede ir antes o después del deploy. Sin este SQL, la copia no escribe esos pagos (mira el CHECK en cada
--   copia) y esas facturas siguen como hoy, en «pagadas sin el día del pago».
-- ⚠ ANTES de que Alex confirme la reexpresión de los meses cerrados (Finanzas, cambio de fuente a facturas): la huella
--   de un mes reexpresado mira las facturas, no los pagos, así que estos pagos, si entran después, cambian lo cobrado de
--   ese mes sin la marca de «cambió» (lo encontró la revisión del 15 dic). Con la fuente en cuotas no cambia ningún número.
--
-- Volver atrás: borrar las filas con ese origen y volver al CHECK de antes (la copia lo nota en la hora siguiente, sin
-- reiniciar):
--   DELETE FROM "PagoDeFactura" WHERE "origen" = 'VENCIMIENTO';
--   ALTER TABLE "PagoDeFactura" DROP CONSTRAINT "PagoDeFactura_origen";
--   ALTER TABLE "PagoDeFactura" ADD CONSTRAINT "PagoDeFactura_origen" CHECK ("origen" IN ('CONCILIACION', 'DEPOSITO_POR_NOMBRE', 'DEPOSITO_POR_MONTO', 'VISTA_PAGADA'));
--
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'PagoDeFactura_origen' AND pg_get_constraintdef(oid) NOT LIKE '%VENCIMIENTO%'
  ) THEN
    ALTER TABLE "PagoDeFactura" DROP CONSTRAINT "PagoDeFactura_origen";
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'PagoDeFactura_origen') THEN
    ALTER TABLE "PagoDeFactura" ADD CONSTRAINT "PagoDeFactura_origen"
      CHECK ("origen" IN ('CONCILIACION', 'DEPOSITO_POR_NOMBRE', 'DEPOSITO_POR_MONTO', 'VISTA_PAGADA', 'VENCIMIENTO'));
  END IF;
END $$;
