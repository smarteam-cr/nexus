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
 *   … --copia <id> --recorrido        imprime los pasos de «Recorrer el diseño»: el respaldo sin IA y la explicación de la
 *                                     IA (Haiku, con la caché por huella de la copia: la segunda vez no gasta)
 *   … --copia <id> --comentar <key> "texto" [--comentar <key> "texto"]                 deja comentarios (sin IA)
 *   … --copia <id> --con-comentarios                      «Regenerar con mis comentarios», y dice qué secciones cambiaron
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
  const { DISENO_INTEGRACION_SECTION_DEFS } = await import("@/components/landing/configs/diseno-integracion.defs");
  const { hiddenKeysFrom } = await import("@/lib/business-cases/section-briefs");
  const { pasosDelDocumento } = await import("@/lib/recorridos/del-documento");
  const { EXPLICADORES_DEL_DISENO } = await import("@/lib/diseno-integracion/recorrido");
  const { cambiarComentarios } = await import("@/lib/artefactos/comentarios-server");
  const { conComentario, comentariosDe } = await import("@/lib/recorridos/comentarios");

  let canvasId = arg("copia");
  if (!canvasId) {
    canvasId = (await crearCopia({ projectId, tipo: "integration-design", porEmail: null })).canvasId;
    console.log(`Copia creada: ${canvasId}`);
  }
  const laCopia = canvasId;
  const leerSecciones = () =>
    prisma.canvasSection.findMany({
      where: { canvasId: laCopia },
      orderBy: { order: "asc" },
      select: { key: true, titleOverride: true, blocks: { where: { blockType: "CARD" }, select: { data: true }, take: 1 } },
    });

  // «Recorrer el diseño»: los pasos como los arma la pantalla, sin IA.
  if (process.argv.includes("--recorrido")) {
    const filas = await leerSecciones();
    const fila = await prisma.projectCanvas.findUniqueOrThrow({ where: { id: laCopia }, select: { sections: true } });
    const ocultas = hiddenKeysFrom(fila.sections);
    const defs = filas.flatMap((f) => {
      const d = DISENO_INTEGRACION_SECTION_DEFS.find((x) => x.key === f.key);
      return d ? [{ key: d.key, label: d.label, sectionType: d.sectionType ?? "", vista: d.vista, ctxDriven: d.ctxDriven, vacia: d.vacia as ((x: unknown) => boolean) | undefined }] : [];
    });
    const datos = filas.map((f) => ({ key: f.key, data: f.blocks[0]?.data ?? null, titleOverride: f.titleOverride, hidden: ocultas.has(f.key) }));
    const conTip = defs.map((d) => ({ ...d, tip: DISENO_INTEGRACION_DEF_BY_KEY[d.key]?.tip }));
    const pasos = pasosDelDocumento(conTip, datos, EXPLICADORES_DEL_DISENO);
    // La de la IA, como la pide la pantalla al abrir el recorrido.
    const { explicacionesDelRecorrido } = await import("@/lib/artefactos/recorrido-server");
    const proyecto = await prisma.project.findUniqueOrThrow({ where: { id: projectId }, select: { clientId: true } });
    const t0 = Date.now();
    const ia = await explicacionesDelRecorrido({ projectId, canvasId: laCopia, clientId: proyecto.clientId, email: null });
    console.log(`IA: ${ia ? `${Object.keys(ia.explicaciones).length} explicaciones en ${Math.round((Date.now() - t0) / 100) / 10} s${ia.parcial ? " (parcial)" : ""}` : "la copia no se recorre"}\n`);
    pasos.forEach((p, i) => console.log(`${i + 1}. [${p.vista ?? "-"}] ${p.titulo}\n   Respaldo: ${p.explicacion}\n   IA: ${ia?.explicaciones[p.key] ?? "(sin explicación: queda el respaldo)"}\n`));
    await prisma.$disconnect();
    return;
  }

  // Dejar comentarios, como el cuadro del recorrido: `--comentar <key> "texto"`, las veces que haga falta.
  const pedidos = process.argv.flatMap((a, i) => (a === "--comentar" && process.argv[i + 2] ? [{ seccion: process.argv[i + 1], texto: process.argv[i + 2] }] : []));
  if (pedidos.length) {
    for (const [n, c] of pedidos.entries()) {
      await cambiarComentarios(laCopia, (sections) => conComentario(sections, { id: `local-${Date.now()}-${n}`, seccion: c.seccion, texto: c.texto, por: "Prueba local", en: new Date().toISOString() }));
    }
    const fila = await prisma.projectCanvas.findUniqueOrThrow({ where: { id: laCopia }, select: { sections: true } });
    console.log(JSON.stringify(comentariosDe(fila.sections), null, 1));
    await prisma.$disconnect();
    return;
  }

  const antes = new Map((await leerSecciones()).map((s) => [s.key, JSON.stringify(s.blocks[0]?.data ?? null)]));
  const inicio = Date.now();
  const r = await generarCopia({
    projectId,
    canvasId,
    agentRunId: null,
    seccion: arg("seccion"),
    instrucciones: arg("instrucciones"),
    conComentarios: process.argv.includes("--con-comentarios"),
    alFase: (f) => console.log(`· ${f}`),
  });
  console.log(`Escribió ${r.sectionCount} secciones en ${Math.round((Date.now() - inicio) / 1000)} s (comentarios aplicados: ${r.comentariosAplicados}).`);
  const cambiaron = (await leerSecciones()).filter((s) => antes.get(s.key) !== JSON.stringify(s.blocks[0]?.data ?? null)).map((s) => s.key);
  console.log(`Cambiaron: ${cambiaron.join(", ") || "ninguna"}\n`);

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
