-- 2026-12-14 · Plan «Finanzas para 2027», tanda 2 («kölbi y la ganancia sobre licencias»).
--
--   1. Lo que se le paga al proveedor, por contrato (2.1): un contrato de licencias tiene uno o varios costos (HubSpot,
--      Infobip, WhatsApp), cada uno con su monto, su moneda, cada cuántos meses y desde y hasta qué mes vale (sin
--      fecha, en todos los meses del contrato). Va en "CostoDeLicencia". Las tres
--      columnas de antes ("costoMonto", "costoMoneda", "costoCadaMeses" de "LicenciaRevendida") NO se tocan: un contrato
--      sin filas de costo se sigue leyendo con ellas, como su primer costo, y guardar el contrato las vacía al pasar sus
--      costos a la tabla nueva. Medido el 14 dic: ningún contrato tiene costo cargado.
--   2. Cada venta, con el servicio que la cobra (2.2): una persona amarra una venta ganada a un servicio, o dice que no
--      es ése. Va en "AmarreDeVenta". Nexus amarra solo cuando el cliente, el monto y la fecha coinciden con un único
--      servicio; eso no se guarda (se calcula), solo el clic.
--   3. Lo que contesta dirección sobre una venta de un cliente con licencias revendidas («¿los US$48.000 son solo el
--      servicio de enero a marzo?», «¿servicio o licencia?»). Va en "RespuestaSobreLaVenta". Hasta que contesta, Nexus no
--      amarra la venta ni ofrece confirmar.
--
-- QUÉ ENTRA (ADITIVO; se puede correr dos veces):
--   · La tabla "CostoDeLicencia" (cuelga del contrato; se borra con él), con RLS y sin políticas.
--   · La tabla "AmarreDeVenta", APPEND-ONLY (vale la más nueva de cada par venta–servicio), con RLS y sin políticas.
--   · La tabla "RespuestaSobreLaVenta", APPEND-ONLY (vale la más nueva de cada venta), con RLS y sin políticas.
--   Ninguna fila existente cambia.
--
-- ⛔ ORDEN: ANTES del deploy del código que lo usa. Sin las tablas, el punto de equilibrio sigue con el costo de las
--   columnas de antes, la lista de ventas sin plan sale con la propuesta de Nexus sin nada decidido, y cada clic responde
--   503 con el nombre de este archivo. Guardar un contrato con un solo costo sigue andando (en las columnas de antes).
--
-- Volver atrás (mirar antes cuántas filas tienen: se pierden los costos cargados, los amarres y las respuestas):
--   DROP TABLE IF EXISTS "CostoDeLicencia"; DROP TABLE IF EXISTS "AmarreDeVenta"; DROP TABLE IF EXISTS "RespuestaSobreLaVenta";
--   ⚠ Antes de volver atrás con costos cargados: el código viejo solo lee las columnas de antes, vacías al guardar.
--
-- Correr: npm run db:sql -- scripts/sql/2026-12-14-costos-de-licencia-y-amarre-de-ventas.sql   (simulacro; con --apply
--   y ALLOW_PROD_WRITE=1 aplica y anota)
-- Después: npx prisma generate + reiniciar el dev server · npm run check:esquema.
-- ⛔ NUNCA `prisma db push`.

