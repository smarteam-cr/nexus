/**
 * scripts/subir-version-de-plantilla.ts — sube una VERSIÓN NUEVA de una plantilla HTML desde sus archivos de
 * lib/plantillas/semillas/ (el HTML y las instrucciones), por la misma revisión que /templates (`subirVersionDePlantilla`).
 * Sirve cuando el cambio de proceso vive en el repo (las instrucciones), como el 5 dic: «Cómo trabajas cuando te lo piden».
 *
 *   npx tsx scripts/subir-version-de-plantilla.ts --slug diseno-de-integracion --nota "…" --por correo@…            # simulacro
 *   ALLOW_PROD_WRITE=1 npx tsx scripts/subir-version-de-plantilla.ts --slug … --nota "…" --por correo@… --apply  # escribe
 */
import "dotenv/config";
import "./lib/permitir-server-only";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { imprimirDestino, resolverApply } from "./lib/guard";
import { prisma } from "@/lib/db/prisma";
import { problemasDeLaPlantilla, subirVersionDePlantilla } from "@/lib/plantillas/plantillas-server";

function argumento(nombre: string): string | null {
  const i = process.argv.indexOf(nombre);
  return i === -1 ? null : (process.argv[i + 1] ?? null);
}

async function main() {
  const slug = argumento("--slug");
  const nota = argumento("--nota");
  const por = argumento("--por");
  if (!slug || !nota || !por) throw new Error("Faltan --slug, --nota o --por.");
  const apply = resolverApply({ tablas: ["VersionDePlantilla"] });
  imprimirDestino();
  const dir = join(process.cwd(), "lib", "plantillas", "semillas");
  const html = readFileSync(join(dir, `${slug}.html`), "utf8");
  const instrucciones = readFileSync(join(dir, `${slug}.instrucciones.md`), "utf8");
  const problemas = problemasDeLaPlantilla(html);
  if (problemas.length) throw new Error(`La plantilla no pasa la revisión: ${problemas.join(" · ")}`);
  const vigente = await prisma.versionDePlantilla.findFirst({
    where: { plantilla: { slug } },
    orderBy: { numero: "desc" },
    select: { numero: true, html: true, instrucciones: true },
  });
  if (!vigente) throw new Error(`La plantilla ${slug} no existe: siémbrala primero.`);
  if (vigente.html === html && vigente.instrucciones === instrucciones) {
    console.log(`= ${slug}: la versión ${vigente.numero} ya es igual a los archivos. Nada que subir.`);
    return;
  }
  console.log(`+ ${slug}: subiría la versión ${vigente.numero + 1} (html ${vigente.html === html ? "igual" : "cambia"} · instrucciones ${vigente.instrucciones === instrucciones ? "iguales" : "cambian"}).`);
  if (!apply) return console.log("Simulacro: nada escrito. Con --apply (y ALLOW_PROD_WRITE=1 en producción) la sube.");
  const r = await subirVersionDePlantilla({ slug, html, instrucciones, nota, porEmail: por });
  console.log(`✓ ${slug}: versión ${r.numero} subida.`);
}

main()
  .catch((e) => {
    console.error("ERROR:", e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
