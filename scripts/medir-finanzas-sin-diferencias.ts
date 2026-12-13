/**
 * scripts/medir-finanzas-sin-diferencias.ts — SOLO LECTURA. Los tres números de «Cómo sabemos que funcionó» del plan
 * «Finanzas sin diferencias» (docs/plan-finanzas-sin-diferencias.md › 13), por mes, para volver a medirlos cuando haga
 * falta. La fase 2 tiene que bajar los dos primeros y la fase 3, el tercero.
 *
 *   1 · Facturas de clientes sin cuota, por mes de factura: las de Odoo y Mercury del año que ninguna cuota anota (sin
 *       notas de crédito, revertidas, comisiones de aliados ni lo que no es venta, y sin las que dan cero). Con US$ de
 *       servicio, cuántas llevan más de 7 días así (la meta es cero) y cuántas son de un cliente sin cuenta en Nexus.
 *   2 · Ventas ganadas con más de 7 días sin plan, por mes de cierre. Nexus no amarra una venta a su plan, así que se
 *       aproxima: un plan (servicio de cobranza) de la misma empresa creado desde 30 días antes del cierre, y cada plan
 *       sirve a una sola venta (las ventas en orden de cierre). Las marcadas «no genera cobro» van aparte.
 *   3 · Cambios en meses cerrados: lo que entró o cambió después del cierre con fecha de ese mes (números de factura
 *       anotados, cuotas facturadas, comisiones de aliados, cobros confirmados y planilla).
 *
 *   npx tsx scripts/medir-finanzas-sin-diferencias.ts [--anio 2026]
 *
 * ⛔ No escribe nada. Para medir producción, con la base en solo lectura:
 *   PGOPTIONS="-c default_transaction_read_only=on" DB_POOL_MAX=1 npx tsx scripts/medir-finanzas-sin-diferencias.ts
 */
import "dotenv/config";
import "./lib/permitir-server-only";
import { prisma } from "@/lib/db/prisma";
import { crDateParts } from "@/lib/jobs/time";
import { normalizarNumero } from "@/lib/finanzas/clase-de-factura";
import { cargarDocumentosDelAnio } from "@/lib/finanzas/documentos-server";
import { VENTA_QUE_CUENTA } from "@/lib/ventas/regla-de-lo-vendido";

const DIA = 86_400_000;
const MESES = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];
const usd = (n: number) => Math.round(n).toLocaleString("es-CR");

function argAnio(hoyISO: string): number {
  const i = process.argv.indexOf("--anio");
  const n = i > 0 ? Number(process.argv[i + 1]) : Number(hoyISO.slice(0, 4));
  if (!Number.isInteger(n) || n < 2020 || n > 2100) throw new Error(`--anio inválido: ${process.argv[i + 1]}`);
  return n;
}

function tabla(encabezado: string[], filas: (string | number)[][]): string {
  const linea = (c: (string | number)[]) => `| ${c.join(" | ")} |`;
  return [linea(encabezado), linea(encabezado.map(() => "---")), ...filas.map(linea)].join("\n");
}

