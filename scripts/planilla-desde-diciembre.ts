/**
 * scripts/planilla-desde-diciembre.ts — LA PLANILLA NUEVA, MIDIENDO ANTES (2026-12-11, cambio 7 de Finanzas).
 *
 * ── POR QUÉ EXISTE ──────────────────────────────────────────────────────────
 * En la revisión con Marco y Alex Arrieta se acordó:
 *   · Andrés Pinzón, Liz Navarro y Alejandro Rodríguez dejan de ser costo fijo mensual. Su liquidación y su comisión
 *     son pagos ÚNICOS (un gasto puntual en su mes), no un salario que se proyecta.
 *   · Desde el 15 de diciembre de 2026 cambian salarios: Alejandra Ortega a 1.500 USD; Breiner Salas, Alejandro Salas,
 *     Heiver y Juan Carlos con montos que todavía no están (este script NO los inventa: sin monto, no aplica).
 *   · El punto de equilibrio se recalcula desde esa fecha SIN tocar los meses cerrados.
 *
 * Usa las MISMAS mutaciones que la pantalla de Costos (`updateCosto`): cada cambio deja su `CostoMovimiento` con la
 * fecha en que ocurre de verdad, y el motor proyecta con eso. Nada de esto toca un mes cerrado: si una fecha cae en un
 * mes con cierre CERRADO, el script se niega.
 *
 * ── USO ────────────────────────────────────────────────────────────────────
 * Cada cambio va como argumento, con el nombre del costo (o de la persona) tal como sale en Costos:
 *   --baja    "Nombre=AAAA-MM-DD"            el último día que cuenta como costo fijo
 *   --salario "Nombre=MONTO"                 el monto mensual nuevo, en la moneda del costo, desde --desde
 *   --pago-unico "Concepto=MONTO MONEDA AAAA-MM-DD"   una liquidación o comisión: gasto puntual de ese día
 *   --desde AAAA-MM-DD                       desde cuándo valen los salarios nuevos (default 2026-12-15)
 * Un valor que no es número o fecha (ej. «MONTO») se muestra como pendiente y frena el --apply.
 *
 * Simulacro (lee producción, no escribe):
 *   npx tsx scripts/planilla-desde-diciembre.ts --baja "Andrés Pinzón=2026-12-10" --baja "Liz Navarro=2026-12-10" \
 *     --baja "Alejandro Rodriguez=FECHA" --salario "Alejandra Ortega=1500" --salario "Breiner Salas=MONTO" \
 *     --salario "Alejandro Salas=MONTO" --salario "Heiver Gomez=MONTO" --salario "Juan Carlos Armijos=MONTO"
 * Aplicar (con el sí de Elías y los valores completos): el mismo comando con ALLOW_PROD_WRITE=1 y --apply.
 */
import "dotenv/config";
import "./lib/permitir-server-only";
import { imprimirDestino, resolverApply } from "./lib/guard";
import { prisma } from "@/lib/db/prisma";
import { updateCosto } from "@/lib/cobranza/mutations";

const APPLY = resolverApply({ tablas: ["CostoRecurrente", "CostoMovimiento", "GastoPuntual"] });
const QUIEN = "planilla-desde-diciembre (script)";

function valores(flag: string): string[] {
  const out: string[] = [];
  process.argv.forEach((a, i) => {
    if (a === flag && process.argv[i + 1]) out.push(process.argv[i + 1]!);
  });
  return out;
}
const unico = (flag: string) => valores(flag)[0] ?? null;
const esFecha = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s);
const sinTildes = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
const partir = (s: string) => {
  const i = s.lastIndexOf("=");
  return i < 0 ? [s.trim(), ""] : [s.slice(0, i).trim(), s.slice(i + 1).trim()];
};

