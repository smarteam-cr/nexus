/**
 * scripts/sembrar-plantillas-html.ts — SIEMBRA las plantillas HTML del conector desde sus semillas (lib/plantillas/semillas,
 * armadas con las secciones comunes; DECISIONS «Las plantillas del conector se arman con secciones comunes», 11 dic).
 *
 * Por cada semilla, frente a la versión vigente:
 *   - no existe o no tiene versiones → siembra la versión 1;
 *   - es igual (HTML e instrucciones) → nada;
 *   - cambió y la vigente la subió la semilla (`semilla@nexus`) → sube una versión nueva: así un cambio en una sección
 *     común llega a todas las plantillas que la usan;
 *   - cambió y la vigente la subió una PERSONA (desde /templates) → no la pisa: lo dice. Con `--pisar` sube igual (la de la
 *     persona queda en el historial, como cualquier versión anterior).
 *   - retirada → nada.
 * El nombre, el «para qué» y el tipo viven en la plantilla, no en la versión: si cambiaron en la semilla, se actualizan
 * cuando la plantilla recibe la versión de la semilla (o ya la tiene), con la misma regla.
 * Todo pasa por la misma revisión que la pantalla (`subirVersionDePlantilla`): un HTML que no la pasa no entra.
 *
 * Uso:
 *   npx tsx scripts/sembrar-plantillas-html.ts                         # simulacro: dice qué haría con cada una
 *   npx tsx scripts/sembrar-plantillas-html.ts --carpeta <dir>         # escribe cada HTML y sus instrucciones para verlos (no toca la base)
 *   npx tsx scripts/sembrar-plantillas-html.ts --solo kickoff,diagnostico   # solo esas (los slugs, separados por coma)
 *   npx tsx scripts/sembrar-plantillas-html.ts --apply                 # en la base local
 *   ALLOW_PROD_WRITE=1 npx tsx scripts/sembrar-plantillas-html.ts --apply   # en producción, después del deploy
 *   … --pisar --nota "…"                                              # sube aunque la vigente sea de una persona
 * Requiere: scripts/sql/2026-12-05-plantillas-html.sql aplicado.
 */
import "dotenv/config";
import "./lib/permitir-server-only";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { imprimirDestino, resolverApply } from "./lib/guard";
import { prisma } from "@/lib/db/prisma";
import { problemasDeLaPlantilla, subirVersionDePlantilla } from "@/lib/plantillas/plantillas-server";
import { leerEstructura } from "@/lib/plantillas/estructura";
import { plantillasArmadas } from "@/lib/plantillas/semillas";

const POR = "semilla@nexus";

function argumento(nombre: string): string | null {
  const i = process.argv.indexOf(nombre);
  return i === -1 ? null : (process.argv[i + 1] ?? null);
}

