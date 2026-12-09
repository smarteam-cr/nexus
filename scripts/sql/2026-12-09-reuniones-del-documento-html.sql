-- 2026-12-09 · Documentos armados en Claude: con qué reuniones se armó cada versión («Armado con:»).
-- (DECISIONS «Plantillas HTML del conector».)
--
-- Por qué: `subir_documento` recibe ahora `reuniones`, los ids de las reuniones que el Claude de la persona usó para armar
-- el documento. Quedan por versión ("DocumentoHtml"), en una tabla pivote (ARCHITECTURE §2.5: nada de Json[] para N:N).
-- Entran solo las de la cuenta del proyecto (la regla única de pertenencia); al mostrarlas se vuelve a filtrar igual.
--
-- QUÉ ENTRA (ADITIVO; se puede correr dos veces):
--   1. La tabla "ReunionDelDocumentoHtml" (una fila por reunión y versión), con RLS y sin políticas: la lee solo el
--      servidor, como todo.
--   Ninguna fila existente cambia.
--
-- ⛔ ORDEN: después de 2026-12-05-documentos-html.sql (la llave a "DocumentoHtml") y ANTES del deploy del código: sin la
--    tabla, /api/health responde 503 y deploy.sh revierte.
--
-- Volver atrás: DROP TABLE IF EXISTS "ReunionDelDocumentoHtml";
--
-- Correr: npm run db:sql -- scripts/sql/2026-12-09-reuniones-del-documento-html.sql   (simulacro; con --apply y ALLOW_PROD_WRITE=1 aplica y anota)
-- Después: npx prisma generate + reiniciar el dev server · npm run check:esquema.
-- ⛔ NUNCA `prisma db push`.

CREATE TABLE IF NOT EXISTS "ReunionDelDocumentoHtml" (
  "id"              TEXT NOT NULL,
  "documentoHtmlId" TEXT NOT NULL,
  "sessionId"       TEXT NOT NULL,
  "createdAt"       TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ReunionDelDocumentoHtml_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "ReunionDelDocumentoHtml_documentoHtmlId_sessionId_key" ON "ReunionDelDocumentoHtml" ("documentoHtmlId", "sessionId");
CREATE INDEX IF NOT EXISTS "ReunionDelDocumentoHtml_sessionId_idx" ON "ReunionDelDocumentoHtml" ("sessionId");
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ReunionDelDocumentoHtml_documentoHtmlId_fkey') THEN
    ALTER TABLE "ReunionDelDocumentoHtml" ADD CONSTRAINT "ReunionDelDocumentoHtml_documentoHtmlId_fkey" FOREIGN KEY ("documentoHtmlId") REFERENCES "DocumentoHtml"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ReunionDelDocumentoHtml_sessionId_fkey') THEN
    ALTER TABLE "ReunionDelDocumentoHtml" ADD CONSTRAINT "ReunionDelDocumentoHtml_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "FirefliesSession"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
ALTER TABLE "ReunionDelDocumentoHtml" ENABLE ROW LEVEL SECURITY;