async function main() {
  imprimirDestino();
  const desde = unico("--desde") ?? "2026-12-15";
  if (!esFecha(desde)) throw new Error("--desde va como AAAA-MM-DD");

  const costos = await prisma.costoRecurrente.findMany({
    where: { categoria: "SALARIO" },
    select: {
      id: true,
      nombre: true,
      monto: true,
      moneda: true,
      activo: true,
      finalizadoEl: true,
      montoBase: true,
      factorCargas: true,
      teamMember: { select: { name: true } },
    },
  });
  const cerrados = new Set(
    (await prisma.cierreMes.findMany({ where: { estado: "CERRADO" }, select: { periodo: true } })).map((c) => c.periodo),
  );
  const buscar = (nombre: string) => {
    const q = sinTildes(nombre);
    const vivos = costos.filter((c) => !c.finalizadoEl);
    const exactos = vivos.filter((c) => sinTildes(c.teamMember?.name ?? "") === q || sinTildes(c.nombre) === q);
    const r = exactos.length ? exactos : vivos.filter((c) => sinTildes(c.nombre).includes(q) || sinTildes(c.teamMember?.name ?? "").includes(q));
    return r;
  };

  const pendientes: string[] = [];
  const errores: string[] = [];
  /* Se puede volver a correr: lo que ya quedó hecho en una corrida anterior (cortada a la mitad, o repetida) se salta, no
     se duplica. Cada paso escribe solo; si el tercero falla, los dos primeros ya están y la segunda corrida los salta. */
  const yaHechos: string[] = [];
  const enMesCerrado = (f: string) => cerrados.has(f.slice(0, 7));
  type Paso = { titulo: string; hacer: () => Promise<void> };
  const pasos: Paso[] = [];

  for (const arg of valores("--baja")) {
    const [nombre, fecha] = partir(arg) as [string, string];
    const c = buscar(nombre);
    const hecha =
      c.length === 0 && esFecha(fecha)
        ? costos.filter((x) => x.finalizadoEl && x.finalizadoEl.toISOString().slice(0, 10) === fecha && (sinTildes(x.nombre).includes(sinTildes(nombre)) || sinTildes(x.teamMember?.name ?? "").includes(sinTildes(nombre))))
        : [];
    if (hecha.length === 1) {
      yaHechos.push(`Baja de ${hecha[0]!.nombre} el ${fecha}.`);
      continue;
    }
    if (c.length !== 1) {
      errores.push(`--baja «${nombre}»: ${c.length === 0 ? "no hay un salario vigente con ese nombre" : `ambiguo (${c.map((x) => x.nombre).join(" · ")})`}`);
      continue;
    }
    const costo = c[0]!;
    if (!esFecha(fecha)) {
      pendientes.push(`Baja de ${costo.nombre}: falta el último día (${fecha || "vacío"}).`);
      continue;
    }
    if (enMesCerrado(fecha)) {
      errores.push(`Baja de ${costo.nombre} el ${fecha}: ese mes está CERRADO. Una baja en un mes cerrado cambiaría sus números.`);
      continue;
    }
    pasos.push({
      titulo: `BAJA      ${costo.nombre} · ${costo.moneda} ${costo.monto.toString()}/mes · deja de contar después del ${fecha}`,
      hacer: async () => {
        await updateCosto(costo.id, { finalizadoEl: fecha, motivoMovimiento: "Sale de la planilla fija (revisión de Finanzas del 2026-12-11). Liquidación y comisión van como pago único." }, QUIEN);
      },
    });
  }

  for (const arg of valores("--salario")) {
    const [nombre, montoTxt] = partir(arg) as [string, string];
    const c = buscar(nombre);
    if (c.length !== 1) {
      errores.push(`--salario «${nombre}»: ${c.length === 0 ? "no hay un salario vigente con ese nombre" : `ambiguo (${c.map((x) => x.nombre).join(" · ")})`}`);
      continue;
    }
    const costo = c[0]!;
    const monto = Number(montoTxt.replace(/[.,](?=\d{3}\b)/g, ""));
    if (!montoTxt || !Number.isFinite(monto) || monto <= 0) {
      pendientes.push(`Salario de ${costo.nombre}: falta el monto (hoy ${costo.moneda} ${costo.monto.toString()}/mes).`);
      continue;
    }
    if (enMesCerrado(desde)) {
      errores.push(`Salario de ${costo.nombre} desde el ${desde}: ese mes está CERRADO.`);
      continue;
    }
    if (Number(costo.monto) === monto) {
      yaHechos.push(`Salario de ${costo.nombre}: ya es ${costo.moneda} ${monto}/mes.`);
      continue;
    }
    if (costo.montoBase != null) {
      pendientes.push(`Salario de ${costo.nombre}: se arma con base × factor de cargas; confirmar si ${monto} es la base o el total.`);
      continue;
    }
    pasos.push({
      titulo: `SALARIO   ${costo.nombre} · ${costo.moneda} ${costo.monto.toString()} → ${monto}/mes desde el ${desde}`,
      hacer: async () => {
        await updateCosto(costo.id, { monto, fechaEfectiva: desde, motivoMovimiento: "Planilla nueva (revisión de Finanzas del 2026-12-11)." }, QUIEN);
      },
    });
  }

  for (const arg of valores("--pago-unico")) {
    const [concepto, resto] = partir(arg) as [string, string];
    const [montoTxt = "", moneda = "", fecha = ""] = resto.split(/\s+/);
    const monto = Number(montoTxt);
    if (!Number.isFinite(monto) || monto <= 0 || (moneda !== "USD" && moneda !== "CRC") || !esFecha(fecha)) {
      pendientes.push(`Pago único «${concepto}»: falta el monto, la moneda (USD o CRC) o el día (${resto || "vacío"}).`);
      continue;
    }
    if (enMesCerrado(fecha)) {
      errores.push(`Pago único «${concepto}» el ${fecha}: ese mes está CERRADO.`);
      continue;
    }
    const yaEsta = await prisma.gastoPuntual.findFirst({
      where: { nombre: concepto, fecha: new Date(`${fecha}T00:00:00.000Z`), monto, moneda, tags: { has: "pago-unico" } },
      select: { id: true },
    });
    if (yaEsta) {
      yaHechos.push(`Pago único «${concepto}» el ${fecha}.`);
      continue;
    }
    pasos.push({
      titulo: `PAGO ÚNICO ${concepto} · ${moneda} ${monto} el ${fecha} (gasto puntual, no se proyecta)`,
      hacer: async () => {
        await prisma.gastoPuntual.create({
          data: {
            nombre: concepto,
            monto,
            moneda,
            fecha: new Date(`${fecha}T00:00:00.000Z`),
            tags: ["planilla", "pago-unico"],
            notas: "Liquidación o comisión de salida (revisión de Finanzas del 2026-12-11).",
            registradoPor: QUIEN,
          },
        });
      },
    });
  }

  console.log(`\nMeses cerrados (no se tocan): ${[...cerrados].sort().join(", ") || "ninguno"}`);
  if (yaHechos.length) {
    console.log(`\nYa hecho en una corrida anterior, se salta (${yaHechos.length}):`);
    for (const y of yaHechos) console.log(`   · ${y}`);
  }
  console.log(`\nLo que se haría (${pasos.length}):`);
  for (const p of pasos) console.log(`   ${p.titulo}`);
  if (pendientes.length) {
    console.log(`\nPendiente de un dato (${pendientes.length}):`);
    for (const p of pendientes) console.log(`   · ${p}`);
  }
  if (errores.length) {
    console.log(`\n⛔ No se puede (${errores.length}):`);
    for (const e of errores) console.log(`   · ${e}`);
  }
  if (!APPLY) {
    console.log("\nSimulacro: no se escribió nada.");
    return;
  }
  if (pendientes.length || errores.length) {
    console.error("\n⛔ No se aplica con datos pendientes o errores: completa los valores y vuelve a correrlo.");
    process.exit(1);
  }
  for (const p of pasos) {
    await p.hacer();
    console.log(`✓ ${p.titulo}`);
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
