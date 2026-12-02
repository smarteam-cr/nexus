/**
 * scripts/sumar-fase-2-a-propuestas.ts — suma la sección «Fase 2: siguiente etapa recomendada» (`casos_fase_2`,
 * lib/business-cases/fase-2.ts) a las propuestas de HubSpot que ya existían, para que Ventas la vea en el editor sin
 * apretar «Generar» (que arma una versión nueva con la IA). Las nuevas la traen solas desde el template.
 *
 * Toca solo la versión ACTIVA (la que se edita) de cada propuesta de HubSpot que no la tiene. La sección nace VACÍA,
 * justo después de «Casos de uso», y vacía no se ve: ni en el editor del cliente ni al subir (la subida descarta lo
 * vacío). Lo publicado no cambia.
 *
 * Idempotente: una versión que ya la tiene se salta.
 *
 *   npx tsx scripts/sumar-fase-2-a-propuestas.ts                                # simulacro: cuántas y cuáles
 *   ALLOW_PROD_WRITE=1 npx tsx scripts/sumar-fase-2-a-propuestas.ts --apply     # escribe (con respaldo JSON)
 */
import "dotenv/config";
import "./lib/permitir-server-only";
import type { Prisma } from "@prisma/client";
import { resolverApply, imprimirDestino } from "./lib/guard";
import { createScriptDb } from "./lib/db";
import { guardarRespaldoJson } from "./lib/respaldo-json";
import { templateMetaFrom } from "@/lib/business-cases/template-meta";
import { resolveBcType, HUBSPOT_TEMPLATE_ID } from "@/lib/business-cases/case-types";
import { CASOS_FASE_2_DEF } from "@/components/landing/configs/shared-sections.defs";

const KEY = CASOS_FASE_2_DEF.key;
const LABEL = CASOS_FASE_2_DEF.canvasLabel ?? CASOS_FASE_2_DEF.label;

type Entrada = { key?: unknown };

async function main() {
  const apply = resolverApply({ tablas: ["ProjectCanvas", "CanvasSection", "CanvasBlock"] });
  imprimirDestino();
  const { prisma, close } = createScriptDb();
  try {
    const canvases = await prisma.projectCanvas.findMany({
      where: { businessCaseId: { not: null }, isActive: true, version: { gt: 0 } },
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
      return keys.has("casos_de_uso") && !keys.has(KEY);
    });
    console.log(`Versiones activas de propuestas: ${canvases.length}. De HubSpot sin «Fase 2»: ${pendientes.length}.`);
    for (const c of pendientes) console.log(`  · ${c.businessCase?.client?.name ?? "?"} — ${c.businessCase?.name ?? "?"} (${c.name})`);
    if (!apply) {
      console.log("\nSimulacro: nada escrito. Con --apply (y ALLOW_PROD_WRITE=1) suma la sección vacía a cada una.");
      return;
    }
    if (!pendientes.length) return;

    const ruta = guardarRespaldoJson({ canvases: pendientes.map((c) => ({ id: c.id, sections: c.sections, canvasSections: c.canvasSections })) });
    console.log(`Respaldo: ${ruta}`);

    let hechas = 0;
    for (const c of pendientes) {
      const orden = c.canvasSections.find((s) => s.key === "casos_de_uso")!.order + 1;
      await prisma.$transaction(async (tx) => {
        // Si otra corrida ya la sumó entre la lectura y ahora, no se duplica.
        if (await tx.canvasSection.findFirst({ where: { canvasId: c.id, key: KEY }, select: { id: true } })) return;
        await tx.canvasSection.updateMany({ where: { canvasId: c.id, order: { gte: orden } }, data: { order: { increment: 1 } } });
        const sec = await tx.canvasSection.create({ data: { canvasId: c.id, key: KEY, label: LABEL, order: orden } });
        await tx.canvasBlock.create({
          data: { sectionId: sec.id, blockType: "CARD", content: null, data: CASOS_FASE_2_DEF.empty as Prisma.InputJsonValue, order: 0, source: "HUMAN", status: "CONFIRMED" },
        });
        const json = Array.isArray(c.sections) ? (c.sections as Entrada[]) : [];
        if (!json.some((e) => e?.key === KEY)) {
          const i = json.findIndex((e) => e?.key === "casos_de_uso");
          const nuevo = i === -1 ? [...json, { key: KEY, label: LABEL }] : [...json.slice(0, i + 1), { key: KEY, label: LABEL }, ...json.slice(i + 1)];
          await tx.projectCanvas.update({ where: { id: c.id }, data: { sections: nuevo as Prisma.InputJsonValue } });
        }
        hechas++;
      });
    }
    console.log(`Listo: ${hechas} versiones con la sección «Fase 2» (vacía).`);
  } finally {
    await close();
  }
}

main().catch((e) => {
  console.error("ERROR:", e);
  process.exitCode = 1;
});
