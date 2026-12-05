-- 2026-12-05 · Plantillas HTML del conector, pieza 2: los documentos armados en Claude y subidos por `subir_documento`.
-- (DECISIONS «Plantillas HTML del conector».)
--
-- Por qué: el Claude de la persona llena una plantilla de Nexus y la sube al proyecto. El documento es una copia de
-- "ProjectCanvas" con "tipoArtefacto" = 'claude-document' (sin columnas nuevas: la copia ya existe en ese modelo); su HTML
-- vive en esta tabla, una fila por cada vez que se sube, con la versión de la plantilla de la que partió y lo que cambió.
--
-- QUÉ ENTRA (ADITIVO; se puede correr dos veces):
--   1. La tabla "DocumentoHtml", con RLS y sin políticas (el enlace del cliente la lee por el servidor, como todo).
--   2. Sus columnas "alClienteEn" y "alClientePor": la versión que una persona eligió para el cliente (lo que sube Claude
--      no le llega solo). Van también como ADD COLUMN IF NOT EXISTS, para una base donde la tabla ya se creó sin ellas.
--   Ninguna fila existente cambia.
--
-- ⛔ ORDEN: después de 2026-12-05-plantillas-html.sql (la llave a "VersionDePlantilla") y ANTES del deploy del código.
--
-- Volver atrás: DROP TABLE IF EXISTS "DocumentoHtml";
--
-- Correr: npm run db:sql -- scripts/sql/2026-12-05-documentos-html.sql   (simulacro; con --apply y ALLOW_PROD_WRITE=1 aplica y anota)
-- Después: npx prisma generate + reiniciar el dev server · npm run check:esquema.
-- ⛔ NUNCA `prisma db push`.

CREATE TABLE IF NOT EXISTS "DocumentoHtml" (
  "id"                 TEXT NOT NULL,
  "canvasId"           TEXT NOT NULL,
  "numero"             INTEGER NOT NULL,
  "plantillaVersionId" TEXT,
  "html"               TEXT NOT NULL,
  "bytes"              INTEGER NOT NULL,
  "comparacion"        JSONB,
  "subidoPor"          TEXT NOT NULL,
  "alClienteEn"        TIMESTAMP(3),
  "alClientePor"       TEXT,
  "createdAt"          TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "DocumentoHtml_pkey" PRIMARY KEY ("id")
);
ALTER TABLE "DocumentoHtml" ADD COLUMN IF NOT EXISTS "alClienteEn" TIMESTAMP(3);
ALTER TABLE "DocumentoHtml" ADD COLUMN IF NOT EXISTS "alClientePor" TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS "DocumentoHtml_canvasId_numero_key" ON "DocumentoHtml" ("canvasId", "numero");
CREATE INDEX IF NOT EXISTS "DocumentoHtml_plantillaVersionId_idx" ON "DocumentoHtml" ("plantillaVersionId");
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'DocumentoHtml_canvasId_fkey') THEN
    ALTER TABLE "DocumentoHtml" ADD CONSTRAINT "DocumentoHtml_canvasId_fkey" FOREIGN KEY ("canvasId") REFERENCES "ProjectCanvas"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'DocumentoHtml_plantillaVersionId_fkey') THEN
    ALTER TABLE "DocumentoHtml" ADD CONSTRAINT "DocumentoHtml_plantillaVersionId_fkey" FOREIGN KEY ("plantillaVersionId") REFERENCES "VersionDePlantilla"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
ALTER TABLE "DocumentoHtml" ENABLE ROW LEVEL SECURITY;