-- 1. Lo que se le paga a cada proveedor por las licencias de un contrato.
CREATE TABLE IF NOT EXISTS "CostoDeLicencia" (
  "id"         TEXT NOT NULL,
  "licenciaId" TEXT NOT NULL,
  "proveedor"  TEXT NOT NULL,
  "monto"      DECIMAL(14,2) NOT NULL,
  "moneda"     TEXT NOT NULL,
  "cadaMeses"  INTEGER NOT NULL,
  "mesesDeCredito" INTEGER,
  "desdeMes"   TEXT,
  "hastaMes"   TEXT,
  "orden"      INTEGER NOT NULL DEFAULT 0,
  "creadoPor"  TEXT NOT NULL,
  "createdAt"  TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "CostoDeLicencia_pkey" PRIMARY KEY ("id")
);
-- Los meses de crédito del proveedor (14 dic, Alex: HubSpot da dos meses después de cada factura). Hoy solo se guardan y
-- se muestran; la caja los usará para proyectar el pago en su tanda (lib/finanzas/licencias.ts › mesDelPago). Aparte del
-- CREATE: una base que ya tenía la tabla también la recibe.
ALTER TABLE "CostoDeLicencia" ADD COLUMN IF NOT EXISTS "mesesDeCredito" INTEGER;
-- Desde y hasta qué mes vale el costo ('AAAA-MM', inclusive; 14 dic, Elías). Sin fecha vale en todos los meses del
-- contrato. La ganancia sobre licencias de un mes usa solo los costos vigentes ese mes (lib/finanzas/licencias.ts ›
-- costoVigenteEn): kölbi tiene contratos sin fecha y lo que se le paga a HubSpot no es de todo el año.
ALTER TABLE "CostoDeLicencia" ADD COLUMN IF NOT EXISTS "desdeMes" TEXT;
ALTER TABLE "CostoDeLicencia" ADD COLUMN IF NOT EXISTS "hastaMes" TEXT;
CREATE INDEX IF NOT EXISTS "CostoDeLicencia_licenciaId_idx" ON "CostoDeLicencia" ("licenciaId");
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'CostoDeLicencia_licenciaId_fkey') THEN
    ALTER TABLE "CostoDeLicencia" ADD CONSTRAINT "CostoDeLicencia_licenciaId_fkey" FOREIGN KEY ("licenciaId") REFERENCES "LicenciaRevendida"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  -- Las mismas reglas que lib/finanzas/licencias.ts (`problemasDeLicencia`).
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'CostoDeLicencia_monto') THEN
    ALTER TABLE "CostoDeLicencia" ADD CONSTRAINT "CostoDeLicencia_monto" CHECK ("monto" >= 0);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'CostoDeLicencia_moneda') THEN
    ALTER TABLE "CostoDeLicencia" ADD CONSTRAINT "CostoDeLicencia_moneda" CHECK ("moneda" IN ('USD', 'CRC'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'CostoDeLicencia_cadaMeses') THEN
    ALTER TABLE "CostoDeLicencia" ADD CONSTRAINT "CostoDeLicencia_cadaMeses" CHECK ("cadaMeses" BETWEEN 1 AND 36);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'CostoDeLicencia_mesesDeCredito') THEN
    ALTER TABLE "CostoDeLicencia" ADD CONSTRAINT "CostoDeLicencia_mesesDeCredito" CHECK ("mesesDeCredito" IS NULL OR "mesesDeCredito" BETWEEN 0 AND 12);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'CostoDeLicencia_meses') THEN
    ALTER TABLE "CostoDeLicencia" ADD CONSTRAINT "CostoDeLicencia_meses" CHECK (
      ("desdeMes" IS NULL OR "desdeMes" ~ '^[0-9]{4}-(0[1-9]|1[0-2])$')
      AND ("hastaMes" IS NULL OR "hastaMes" ~ '^[0-9]{4}-(0[1-9]|1[0-2])$')
      AND ("desdeMes" IS NULL OR "hastaMes" IS NULL OR "desdeMes" <= "hastaMes")
    );
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'CostoDeLicencia_proveedor') THEN
    ALTER TABLE "CostoDeLicencia" ADD CONSTRAINT "CostoDeLicencia_proveedor" CHECK (length(btrim("proveedor")) > 0);
  END IF;
END $$;
ALTER TABLE "CostoDeLicencia" ENABLE ROW LEVEL SECURITY;

