/**
 * scripts/conciliacion-facturas-2026.ts — las facturas de 2026 de Odoo y Mercury que no tienen su cobro en Nexus
 * (2026-12-11, pedido de Elías para revisar con Alex Arrieta).
 *
 * Imprime, en markdown:
 *  1. Cada factura de 2026 sin cobro, en su grupo (la regla: lib/cobranza/libro/facturas-sin-cobro.ts):
 *     A (una cuota es la suya y solo le falta el número) · A con duda · B (tiene servicio, falta el cobro) ·
 *     C (sin servicio ni cuenta) · D (no es venta: aliados, entre empresas, en cero).
 *  2. Las pagadas en Odoo o Mercury cuyo cobro no está COBRADO, y por qué «Lo pagado» no las cobró solo.
 *  3. Cuánto cambiaría lo facturado por mes en el punto de equilibrio.
 *  4. Las cifras para buscar la causa (por mes y por grupo).
 *
 * ⛔ POR DEFECTO ES UN SIMULACRO: la base se abre en solo lectura y Odoo se lee (siempre es solo lectura).
 * Con `--apply --firma <correo de una persona del equipo>` y `ALLOW_PROD_WRITE=1` escribe SOLO el grupo A: el número de
 * la factura en su cuota y, si la cuota no estaba facturada, la fecha de la factura. Nunca un estado ni un monto. Cada
 * cuota en su transacción, bloqueada y releída (si alguien la tocó, se salta), con su línea en la bitácora. Respalda
 * Cobro, BitacoraCobro y AlertaCobro antes. ⛔ Nada de esto escribe en Odoo ni en Mercury.
 *
 * Uso (PowerShell, en la carpeta del proyecto):
 *   npx tsx scripts/conciliacion-facturas-2026.ts > conciliacion.md
 *   $env:ALLOW_PROD_WRITE="1"; npx tsx scripts/conciliacion-facturas-2026.ts --apply --firma alguien@smarteamcr.com
 */
import "dotenv/config";
import "./lib/permitir-server-only";

const QUIERE_ESCRIBIR = process.argv.includes("--apply");
if (!QUIERE_ESCRIBIR) {
  process.env.PGOPTIONS = [process.env.PGOPTIONS, "-c default_transaction_read_only=on -c statement_timeout=120000"].filter(Boolean).join(" ");
}
const ANIO = "2026";

const fmt = (n: number) => n.toLocaleString("es-CR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const plata = (xs: ReadonlyArray<{ monto: number; moneda: string }>) => {
  const t = new Map<string, number>();
  for (const x of xs) t.set(x.moneda, Math.round(((t.get(x.moneda) ?? 0) + x.monto) * 100) / 100);
  return [...t].map(([m, v]) => `${m} ${fmt(v)}`).join(" + ") || "—";
};
const celda = (s: string) => s.replace(/\|/g, "/").replace(/\n/g, " ");
const MES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const mesDe = (fecha: string) => MES[Number(fecha.slice(5, 7)) - 1];

