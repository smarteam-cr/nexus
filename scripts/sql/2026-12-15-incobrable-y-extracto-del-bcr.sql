-- 2026-12-15 · Finanzas en el conector de Claude: lo que Nexus necesita además de las herramientas.
--
--   1. La cuenta INCOBRABLE: una cuenta de Cobranza que ya no se va a cobrar. Sale de lo por cobrar y de lo comprometido
--      (la cola de Cobranza, la proyección, la caja y el punto de equilibrio) y su monto se ve aparte, en su propia línea
--      «Incobrable» del punto de equilibrio. Son tres columnas de "CuentaFinanciera" que van juntas: cuándo, quién y por
--      qué. NO cambia "estadoCuenta": deshacerlo (las tres en null) deja la cuenta como estaba. La marca una persona con
--      permiso de editar Cobranza, desde la cuenta en Cobranza o desde el conector con su aprobación; cada cambio queda
--      en la bitácora de la cuenta. Escritor único: lib/cobranza/incobrable-server.ts.
--   2. El EXTRACTO del mes de una cuenta cuyos movimientos Nexus no copia (el BCR, que no es un diario de Odoo). Alex se
--      lo da a Claude y Claude, con su aprobación, registra el saldo inicial, los movimientos y el saldo final, que tienen
--      que cuadrar (si no cuadran, no se guarda). Cada movimiento dice qué es para Finanzas: un TRASLADO entre cuentas
--      propias no es cobro ni gasto. APPEND-ONLY: registrar el mismo mes otra vez deja el anterior con "reemplazadoEn".
--      El saldo final también queda como el saldo de la cuenta del último día del mes ("SaldoDeCuenta", el mismo
--      escritor que la pantalla «Caja y pagos»). Escritor: lib/finanzas/caja/extracto-server.ts.
--
-- QUÉ ENTRA (ADITIVO; se puede correr dos veces):
--   · Columnas nullable en "CuentaFinanciera" ("incobrableEn", "incobrablePor", "incobrableMotivo") con un CHECK de que
--     van juntas. Ninguna fila existente cambia: todas quedan en null (nadie es incobrable hasta que Alex lo marque).
--   · Las tablas "ExtractoDeBanco" (cuelga de "CuentaDeBanco"; se borra con ella) y "MovimientoDeExtracto" (cuelga del
--     extracto), con sus CHECK, RLS y sin políticas.
--
-- ⛔ ORDEN: ANTES del deploy del código que lo usa. Las columnas nuevas de "CuentaFinanciera" las lee todo lo que lee una
--   cuenta de Cobranza: sin ellas, /api/health responde 503 y el deploy se revierte solo.
--
-- Volver atrás (mirar antes cuántas filas tienen: se pierden las cuentas marcadas y los extractos registrados):
--   DROP TABLE IF EXISTS "MovimientoDeExtracto"; DROP TABLE IF EXISTS "ExtractoDeBanco";
--   ALTER TABLE "CuentaFinanciera" DROP CONSTRAINT IF EXISTS "CuentaFinanciera_incobrable_junto",
--     DROP COLUMN IF EXISTS "incobrableEn", DROP COLUMN IF EXISTS "incobrablePor", DROP COLUMN IF EXISTS "incobrableMotivo";
--   ⚠ Sin las columnas, una cuenta marcada vuelve a contar como por cobrar en la cola, la caja y el punto de equilibrio.
--
-- Correr: npm run db:sql -- scripts/sql/2026-12-15-incobrable-y-extracto-del-bcr.sql   (simulacro; con --apply
--   y ALLOW_PROD_WRITE=1 aplica y anota)
-- Después: npx prisma generate + reiniciar el dev server · npm run check:esquema.
-- ⛔ NUNCA `prisma db push`.

