/**
 * scripts/diagnostico-finanzas-2027.ts — LAS MEDIDAS DEL DIAGNÓSTICO DE FINANZAS PARA EL PLAN 2027 (2026-12-12).
 *
 * SOLO LECTURA: la base se abre en modo solo lectura y no se llama a Odoo, Mercury ni HubSpot (se miran sus copias en
 * Nexus y las corridas de sincronización). Imprime, para 2025 y 2026, lo que alimenta docs/diagnostico-finanzas-2027.md:
 *  1. qué trae cada conexión y desde cuándo;
 *  2. los seis números con el mismo código que usa la pantalla (loadReporteAnual, cargarVentasSinCobro);
 *  3. los cruces que explican los descuadres (vendido contra facturado, facturas sin cobro, clientes duplicados).
 * No imprime salarios por persona: la planilla va en totales por mes.
 *
 * Uso: npx tsx scripts/diagnostico-finanzas-2027.ts [--json backups/diagnostico.json]
 */
import "dotenv/config";
import "./lib/permitir-server-only";
import { writeFileSync } from "node:fs";

process.env.PGOPTIONS = [process.env.PGOPTIONS, "-c default_transaction_read_only=on -c statement_timeout=180000"].filter(Boolean).join(" ");

const r0 = (n: number) => Math.round(n);
const iso = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 10) : null);

