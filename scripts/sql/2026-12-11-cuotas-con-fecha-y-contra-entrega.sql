-- 2026-12-11 · Cobranza: el calendario de pagos flexible (revisión con Marco y Alex, cambio 5).
-- (DECISIONS «Cobranza: cuotas con fecha propia y pagos contra entrega».)
--
-- Por qué: el plan solo sabía decir «mes 1, mes 2, mes 3» desde el arranque. Hace falta:
--   · una cuota con su FECHA del calendario (enero y marzo sin febrero; CEMACO paga 4 veces en un mes, una por semana);
--   · una cuota CONTRA ENTREGA, que no se vence por tiempo: Librería Internacional se pactó a dos meses, va por el
--     tercero, se paga contra entrega y Nexus la mostraba vencida. Se vence recién cuando alguien confirma la entrega,
--     con el crédito de la cuenta contado desde ese día.
--
-- QUÉ ENTRA (ADITIVO; se puede correr dos veces). Todas las columnas son nullable o con default: el motor da
-- exactamente lo mismo para todo lo que ya existe.
--   1. "CuotaPlan"."fecha"          DATE    — la fecha de la cuota; si está, manda sobre "offsetMeses".
--   2. "CuotaPlan"."contraEntrega"  BOOLEAN — la cuota se paga contra entrega.
--   3. "Cobro"."contraEntrega"      BOOLEAN — copia del plan al cargar la cuota (o marcada a mano en el cobro).
--   4. "Cobro"."entregadoEn"        DATE    — el día de la entrega; desde ahí corre el crédito.
--   5. "Cobro"."entregaConfirmadaPor" TEXT  — quién confirmó la entrega.
--
-- ⛔ ORDEN: ANTES del deploy del código (lee las columnas).
--
-- Volver atrás: ALTER TABLE "CuotaPlan" DROP COLUMN IF EXISTS "fecha", DROP COLUMN IF EXISTS "contraEntrega";
--               ALTER TABLE "Cobro" DROP COLUMN IF EXISTS "contraEntrega", DROP COLUMN IF EXISTS "entregadoEn", DROP COLUMN IF EXISTS "entregaConfirmadaPor";
--
-- Correr: npm run db:sql -- scripts/sql/2026-12-11-cuotas-con-fecha-y-contra-entrega.sql   (simulacro; con --apply y ALLOW_PROD_WRITE=1 aplica y anota)
-- Después: npx prisma generate + reiniciar el dev server · npm run check:esquema.
-- ⛔ NUNCA `prisma db push`.

ALTER TABLE "CuotaPlan" ADD COLUMN IF NOT EXISTS "fecha" DATE;
ALTER TABLE "CuotaPlan" ADD COLUMN IF NOT EXISTS "contraEntrega" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Cobro" ADD COLUMN IF NOT EXISTS "contraEntrega" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Cobro" ADD COLUMN IF NOT EXISTS "entregadoEn" DATE;
ALTER TABLE "Cobro" ADD COLUMN IF NOT EXISTS "entregaConfirmadaPor" TEXT;