-- 2. Qué servicio cobra cada venta ganada. "servicioId" sin FK a propósito: un servicio que va a la papelera y vuelve
--    conserva su id (lib/cobranza/papelera.ts) y con él su amarre; uno borrado de verdad deja la fila sin efecto.
CREATE TABLE IF NOT EXISTS "AmarreDeVenta" (
  "id"          TEXT NOT NULL,
  "ventaId"     TEXT NOT NULL,
  "servicioId"  TEXT NOT NULL,
  "decision"    TEXT NOT NULL,
  "nota"        TEXT,
  "decididoPor" TEXT NOT NULL,
  "decididoEn"  TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "AmarreDeVenta_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "AmarreDeVenta_ventaId_decididoEn_idx" ON "AmarreDeVenta" ("ventaId", "decididoEn");
CREATE INDEX IF NOT EXISTS "AmarreDeVenta_servicioId_idx" ON "AmarreDeVenta" ("servicioId");
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'AmarreDeVenta_ventaId_fkey') THEN
    ALTER TABLE "AmarreDeVenta" ADD CONSTRAINT "AmarreDeVenta_ventaId_fkey" FOREIGN KEY ("ventaId") REFERENCES "VentaGanada"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  -- AMARRA: este servicio cobra la venta. NO_ES: no es éste (Nexus no lo vuelve a proponer; deshace un AMARRA).
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'AmarreDeVenta_decision') THEN
    ALTER TABLE "AmarreDeVenta" ADD CONSTRAINT "AmarreDeVenta_decision" CHECK ("decision" IN ('AMARRA', 'NO_ES'));
  END IF;
END $$;
ALTER TABLE "AmarreDeVenta" ENABLE ROW LEVEL SECURITY;

-- 3. Lo que contesta dirección sobre una venta de un cliente con licencias revendidas.
CREATE TABLE IF NOT EXISTS "RespuestaSobreLaVenta" (
  "id"            TEXT NOT NULL,
  "ventaId"       TEXT NOT NULL,
  "pregunta"      TEXT NOT NULL,
  "respuesta"     TEXT NOT NULL,
  "cuotaMensual"  DECIMAL(14,2),
  "moneda"        TEXT,
  "nota"          TEXT,
  "respondidoPor" TEXT NOT NULL,
  "respondidoEn"  TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "RespuestaSobreLaVenta_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "RespuestaSobreLaVenta_ventaId_respondidoEn_idx" ON "RespuestaSobreLaVenta" ("ventaId", "respondidoEn");
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'RespuestaSobreLaVenta_ventaId_fkey') THEN
    ALTER TABLE "RespuestaSobreLaVenta" ADD CONSTRAINT "RespuestaSobreLaVenta_ventaId_fkey" FOREIGN KEY ("ventaId") REFERENCES "VentaGanada"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  -- SOLO_EL_SERVICIO: «¿los US$X son solo el servicio de …?». SERVICIO_O_LICENCIA: «¿servicio o licencia?».
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'RespuestaSobreLaVenta_pregunta') THEN
    ALTER TABLE "RespuestaSobreLaVenta" ADD CONSTRAINT "RespuestaSobreLaVenta_pregunta" CHECK ("pregunta" IN ('SOLO_EL_SERVICIO', 'SERVICIO_O_LICENCIA'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'RespuestaSobreLaVenta_respuesta') THEN
    ALTER TABLE "RespuestaSobreLaVenta" ADD CONSTRAINT "RespuestaSobreLaVenta_respuesta" CHECK ("respuesta" IN ('SOLO_EL_SERVICIO', 'SERVICIO_Y_LICENCIA', 'SERVICIO', 'LICENCIA', 'OTRA_COSA'));
  END IF;
  -- Lo que factura el contrato al mes va con su moneda, y solo con «Sí, solo el servicio».
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'RespuestaSobreLaVenta_cuota') THEN
    ALTER TABLE "RespuestaSobreLaVenta" ADD CONSTRAINT "RespuestaSobreLaVenta_cuota" CHECK (
      ("cuotaMensual" IS NULL AND "moneda" IS NULL)
      OR ("cuotaMensual" > 0 AND "moneda" IN ('USD', 'CRC') AND "respuesta" = 'SOLO_EL_SERVICIO')
    );
  END IF;
END $$;
ALTER TABLE "RespuestaSobreLaVenta" ENABLE ROW LEVEL SECURITY;