async function main() {
  const { prisma } = await import("@/lib/db/prisma");
  const { describirDestino, resolverApply } = await import("./lib/guard");
  const { crDateParts } = await import("@/lib/jobs/time");
  const { aplicarLoQueDicenOdooYMercury } = await import("@/lib/cobranza/libro/aplicar");
  const { cargarFacturasSinCobro } = await import("@/lib/cobranza/libro/facturas-sin-cobro-server");
  const { PAGADA_EN_ODOO } = await import("@/lib/cobranza/libro/hechos");
  const { loSeguro } = await import("@/lib/cobranza/libro/facturas-sin-cobro");
  const { normalizarNumeroFactura } = await import("@/lib/cobranza/numero-factura");
  const { numeroDeMercury } = await import("@/lib/cobranza/mercury/espejo");
  const { estadoDePagoEnPalabras } = await import("@/lib/cobranza/odoo/diferencias");
  const { cargarTasasDelAnio } = await import("@/lib/finanzas/tipo-cambio-server");
  const { convertir } = await import("@/lib/finanzas/equilibrio");
  const { loadReporteAnual } = await import("@/lib/cobranza/queries");
  const { crearTransporteXmlRpc, configDesdeEntorno } = await import("@/lib/cobranza/odoo/transporte-xmlrpc");
  const { TEXTO_DE_LA_REVERSION } = await import("@/lib/cobranza/reversion-cobro");
  type Clasificada = import("@/lib/cobranza/libro/facturas-sin-cobro").Clasificada;

  const iFirma = process.argv.indexOf("--firma");
  const firma = iFirma > 0 ? process.argv[iFirma + 1] : null;
  if (QUIERE_ESCRIBIR && !firma) throw new Error("Con --apply hace falta --firma <correo de una persona del equipo>.");
  const APPLY = resolverApply({ tablas: ["Cobro", "BitacoraCobro", "AlertaCobro"] });
  if (APPLY !== QUIERE_ESCRIBIR) throw new Error("--apply y el guard no dicen lo mismo: no se escribe nada.");
  console.error(`Base: ${describirDestino(process.env.DATABASE_URL)} · ${APPLY ? `ESCRIBE el grupo A, firmado por ${firma}` : "SIMULACRO (no escribe)"}`);
  if (APPLY && !(await prisma.teamMember.findUnique({ where: { email: firma! }, select: { id: true } }))) {
    throw new Error(`«${firma}» no es del equipo: lo que se escribe lleva la firma de una persona.`);
  }

  const hoy = crDateParts(new Date()).dateKey;
  const { entrada, odooDelPeriodo: odooDelAnio, mercuryDelPeriodo: mercuryDelAnio, facturas, clasificadas, cuentas } = await cargarFacturasSinCobro({
    hoy,
    desde: `${ANIO}-01-01`,
    hasta: `${ANIO}-12-31`,
  });

  const out: string[] = [];
  const p = (s = "") => out.push(s);
  p(`# Conciliación de las facturas de ${ANIO} sin cobro en Nexus — simulacro del ${hoy}`);
  p();
  p(`Odoo: ${odooDelAnio.length} facturas vivas del año, ${facturas.filter((f) => f.fuente === "ODOO").length} sin cobro. ` +
    `Mercury: ${mercuryDelAnio.length}, ${facturas.filter((f) => f.fuente === "MERCURY").length} sin cobro.`);

  /* ── 1 · Por grupo ── */
  const TITULO: Record<string, string> = {
    A: "A · Una cuota de Nexus es la suya: solo le falta el número",
    A_DUDA: "A con duda · Hay una cuota que podría ser la suya, pero lo decide una persona",
    B: "B · El cliente tiene servicio en Nexus, pero falta el cobro",
    C: "C · No hay servicio en Nexus (falta la cuenta o el servicio)",
    D: "D · No es venta: aliados, entre empresas o en cero",
  };
  const fila = (k: Clasificada) => {
    const f = k.factura;
    const cuotas = k.cuotas.length
      ? k.cuotas.map((c) => `${c.periodo} ${c.moneda} ${fmt(c.monto)} (${c.estado.toLowerCase()}${c.numeroFactura ? `, anota ${c.numeroFactura}` : ""})`).join(" + ")
      : "—";
    return `| ${f.numero} | ${f.fecha} | ${celda(k.cuentaNombre ?? f.cliente)} | ${f.moneda} ${fmt(f.neto)} | ${f.estado} | ${celda(cuotas)} | ${celda(k.porque)} |`;
  };
  for (const g of ["A", "A_DUDA", "B", "C", "D"]) {
    const xs = clasificadas.filter((k) => k.grupo === g);
    p();
    p(`## ${TITULO[g]} — ${xs.length} facturas · ${plata(xs.map((k) => ({ monto: k.factura.neto, moneda: k.factura.moneda })))}`);
    p();
    if (!xs.length) {
      p("Ninguna.");
      continue;
    }
    p("| Factura | Fecha | Cliente | Monto sin IVA | Allá | La cuota de Nexus | Por qué |");
    p("|---|---|---|---|---|---|---|");
    for (const k of xs) p(fila(k));
  }

  /* ── 2 · Pagadas allá con su cobro sin cobrar ── */
  const odoo = process.env.ODOO_PASSWORD ? crearTransporteXmlRpc({ ...configDesdeEntorno(), timeoutMs: 30_000 }) : null;
  const loPagado = await aplicarLoQueDicenOdooYMercury({ aplicar: false, cobrar: true, firma: "", hoy, odoo });
  const accionDe = new Map(loPagado.acciones.map((a) => [a.cobroId, a]));
  const sinFecha = new Set(loPagado.pagadasSinFecha.map((x) => x.cobroId));
  const cobroPorId = new Map(entrada.cobros.map((c) => [c.id, c]));
  const pagadas = [
    ...odooDelAnio
      .filter((f) => PAGADA_EN_ODOO.includes(f.paymentState) && f.montoResidual <= 0.005)
      .map((f) => ({ fuente: "ODOO" as const, f, numero: normalizarNumeroFactura(f.numero)!, neto: f.montoNeto, total: f.montoTotal, moneda: f.moneda, cuentaId: f.cuentaId, estado: estadoDePagoEnPalabras(f) })),
    ...mercuryDelAnio
      .filter((f) => f.estado === "Paid")
      .map((f) => ({ fuente: "MERCURY" as const, f, numero: numeroDeMercury(f.numero)!, neto: f.monto, total: f.monto, moneda: f.moneda, cuentaId: entrada.cuentaDeClienteMercury.get(f.mercuryCustomerId) ?? null, estado: "pagada" })),
  ];
  const conCobroSinCobrar = pagadas
    .map((x) => {
      const cuotas = entrada.cobros.filter((c) =>
        x.fuente === "ODOO" ? normalizarNumeroFactura(c.numeroFactura) === x.numero : numeroDeMercury(c.numeroFactura) === x.numero,
      );
      return { ...x, cuotas, sinCobrar: cuotas.filter((c) => c.estado !== "COBRADO") };
    })
    .filter((x) => x.sinCobrar.length > 0);
  const revertidas = new Set(
    (
      await prisma.bitacoraCobro.findMany({
        where: { cobroId: { in: conCobroSinCobrar.flatMap((x) => x.sinCobrar.map((c) => c.id)) }, contenido: { contains: TEXTO_DE_LA_REVERSION } },
        select: { cobroId: true },
      })
    ).map((b) => b.cobroId),
  );
  const porQueNoSeCobro = (x: (typeof conCobroSinCobrar)[number], cobroId: string): string => {
    const c = cobroPorId.get(cobroId)!;
    if (revertidas.has(cobroId)) return "Una persona la sacó de Cobrado alguna vez: el sistema no la vuelve a cobrar solo. Se cobra a mano en «Lo pagado».";
    if (sinFecha.has(cobroId)) {
      return x.fuente === "ODOO"
        ? "«Lo pagado» la pegó, pero no sabe el día del pago (Odoo no dijo con qué pago la concilió): sin la fecha no se cobra."
        : "«Lo pagado» la pegó, pero no sabe el día del pago: no hay un depósito en Mercury que calce (tarjeta o pago por fuera) y la copia no sabe en qué mes pasó a pagada. Se cobra a mano en «Lo pagado» con la fecha.";
    }
    const a = accionDe.get(cobroId);
    if (a?.cobrar) {
      return a.cobrar.porQueNoSolo
        ? `Está en «Lo pagado» esperando a una persona: ${a.cobrar.porQueNoSolo}`
        : `«Lo pagado» la cobra sola en la próxima vuelta (pagada el ${a.cobrar.fechaCobro}).`;
    }
    if (x.cuentaId && x.cuentaId !== c.cuentaId) return `La factura está emparejada a otra cuenta (${cuentas.get(x.cuentaId)?.nombre ?? "?"}), no a la de la cuota.`;
    if (!x.cuentaId) return "La factura no está emparejada a ninguna cuenta: «Lo pagado» no la ve como de este cliente.";
    if (x.moneda !== c.moneda) return `La factura es en ${x.moneda} y la cuota en ${c.moneda}.`;
    const suma = x.cuotas.reduce((n, q) => n + q.monto, 0);
    if (Math.abs(suma - x.neto) > 0.005) {
      const conIva = Math.abs(suma - x.total) <= 0.005 && x.total > x.neto;
      return conIva
        ? `La cuota se cargó con el IVA (${c.moneda} ${fmt(suma)} contra ${fmt(x.neto)} sin IVA): nunca se cobra sola. Corregir con «Usar el monto de la factura» en «Lo que no cuadra» y confirmar en «Lo pagado».`
        : `Monto distinto: ${x.cuotas.length > 1 ? `las ${x.cuotas.length} cuotas con ese número suman` : "la cuota es de"} ${c.moneda} ${fmt(suma)} y la factura ${fmt(x.neto)} sin IVA. «Lo pagado» solo cobra si calza exacto.`;
    }
    return "Calza y está pagada, pero «Lo pagado» no la trajo: revisarla a mano.";
  };
  p();
  p(`## Pagadas en Odoo o Mercury con su cobro todavía sin cobrar — ${conCobroSinCobrar.length} facturas`);
  p();
  if (loPagado.avisoOdoo) p(`⚠ ${loPagado.avisoOdoo}`);
  if (!odoo) p("⚠ Sin la clave de Odoo en este equipo: las de Odoo no traen el día del pago.");
  p("| Factura | Fecha | Cliente | Monto sin IVA | Allá | La cuota de Nexus | Por qué no se cobró sola |");
  p("|---|---|---|---|---|---|---|");
  for (const x of conCobroSinCobrar) {
    for (const c of x.sinCobrar) {
      p(`| ${x.f.numero} | ${x.f.invoiceDate} | ${celda(c.cuentaNombre)} | ${x.moneda} ${fmt(x.neto)} | ${x.estado} | ${c.periodo} ${c.moneda} ${fmt(c.monto)} (${c.estado.toLowerCase()}) | ${celda(porQueNoSeCobro(x, c.id))} |`);
    }
  }

  /* ── 3 · Lo facturado por mes ── */
  const tasas = await cargarTasasDelAnio(Number(ANIO), hoy);
  const tasaDe = (periodo: string) => tasas.tasas.find((t) => t.periodo === periodo) ?? null;
  const enUsd = (monto: number, moneda: string, periodo: string) => {
    const r = convertir(monto, moneda === "CRC" ? "CRC" : "USD", "USD", tasaDe(periodo));
    return r ? r.monto : null;
  };
  // Con las cuotas siempre: lo que se suma abajo es lo que cambiaría al crear o completar cuotas (2026-12-13, la fuente).
  const reporte = await loadReporteAnual(Number(ANIO), hoy, { monedaPresentacion: "USD", fuente: "CUOTAS" });
  const seguro = loSeguro(clasificadas);
  const delta = { a: new Map<string, number>(), b: new Map<string, number>(), c: new Map<string, number>() };
  const sinTasa: string[] = [];
  const sumar = (m: Map<string, number>, periodo: string, monto: number, moneda: string, que: string) => {
    const v = enUsd(monto, moneda, periodo);
    if (v === null) sinTasa.push(que);
    else m.set(periodo, (m.get(periodo) ?? 0) + v);
  };
  /* A: solo cambia lo facturado la cuota que no estaba facturada ni cobrada (una cobrada ya cuenta en el mes del pago). */
  for (const s of seguro) {
    const c = cobroPorId.get(s.cobroId)!;
    if (s.fechaEmision && c.estado !== "COBRADO") sumar(delta.a, s.fechaEmision.slice(0, 7), c.monto, c.moneda, s.numeroFactura);
  }
  for (const k of clasificadas) {
    const m = k.grupo === "B" && !k.deMas ? delta.b : k.grupo === "C" ? delta.c : null;
    if (m) sumar(m, k.factura.fecha.slice(0, 7), k.factura.neto, k.factura.moneda, k.factura.numero);
  }
  p();
  p("## Lo facturado por mes en el punto de equilibrio (US$, al tipo de cambio del mes)");
  p();
  p("Las facturas de B y C se cuentan en el mes de la factura; si ya están pagadas, el punto de equilibrio las pondría en el mes del pago. B no cuenta las «¿de más?».");
  p();
  p("| Mes | Facturado hoy | + A (lo seguro) | + B (si se crean los cobros) | + C (si se crean cuenta y servicio) | Con A y B |");
  p("|---|---|---|---|---|---|");
  const r0 = (n: number) => Math.round(n).toLocaleString("es-CR");
  for (const m of reporte.meses) {
    const a = delta.a.get(m.periodo) ?? 0;
    const b = delta.b.get(m.periodo) ?? 0;
    const c = delta.c.get(m.periodo) ?? 0;
    p(`| ${mesDe(m.periodo + "-01")} | ${r0(m.facturado)} | ${a ? "+" + r0(a) : "—"} | ${b ? "+" + r0(b) : "—"} | ${c ? "+" + r0(c) : "—"} | ${r0(m.facturado + a + b)} |`);
  }
  if (sinTasa.length) p(`\n⚠ Sin tipo de cambio para: ${sinTasa.join(", ")} (no sumadas).`);

  /* ── 4 · Para buscar la causa ── */
  p();
  p("## Por mes y por grupo (cuántas facturas)");
  p();
  p("| Mes | A | A con duda | B | C | D |");
  p("|---|---|---|---|---|---|");
  for (let i = 1; i <= 12; i++) {
    const per = `${ANIO}-${String(i).padStart(2, "0")}`;
    const xs = clasificadas.filter((k) => k.factura.fecha.startsWith(per));
    if (!xs.length) continue;
    const n = (g: string) => xs.filter((k) => k.grupo === g).length || "—";
    p(`| ${MES[i - 1]} | ${n("A")} | ${n("A_DUDA")} | ${n("B")} | ${n("C")} | ${n("D")} |`);
  }
  const enLoPagado = clasificadas.filter((k) => k.grupo === "A" && k.cuotas.some((c) => accionDe.has(c.id)));
  p();
  p(`De las ${clasificadas.filter((k) => k.grupo === "A").length} del grupo A, ${enLoPagado.length} ya están en «Lo pagado» esperando a que una persona las confirme.`);

  console.log(out.join("\n"));

  /* ── La escritura: solo el grupo A ── */
  if (!APPLY) {
    console.error(`\nSimulacro: no se escribió nada. Con --apply se anotarían ${seguro.length} números (grupo A).`);
    await prisma.$disconnect();
    return;
  }
  const { cambiarEstadoCobroTx } = await import("@/lib/cobranza/mutations");
  let escritas = 0;
  const saltadas: string[] = [];
  for (const s of seguro) {
    try {
      const salto = await prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM "Cobro" WHERE id = ${s.cobroId} FOR UPDATE`;
        const c = await tx.cobro.findUnique({ where: { id: s.cobroId }, select: { numeroFactura: true, fechaEmision: true, cuentaId: true } });
        if (!c) return "ya no existe";
        if (c.numeroFactura) return "alguien le anotó un número entretanto";
        if (s.fechaEmision && c.fechaEmision) return "alguien la marcó facturada entretanto";
        await cambiarEstadoCobroTx(tx, s.cobroId, { numeroFactura: s.numeroFactura, ...(s.fechaEmision ? { fechaEmision: s.fechaEmision } : {}) }, firma!);
        await tx.bitacoraCobro.create({
          data: {
            cuentaId: c.cuentaId,
            cobroId: s.cobroId,
            tipo: "NOTA",
            contenido: `Conciliación de las facturas de ${ANIO}: se anotó la factura ${s.numeroFactura}${s.fechaEmision ? ` y quedó facturada el ${s.fechaEmision}` : ""}. Lo aplicó ${firma}.`,
            usuarioEmail: firma!,
          },
        });
        return null;
      });
      if (salto) saltadas.push(`${s.numeroFactura}: ${salto}`);
      else escritas++;
    } catch (e) {
      saltadas.push(`${s.numeroFactura}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  console.error(`\n✓ Anotadas: ${escritas}. Saltadas: ${saltadas.length}.`);
  for (const x of saltadas) console.error(`   ${x}`);
  await prisma.$disconnect();
}

main().catch((e) => {
  console.error(e instanceof Error ? `\n✗ ${e.message}` : e);
  process.exitCode = 1;
});