async function main() {
  const { prisma } = await import("@/lib/db/prisma");
  const { loadReporteAnual } = await import("@/lib/cobranza/queries");
  const { cargarVentasSinCobro } = await import("@/lib/cobranza/seguimiento-server");
  const { crDateParts } = await import("@/lib/jobs/time");
  const hoy = crDateParts(new Date()).dateKey;
  const salida: Record<string, unknown> = { hoy };
  const log = (...a: unknown[]) => console.log(...a);

  /* ═══ 1 · Conexiones ═══════════════════════════════════════════════════════════════════════════════════════════ */
  log(`\n═══ 1 · CONEXIONES (hoy ${hoy})`);
  const odooPorMes = await prisma.$queryRaw<Array<{ mes: string; tipo: string; moneda: string; n: bigint; neto: number; compania: number | null }>>`
    SELECT to_char("invoiceDate",'YYYY-MM') mes, "moveType" tipo, moneda, count(*) n, sum("montoNeto")::float neto, "odooCompanyId" compania
    FROM "FacturaOdoo" WHERE "estadoEspejo"='VIGENTE' AND state='posted'
    GROUP BY 1,2,3,6 ORDER BY 1`;
  const odooRango = await prisma.$queryRaw<Array<{ min: Date; max: Date; n: bigint; sync: Date; espejo: string }>>`
    SELECT min("invoiceDate") min, max("invoiceDate") max, count(*) n, max("sincronizadoEn") sync, "estadoEspejo" espejo FROM "FacturaOdoo" GROUP BY 5`;
  const odooCorridas = await prisma.syncOdooCorrida.findMany({ orderBy: { iniciadaEn: "desc" }, take: 400, select: { iniciadaEn: true, ok: true, parcial: true, error: true, facturasVistas: true, rechazadas: true } });
  const mercuryPorMes = await prisma.$queryRaw<Array<{ mes: string; estado: string; moneda: string; n: bigint; monto: number }>>`
    SELECT to_char("invoiceDate",'YYYY-MM') mes, estado, moneda, count(*) n, sum(monto)::float monto
    FROM "FacturaMercury" WHERE "estadoEspejo"='VIGENTE' GROUP BY 1,2,3 ORDER BY 1`;
  const mercuryRango = await prisma.$queryRaw<Array<{ min: Date; max: Date; n: bigint; sync: Date }>>`
    SELECT min("invoiceDate") min, max("invoiceDate") max, count(*) n, max("sincronizadoEn") sync FROM "FacturaMercury"`;
  const mercuryCorridas = await prisma.syncMercuryCorrida.findMany({ orderBy: { iniciadaEn: "desc" }, take: 400, select: { iniciadaEn: true, ok: true, parcial: true, error: true } });
  const movRango = await prisma.$queryRaw<Array<{ cuenta: string; min: Date; max: Date; n: bigint; entradas: number; salidas: number }>>`
    SELECT "mercuryAccountId" cuenta, min("creadoEnMercury") min, max("creadoEnMercury") max, count(*) n,
      sum(CASE WHEN monto>0 THEN monto ELSE 0 END)::float entradas, sum(CASE WHEN monto<0 THEN monto ELSE 0 END)::float salidas
    FROM "MovimientoMercury" WHERE "estadoEspejo"='VIGENTE' GROUP BY 1`;
  const movPorMes = await prisma.$queryRaw<Array<{ mes: string; n: bigint }>>`
    SELECT to_char("creadoEnMercury",'YYYY-MM') mes, count(*) n FROM "MovimientoMercury" GROUP BY 1 ORDER BY 1`;
  const ventasPorAnio = await prisma.$queryRaw<Array<{ anio: string; estado: string; excluida: boolean; n: bigint; conv: number | null; sinMonto: bigint; sinCliente: bigint; moneda: string }>>`
    SELECT to_char("fechaCierre",'YYYY') anio, estado::text, excluida, moneda, count(*) n, sum(coalesce("montoConvertidoHubspot", monto))::float conv,
      count(*) FILTER (WHERE "montoConvertidoHubspot" IS NULL AND monto IS NULL) "sinMonto", count(*) FILTER (WHERE "clientId" IS NULL) "sinCliente"
    FROM "VentaGanada" GROUP BY 1,2,3,4 ORDER BY 1`;
  const ventasRango = await prisma.$queryRaw<Array<{ min: Date; max: Date; sync: Date }>>`SELECT min("fechaCierre") min, max("fechaCierre") max, max("updatedAt") sync FROM "VentaGanada"`;
  const tasas = await prisma.$queryRaw<Array<{ periodo: string }>>`SELECT periodo FROM "TipoCambioMes" ORDER BY 1`;
  const tasasDia = await prisma.$queryRaw<Array<{ min: Date; max: Date; n: bigint }>>`SELECT min(fecha) min, max(fecha) max, count(*) n FROM "TipoCambioDia"`;
  const egresoMeses = await prisma.$queryRaw<Array<{ periodo: string; origen: string; n: bigint }>>`SELECT periodo, origen::text, count(*) n FROM "EgresoMensual" GROUP BY 1,2 ORDER BY 1`;
  const planillaMeses = await prisma.$queryRaw<Array<{ periodo: string; n: bigint }>>`SELECT periodo, count(*) n FROM "PagoPlanilla" GROUP BY 1 ORDER BY 1`;
  const cobrosPorAnio = await prisma.$queryRaw<Array<{ anio: string; n: bigint; conFactura: bigint; cobrados: bigint }>>`
    SELECT substr(periodo,1,4) anio, count(*) n, count(*) FILTER (WHERE "fechaEmision" IS NOT NULL) "conFactura", count(*) FILTER (WHERE estado='COBRADO') cobrados
    FROM "Cobro" GROUP BY 1 ORDER BY 1`;

  const fallas = (cs: Array<{ iniciadaEn: Date; ok: boolean; parcial: boolean; error: string | null }>) => {
    const desde30 = Date.now() - 30 * 86_400_000;
    const recientes = cs.filter((c) => c.iniciadaEn.getTime() >= desde30);
    return {
      ultima: cs[0] ? { en: cs[0].iniciadaEn.toISOString(), ok: cs[0].ok, parcial: cs[0].parcial, error: cs[0].error?.slice(0, 200) ?? null } : null,
      ultimaOk: cs.find((c) => c.ok && !c.parcial)?.iniciadaEn.toISOString() ?? null,
      corridas30d: recientes.length,
      fallidas30d: recientes.filter((c) => !c.ok).length,
      parciales30d: recientes.filter((c) => c.parcial).length,
      errores: [...new Set(recientes.filter((c) => c.error).map((c) => c.error!.slice(0, 140)))].slice(0, 5),
    };
  };
  salida.conexiones = {
    odoo: { rango: odooRango, corridas: fallas(odooCorridas) },
    mercury: { rango: mercuryRango, corridas: fallas(mercuryCorridas) },
    movimientosMercury: movRango,
    hubspot: { rango: ventasRango, porAnio: ventasPorAnio },
    tasasMes: tasas.map((t) => t.periodo),
    tasasDia,
    egresoMeses,
    planillaMeses,
    cobrosPorAnio,
  };
  log(JSON.stringify(salida.conexiones, (_k, v) => (typeof v === "bigint" ? Number(v) : v), 1));
  log("\nOdoo por mes (posted, vigentes):");
  for (const f of odooPorMes) log(`  ${f.mes} ${f.tipo.padEnd(12)} ${f.moneda} n=${Number(f.n)} neto=${r0(f.neto)} compañía=${f.compania}`);
  log("\nMercury por mes:");
  for (const f of mercuryPorMes) log(`  ${f.mes} ${f.estado.padEnd(10)} ${f.moneda} n=${Number(f.n)} monto=${r0(f.monto)}`);
  log("\nMovimientos Mercury por mes:", movPorMes.map((m) => `${m.mes}:${Number(m.n)}`).join(" "));

  /* ═══ 2 · Los seis números, con el código de la pantalla ══════════════════════════════════════════════════════ */
  for (const anio of [2025, 2026]) {
    const r = await loadReporteAnual(anio, hoy);
    log(`\n═══ 2 · REPORTE ${anio} (USD, el de Finanzas › Punto de equilibrio)`);
    log("mes      facturado  servicio→                                   aliados  cobrado  porCobrar vencido  pendFact  egresos  planilla  reserva  vendido");
    for (const m of r.meses) {
      const serv = Object.entries(m.facturadoPorServicio).filter(([, v]) => v).map(([k, v]) => `${k.slice(0, 4)}:${r0(v)}`).join(" ");
      log(
        `${m.periodo} ${String(r0(m.facturado)).padStart(9)}  ${serv.padEnd(44)} ${String(r0(m.partnership)).padStart(6)} ${String(r0(m.cobrado)).padStart(8)} ${String(r0(m.porCobrar)).padStart(9)} ${String(r0(m.porCobrarVencido)).padStart(7)} ${String(r0(m.pendienteFacturar)).padStart(8)} ${String(r0(m.egresos)).padStart(8)} ${String(r0(m.egresosPorRubro.PLANILLA)).padStart(8)} ${String(r0(m.egresosPorRubro.RESERVA_AGUINALDO)).padStart(7)} ${String(r0(m.vendido)).padStart(8)} ${m.estado}${m.faltantes.length ? ` falta:${m.faltantes.length}` : ""}`,
      );
    }
    const i = r.indicadores;
    log("totales:", JSON.stringify({ facturado: r0(i.facturadoTotal), cobrado: r0(i.cobradoTotal), porCobrar: r0(i.porCobrarTotal), vencido: r0(i.porCobrarVencidoTotal), pendFact: r0(i.pendienteFacturarTotal), aliados: r0(i.partnershipTotal), egresos: r0(i.egresosTotales), vendido: r0(i.vendidoTotal), ventas: i.ventasConMonto, ventasSinMonto: i.ventasSinMonto, vendidoPorOrigen: i.vendidoPorOrigen.map((v) => `${v.origen}:${r0(v.monto)}`) }));
    log("cobranza:", JSON.stringify(i.cobranza));
    log("ingresosPorServicio:", r.ingresosPorServicio.map((s) => `${s.tipoServicio}:${r0(s.facturado)}`).join(" "));
    log("estructura:", r.estructura.map((s) => `${s.rubro}:${r0(s.montoMensualPromedio)}/mes ${s.calidad}`).join(" · "));
    log("piso vigente:", JSON.stringify(r.pisoVigente));
    log("equilibrio:", JSON.stringify({ base: r0(r.equilibrio.base), otra: r0(r.equilibrio.baseOtraVentana), meses: r.equilibrio.mesesUsados, excluidos: r.equilibrio.mesesExcluidos, reserva: r.equilibrio.reservaAguinaldoMensual }));
    log("porCobrarDeAniosAnteriores:", JSON.stringify(r.porCobrarDeAniosAnteriores), "cobradoDeAniosAnteriores:", JSON.stringify(r.cobradoDeAniosAnteriores));
    log("criterios:", JSON.stringify(r.criterios), "licencias:", JSON.stringify({ modo: r.licencias.modo, contratos: r.licencias.contratos?.length ?? null, sinCosto: r.licencias.sinCosto }));
    log("aliados decision:", JSON.stringify(r.decisionAliados));
    log("sin tasa:", r.fx.periodosSinTasa.join(","), "no convertidos:", r.fx.montosNoConvertidos.length, "tasas confirmadas:", r.tasasConfirmadas.join(","));
    log("avisos:");
    for (const a of r.calidad.avisos) log(`  [${a.severidad}] ${a.codigo}: ${a.mensaje.slice(0, 220)} (${a.periodos.join(",")})`);
    log("inconsistencias:");
    for (const x of r.inconsistencias as unknown as Array<Record<string, unknown>>) log(`  ${JSON.stringify(x).slice(0, 300)}`);
    log("recurrenciaProyectada:", JSON.stringify(r.recurrenciaProyectada));
    log("cierres:", r.cierres.map((c) => `${c.periodo}${c.cambio ? "*" : ""}`).join(","), "ajustes:", JSON.stringify(r.ajustesContables));
    salida[`reporte${anio}`] = { meses: r.meses, indicadores: i, piso: r.pisoVigente, equilibrio: r.equilibrio, avisos: r.calidad.avisos, recurrencia: r.recurrenciaProyectada };
  }

  /* ═══ 3 · Cobro: días promedio, por cliente y año ══════════════════════════════════════════════════════════════ */
  const dias = await prisma.$queryRaw<Array<{ anio: string; n: bigint; prom: number; mediana: number; p90: number }>>`
    SELECT to_char("fechaEmision",'YYYY') anio, count(*) n, avg("fechaCobro"::date - "fechaEmision"::date)::float prom,
      percentile_cont(0.5) WITHIN GROUP (ORDER BY ("fechaCobro"::date - "fechaEmision"::date))::float mediana,
      percentile_cont(0.9) WITHIN GROUP (ORDER BY ("fechaCobro"::date - "fechaEmision"::date))::float p90
    FROM "Cobro" WHERE estado='COBRADO' AND "fechaEmision" IS NOT NULL AND "fechaCobro" IS NOT NULL AND "fechaCobro">="fechaEmision" GROUP BY 1 ORDER BY 1`;
  const negativos = await prisma.$queryRaw<Array<{ n: bigint }>>`SELECT count(*) n FROM "Cobro" WHERE estado='COBRADO' AND "fechaCobro"<"fechaEmision"`;
  const sinFechaCobro = await prisma.$queryRaw<Array<{ anio: string; n: bigint }>>`SELECT substr(periodo,1,4) anio, count(*) n FROM "Cobro" WHERE estado='COBRADO' AND "fechaCobro" IS NULL GROUP BY 1`;
  log("\n═══ 3 · DÍAS DE COBRO (Nexus, factura → cobro):", JSON.stringify(dias, (_k, v) => (typeof v === "bigint" ? Number(v) : v)), "cobro antes de factura:", Number(negativos[0]?.n ?? 0), "cobrados sin fecha:", JSON.stringify(sinFechaCobro, (_k, v) => (typeof v === "bigint" ? Number(v) : v)));
  const odooDias = await prisma.$queryRaw<Array<{ anio: string; n: bigint; vencidas: bigint; residualUsd: number; residualCrc: number }>>`
    SELECT to_char("invoiceDate",'YYYY') anio, count(*) n, count(*) FILTER (WHERE "invoiceDateDue" < now()) vencidas,
      sum(CASE WHEN moneda='USD' THEN "montoResidual" ELSE 0 END)::float "residualUsd", sum(CASE WHEN moneda='CRC' THEN "montoResidual" ELSE 0 END)::float "residualCrc"
    FROM "FacturaOdoo" WHERE "estadoEspejo"='VIGENTE' AND state='posted' AND "moveType"='out_invoice' AND "paymentState" IN ('not_paid','partial') GROUP BY 1 ORDER BY 1`;
  log("Odoo sin pagar por año (residual):", JSON.stringify(odooDias, (_k, v) => (typeof v === "bigint" ? Number(v) : v)));
  const mercSinPagar = await prisma.$queryRaw<Array<{ anio: string; n: bigint; monto: number }>>`
    SELECT to_char("invoiceDate",'YYYY') anio, count(*) n, sum(monto)::float monto FROM "FacturaMercury" WHERE "estadoEspejo"='VIGENTE' AND estado='Unpaid' GROUP BY 1`;
  log("Mercury sin pagar por año:", JSON.stringify(mercSinPagar, (_k, v) => (typeof v === "bigint" ? Number(v) : v)));

  /* ═══ 5 · Recurrente real por mes y cliente ════════════════════════════════════════════════════════════════════ */
  const recurrente = await prisma.$queryRaw<Array<{ mes: string; cliente: string; tipo: string; moneda: string; monto: number }>>`
    SELECT to_char(c."fechaEmision",'YYYY-MM') mes, cl.name cliente, s."tipoServicio"::text tipo, c.moneda::text moneda, sum(c.monto)::float monto
    FROM "Cobro" c JOIN "ServicioContratado" s ON s.id=c."servicioId" JOIN "CuentaFinanciera" cu ON cu.id=c."cuentaId" JOIN "Client" cl ON cl.id=cu."clientId"
    WHERE s.modalidad='RECURRENTE' AND c."fechaEmision" >= '2025-01-01' GROUP BY 1,2,3,4 ORDER BY 1,2`;
  const porMesRec = new Map<string, { USD: number; CRC: number; clientes: Set<string> }>();
  for (const f of recurrente) {
    const m = porMesRec.get(f.mes) ?? { USD: 0, CRC: 0, clientes: new Set<string>() };
    m[f.moneda as "USD" | "CRC"] += f.monto;
    m.clientes.add(f.cliente);
    porMesRec.set(f.mes, m);
  }
  log("\n═══ 5 · RECURRENTE FACTURADO (servicios RECURRENTE, por mes de factura, moneda original)");
  for (const [m, v] of [...porMesRec.entries()].sort()) log(`  ${m} USD ${r0(v.USD)} CRC ${r0(v.CRC)} clientes=${v.clientes.size}`);
  const ultimo = await prisma.$queryRaw<Array<{ cliente: string; tipo: string; moneda: string; monto: number; meses: bigint }>>`
    SELECT cl.name cliente, s."tipoServicio"::text tipo, c.moneda::text moneda, sum(c.monto)::float / 3 monto, count(DISTINCT to_char(c."fechaEmision",'YYYY-MM')) meses
    FROM "Cobro" c JOIN "ServicioContratado" s ON s.id=c."servicioId" JOIN "CuentaFinanciera" cu ON cu.id=c."cuentaId" JOIN "Client" cl ON cl.id=cu."clientId"
    WHERE s.modalidad='RECURRENTE' AND c."fechaEmision" >= '2026-09-01' AND c."fechaEmision" < '2026-12-01' GROUP BY 1,2,3 ORDER BY 4 DESC`;
  log("Promedio mensual sep–nov 2026 por cliente (recurrente):");
  for (const f of ultimo) log(`  ${f.cliente.slice(0, 40).padEnd(40)} ${f.tipo.padEnd(12)} ${f.moneda} ${r0(f.monto)} (${Number(f.meses)} meses)`);
  const contratos = await prisma.$queryRaw<Array<{ tipo: string; moneda: string; n: bigint; total: number; sinFin: bigint }>>`
    SELECT s."tipoServicio"::text tipo, s.moneda::text moneda, count(*) n, sum(s."montoTotal")::float total, count(*) FILTER (WHERE s."duracionMeses" IS NULL) "sinFin"
    FROM "ServicioContratado" s WHERE s.modalidad='RECURRENTE' AND s.estado='ACTIVO' GROUP BY 1,2`;
  log("Servicios RECURRENTE activos:", JSON.stringify(contratos, (_k, v) => (typeof v === "bigint" ? Number(v) : v)));
  salida.recurrente = { porMes: Object.fromEntries([...porMesRec.entries()].map(([k, v]) => [k, { USD: r0(v.USD), CRC: r0(v.CRC), clientes: v.clientes.size }])), ultimo };

  /* ═══ 6 · Ventas ganadas sin plan de cobro ════════════════════════════════════════════════════════════════════ */
  const sinCobro = await cargarVentasSinCobro(hoy);
  const porClase = new Map<string, { n: number; monto: number; descubierto: number }>();
  for (const v of sinCobro) {
    const x = porClase.get(v.clase) ?? { n: 0, monto: 0, descubierto: 0 };
    x.n++;
    x.monto += v.monto;
    x.descubierto += v.descubierto;
    porClase.set(v.clase, x);
  }
  log(`\n═══ 6 · VENTAS GANADAS ${hoy.slice(0, 4)} SIN COBRO: ${sinCobro.length} · descubierto USD ${r0(sinCobro.reduce((s, v) => s + v.descubierto, 0))}`);
  for (const [k, v] of porClase) log(`  ${k}: ${v.n} ventas · vendido ${r0(v.monto)} · descubierto ${r0(v.descubierto)}`);
  for (const v of [...sinCobro].sort((a, b) => b.descubierto - a.descubierto).slice(0, 25))
    log(`  ${v.fechaCierre} ${(v.clienteNombre ?? "—").slice(0, 30).padEnd(30)} ${v.nombre.slice(0, 50).padEnd(50)} ${r0(v.monto)} desc ${r0(v.descubierto)} ${v.clase}`);
  const porMesSin = new Map<string, number>();
  for (const v of sinCobro) porMesSin.set(v.fechaCierre.slice(0, 7), (porMesSin.get(v.fechaCierre.slice(0, 7)) ?? 0) + v.descubierto);
  log("  por mes de cierre:", [...porMesSin.entries()].sort().map(([m, x]) => `${m}:${r0(x)}`).join(" "));
  salida.ventasSinCobro = { n: sinCobro.length, porClase: Object.fromEntries(porClase), porMes: Object.fromEntries(porMesSin) };

  /* ═══ 7 · Cruces: vendido contra facturado 2025, duplicados, sociedades ═══════════════════════════════════════ */
  const vend2025 = await prisma.$queryRaw<Array<{ mes: string; pipeline: string | null; n: bigint; monto: number }>>`
    SELECT to_char("fechaCierre",'YYYY-MM') mes, "pipelineLabel" pipeline, count(*) n, sum(coalesce("montoConvertidoHubspot", monto))::float monto
    FROM "VentaGanada" WHERE estado='GANADA' AND excluida=false AND "fechaCierre" >= '2025-01-01' AND "fechaCierre" < '2026-01-01' GROUP BY 1,2 ORDER BY 1`;
  log("\n═══ 7 · VENDIDO 2025 POR MES Y PIPELINE (HubSpot)");
  for (const f of vend2025) log(`  ${f.mes} ${(f.pipeline ?? "—").padEnd(30)} n=${Number(f.n)} ${r0(f.monto)}`);
  const top2025 = await prisma.$queryRaw<Array<{ fecha: Date; nombre: string; cliente: string | null; monto: number; pipeline: string | null; cuenta: boolean }>>`
    SELECT v."fechaCierre" fecha, v.nombre, cl.name cliente, coalesce(v."montoConvertidoHubspot", v.monto)::float monto, v."pipelineLabel" pipeline,
      EXISTS (SELECT 1 FROM "CuentaFinanciera" cu WHERE cu."clientId"=v."clientId") cuenta
    FROM "VentaGanada" v LEFT JOIN "Client" cl ON cl.id=v."clientId"
    WHERE v.estado='GANADA' AND v.excluida=false AND v."fechaCierre" >= '2025-01-01' AND v."fechaCierre" < '2026-01-01' ORDER BY 4 DESC NULLS LAST LIMIT 25`;
  log("Top 25 ventas 2025:");
  for (const f of top2025) log(`  ${iso(f.fecha)} ${(f.cliente ?? "—").slice(0, 28).padEnd(28)} ${f.nombre.slice(0, 50).padEnd(50)} ${r0(f.monto ?? 0)} ${f.pipeline ?? ""} ${f.cuenta ? "con cuenta" : "SIN cuenta"}`);
  const ventasConCuenta = await prisma.$queryRaw<Array<{ anio: string; conCuenta: boolean; n: bigint; monto: number }>>`
    SELECT to_char(v."fechaCierre",'YYYY') anio, EXISTS (SELECT 1 FROM "CuentaFinanciera" cu WHERE cu."clientId"=v."clientId") "conCuenta", count(*) n, sum(coalesce(v."montoConvertidoHubspot", v.monto))::float monto
    FROM "VentaGanada" v WHERE v.estado='GANADA' AND v.excluida=false AND v."fechaCierre" >= '2025-01-01' GROUP BY 1,2 ORDER BY 1`;
  log("Vendido con/sin cuenta de cobro:", JSON.stringify(ventasConCuenta, (_k, v) => (typeof v === "bigint" ? Number(v) : v)));
  const dupes = await prisma.client.findMany({
    where: { OR: ["faco", "euro", "stone", "tecoloco", "coocique"].map((t) => ({ name: { contains: t, mode: "insensitive" as const } })) },
    select: { id: true, name: true, kind: true, hubspotCompanyId: true, cuentaFinanciera: { select: { id: true } } },
  }).catch(() => []);
  log("Clientes a revisar (duplicados):", JSON.stringify(dupes));
  const sociedades = await prisma.$queryRaw<Array<{ clave: string; nombre: string; n: bigint }>>`
    SELECT s.clave, s.nombre, count(c.id) n FROM "SociedadPropia" s LEFT JOIN "Cobro" c ON c."sociedadFacturadaId"=s.id GROUP BY 1,2`;
  log("Cobros por sociedad que factura:", JSON.stringify(sociedades, (_k, v) => (typeof v === "bigint" ? Number(v) : v)));
  const cobrosSinSoc = await prisma.$queryRaw<Array<{ n: bigint }>>`SELECT count(*) n FROM "Cobro" WHERE "fechaEmision" IS NOT NULL AND "sociedadFacturadaId" IS NULL`;
  log("Cobros facturados sin sociedad:", Number(cobrosSinSoc[0]?.n ?? 0));

  const json = process.argv.includes("--json") ? process.argv[process.argv.indexOf("--json") + 1] : null;
  if (json) writeFileSync(json, JSON.stringify(salida, (_k, v) => (typeof v === "bigint" ? Number(v) : v), 1));
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    const { prisma } = await import("@/lib/db/prisma");
    await prisma.$disconnect();
  });