async function main() {
  // --solo acepta uno o varios slugs separados por coma.
  const solo = argumento("--solo")?.split(",").map((x) => x.trim()).filter(Boolean) ?? null;
  const carpeta = argumento("--carpeta");
  const pisar = process.argv.includes("--pisar");
  const nota = argumento("--nota") ?? "Armada con las secciones comunes de las plantillas.";
  const plantillas = plantillasArmadas().filter((p) => !solo || solo.includes(p.slug));
  const sinSemilla = solo?.filter((s) => !plantillas.some((p) => p.slug === s)) ?? [];
  if (sinSemilla.length) throw new Error(`No hay semilla para: ${sinSemilla.join(", ")}.`);

  if (carpeta) {
    mkdirSync(carpeta, { recursive: true });
    for (const p of plantillas) {
      writeFileSync(join(carpeta, `${p.slug}.html`), p.html);
      writeFileSync(join(carpeta, `${p.slug}.instrucciones.md`), p.instrucciones);
      console.log(`→ ${join(carpeta, p.slug)}.html`);
    }
    return;
  }

  imprimirDestino();
  const APPLY = resolverApply({ tablas: ["PlantillaHtml", "VersionDePlantilla"] });
  for (const p of plantillas) {
    const problemas = problemasDeLaPlantilla(p.html);
    if (problemas.length) {
      console.error(`⛔ ${p.slug}: el HTML no pasa la revisión:\n  - ${problemas.join("\n  - ")}`);
      process.exitCode = 1;
      continue;
    }
    const e = leerEstructura(p.html);
    const resumen = `${(p.html.length / 1024).toFixed(1)} KB · ${e.secciones.filter((x) => x.clave).length} secciones · bloques comunes: ${p.bloques.length} · obligatorios: ${e.obligatorios.map((o) => o.clave).join(", ")}`;
    const ya = await prisma.plantillaHtml.findUnique({
      where: { slug: p.slug },
      select: { activa: true, nombre: true, paraQue: true, tipoArtefacto: true, versiones: { orderBy: { numero: "desc" }, take: 1, select: { numero: true, html: true, instrucciones: true, creadaPor: true } } },
    });
    const vigente = ya?.versiones[0] ?? null;
    if (ya && !ya.activa) {
      console.log(`· ${p.slug}: está retirada; no se le sube nada.`);
      continue;
    }
    // Lo que cambió de la ficha (nombre, para qué, tipo): se escribe junto con la versión, con la misma regla.
    const ficha = ya
      ? (["nombre", "paraQue", "tipoArtefacto"] as const).filter((k) => ya[k] !== p[k])
      : [];
    const igual = !!vigente && vigente.html === p.html && vigente.instrucciones === p.instrucciones.trim();
    if (vigente && vigente.creadaPor !== POR && !pisar && !(igual && !ficha.length)) {
      console.log(`! ${p.slug}: la versión ${vigente.numero} la subió ${vigente.creadaPor}; no se pisa${ficha.length ? ` (y su ${ficha.join(", ")} se queda como está)` : ""}. Con --pisar se sube la de la semilla como versión ${vigente.numero + 1}.`);
      continue;
    }
    if (igual) {
      if (!ficha.length) {
        console.log(`= ${p.slug}: la versión ${vigente!.numero} ya es igual a la semilla.`);
        continue;
      }
      if (!APPLY) {
        console.log(`+ ${p.slug}: la versión ${vigente!.numero} es igual; actualizaría ${ficha.join(", ")}.`);
        continue;
      }
      await prisma.plantillaHtml.update({ where: { slug: p.slug }, data: { nombre: p.nombre, paraQue: p.paraQue, tipoArtefacto: p.tipoArtefacto } });
      console.log(`✓ ${p.slug}: ${ficha.join(", ")} actualizado.`);
      continue;
    }
    const numero = (vigente?.numero ?? 0) + 1;
    const cambio = vigente
      ? `html ${vigente.html === p.html ? "igual" : "cambia"} · instrucciones ${vigente.instrucciones === p.instrucciones.trim() ? "iguales" : "cambian"}${ficha.length ? ` · cambia ${ficha.join(", ")}` : ""}`
      : "nueva";
    if (!APPLY) {
      console.log(`+ ${p.slug}: subiría la versión ${numero} (${cambio}; ${resumen}).`);
      continue;
    }
    const r = await subirVersionDePlantilla({
      slug: p.slug,
      nombre: p.nombre,
      paraQue: p.paraQue,
      tipoArtefacto: p.tipoArtefacto,
      html: p.html,
      instrucciones: p.instrucciones,
      nota: vigente ? nota : "La primera versión.",
      porEmail: POR,
    });
    if (ficha.length) await prisma.plantillaHtml.update({ where: { slug: p.slug }, data: { nombre: p.nombre, paraQue: p.paraQue, tipoArtefacto: p.tipoArtefacto } });
    console.log(`✓ ${p.slug}: versión ${r.numero} (${cambio}; ${resumen}).`);
  }
  if (!APPLY) console.log("\nSimulacro: nada escrito. Con --apply (y ALLOW_PROD_WRITE=1 en producción) escribe.");
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
