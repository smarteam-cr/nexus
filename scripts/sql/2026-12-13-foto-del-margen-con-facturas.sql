-- 2026-12-13 · Finanzas sin diferencias, tanda F: la foto del margen acepta el ingreso que sale de las facturas.
-- (docs/plan-finanzas-sin-diferencias.md › paso 8, «Hecho en la tanda F».)
--
-- Por qué: con la fuente de lo facturado en las facturas, la rentabilidad toma el ingreso de cada cuenta de sus facturas
-- de Odoo y Mercury y la foto del mes guarda "fuenteIngreso" = 'Facturas'. La regla que puso 2026-10-17-foto-del-margen.sql
-- solo acepta 'Cobranza' u 'Odoo': sin esto, la foto del mes (la tarea del día 3 y «Volver a tomar la foto») falla en
-- cuanto alguien cambia la fuente.
--
-- QUÉ ENTRA (ADITIVO; se puede correr dos veces): la misma regla, con el mismo nombre, que además acepta 'Facturas'.
-- Ninguna fila cambia y todo lo que la regla vieja aceptaba lo sigue aceptando. Va en una sola sentencia: no hay un
-- momento sin regla. Con el mismo nombre, 2026-10-17-foto-del-margen.sql sigue sin hacer nada si se vuelve a correr.
--
-- ⛔ ORDEN: antes de que alguien cambie la fuente de lo facturado a las facturas (Finanzas › Punto de equilibrio). Con la
-- fuente en las cuotas el código no escribe 'Facturas': puede ir antes o después del deploy.
--
--   Simulacro:  npm run db:sql -- scripts/sql/2026-12-13-foto-del-margen-con-facturas.sql
--   Aplicar:    PowerShell: $env:ALLOW_PROD_WRITE="1"; npx tsx scripts/aplicar-sql.ts scripts/sql/2026-12-13-foto-del-margen-con-facturas.sql --apply

ALTER TABLE "FotoMargenCuenta"
  DROP CONSTRAINT IF EXISTS "FotoMargenCuenta_fuenteIngreso_check",
  ADD CONSTRAINT "FotoMargenCuenta_fuenteIngreso_check"
    CHECK ("fuenteIngreso" IS NULL OR "fuenteIngreso" IN ('Cobranza', 'Odoo', 'Facturas'));
