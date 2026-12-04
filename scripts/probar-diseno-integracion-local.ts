/**
 * scripts/probar-diseno-integracion-local.ts — GENERAR UNA COPIA DEL DISEÑO DE LA INTEGRACIÓN EN LA BASE LOCAL, de
 * verdad (con la IA), para leer el resultado sección por sección antes de mostrarlo (4 dic, la prueba con Cemaco).
 *
 * ⛔ SIEMPRE contra `nexus_local`: la URL está escrita acá (nunca sale del `.env`, que apunta a producción) y pasa por el
 * candado sin excepción (`assertLocalWriteOnly`; ni ALLOW_PROD_WRITE lo destraba). Las credenciales de Google se borran
 * del proceso, como en `npm run dev` (las sesiones entran a la local solo por `db:local:pull`). La IA sí se llama: es
 * para lo que existe la prueba.
 *
 *   npx tsx scripts/probar-diseno-integracion-local.ts --proyecto <id>                 crea una copia y la genera
 *   npx tsx scripts/probar-diseno-integracion-local.ts --proyecto <id> --copia <id>    regenera esa copia
 *   … --copia <id> --seccion <key> [--instrucciones "lo que sabes"]                    regenera una sola sección
 *
 * Imprime cada sección (por vista) con lo que le falta. Antes: `npm run db:local -- up` y el cliente en la local
 * (`npm run db:local:pull -- --client "Cemaco" --apply`).
 */
import "dotenv/config";
import "./lib/permitir-server-only";
import Module from "node:module";
import { assertLocalWriteOnly } from "./lib/guard";

/* `unstable_cache` (las categorías de reuniones) necesita el servidor de Next: fuera de él se llama directo, sin caché
   (como scripts/validar-plantillas-generar.ts). */
const cargarModulo: unknown = Reflect.get(Module, "_load");
if (typeof cargarModulo === "function") {
  Reflect.set(Module, "_load", function (this: unknown, pedido: unknown, ...resto: unknown[]) {
    const real: unknown = Reflect.apply(cargarModulo, this, [pedido, ...resto]);
    if (pedido !== "next/cache") return real;
    return { ...(real as object), unstable_cache: <F>(fn: F) => fn, revalidateTag: () => {} };
  });
}

const URL_LOCAL = "postgresql://postgres:postgres@localhost:5433/nexus_local";

function arg(nombre: string): string | null {
  const i = process.argv.indexOf(`--${nombre}`);
  return i > -1 ? (process.argv[i + 1] ?? null) : null;
}

async function main() {
  process.env.DATABASE_URL = URL_LOCAL;
  delete process.env.GOOGLE_SERVICE_ACCOUNT_KEY;
  delete process.env.GOOGLE_ADMIN_EMAIL;
  assertLocalWriteOnly(process.env.DATABASE_URL, "probar-diseno-integracion-local");

  const projectId = arg("proyecto");
  if (!projectId) throw new Error("Falta --proyecto <id>.");
  // Después de fijar la URL: el cliente de Prisma la lee al cargarse.
  const { prisma } = await import("@/lib/db/prisma");
  const { crearCopia } = await import("@/lib/artefactos/copias-server");
  const { generarCopia } = await import("@/lib/artefactos/generar-server");
  const { DISENO_INTEGRACION_DEF_BY_KEY } = await import("@/components/landing/configs/diseno-integracion.defs");
  const { loQueFalta } = await import("@/lib/landing/lo-que-falta");

  let canvasId = arg("copia");
  if (!canvasId) {
    canvasId = (await crearCopia({ projectId, tipo: "integration-design", porEmail: null })).canvasId;
    console.log(`Copia creada: ${canvasId}`);
  }
  const inicio = Date.now();
  const r = await generarCopia({
    projectId,
    canvasId,
    agentRunId: null,
    seccion: arg("seccion"),
    instrucciones: arg("instrucciones"),
    alFase: (f) => console.log(`· ${f}`),
  });
  console.log(`Escribió ${r.sectionCount} secciones en ${Math.round((Date.now() - inicio) / 1000)} s.\n`);

  const secciones = await prisma.canvasSection.findMany({
    where: { canvasId },
    orderBy: { order: "asc" },
    select: { key: true, blocks: { where: { blockType: "CARD" }, select: { data: true }, take: 1 } },
  });
  for (const s of secciones) {
    const data = s.blocks[0]?.data ?? null;
    const vista = DISENO_INTEGRACION_DEF_BY_KEY[s.key]?.vista ?? "?";
    console.log(`\n━━ ${s.key} (${vista}) ━━`);
    const falta = loQueFalta(data);
    if (falta) console.log(`⚠ FALTA: ${falta}`);
    console.log(JSON.stringify(data, null, 1).slice(0, 6000));
  }
  console.log(`\nCopia: ${canvasId}`);
  await prisma.$disconnect();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
