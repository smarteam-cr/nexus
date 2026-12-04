-- 2026-12-04 · Una nota de la cuenta guardada desde Claude (el conector, fase 3): origen 'claude'.
-- (docs/plan-conector-claude.md › 2.5; DECISIONS «Nexus como conector de Claude».)
--
-- Por qué: la herramienta `nota_en_la_cuenta` guarda la nota a nombre de la persona con origen 'claude' (la lista la
-- muestra «vía Claude») y SOLO en Nexus (hubspotEstado 'no_va', que la regla ya admite). La regla de la base sobre el
-- origen admitía 'persona', 'reunion' y 'chat'.
--
-- QUÉ ENTRA (se puede correr dos veces): la regla "NotaDeLaCuenta_origen_check" con 'claude' sumado. Solo AMPLÍA: toda
-- fila que cumplía la regla vieja cumple la nueva, y el código viejo nunca escribe 'claude'.
--
-- ⛔ ORDEN: antes del deploy del código del conector que escribe. Sin él, guardar una nota desde Claude falla (la base la
-- rechaza) y el resto sigue igual.
--
-- Volver atrás (solo si no hay notas 'claude'): la misma regla sin 'claude'.
--
-- Correr: npm run db:sql -- scripts/sql/2026-12-04-nota-via-claude.sql   (simulacro; con --apply y ALLOW_PROD_WRITE=1 aplica y anota)
-- ⛔ NUNCA `prisma db push`.

ALTER TABLE "NotaDeLaCuenta" DROP CONSTRAINT IF EXISTS "NotaDeLaCuenta_origen_check";
ALTER TABLE "NotaDeLaCuenta" ADD CONSTRAINT "NotaDeLaCuenta_origen_check"
  CHECK ("origen" IN ('persona', 'reunion', 'chat', 'claude'));
