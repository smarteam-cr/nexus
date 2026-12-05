-- 2026-12-05 · Plantillas HTML del conector, pieza 1: el registro de plantillas y sus versiones.
-- (DECISIONS «Plantillas HTML del conector»; el piloto con el mapeo de integración.)
--
-- Por qué: Nexus pasa a ser el dueño de las plantillas. El Claude de cada persona trae la vigente por el conector
-- (`leer_plantilla`), la llena y la sube. Cada plantilla guarda sus versiones: la vigente es la de número más alto, y las
-- viejas quedan porque cada documento subido dice de cuál partió.
--
-- QUÉ ENTRA (ADITIVO; se puede correr dos veces):
--   1. La tabla "PlantillaHtml" (una por plantilla), con RLS y sin políticas.
--   2. La tabla "VersionDePlantilla" (una por versión subida), con RLS y sin políticas.
--   Ninguna fila existente cambia.
--
-- ⛔ ORDEN: este SQL va ANTES del deploy del código. Sin él, /templates dice que falta el SQL y `plantillas` del conector
-- no trae las HTML; el resto de Nexus no las lee.
--
-- Volver atrás: DROP TABLE IF EXISTS "VersionDePlantilla"; DROP TABLE IF EXISTS "PlantillaHtml";
--
-- Correr: npm run db:sql -- scripts/sql/2026-12-05-plantillas-html.sql   (simulacro; con --apply y ALLOW_PROD_WRITE=1 aplica y anota)
-- Después: npx prisma generate + reiniciar el dev server · npm run check:esquema · la semilla
-- (npx tsx scripts/sembrar-plantillas-html.ts, simulacro; --apply la escribe).
-- ⛔ NUNCA `prisma db push`.

CREATE TABLE IF NOT EXISTS "PlantillaHtml" (
  "id"            TEXT NOT NULL,
  "slug"          TEXT NOT NULL,
  "nombre"        TEXT NOT NULL,
  "paraQue"       TEXT NOT NULL,
  "tipoArtefacto" TEXT NOT NULL,
  "activa"        BOOLEAN NOT NULL DEFAULT true,
  "createdAt"     TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt"     TIMESTAMP(3) NOT NULL,
  CONSTRAINT "PlantillaHtml_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "PlantillaHtml_slug_key" ON "PlantillaHtml" ("slug");
ALTER TABLE "PlantillaHtml" ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS "VersionDePlantilla" (
  "id"            TEXT NOT NULL,
  "plantillaId"   TEXT NOT NULL,
  "numero"        INTEGER NOT NULL,
  "html"          TEXT NOT NULL,
  "instrucciones" TEXT NOT NULL,
  "nota"          TEXT,
  "creadaPor"     TEXT NOT NULL,
  "createdAt"     TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "VersionDePlantilla_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "VersionDePlantilla_plantillaId_numero_key" ON "VersionDePlantilla" ("plantillaId", "numero");
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'VersionDePlantilla_plantillaId_fkey') THEN
    ALTER TABLE "VersionDePlantilla" ADD CONSTRAINT "VersionDePlantilla_plantillaId_fkey" FOREIGN KEY ("plantillaId") REFERENCES "PlantillaHtml"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
ALTER TABLE "VersionDePlantilla" ENABLE ROW LEVEL SECURITY;
