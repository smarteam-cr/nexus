/**
 * scripts/reclasificar-a-recurrencia.ts — PASAR A «RECURRENCIA» LOS SERVICIOS DE UNA CUENTA, MIDIENDO ANTES.
 *
 * ── POR QUÉ EXISTE ──────────────────────────────────────────────────────────
 * 2026-12-11, cambio 3 de Finanzas (revisión con Marco y Alex Arrieta): todo lo de kölbi y de Honda (FACO) es
 * recurrencia, y en Nexus quedó como implementación («Proyecto»): kölbi tiene dos servicios «Facturación importada de
 * Odoo» y FACO el «Programa Anual RevOps» como plan personalizado. Desde la ficha de la cuenta se corrige uno por uno
 * (Editar › Modalidad); esto lo hace en lote y deja una línea en la bitácora de cada cuenta.
 *
 * Solo cambia `ServicioContratado.modalidad`. NO toca planes, cuotas ni cobros: los montos y las fechas siguen igual.
 *
 * Uso (simulacro: lee producción y no escribe):
 *   npx tsx scripts/reclasificar-a-recurrencia.ts --cliente "kölbi,FACO · Honda"
 * Dejar afuera los servicios cuya descripción contenga un texto (ej. una implementación de verdad):
 *   npx tsx scripts/reclasificar-a-recurrencia.ts --cliente "kölbi,FACO · Honda" --excepto "Intelisis"
 * Aplicar (con el sí de Elías):
 *   ALLOW_PROD_WRITE=1 npx tsx scripts/reclasificar-a-recurrencia.ts --cliente "kölbi,FACO · Honda" --apply
 */
import "dotenv/config";
import "./lib/permitir-server-only";
import { imprimirDestino, resolverApply } from "./lib/guard";
import { prisma } from "@/lib/db/prisma";

const APPLY = resolverApply({ tablas: ["ServicioContratado", "BitacoraCobro"] });

function argValue(flag: string): string | null {
  const i = process.argv.indexOf(flag);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1]! : null;
}

const sinTildes = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

async function main() {
  imprimirDestino();
  const nombres = (argValue("--cliente") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  if (nombres.length === 0) throw new Error('Usa --cliente "Nombre 1,Nombre 2"');
  const excepto = (argValue("--excepto") ?? "").split(",").map((s) => sinTildes(s.trim())).filter(Boolean);
  const quedaAfuera = (descripcion: string | null) => excepto.some((e) => sinTildes(descripcion ?? "").includes(e));

  const cuentas = await prisma.cuentaFinanciera.findMany({
    select: {
      id: true,
      client: { select: { name: true } },
      servicios: {
        select: {
          id: true,
          descripcion: true,
          tipoServicio: true,
          modalidad: true,
          estado: true,
          montoTotal: true,
          moneda: true,
          planes: { where: { activo: true }, select: { template: true }, take: 1 },
          _count: { select: { cobros: true } },
        },
        orderBy: { createdAt: "asc" },
      },
    },
  });

  const elegidas: typeof cuentas = [];
  const sinResolver: string[] = [];
  for (const n of nombres) {
    const q = sinTildes(n);
    const exactas = cuentas.filter((c) => sinTildes(c.client.name) === q);
    const parecidas = exactas.length ? exactas : cuentas.filter((c) => sinTildes(c.client.name).includes(q));
    if (parecidas.length !== 1) {
      sinResolver.push(`«${n}»: ${parecidas.length === 0 ? "ninguna cuenta" : parecidas.map((c) => c.client.name).join(" · ")}`);
      continue;
    }
    elegidas.push(parecidas[0]!);
  }
  if (sinResolver.length) {
    console.error("⛔ Nombres que no resuelven a UNA cuenta (elige el nombre exacto y vuelve a correrlo):");
    for (const s of sinResolver) console.error(`   ${s}`);
    process.exit(1);
  }

  let cambian = 0;
  for (const c of elegidas) {
    console.log(`\n▸ ${c.client.name}`);
    for (const s of c.servicios) {
      const afuera = quedaAfuera(s.descripcion);
      const pasa = s.modalidad !== "RECURRENTE" && !afuera;
      if (pasa) cambian++;
      console.log(
        `   ${pasa ? "→ RECURRENTE" : afuera ? "  se queda " : "  ya es    "}  ${s.descripcion ?? "(sin descripción)"} · ${s.tipoServicio} · ${s.estado} · ${s.moneda} ${s.montoTotal.toString()} · plan ${s.planes[0]?.template ?? "ninguno"} · ${s._count.cobros} cobros${pasa ? `  (hoy ${s.modalidad})` : ""}`,
      );
    }
  }
  console.log(`\n${cambian} servicio(s) pasan a recurrencia. Planes, cuotas y cobros no cambian.`);
  if (!APPLY) {
    console.log("\nSimulacro: no se escribió nada. Para aplicarlo, el mismo comando con ALLOW_PROD_WRITE=1 y --apply.");
    return;
  }

  for (const c of elegidas) {
    const ids = c.servicios.filter((s) => s.modalidad !== "RECURRENTE" && !quedaAfuera(s.descripcion)).map((s) => s.id);
    if (!ids.length) continue;
    await prisma.$transaction(async (tx) => {
      await tx.servicioContratado.updateMany({ where: { id: { in: ids } }, data: { modalidad: "RECURRENTE" } });
      await tx.bitacoraCobro.create({
        data: {
          cuentaId: c.id,
          tipo: "ACTUALIZACION_IA",
          contenido: `${ids.length} servicio(s) pasaron de implementación a recurrencia (revisión de Finanzas del 2026-12-11: todo lo de ${c.client.name} es recurrencia). Planes y cobros sin cambios.`,
        },
      });
    });
    console.log(`✓ ${c.client.name}: ${ids.length} servicio(s) a recurrencia.`);
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
