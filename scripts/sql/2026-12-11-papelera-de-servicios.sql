-- 2026-12-11 · Finanzas: la papelera de los proyectos de cobro (revisión con Marco y Alex, cambio 4).
-- (DECISIONS «Finanzas: borrar y editar proyectos de cobro, con papelera».)
--
-- Por qué: hay proyectos de cobro viejos o duplicados (Customer Success ya lo había creado y al abrir la cuenta nació
-- otro) que se marcaron «Finalizado» porque no había cómo quitarlos, y siguen contando. Un SUPER_ADMIN los manda a la
-- papelera: el servicio, su plan, sus cuotas y sus cobros se guardan enteros en una fila de esta tabla y se borran de
-- las tablas vivas, así que NINGÚN cálculo financiero los vuelve a ver sin tener que filtrarlos en cada lectura.
-- «Restaurar» los vuelve a crear con los mismos ids. Queda quién, cuándo y por qué.
--
-- QUÉ ENTRA (ADITIVO; se puede correr dos veces):
--   1. La tabla "ServicioEnPapelera", con RLS y sin políticas (la lee solo el servidor).
--   Ninguna fila existente cambia.
--
-- ⛔ ORDEN: ANTES del deploy del código que la usa (sin la tabla, la papelera responde 503 y /api/health lo dice).
--
-- Volver atrás: DROP TABLE IF EXISTS "ServicioEnPapelera";  (solo si está vacía: cada fila es un proyecto borrado)
--
-- Correr: npm run db:sql -- scripts/sql/2026-12-11-papelera-de-servicios.sql   (simulacro; con --apply y ALLOW_PROD_WRITE=1 aplica y anota)
-- Después: npx prisma generate + reiniciar el dev server · npm run check:esquema.
-- ⛔ NUNCA `prisma db push`.

CREATE TABLE IF NOT EXISTS "ServicioEnPapelera" (
  "id"              TEXT NOT NULL,
  "cuentaId"        TEXT NOT NULL,
  "servicioId"      TEXT NOT NULL,
  "clienteNombre"   TEXT NOT NULL,
  "descripcion"     TEXT NOT NULL,
  "montoTotal"      DECIMAL(12,2) NOT NULL,
  "moneda"          "CobranzaMoneda" NOT NULL,
  "cobros"          INTEGER NOT NULL DEFAULT 0,
  "foto"            JSONB NOT NULL,
  "motivo"          TEXT NOT NULL,
  "borradoPor"      TEXT NOT NULL,
  "borradoEn"       TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "restauradoPor"   TEXT,
  "restauradoEn"    TIMESTAMP(3),
  CONSTRAINT "ServicioEnPapelera_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "ServicioEnPapelera_cuentaId_idx" ON "ServicioEnPapelera" ("cuentaId");
CREATE INDEX IF NOT EXISTS "ServicioEnPapelera_servicioId_idx" ON "ServicioEnPapelera" ("servicioId");
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ServicioEnPapelera_cuentaId_fkey') THEN
    ALTER TABLE "ServicioEnPapelera" ADD CONSTRAINT "ServicioEnPapelera_cuentaId_fkey" FOREIGN KEY ("cuentaId") REFERENCES "CuentaFinanciera"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
ALTER TABLE "ServicioEnPapelera" ENABLE ROW LEVEL SECURITY;