/** 1 · Facturas de clientes sin cuota. */
async function facturasSinCuota(anio: number, hoyISO: string) {
  const [docs, anotadas, revertidas] = await Promise.all([
    cargarDocumentosDelAnio(anio, hoyISO),
    prisma.cobro.findMany({ where: { numeroFactura: { not: null } }, select: { numeroFactura: true } }),
    // Revertida con su nota (FAC/2026/0232, en dólares por error): en lo facturado da cero, y no le falta ninguna cuota.
    prisma.facturaOdoo.findMany({ where: { paymentState: "reversed" }, select: { numero: true } }),
  ]);
  const conCuota = new Set(anotadas.map((c) => normalizarNumero(c.numeroFactura)).filter(Boolean));
  const anuladas = new Set(revertidas.map((f) => normalizarNumero(f.numero)));
  const porMes = MESES.map(() => ({ facturas: 0, servicio: 0, masDe7: 0, sinCuenta: 0 }));
  const limite = new Date(Date.parse(`${hoyISO}T00:00:00Z`) - 7 * DIA).toISOString().slice(0, 10);
  for (const d of docs.documentos) {
    if (d.esNota || !d.facturado || d.clase === "COMISION" || d.clase === "NO_ES_VENTA") continue;
    if (d.facturado.servicio + d.facturado.licencias === 0) continue;
    if (conCuota.has(normalizarNumero(d.numero)) || anuladas.has(normalizarNumero(d.numero))) continue;
    const m = porMes[Number(d.fechaISO.slice(5, 7)) - 1]!;
    m.facturas++;
    m.servicio += d.facturado.servicio;
    if (d.fechaISO <= limite) m.masDe7++;
    if (!d.cuentaId) m.sinCuenta++;
  }
  const total = porMes.reduce(
    (t, m) => ({ facturas: t.facturas + m.facturas, servicio: t.servicio + m.servicio, masDe7: t.masDe7 + m.masDe7, sinCuenta: t.sinCuenta + m.sinCuenta }),
    { facturas: 0, servicio: 0, masDe7: 0, sinCuenta: 0 },
  );
  console.log(`\n## 1 · Facturas de clientes sin cuota, por mes de factura (${anio})\n`);
  console.log(
    tabla(
      ["", ...MESES, "Total"],
      [
        ["Facturas", ...porMes.map((m) => m.facturas), total.facturas],
        ["US$ (servicio)", ...porMes.map((m) => usd(m.servicio)), usd(total.servicio)],
        ["Con más de 7 días", ...porMes.map((m) => m.masDe7), total.masDe7],
        ["De un cliente sin cuenta en Nexus", ...porMes.map((m) => m.sinCuenta), total.sinCuenta],
      ],
    ),
  );
  if (docs.sinTasa) console.log(`\n⚠ ${docs.sinTasa} documento(s) sin tasa: no entran en los US$.`);
}

/** 2 · Ventas ganadas con más de 7 días sin plan. */
async function ventasSinPlan(anio: number, hoyISO: string) {
  const ventas = await prisma.ventaGanada.findMany({
    where: { ...VENTA_QUE_CUENTA, fechaCierre: { gte: new Date(`${anio}-01-01T00:00:00Z`), lt: new Date(`${anio + 1}-01-01T00:00:00Z`) } },
    select: { fechaCierre: true, clientId: true, noGeneraCobroEn: true },
    orderBy: [{ fechaCierre: "asc" }, { id: "asc" }],
  });
  const clientes = [...new Set(ventas.map((v) => v.clientId).filter((c): c is string => !!c))];
  const planes = await prisma.servicioContratado.findMany({
    where: { cuenta: { clientId: { in: clientes } } },
    select: { createdAt: true, cuenta: { select: { clientId: true } } },
  });
  const planesDe = new Map<string, number[]>();
  for (const p of planes) planesDe.set(p.cuenta.clientId, [...(planesDe.get(p.cuenta.clientId) ?? []), p.createdAt.getTime()]);
  for (const lista of planesDe.values()) lista.sort((a, b) => a - b);
  const hoy = Date.parse(`${hoyISO}T00:00:00Z`);
  const porMes = MESES.map(() => ({ ventas: 0, tarde: 0, sinPlan: 0, noGeneraCobro: 0 }));
  for (const v of ventas) {
    const m = porMes[v.fechaCierre.getUTCMonth()]!;
    if (v.noGeneraCobroEn) {
      m.noGeneraCobro++;
      continue;
    }
    m.ventas++;
    const cierre = v.fechaCierre.getTime();
    // El primer plan libre de la empresa desde 30 días antes del cierre; queda usado.
    const libres = v.clientId ? (planesDe.get(v.clientId) ?? []) : [];
    const i = libres.findIndex((t) => t >= cierre - 30 * DIA);
    const primero = i >= 0 ? libres.splice(i, 1)[0] : undefined;
    if (primero === undefined) {
      m.sinPlan++;
      if (hoy - cierre > 7 * DIA) m.tarde++;
    } else if (primero - cierre > 7 * DIA) {
      m.tarde++;
    }
  }
  const suma = (k: keyof (typeof porMes)[number]) => porMes.reduce((s, m) => s + m[k], 0);
  console.log(`\n## 2 · Ventas ganadas con más de 7 días sin plan, por mes de cierre (${anio})\n`);
  console.log(
    tabla(
      ["", ...MESES, "Total"],
      [
        ["Ventas", ...porMes.map((m) => m.ventas), suma("ventas")],
        ["Con más de 7 días sin plan", ...porMes.map((m) => m.tarde), suma("tarde")],
        ["Todavía sin plan", ...porMes.map((m) => m.sinPlan), suma("sinPlan")],
        ["Aparte: «no genera cobro»", ...porMes.map((m) => m.noGeneraCobro), suma("noGeneraCobro")],
      ],
    ),
  );
}

