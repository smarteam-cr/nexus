/**
 * scripts/sumar-payback-a-propuestas.ts — suma la sección «En cuánto recuperas la inversión» (`payback`,
 * lib/business-cases/payback.ts) a propuestas de HubSpot que ya existían, para que Ventas la vea en el editor sin apretar
 * «Generar» (que arma una versión nueva con la IA). Las nuevas la traen solas desde el template.
 *
 * Toca solo la versión ACTIVA de cada propuesta de HubSpot que no la tiene. La sección nace OCULTA (`hidden: true` en el
 * Json del canvas) y VACÍA (sin la pérdida, que la trae Ventas desde el editor con «Usar la pérdida validada»), justo
 * después de «Forma de pago». Oculta y vacía no se ve: lo publicado no cambia.
 *
 * Idempotente: una versión que ya la tiene se salta. `--propuesta <id>` la suma a una sola (ej. Líneas Hospitalarias).
 *
 *   npx tsx scripts/sumar-payback-a-propuestas.ts                                           # simulacro: cuántas y cuáles
 *   npx tsx scripts/sumar-payback-a-propuestas.ts --propuesta <businessCaseId>              # simulacro de una
 *   ALLOW_PROD_WRITE=1 npx tsx scripts/sumar-payback-a-propuestas.ts --propuesta <id> --apply   # escribe (con respaldo JSON)
 */
import "dotenv/config";
import "./lib/permitir-server-only";
import type { Prisma } from "@prisma/client";
import { resolverApply, imprimirDestino } from "./lib/guard";
import { createScriptDb } from "./lib/db";
import { guardarRespaldoJson } from "./lib/respaldo-json";
import { templateMetaFrom } from "@/lib/business-cases/template-meta";
import { resolveBcType, HUBSPOT_TEMPLATE_ID } from "@/lib/business-cases/case-types";
import { PAYBACK_DEF, FORMA_DE_PAGO_DEF } from "@/components/landing/configs/shared-sections.defs";

const KEY = PAYBACK_DEF.key;
const LABEL = PAYBACK_DEF.canvasLabel ?? PAYBACK_DEF.label;
const ANTES = FORMA_DE_PAGO_DEF.key;

type Entrada = { key?: unknown };

function argumento(nombre: string): string | null {
  const i = process.argv.indexOf(nombre);
  return i === -1 ? null : (process.argv[i + 1] ?? null);
}

async function main() {
  const apply = resolverApply({ tablas: ["ProjectCanvas", "CanvasSection", "CanvasBlock"] });
  imprimirDestino();
  const soloUna = argumento("--propuesta");
  const { prisma, close } = createScriptDb();
  try {
    const canvases = await prisma.projectCanvas.findMany({
      where: { businessCaseId: soloUna ?? { not: null }, isActive: true, version: { gt: 0 } },
      select: {
        id: true,
        name: true,
        sections: true,
        businessCase: { select: { id: true, name: true, caseType: true, client: { select: { name: true } } } },
        canvasSections: { select: { id: true, key: true, order: true } },
      },
    });
    const pendientes = canvases.filter((c) => {
      const plantilla = templateMetaFrom(c.sections)?.templateId ?? resolveBcType(c.businessCase?.caseType ?? null).templateId;
      if (plantilla !== HUBSPOT_TEMPLATE_ID) return false;
      const keys = new Set(c.canvasSections.map((s) => s.key));
      return keys.has(ANTES) && !keys.has(KEY);
    });
    console.log(`Versiones activas leídas: ${canvases.length}. De HubSpot sin el payback: ${pendientes.length}.`);
    for (const c of pendientes) console.log(`  · ${c.businessCase?.client?.name ?? "?"} — ${c.businessCase?.name ?? "?"} (${c.name}) [${c.businessCase?.id}]`);
    if (!apply) {
      console.log("\nSimulacro: nada escrito. Con --apply (y ALLOW_PROD_WRITE=1) suma la sección oculta y vacía a cada una.");
      return;
    }
    if (!pendientes.length) return;

    const ruta = guardarRespaldoJson({ canvases: pendientes.map((c) => ({ id: c.id, sections: c.sections, canvasSections: c.canvasSections })) });
    console.log(`Respaldo: ${ruta}`);

    let hechas = 0;
    for (const c of pendientes) {
      await prisma.$transaction(async (tx) => {
        // Se RELEE justo antes de escribir: si alguien ocultó o movió una sección desde la lectura del principio, su
        // cambio no se pisa con la foto vieja (revisión del 2 dic).
        const vivo = await tx.projectCanvas.findUnique({
          where: { id: c.id },
          select: { sections: true, canvasSections: { select: { key: true, order: true } } },
        });
        if (!vivo || vivo.canvasSections.some((s) => s.key === KEY)) return;
        const antes = vivo.canvasSections.find((s) => s.key === ANTES);
        if (!antes) return;
        const orden = antes.order + 1;
        await tx.canvasSection.updateMany({ where: { canvasId: c.id, order: { gte: orden } }, data: { order: { increment: 1 } } });
        const sec = await tx.canvasSection.create({ data: { canvasId: c.id, key: KEY, label: LABEL, order: orden } });
        await tx.canvasBlock.create({
          data: { sectionId: sec.id, blockType: "CARD", content: null, data: PAYBACK_DEF.empty as Prisma.InputJsonValue, order: 0, source: "HUMAN", status: "CONFIRMED" },
        });
        const json = Array.isArray(vivo.sections) ? (vivo.sections as Entrada[]) : [];
        if (!json.some((e) => e?.key === KEY)) {
          // OCULTA: el ojo vive en este Json (publish filtra por él).
          const entrada = { key: KEY, label: LABEL, hidden: true };
          const i = json.findIndex((e) => e?.key === ANTES);
          const nuevo = i === -1 ? [...json, entrada] : [...json.slice(0, i + 1), entrada, ...json.slice(i + 1)];
          await tx.projectCanvas.update({ where: { id: c.id }, data: { sections: nuevo as Prisma.InputJsonValue } });
        }
        hechas++;
      });
    }
    console.log(`Listo: ${hechas} versiones con la sección del payback (oculta y vacía).`);
  } finally {
    await close();
  }
}

main().catch((e) => {
  console.error("ERROR:", e);
  process.exitCode = 1;
});
