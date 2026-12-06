/**
 * scripts/sembrar-plantillas-html.ts — LA PRIMERA VERSIÓN de las plantillas HTML del conector (piloto del 5 dic; DECISIONS
 * «Plantillas HTML del conector»). Hoy una: «Diseño de la integración» (`diseno-de-integracion`), con el HTML y las
 * instrucciones de lib/plantillas/semillas/.
 *
 * Solo siembra lo que falta: si la plantilla ya tiene versiones, no sube otra (una versión nueva se sube desde
 * /templates/<slug>, por quien tiene `plantillas.edit`). Pasa por la misma revisión que la pantalla
 * (`subirVersionDePlantilla`): un HTML que no la pasa no entra.
 *
 * Uso:
 *   npx tsx scripts/sembrar-plantillas-html.ts            # simulacro: dice qué sembraría
 *   npx tsx scripts/sembrar-plantillas-html.ts --apply    # en la base local
 *   ALLOW_PROD_WRITE=1 npx tsx scripts/sembrar-plantillas-html.ts --apply   # en producción, tras el SQL
 * Requiere: scripts/sql/2026-12-05-plantillas-html.sql aplicado.
 */
import "dotenv/config";
import "./lib/permitir-server-only";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { imprimirDestino, resolverApply } from "./lib/guard";
import { prisma } from "@/lib/db/prisma";
import { problemasDeLaPlantilla, subirVersionDePlantilla } from "@/lib/plantillas/plantillas-server";
import { leerEstructura } from "@/lib/plantillas/estructura";

const SEMILLAS = [
  {
    slug: "diseno-de-integracion",
    nombre: "Diseño de la integración",
    paraQue:
      "El mapa de una integración entre HubSpot y los otros sistemas del cliente, en dos vistas: para el negocio y para quien integra.",
    tipoArtefacto: "integration-design",
    archivo: "diseno-de-integracion",
  },
];

const POR = "semilla@nexus";

async function main() {
  imprimirDestino();
  const APPLY = resolverApply({ tablas: ["PlantillaHtml", "VersionDePlantilla"] });
  for (const s of SEMILLAS) {
    const dir = join(process.cwd(), "lib", "plantillas", "semillas");
    const html = readFileSync(join(dir, `${s.archivo}.html`), "utf8");
    const instrucciones = readFileSync(join(dir, `${s.archivo}.instrucciones.md`), "utf8");
    const problemas = problemasDeLaPlantilla(html);
    if (problemas.length) {
      console.error(`⛔ ${s.slug}: el HTML no pasa la revisión:\n  - ${problemas.join("\n  - ")}`);
      process.exitCode = 1;
      continue;
    }
    const e = leerEstructura(html);
    const ya = await prisma.plantillaHtml.findUnique({ where: { slug: s.slug }, select: { _count: { select: { versiones: true } } } });
    const resumen = `${(html.length / 1024).toFixed(1)} KB · ${e.secciones.filter((x) => x.clave).length} secciones marcadas · obligatorios: ${e.obligatorios.map((o) => o.clave).join(", ") || "ninguno"}`;
    if (ya && ya._count.versiones > 0) {
      console.log(`= ${s.slug}: ya tiene ${ya._count.versiones} versión(es); no se siembra otra.`);
      continue;
    }
    if (!APPLY) {
      console.log(`+ ${s.slug}: sembraría la versión 1 (${resumen}). Corre con --apply para escribirla.`);
      continue;
    }
    const r = await subirVersionDePlantilla({ ...s, html, instrucciones, nota: "La primera versión.", porEmail: POR });
    console.log(`✓ ${s.slug}: versión ${r.numero} (${resumen}).`);
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