/** 3 · Cambios en meses cerrados. */
async function cambiosEnMesesCerrados(anio: number) {
  const cierres = await prisma.cierreMes.findMany({
    where: { estado: "CERRADO", periodo: { startsWith: `${anio}-` }, cerradoEn: { not: null } },
    select: { periodo: true, cerradoEn: true },
    orderBy: { periodo: "asc" },
  });
  const filas: (string | number)[][] = [];
  for (const c of cierres) {
    const cerradoEn = c.cerradoEn!;
    const desde = new Date(`${c.periodo}-01T00:00:00Z`);
    const hasta = new Date(Date.UTC(desde.getUTCFullYear(), desde.getUTCMonth() + 1, 1));
    const enElMes = { gte: desde, lt: hasta };
    const despues = { gt: cerradoEn };
    const [numeros, facturadas, comisiones, cobros, planilla] = await Promise.all([
      prisma.cobro.count({
        where: { numeroFacturaEn: despues, OR: [{ fechaEmision: enElMes }, { fechaEmision: null, periodo: c.periodo }] },
      }),
      prisma.cobro.count({ where: { facturadoEn: despues, fechaEmision: enElMes } }),
      prisma.comisionPartner.count({
        where: { fecha: enElMes, OR: [{ createdAt: despues }, { montoRealEn: despues }, { confirmadoEn: despues }] },
      }),
      prisma.cobro.findMany({ where: { confirmadoEn: despues, fechaCobro: enElMes }, select: { monto: true, moneda: true } }),
      prisma.pagoPlanilla.count({ where: { periodo: c.periodo, createdAt: despues } }),
    ]);
    const cobradoUsd = cobros.filter((x) => x.moneda === "USD").reduce((s, x) => s + Number(x.monto), 0);
    const cobradoCrc = cobros.filter((x) => x.moneda !== "USD").reduce((s, x) => s + Number(x.monto), 0);
    const cobrosTexto = cobros.length
      ? `${cobros.length} (${usd(cobradoUsd)}${cobradoCrc ? ` + ₡${usd(cobradoCrc)}` : ""})`
      : "0";
    filas.push([
      `${MESES[Number(c.periodo.slice(5, 7)) - 1]}`,
      crDateParts(cerradoEn).dateKey,
      numeros,
      facturadas,
      comisiones,
      cobrosTexto,
      planilla,
      numeros + facturadas + comisiones + cobros.length + planilla,
    ]);
  }
  console.log(`\n## 3 · Cambios en meses cerrados (${anio})\n`);
  console.log(
    tabla(
      ["Mes cerrado", "Cerrado el", "Números de factura anotados", "Cuotas facturadas", "Comisiones de aliados", "Cobros confirmados (US$)", "Planilla", "Total"],
      filas,
    ),
  );
}

async function main() {
  const hoyISO = crDateParts(new Date()).dateKey;
  const anio = argAnio(hoyISO);
  console.log(`Medido el ${hoyISO}, en solo lectura.`);
  await facturasSinCuota(anio, hoyISO);
  await ventasSinPlan(anio, hoyISO);
  await cambiosEnMesesCerrados(anio);
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