-- 1. La cuenta incobrable.
ALTER TABLE "CuentaFinanciera" ADD COLUMN IF NOT EXISTS "incobrableEn" TIMESTAMP(3);
ALTER TABLE "CuentaFinanciera" ADD COLUMN IF NOT EXISTS "incobrablePor" TEXT;
ALTER TABLE "CuentaFinanciera" ADD COLUMN IF NOT EXISTS "incobrableMotivo" TEXT;
DO $$
BEGIN
  -- Las tres juntas: marcada (cuándo, quién y por qué) o sin marcar (las tres en null).
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'CuentaFinanciera_incobrable_junto') THEN
    ALTER TABLE "CuentaFinanciera" ADD CONSTRAINT "CuentaFinanciera_incobrable_junto" CHECK (
      ("incobrableEn" IS NULL AND "incobrablePor" IS NULL AND "incobrableMotivo" IS NULL)
      OR ("incobrableEn" IS NOT NULL AND "incobrablePor" IS NOT NULL AND "incobrableMotivo" IS NOT NULL)
    );
  END IF;
END $$;

-- 2. El extracto del mes.
CREATE TABLE IF NOT EXISTS "ExtractoDeBanco" (
  "id"             TEXT NOT NULL,
  "cuentaId"       TEXT NOT NULL,
  "periodo"        TEXT NOT NULL,
  "saldoInicial"   DECIMAL(14, 2) NOT NULL,
  "saldoFinal"     DECIMAL(14, 2) NOT NULL,
  "registradoPor"  TEXT NOT NULL,
  "origen"         TEXT NOT NULL,
  "reemplazadoEn"  TIMESTAMP(3),
  "reemplazadoPor" TEXT,
  "createdAt"      TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ExtractoDeBanco_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ExtractoDeBanco_cuentaId_fkey" FOREIGN KEY ("cuentaId") REFERENCES "CuentaDeBanco"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX IF NOT EXISTS "ExtractoDeBanco_cuentaId_periodo_idx" ON "ExtractoDeBanco" ("cuentaId", "periodo");
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ExtractoDeBanco_periodo') THEN
    ALTER TABLE "ExtractoDeBanco" ADD CONSTRAINT "ExtractoDeBanco_periodo" CHECK ("periodo" ~ '^[0-9]{4}-(0[1-9]|1[0-2])$');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ExtractoDeBanco_origen') THEN
    ALTER TABLE "ExtractoDeBanco" ADD CONSTRAINT "ExtractoDeBanco_origen" CHECK ("origen" IN ('claude', 'pantalla'));
  END IF;
  -- Reemplazado: cuándo y quién van juntos.
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ExtractoDeBanco_reemplazo_junto') THEN
    ALTER TABLE "ExtractoDeBanco" ADD CONSTRAINT "ExtractoDeBanco_reemplazo_junto" CHECK (("reemplazadoEn" IS NULL) = ("reemplazadoPor" IS NULL));
  END IF;
END $$;
ALTER TABLE "ExtractoDeBanco" ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS "MovimientoDeExtracto" (
  "id"          TEXT NOT NULL,
  "extractoId"  TEXT NOT NULL,
  "fecha"       DATE NOT NULL,
  "descripcion" TEXT NOT NULL,
  "referencia"  TEXT,
  "monto"       DECIMAL(14, 2) NOT NULL,
  "tipo"        TEXT NOT NULL,
  "orden"       INTEGER NOT NULL,
  CONSTRAINT "MovimientoDeExtracto_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "MovimientoDeExtracto_extractoId_fkey" FOREIGN KEY ("extractoId") REFERENCES "ExtractoDeBanco"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX IF NOT EXISTS "MovimientoDeExtracto_extractoId_idx" ON "MovimientoDeExtracto" ("extractoId");
DO $$
BEGIN
  -- TRASLADO: entre cuentas propias (no es cobro ni gasto). COBRO: pago de un cliente. GASTO: un pago nuestro.
  -- INTERES: intereses o cargos del banco. OTRO: lo que no es ninguno de los anteriores.
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'MovimientoDeExtracto_tipo') THEN
    ALTER TABLE "MovimientoDeExtracto" ADD CONSTRAINT "MovimientoDeExtracto_tipo" CHECK ("tipo" IN ('TRASLADO', 'COBRO', 'GASTO', 'INTERES', 'OTRO'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'MovimientoDeExtracto_monto_no_cero') THEN
    ALTER TABLE "MovimientoDeExtracto" ADD CONSTRAINT "MovimientoDeExtracto_monto_no_cero" CHECK ("monto" <> 0);
  END IF;
END $$;
ALTER TABLE "MovimientoDeExtracto" ENABLE ROW LEVEL SECURITY;
