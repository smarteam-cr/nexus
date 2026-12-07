/**
 * scripts/cronogramas-sin-publicar.ts — SOLO LECTURA. ¿Qué clientes ven un cronograma viejo?
 *
 * Compara, proyecto por proyecto, la foto publicada (`ProjectTimeline.publishedSnapshot`) contra lo que «Publicar»
 * congelaría hoy, con la MISMA cuenta que la barra del cronograma (`publicacionDelArbol`, que proyecta como la foto y
 * compara por contenido). Y dice, de los que difieren, cuáles escondían el botón con la regla
 * vieja (`lastEditedByHuman` posterior a la publicación), que es el bug del 7 dic 2026.
 *
 *   npx tsx scripts/cronogramas-sin-publicar.ts            # resumen + la lista de los que difieren
 *   npx tsx scripts/cronogramas-sin-publicar.ts --json     # además, el detalle en JSON
 *
 * No publica ni escribe nada: no pide `ALLOW_PROD_WRITE`. Republicar es decisión de quien lleva la cuenta.
 */
import { createScriptDb } from "./lib/db";
import {
  SELECT_FASE_PARA_EL_CLIENTE,
  SELECT_PARTICULARIDAD_PARA_EL_CLIENTE,
  SELECT_TAREA_PARA_EL_CLIENTE,
} from "../lib/external/cronograma-para-el-cliente";
import { publicacionDelArbol } from "../lib/timeline/cambios-sin-publicar";

const DIA = 24 * 60 * 60 * 1000;

async function main() {
  const conJson = process.argv.includes("--json");
  const { prisma: db, close } = createScriptDb();
  try {
    const filas = await db.projectTimeline.findMany({
      where: { projectId: { not: null }, project: { timelinePublishedAt: { not: null } } },
      select: {
        anchorStartDate: true,
        detailConfirmedAt: true,
        paginaDelCliente: true,
        lastEditedByHuman: true,
        publishedSnapshot: true,
        project: { select: { id: true, name: true, status: true, timelinePublishedAt: true, client: { select: { name: true } } } },
        phases: {
          select: { ...SELECT_FASE_PARA_EL_CLIENTE, tasks: { select: SELECT_TAREA_PARA_EL_CLIENTE } },
        },
        particularidades: { select: SELECT_PARTICULARIDAD_PARA_EL_CLIENTE },
      },
    });

    type Fila = {
      cliente: string;
      proyecto: string;
      projectId: string;
      estadoProyecto: string;
      publicado: string;
      dias: number;
      regulaViejaMuestra: boolean;
      queCambio: string;
    };
    const difieren: Fila[] = [];
    let alDia = 0;
    let sinFoto = 0;

    for (const tl of filas) {
      const p = tl.project!;
      const publicadoEn = p.timelinePublishedAt!;
      if (tl.publishedSnapshot == null) {
        sinFoto++;
        continue; // la página del cliente congela lo vivo en su primera lectura
      }
      // La MISMA cuenta que la barra del cronograma (el GET y GET timeline/publicacion).
      const pub = publicacionDelArbol(tl, publicadoEn);
      if (pub.estado === "al-dia") {
        alDia++;
        continue;
      }
      const reglaVieja = tl.phases.length > 0 && !!tl.lastEditedByHuman && tl.lastEditedByHuman > publicadoEn;
      difieren.push({
        cliente: p.client?.name ?? "?",
        proyecto: p.name,
        projectId: p.id,
        estadoProyecto: p.status,
        publicado: publicadoEn.toISOString().slice(0, 10),
        dias: Math.floor((Date.now() - publicadoEn.getTime()) / DIA),
        regulaViejaMuestra: reglaVieja,
        queCambio: pub.queCambio,
      });
    }

    const escondidos = difieren.filter((d) => !d.regulaViejaMuestra);
    console.log(`\nCronogramas publicados: ${filas.length}`);
    console.log(`  al día (la foto es igual a lo que se publicaría hoy): ${alDia}`);
    console.log(`  publicados sin foto (el cliente ve lo vivo al abrir): ${sinFoto}`);
    console.log(`  DIFIEREN de lo que ve el cliente: ${difieren.length}`);
    console.log(`    · con el botón visible (regla vieja): ${difieren.length - escondidos.length}`);
    console.log(`    · con el botón ESCONDIDO (regla vieja): ${escondidos.length}`);

    const linea = (d: Fila) =>
      `  - ${d.cliente} › ${d.proyecto} [${d.estadoProyecto}] · publicado ${d.publicado} (hace ${d.dias} d)\n      ${d.queCambio || "(cambios que la frase de hoy no describe: estados, nombres, notas o la página)"}`;
    console.log(`\nCon el botón ESCONDIDO (el cliente ve algo viejo y la pantalla no lo decía):`);
    for (const d of escondidos.sort((a, b) => a.cliente.localeCompare(b.cliente))) console.log(linea(d));
    console.log(`\nCon el botón visible (el CSE tenía cómo verlo):`);
    for (const d of difieren.filter((x) => x.regulaViejaMuestra).sort((a, b) => a.cliente.localeCompare(b.cliente))) console.log(linea(d));
    if (conJson) console.log(JSON.stringify(difieren, null, 2));
  } finally {
    await close();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
