/**
 * scripts/reportes-para-finanzas.ts — los reportes que Finanzas (Alex Arrieta) saca de Nexus para emparejar con su
 * contabilidad, en UN Excel con una hoja por reporte (pedido del 2026-12-11). SOLO LECTURA: la base se abre en modo solo
 * lectura y Odoo se lee por XML-RPC (si hay ODOO_PASSWORD) para saber el día y el banco de cada pago.
 *
 *  1. Facturación por cliente: facturas y notas de crédito de Odoo (CR Smarteam) y Mercury (la LLC), con el tipo de
 *     servicio de la cuota que anota el número y si la factura tiene su cobro en Nexus (el grupo de la conciliación,
 *     lib/cobranza/libro/facturas-sin-cobro.ts).
 *  2. Pagos recibidos: los pagos de Odoo (con su banco), los de Mercury y los cobros de Nexus sin factura; en otra hoja,
 *     los días promedio entre la factura y el pago por cliente; y las entradas de banco que Nexus copia.
 *  3. Cuentas por cobrar al día de hoy: lo pendiente de Odoo y de Mercury, con los días de vencida; las contra entrega,
 *     señaladas y sin vencer.
 *  4. Gastos por mes y por categoría: las mismas líneas que el punto de equilibrio (cargarEgresosDelAnio), convertidas
 *     igual que ahí, con el total del mes contra el de la pantalla y el piso.
 *  5. Planilla: cada salario de Nexus (CostoRecurrente SALARIO), lo pagado en 2026 por el libro de planilla y las
 *     comisiones. ⚠ LLEVA SALARIOS: el archivo va a backups/ (gitignoreado) y no se commitea ni se sube a ningún lado.
 *  6. Punto de equilibrio: la tabla «Mes a mes» de la pantalla. Sigue la fuente de lo facturado que eligió Alex (tanda F,
 *     2026-12-13): con las facturas, lo facturado de la hoja 6 sale de las mismas facturas de la hoja 1, y el pie de la
 *     hoja 1 dice en qué líneas se reparte; con las cuotas, las notas dicen por qué no coinciden.
 *  + «Cómo se armó»: de dónde sale cada hoja, qué no incluye y qué no cuadra todavía.
 *
 * Uso (en la carpeta del proyecto):
 *   npx tsx scripts/reportes-para-finanzas.ts                                  (del 1 de enero a hoy)
 *   npx tsx scripts/reportes-para-finanzas.ts --desde 2026-01-01 --hasta 2026-12-31 --salida backups/reportes.xlsx
 *   npx tsx scripts/reportes-para-finanzas.ts --fuente facturas      (cómo se vería con las facturas, sin cambiar la decisión)
 */
import "dotenv/config";
import "./lib/permitir-server-only";
import ExcelJS from "exceljs";
import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";

/* Solo lectura, antes de que nadie abra una conexión: cualquier escritura falla en la base. */
process.env.PGOPTIONS = [process.env.PGOPTIONS, "-c default_transaction_read_only=on -c statement_timeout=180000"].filter(Boolean).join(" ");

const arg = (nombre: string): string | null => {
  const i = process.argv.indexOf(nombre);
  return i > 0 ? (process.argv[i + 1] ?? null) : null;
};
const DIA = /^\d{4}-\d{2}-\d{2}$/;

// ── El Excel ──────────────────────────────────────────────────────────────────

type Valor = string | number | null;
interface Columna {
  titulo: string;
  ancho?: number;
  /** "plata" = 2 decimales con separador de miles; "tasa" = 2 decimales; "entero"; "dia" = fecha. */
  formato?: "plata" | "tasa" | "entero" | "dia";
}
interface Hoja {
  nombre: string;
  /** Una o dos líneas arriba de la tabla: qué es y de dónde sale. */
  nota: string;
  columnas: Columna[];
  filas: Valor[][];
  /** Filas que van debajo de la tabla, en negrita (totales). */
  pie?: Valor[][];
}

const FORMATO: Record<NonNullable<Columna["formato"]>, string> = { plata: "#,##0.00", tasa: "0.00", entero: "0", dia: "yyyy-mm-dd" };

function escribirHoja(libro: ExcelJS.Workbook, h: Hoja) {
  const ws = libro.addWorksheet(h.nombre.slice(0, 31));
  ws.addRow([h.nota]).font = { italic: true };
  ws.addRow([]);
  const titulos = ws.addRow(h.columnas.map((c) => c.titulo));
  titulos.font = { bold: true };
  titulos.eachCell((c) => {
    c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE8ECF4" } };
    c.alignment = { wrapText: true, vertical: "top" };
  });
  const primera = 4;
  const aCelda = (v: Valor, c: Columna): ExcelJS.CellValue =>
    v !== null && c.formato === "dia" && typeof v === "string" && DIA.test(v) ? new Date(`${v}T00:00:00Z`) : v;
  for (const f of h.filas) ws.addRow(f.map((v, i) => aCelda(v, h.columnas[i]!)));
  if (h.pie?.length) {
    ws.addRow([]);
    for (const f of h.pie) ws.addRow(f.map((v, i) => aCelda(v, h.columnas[i]!))).font = { bold: true };
  }
  h.columnas.forEach((c, i) => {
    const col = ws.getColumn(i + 1);
    col.width = c.ancho ?? 14;
    if (c.formato) col.numFmt = FORMATO[c.formato];
  });
  ws.views = [{ state: "frozen", ySplit: primera - 1 }];
  if (h.filas.length) ws.autoFilter = { from: { row: primera - 1, column: 1 }, to: { row: primera - 1 + h.filas.length, column: h.columnas.length } };
}

// ── Lo que se calcula ─────────────────────────────────────────────────────────

const r2 = (n: number) => Math.round(n * 100) / 100;
const diasEntre = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
const MES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const nombreDelMes = (periodo: string) => `${MES[Number(periodo.slice(5, 7)) - 1]} ${periodo.slice(0, 4)}`;

async function main() {
  const { prisma } = await import("@/lib/db/prisma");
  const { describirDestino } = await import("./lib/guard");
  const { crDateParts } = await import("@/lib/jobs/time");
  const { cargarFacturasSinCobro } = await import("@/lib/cobranza/libro/facturas-sin-cobro-server");
  const { normalizarNumeroFactura } = await import("@/lib/cobranza/numero-factura");
  const { numeroDeMercury, esEntradaDeCliente, nombreDeQuienPago } = await import("@/lib/cobranza/mercury/espejo");
  const { estadoDePagoEnPalabras } = await import("@/lib/cobranza/odoo/diferencias");
  const { TIPO_SERVICIO_LABEL } = await import("@/lib/cobranza/schema");
  const { cargarTasasDelAnio } = await import("@/lib/finanzas/tipo-cambio-server");
  const { tasaDelDia } = await import("@/lib/finanzas/tipo-cambio");
  const { convertir, etiquetaRubro, RUBROS } = await import("@/lib/finanzas/equilibrio");
  const { loadReporteAnual, cargarEgresosDelAnio } = await import("@/lib/cobranza/queries");
  const { gastosDelAnio, pisoConColchon, sumarMesesAPeriodo, COLCHON_POR_DEFECTO } = await import("@/lib/finanzas/panorama");
  const { pisoDe } = await import("@/lib/finanzas/lectura-equilibrio");
  const { reporteConRecurrenciaProyectada } = await import("@/lib/finanzas/recurrencia-proyectada");
  const { egresoDesdeNexus } = await import("@/lib/finanzas/egresos-nexus");
  const { ROLE_LABEL } = await import("@/lib/auth/roles");
  const { crearTransporteXmlRpc, configDesdeEntorno } = await import("@/lib/cobranza/odoo/transporte-xmlrpc");
  type MonedaEq = import("@/lib/finanzas/equilibrio").MonedaEq;
  type TasaDeMes = import("@/lib/finanzas/equilibrio").TasaDeMes;
  type Grupo = import("@/lib/cobranza/libro/facturas-sin-cobro").Grupo;

  const hoy = crDateParts(new Date()).dateKey;
  const desde = arg("--desde") ?? `${hoy.slice(0, 4)}-01-01`;
  const hasta = arg("--hasta") ?? hoy;
  if (!DIA.test(desde) || !DIA.test(hasta) || desde > hasta) throw new Error("--desde y --hasta van como AAAA-MM-DD, y --desde no puede ir después de --hasta.");
  const salida = resolve(arg("--salida") ?? `backups/reportes-finanzas-${hoy}.xlsx`);
  /* La fuente de lo facturado: la que eligió Alex, o la que se pide para ver cómo quedaría (no cambia la decisión). */
  const fuentePedida = arg("--fuente");
  if (fuentePedida !== null && fuentePedida !== "facturas" && fuentePedida !== "cuotas") throw new Error("--fuente va como facturas o cuotas.");
  const { PRIMER_ANIO_CON_FACTURAS } = await import("@/lib/finanzas/fuente-del-facturado");
  /* Antes de 2026 son siempre las cuotas, como en la pantalla. */
  const opcionesDelReporte = (anio: number) => ({
    monedaPresentacion: "USD" as const,
    ...(fuentePedida ? { fuente: fuentePedida === "facturas" && anio >= PRIMER_ANIO_CON_FACTURAS ? ("FACTURAS" as const) : ("CUOTAS" as const) } : {}),
  });
  console.error(`Base: ${describirDestino(process.env.DATABASE_URL)} · SOLO LECTURA · del ${desde} al ${hasta} · hoy ${hoy}`);

  const periodoDesde = desde.slice(0, 7);
  const periodoHasta = hasta.slice(0, 7);
  const enRango = (dia: string | null | undefined) => !!dia && dia >= desde && dia <= hasta;
  const anios = Array.from({ length: Number(hasta.slice(0, 4)) - Number(desde.slice(0, 4)) + 1 }, (_, i) => Number(desde.slice(0, 4)) + i);
  const iso = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 10) : null);

  /* ── El tipo de cambio de Finanzas: el del mes (BCCR, o el confirmado a mano), el mismo del punto de equilibrio ── */
  const tasasPorAnio = new Map(await Promise.all(anios.map(async (a) => [a, await cargarTasasDelAnio(a, hoy)] as const)));
  const tasaDelMes = (periodo: string): TasaDeMes | null => tasasPorAnio.get(Number(periodo.slice(0, 4)))?.tasas.find((t) => t.periodo === periodo) ?? null;
  const aUsd = (monto: number, moneda: string, periodo: string): number | null =>
    convertir(monto, moneda as MonedaEq, "USD", tasaDelMes(periodo))?.monto ?? null;
  const crcPorUsd = (periodo: string) => tasaDelMes(periodo)?.crcPorUsd ?? null;

  /* ── Lo que se cruza entre hojas ── */
  const conciliacion = await cargarFacturasSinCobro({ hoy, desde, hasta });
  /* El reporte del punto de equilibrio de cada año del período: el mismo que la pantalla. */
  const reportes = new Map(await Promise.all(anios.map(async (a) => [a, await loadReporteAnual(a, hoy, opcionesDelReporte(a))] as const)));
  /* La fuente de lo facturado de cada año (la decisión de Alex; antes de 2026, siempre las cuotas) y, con las facturas,
     lo facturado de cada mes por línea: lo mismo que suma el reporte. */
  const conFacturas = anios.filter((a) => reportes.get(a)!.fuenteDelFacturado.activa === "FACTURAS");
  const conCuotas = anios.filter((a) => !conFacturas.includes(a));
  const { cargarFacturadoPorAnio } = await import("@/lib/finanzas/documentos-server");
  const lineasDelMes = new Map(
    (conFacturas.length ? await cargarFacturadoPorAnio(Math.min(...conFacturas), Math.max(...conFacturas), hoy, "USD") : [])
      .filter((d) => conFacturas.includes(d.anio))
      .flatMap((d) => d.meses.map((m) => [m.periodo, m.facturado] as const)),
  );
  const licenciasCuentan = [...reportes.values()][0]?.licencias.modo === "INGRESO_Y_COSTO";
  const decisionFuente = [...reportes.values()][0]?.fuenteDelFacturado ?? null;
  const { entrada } = conciliacion;
  const [facturasOdooDb, sociedades, vinculosDb, cobrosDb, cuentasDb] = await Promise.all([
    prisma.facturaOdoo.findMany({
      where: { estadoEspejo: "VIGENTE", moveType: { in: ["out_invoice", "out_refund"] } },
      select: {
        id: true, odooMoveId: true, numero: true, moveType: true, state: true, paymentState: true, invoiceDate: true, invoiceDateDue: true,
        montoNeto: true, montoImpuesto: true, montoTotal: true, montoResidual: true, moneda: true, odooPartnerId: true, odooPartnerNombre: true,
        cuentaId: true, odooCompanyId: true,
      },
      orderBy: [{ invoiceDate: "asc" }, { numero: "asc" }],
    }),
    prisma.sociedadPropia.findMany({ select: { nombre: true, plataforma: true, odooCompanyId: true } }),
    prisma.odooPartnerVinculo.findMany({ where: { odooPartnerId: { not: null }, cuentaId: { not: null } }, select: { odooPartnerId: true, cuentaId: true } }),
    prisma.cobro.findMany({
      select: {
        id: true, cuentaId: true, periodo: true, monto: true, moneda: true, estado: true, numeroFactura: true, fechaEmision: true, fechaCobro: true,
        contraEntrega: true, entregadoEn: true,
        servicio: { select: { tipoServicio: true, descripcion: true } },
      },
    }),
    prisma.cuentaFinanciera.findMany({ select: { id: true, creditoDias: true, client: { select: { name: true } } } }),
  ]);
  const nombreDeCuenta = new Map(cuentasDb.map((c) => [c.id, c.client.name]));
  const creditoDe = new Map(cuentasDb.map((c) => [c.id, c.creditoDias]));
  const cuentaDelPartner = new Map(vinculosDb.map((v) => [v.odooPartnerId!, v.cuentaId!]));
  const sociedadOdoo = new Map(sociedades.filter((s) => s.odooCompanyId !== null).map((s) => [s.odooCompanyId!, s.nombre]));
  const sociedadMercury = sociedades.find((s) => s.plataforma === "MERCURY")?.nombre ?? "sin dato";
  const etiquetaServicio = (t: string) => TIPO_SERVICIO_LABEL[t] ?? t;

  /** Las cuotas que anotan cada número (Odoo por el número normalizado; Mercury por su INV-N). */
  type CuotaDb = (typeof cobrosDb)[number];
  const cuotasDeOdoo = new Map<string, CuotaDb[]>();
  const cuotasDeMercury = new Map<string, CuotaDb[]>();
  for (const c of cobrosDb) {
    const n = normalizarNumeroFactura(c.numeroFactura);
    if (n) cuotasDeOdoo.set(n, [...(cuotasDeOdoo.get(n) ?? []), c]);
    const m = numeroDeMercury(c.numeroFactura);
    if (m) cuotasDeMercury.set(m, [...(cuotasDeMercury.get(m) ?? []), c]);
  }
  const cuotasDe = (fuente: "ODOO" | "MERCURY", numero: string) =>
    (fuente === "ODOO" ? cuotasDeOdoo.get(normalizarNumeroFactura(numero) ?? "") : cuotasDeMercury.get(numeroDeMercury(numero) ?? "")) ?? [];
  const unicos = (xs: string[]) => [...new Set(xs.filter(Boolean))].join(" · ");

  const GRUPO: Record<Grupo, string> = {
    A: "No: hay una cuota que es la suya, solo le falta el número (A)",
    A_DUDA: "No: hay una cuota que podría ser la suya (A con duda)",
    B: "No: el cliente tiene servicio, falta la cuota (B)",
    C: "No: no hay servicio en Nexus (C)",
    D: "No es venta (D)",
  };
  const grupoDe = new Map(conciliacion.clasificadas.map((k) => [`${k.factura.fuente}|${k.factura.id}`, k]));
  const clienteDeOdoo = (f: { cuentaId: string | null; odooPartnerId: number; odooPartnerNombre: string }) => {
    const cuentaId = f.cuentaId ?? cuentaDelPartner.get(f.odooPartnerId) ?? null;
    return { cuentaId, nombre: (cuentaId && nombreDeCuenta.get(cuentaId)) || f.odooPartnerNombre };
  };
  const clienteDeMercury = (f: { mercuryCustomerId: string; clienteNombre: string }) => {
    const cuentaId = entrada.cuentaDeClienteMercury.get(f.mercuryCustomerId) ?? null;
    return { cuentaId, nombre: (cuentaId && nombreDeCuenta.get(cuentaId)) || f.clienteNombre };
  };
  const mercuryVigentes = entrada.facturasMercury;

  // ════ 1 · Facturación por cliente ════
  const filasFacturacion: Valor[][] = [];
  const sumaFacturado = new Map<string, number>();
  const sumarFacturado = (clave: string, n: number | null) => {
    if (n !== null) sumaFacturado.set(clave, r2((sumaFacturado.get(clave) ?? 0) + n));
  };
  /* Una factura reversada y la nota de crédito que la anula no son venta: se marcan las dos y no suman. Odoo no copia
     qué nota anula qué factura: se empareja por cliente, moneda y monto total, la nota más cercana después de la factura. */
  const anuladaPor = new Map<string, string>();
  const anulaA = new Map<string, string>();
  const notas = facturasOdooDb.filter((f) => f.moveType === "out_refund" && f.state === "posted");
  for (const f of facturasOdooDb.filter((x) => x.moveType === "out_invoice" && x.paymentState === "reversed")) {
    const nota = notas
      .filter((n) => !anulaA.has(n.id) && n.odooPartnerId === f.odooPartnerId && n.moneda === f.moneda && Math.abs(Math.abs(Number(n.montoTotal)) - Math.abs(Number(f.montoTotal))) < 0.01 && n.invoiceDate >= f.invoiceDate)
      .sort((a, b) => a.invoiceDate.getTime() - b.invoiceDate.getTime())[0];
    if (nota) {
      anuladaPor.set(f.id, nota.numero);
      anulaA.set(nota.id, f.numero);
    }
  }
  for (const f of facturasOdooDb) {
    const dia = iso(f.invoiceDate)!;
    if (!enRango(dia) || f.state !== "posted") continue;
    const esNota = f.moveType === "out_refund";
    const signo = esNota ? -1 : 1;
    const neto = signo * Math.abs(Number(f.montoNeto));
    const periodo = dia.slice(0, 7);
    const usd = aUsd(neto, f.moneda, periodo);
    const cuotas = cuotasDe("ODOO", f.numero);
    const k = grupoDe.get(`ODOO|${f.id}`);
    const reversada = f.paymentState === "reversed";
    const anula = anulaA.get(f.id);
    const marca = reversada ? `Reversada${anuladaPor.has(f.id) ? ` por ${anuladaPor.get(f.id)}` : ""}` : anula ? `Anula la ${anula}` : "";
    const tiene = esNota ? "No aplica (nota de crédito)" : reversada ? "No aplica (reversada)" : cuotas.length ? "Sí" : k ? GRUPO[k.grupo] : "sin dato";
    const cli = clienteDeOdoo(f);
    filasFacturacion.push([
      cli.nombre, f.odooPartnerNombre, f.numero, esNota ? "Nota de crédito" : "Factura", dia, neto, signo * Math.abs(Number(f.montoImpuesto)),
      signo * Math.abs(Number(f.montoTotal)), f.moneda, f.moneda === "USD" ? null : crcPorUsd(periodo), usd,
      (f.odooCompanyId !== null && sociedadOdoo.get(f.odooCompanyId)) || "sin dato", "Odoo", estadoDePagoEnPalabras(f), marca,
      unicos(cuotas.map((c) => etiquetaServicio(c.servicio.tipoServicio))) || "sin dato", unicos(cuotas.map((c) => c.servicio.descripcion ?? "")), tiene,
      k && !cuotas.length ? k.porque : "",
    ]);
    if (!marca) sumarFacturado(`${periodo}|${esNota ? "nota" : "factura"}`, usd);
  }
  for (const f of mercuryVigentes) {
    if (!enRango(f.invoiceDate) || f.estado === "Cancelled") continue;
    const periodo = f.invoiceDate.slice(0, 7);
    const usd = aUsd(f.monto, f.moneda, periodo);
    const cuotas = cuotasDe("MERCURY", f.numero);
    const k = grupoDe.get(`MERCURY|${f.id}`);
    const cli = clienteDeMercury(f);
    filasFacturacion.push([
      cli.nombre, f.clienteNombre, f.numero, "Factura", f.invoiceDate, f.monto, 0, f.monto, f.moneda, f.moneda === "USD" ? null : crcPorUsd(periodo), usd,
      sociedadMercury, "Mercury", ({ Paid: "pagada", Unpaid: "sin pagar", Processing: "en proceso de pago" } as Record<string, string>)[f.estado] ?? f.estado, "",
      unicos(cuotas.map((c) => etiquetaServicio(c.servicio.tipoServicio))) || "sin dato", unicos(cuotas.map((c) => c.servicio.descripcion ?? "")),
      cuotas.length ? "Sí" : k ? GRUPO[k.grupo] : "sin dato", k && !cuotas.length ? k.porque : "",
    ]);
    sumarFacturado(`${periodo}|factura`, usd);
  }
  filasFacturacion.sort((a, b) => String(a[4]).localeCompare(String(b[4])) || String(a[2]).localeCompare(String(b[2])));
  const mesesDelRango: string[] = [];
  for (let p = periodoDesde; p <= periodoHasta; p = sumarMesesAPeriodo(p, 1)) mesesDelRango.push(p);
  const pieFacturacion: Valor[][] = mesesDelRango.map((p) => {
    const fact = sumaFacturado.get(`${p}|factura`) ?? 0;
    const nota = sumaFacturado.get(`${p}|nota`) ?? 0;
    const enPantalla = reportes.get(Number(p.slice(0, 4)))?.meses.find((m) => m.periodo === p)?.facturado ?? null;
    const l = lineasDelMes.get(p);
    // Con las facturas, en qué líneas se reparten estas facturas: el punto de equilibrio suma el servicio y, si cuentan, las licencias.
    const reparto = l
      ? ` = servicio ${r2(l.servicio)} + licencias ${r2(l.licencias)}${licenciasCuentan ? "" : " (no cuentan)"} · aparte: comisiones con factura ${r2(l.comisiones)} (están en Aliados), no es venta ${r2(l.noEsVenta)}${
          Math.abs(l.servicio + l.licencias + l.comisiones + l.noEsVenta - (fact + nota)) > 1
            ? ` · ⚠ las líneas suman ${r2(l.servicio + l.licencias + l.comisiones + l.noEsVenta)}: una factura reversada y su nota caen en meses distintos (las líneas cuentan cada una en su mes; esta hoja no suma ninguna de las dos), o hay un monto sin tasa`
            : ""
        }`
      : "";
    return [`Total ${nombreDelMes(p)} (US$, sin las reversadas ni sus notas)`, null, null, null, null, null, null, null, null, null, r2(fact + nota), null, null, `facturas ${r2(fact)} · notas ${r2(nota)}`, null, null, null, enPantalla === null ? "" : `«Facturado» en el punto de equilibrio: ${r2(enPantalla)}${reparto}`];
  });
  const hoja1: Hoja = {
    nombre: "1 Facturación",
    nota: `Facturas y notas de crédito de Odoo (CR Smarteam) y facturas de Mercury (Smarteam Consultora LLC) del ${desde} al ${hasta}, publicadas y vigentes. Montos en su moneda; las notas de crédito en negativo.`,
    columnas: [
      { titulo: "Cliente (Nexus)", ancho: 28 }, { titulo: "Razón social en la factura", ancho: 34 }, { titulo: "Número", ancho: 16 }, { titulo: "Tipo", ancho: 15 },
      { titulo: "Fecha", ancho: 12, formato: "dia" }, { titulo: "Monto sin IVA", formato: "plata" }, { titulo: "IVA", formato: "plata" },
      { titulo: "Total", formato: "plata" }, { titulo: "Moneda", ancho: 8 }, { titulo: "Tipo de cambio (₡ por US$, del mes)", formato: "tasa" },
      { titulo: "Sin IVA en US$", formato: "plata" }, { titulo: "Empresa que emite", ancho: 24 }, { titulo: "Sistema", ancho: 9 },
      { titulo: "Estado de pago", ancho: 22 }, { titulo: "Reversada o la anula (no suma)", ancho: 26 }, { titulo: "Tipo de servicio", ancho: 22 }, { titulo: "Servicio", ancho: 30 },
      { titulo: "¿Tiene su cobro en Nexus?", ancho: 40 }, { titulo: "Por qué (conciliación del 2026-12-11)", ancho: 60 },
    ],
    filas: filasFacturacion,
    pie: pieFacturacion,
  };

  // ════ 2 · Pagos recibidos ════
  /* Odoo: el día y el diario (el banco) del pago con que se concilió cada factura. Mismo camino que «Lo pagado»
     (lib/cobranza/odoo/fechas-de-pago.ts), sumando el diario y el monto. */
  const refundsPorMove = new Set(facturasOdooDb.filter((f) => f.moveType === "out_refund").map((f) => f.odooMoveId));
  type PagoOdoo = { fecha: string; diario: string; monto: number; esNotaDeCredito: boolean };
  const pagosOdoo = new Map<number, PagoOdoo[]>();
  let avisoOdoo: string | null = null;
  const facturasConPago = facturasOdooDb.filter(
    (f) => f.moveType === "out_invoice" && f.state === "posted" && ["paid", "in_payment", "partial", "reversed"].includes(f.paymentState) && iso(f.invoiceDate)! >= `${Number(desde.slice(0, 4)) - 1}-01-01`,
  );
  if (process.env.ODOO_PASSWORD) {
    try {
      const t = crearTransporteXmlRpc({ ...configDesdeEntorno(), timeoutMs: 60_000 });
      const idDe = (v: unknown) => (Array.isArray(v) ? Number(v[0]) : Number(v));
      const nombreDe = (v: unknown) => (Array.isArray(v) ? String(v[1]) : "sin dato");
      const ids = facturasConPago.map((f) => f.odooMoveId);
      for (let i = 0; i < ids.length; i += 200) {
        const lote = ids.slice(i, i + 200);
        const lineas = await t.buscarYLeer("account.move.line", [["move_id", "in", lote], ["account_id.account_type", "=", "asset_receivable"]], ["id", "move_id", "matched_credit_ids"], {});
        const facturaDelParcial = new Map<number, number>();
        for (const l of lineas) for (const p of Array.isArray(l.matched_credit_ids) ? (l.matched_credit_ids as number[]) : []) facturaDelParcial.set(Number(p), idDe(l.move_id));
        if (!facturaDelParcial.size) continue;
        const recs = await t.buscarYLeer("account.partial.reconcile", [["id", "in", [...facturaDelParcial.keys()]]], ["id", "credit_amount_currency", "debit_amount_currency", "credit_move_id"], {});
        const porLinea = new Map<number, Array<{ moveId: number; monto: number }>>();
        for (const r of recs) {
          /* La diferencia de cambio (0 en la moneda de la factura) no es un pago: igual que en fechas-de-pago.ts. */
          if (!(Number(r.credit_amount_currency) > 0) || !Array.isArray(r.credit_move_id)) continue;
          const moveId = facturaDelParcial.get(Number(r.id));
          if (moveId === undefined) continue;
          const linea = idDe(r.credit_move_id);
          porLinea.set(linea, [...(porLinea.get(linea) ?? []), { moveId, monto: Number(r.debit_amount_currency) || Number(r.credit_amount_currency) }]);
        }
        if (!porLinea.size) continue;
        const lineasDePago = await t.buscarYLeer("account.move.line", [["id", "in", [...porLinea.keys()]]], ["id", "date", "journal_id", "move_id"], {});
        for (const p of lineasDePago) {
          const fecha = String(p.date).slice(0, 10);
          if (!DIA.test(fecha)) continue;
          for (const x of porLinea.get(Number(p.id)) ?? []) {
            pagosOdoo.set(x.moveId, [...(pagosOdoo.get(x.moveId) ?? []), { fecha, diario: nombreDe(p.journal_id), monto: r2(x.monto), esNotaDeCredito: refundsPorMove.has(idDe(p.move_id)) }]);
          }
        }
      }
    } catch (e) {
      avisoOdoo = `Odoo no contestó (${e instanceof Error ? e.message : String(e)}): los pagos de Odoo salen con el día del cobro de Nexus, si lo hay.`;
    }
  } else avisoOdoo = "Sin ODOO_PASSWORD en el entorno: los pagos de Odoo salen con el día del cobro de Nexus, si lo hay.";
  if (avisoOdoo) console.error(`⚠ ${avisoOdoo}`);

  const filasPagos: Valor[][] = [];
  type ParaPromedio = { cliente: string; dias: number; usd: number | null };
  const paraPromedio: ParaPromedio[] = [];
  const cobrosUsados = new Set<string>();
  const cobradoEnNexus = (cuotas: CuotaDb[]) => {
    const cobradas = cuotas.filter((c) => c.estado === "COBRADO");
    for (const c of cobradas) cobrosUsados.add(c.id);
    return unicos(cobradas.map((c) => iso(c.fechaCobro) ?? "")) || (cuotas.length ? "sin cobrar en Nexus" : "sin cuota en Nexus");
  };
  const pagoFila = (x: {
    cliente: string; factura: string; fechaFactura: string | null; fechaPago: string | null; exacta: boolean; monto: number; moneda: string; banco: string;
    fuente: string; enNexus: string; parteSinIva?: number;
  }) => {
    const periodo = (x.fechaPago ?? x.fechaFactura ?? hoy).slice(0, 7);
    const usd = aUsd(x.monto, x.moneda, periodo);
    const dias = x.fechaFactura && x.fechaPago ? diasEntre(x.fechaFactura, x.fechaPago) : null;
    const sinIva = usd === null ? null : r2(usd * (x.parteSinIva ?? 1));
    filasPagos.push([x.cliente, x.factura, x.fechaFactura, x.fechaPago, x.exacta ? "Sí" : "No (aproximada)", x.monto, x.moneda, usd, sinIva, x.banco, dias, x.fuente, x.enNexus]);
    if (dias !== null && x.exacta && x.monto > 0) paraPromedio.push({ cliente: x.cliente, dias, usd });
  };
  for (const f of facturasConPago) {
    const cuotas = cuotasDe("ODOO", f.numero);
    const enNexus = cobradoEnNexus(cuotas);
    const cli = clienteDeOdoo(f).nombre;
    const pagos = pagosOdoo.get(f.odooMoveId);
    const parteSinIva = Number(f.montoTotal) > 0 ? Number(f.montoNeto) / Number(f.montoTotal) : 1;
    if (pagos?.length) {
      for (const p of pagos) {
        if (!enRango(p.fecha)) continue;
        pagoFila({
          cliente: cli, factura: f.numero, fechaFactura: iso(f.invoiceDate), fechaPago: p.fecha, exacta: !p.esNotaDeCredito, monto: p.monto, moneda: f.moneda,
          banco: p.esNotaDeCredito ? "— (nota de crédito, no es plata)" : p.diario, fuente: p.esNotaDeCredito ? "Odoo: aplicada con nota de crédito" : "Odoo: pago conciliado",
          enNexus, parteSinIva,
        });
      }
      continue;
    }
    /* Sin el pago de Odoo: con el día del cobro de Nexus, si lo hay. */
    const cobrada = cuotas.find((c) => c.estado === "COBRADO" && c.fechaCobro);
    const fecha = cobrada ? iso(cobrada.fechaCobro) : null;
    if (f.paymentState === "reversed" || !enRango(fecha)) continue;
    pagoFila({
      cliente: cli, factura: f.numero, fechaFactura: iso(f.invoiceDate), fechaPago: fecha, exacta: true, monto: Number(f.montoTotal) - Number(f.montoResidual),
      moneda: f.moneda, banco: "sin dato", fuente: "Odoo pagada; el día sale del cobro de Nexus", enNexus, parteSinIva,
    });
  }
  for (const f of mercuryVigentes) {
    if (f.estado !== "Paid") continue;
    const cuotas = cuotasDe("MERCURY", f.numero);
    const enNexus = cobradoEnNexus(cuotas);
    const cobrada = cuotas.find((c) => c.estado === "COBRADO" && c.fechaCobro);
    const fecha = cobrada ? iso(cobrada.fechaCobro) : f.pagadaVistaEn;
    if (!enRango(fecha)) continue;
    pagoFila({
      cliente: clienteDeMercury(f).nombre, factura: f.numero, fechaFactura: f.invoiceDate, fechaPago: fecha ?? null, exacta: !!cobrada, monto: f.monto, moneda: f.moneda,
      banco: "Mercury (Smarteam Consultora LLC)", fuente: cobrada ? "Mercury pagada; el día sale del cobro de Nexus" : "Mercury pagada; el día en que la copia la vio pagada",
      enNexus,
    });
  }
  /* Los cobros de Nexus que entraron y no salen arriba: sin número, o con un número que no está en Odoo ni en Mercury. */
  for (const c of cobrosDb) {
    const fecha = iso(c.fechaCobro);
    if (c.estado !== "COBRADO" || cobrosUsados.has(c.id) || !enRango(fecha)) continue;
    pagoFila({
      cliente: nombreDeCuenta.get(c.cuentaId) ?? "sin dato", factura: c.numeroFactura ?? "sin número", fechaFactura: iso(c.fechaEmision), fechaPago: fecha, exacta: true,
      monto: Number(c.monto), moneda: c.moneda, banco: "sin dato",
      fuente: c.numeroFactura ? "Nexus: cobro con un número que no está en Odoo ni en Mercury" : "Nexus: cobro sin número de factura", enNexus: fecha!,
    });
  }
  filasPagos.sort((a, b) => String(a[3]).localeCompare(String(b[3])) || String(a[0]).localeCompare(String(b[0])));
  const esPlata = (f: Valor[]) => !String(f[9]).startsWith("—");
  const totalPagosUsd = r2(filasPagos.filter(esPlata).reduce((n, f) => n + (typeof f[7] === "number" ? f[7] : 0), 0));
  const totalPagosSinIva = r2(filasPagos.filter(esPlata).reduce((n, f) => n + (typeof f[8] === "number" ? f[8] : 0), 0));
  const hoja2: Hoja = {
    nombre: "2 Pagos recibidos",
    nota: `Pagos con fecha del ${desde} al ${hasta}. Odoo: el pago con que se concilió la factura (fecha y diario). Mercury: el día del cobro en Nexus, o el día en que la copia la vio pagada. Nexus: cobros marcados cobrados sin factura en Odoo o Mercury.`,
    columnas: [
      { titulo: "Cliente", ancho: 28 }, { titulo: "Factura que se paga", ancho: 18 }, { titulo: "Fecha de la factura", ancho: 12, formato: "dia" },
      { titulo: "Fecha de pago", ancho: 12, formato: "dia" }, { titulo: "¿Fecha exacta?", ancho: 14 }, { titulo: "Monto", formato: "plata" }, { titulo: "Moneda", ancho: 8 },
      { titulo: "En US$ (tasa del mes del pago)", formato: "plata" }, { titulo: "Sin IVA en US$", formato: "plata" }, { titulo: "Banco", ancho: 26 }, { titulo: "Días de la factura al pago", formato: "entero" },
      { titulo: "De dónde sale", ancho: 44 }, { titulo: "Cobrado en Nexus el", ancho: 22 },
    ],
    filas: filasPagos,
    pie: [["Total en US$ (sin notas de crédito)", null, null, null, null, null, null, totalPagosUsd, totalPagosSinIva]],
  };

  const porCliente = new Map<string, ParaPromedio[]>();
  for (const x of paraPromedio) porCliente.set(x.cliente, [...(porCliente.get(x.cliente) ?? []), x]);
  const filasDias: Valor[][] = [...porCliente]
    .map(([cliente, xs]) => {
      const conUsd = xs.filter((x) => x.usd !== null && x.usd > 0);
      const pesos = conUsd.reduce((n, x) => n + x.usd!, 0);
      return [
        cliente, xs.length, r2(xs.reduce((n, x) => n + x.dias, 0) / xs.length), pesos > 0 ? r2(conUsd.reduce((n, x) => n + x.dias * x.usd!, 0) / pesos) : null,
        Math.min(...xs.map((x) => x.dias)), Math.max(...xs.map((x) => x.dias)), r2(pesos),
      ] as Valor[];
    })
    .sort((a, b) => String(a[0]).localeCompare(String(b[0])));
  const todos = paraPromedio;
  const pesoTotal = todos.reduce((n, x) => n + (x.usd ?? 0), 0);
  const hoja2b: Hoja = {
    nombre: "2b Días de cobro",
    nota: "Días entre la fecha de la factura y la del pago, por cliente. Solo pagos con fecha exacta y que son plata (sin notas de crédito ni la fecha aproximada de Mercury).",
    columnas: [
      { titulo: "Cliente", ancho: 30 }, { titulo: "Pagos", formato: "entero" }, { titulo: "Días promedio", formato: "tasa" },
      { titulo: "Días promedio ponderado por monto", formato: "tasa" }, { titulo: "Mínimo", formato: "entero" }, { titulo: "Máximo", formato: "entero" },
      { titulo: "Cobrado en US$", formato: "plata" },
    ],
    filas: filasDias,
    pie: todos.length
      ? [["Todos los clientes", todos.length, r2(todos.reduce((n, x) => n + x.dias, 0) / todos.length), pesoTotal > 0 ? r2(todos.reduce((n, x) => n + x.dias * (x.usd ?? 0), 0) / pesoTotal) : null, null, null, r2(pesoTotal)]]
      : [],
  };

  /* Las entradas de banco que Nexus copia: Mercury entera; de Odoo, solo lo que su espejo trae (desde agosto). */
  const [movsMercury, movsOdoo, bancos] = await Promise.all([
    prisma.movimientoMercury.findMany({
      where: { estadoEspejo: "VIGENTE", monto: { gt: 0 } },
      select: { mercuryAccountId: true, monto: true, estado: true, tipo: true, contraparteNombre: true, conTarjeta: true, posteadoEn: true, creadoEnMercury: true, nota: true, memoExterno: true },
    }),
    prisma.movimientoBancoOdoo.findMany({
      where: { monto: { gt: 0 } },
      select: { fecha: true, monto: true, moneda: true, diario: true, odooPartnerNombre: true, referencia: true, estadoEspejo: true },
    }),
    prisma.cuentaDeBanco.findMany({ where: { mercuryAccountId: { not: null } }, select: { mercuryAccountId: true, nombre: true } }),
  ]);
  const bancoMercury = new Map(bancos.map((b) => [b.mercuryAccountId!, b.nombre]));
  const filasBanco: Valor[][] = [];
  for (const m of movsMercury) {
    const fecha = crDateParts(m.posteadoEn ?? m.creadoEnMercury).dateKey;
    if (!enRango(fecha)) continue;
    const deCliente = esEntradaDeCliente({ monto: Number(m.monto), estado: m.estado, tipo: m.tipo, contraparteNombre: m.contraparteNombre, conTarjeta: m.conTarjeta });
    filasBanco.push([fecha, bancoMercury.get(m.mercuryAccountId) ?? "Mercury", nombreDeQuienPago(m.contraparteNombre), Number(m.monto), "USD", Number(m.monto), deCliente ? "Sí" : "No (entre cuentas, intereses u otro)", m.memoExterno ?? m.nota ?? "", "Mercury"]);
  }
  for (const m of movsOdoo) {
    const fecha = iso(m.fecha)!;
    if (!enRango(fecha)) continue;
    filasBanco.push([fecha, m.diario, m.odooPartnerNombre ?? "", Number(m.monto), m.moneda, aUsd(Number(m.monto), m.moneda, fecha.slice(0, 7)), "sin dato", m.referencia ?? "", `Odoo (línea de extracto, ${m.estadoEspejo === "SIN_CONCILIAR" ? "sin conciliar" : "conciliada"})`]);
  }
  filasBanco.sort((a, b) => String(a[0]).localeCompare(String(b[0])));
  const hoja2c: Hoja = {
    nombre: "2c Entradas de banco",
    nota: "Las entradas de plata que Nexus copia de los bancos. Mercury: todas. Odoo: solo las líneas de extracto que trae su copia (desde agosto de 2026); no es el extracto completo.",
    columnas: [
      { titulo: "Fecha", ancho: 12, formato: "dia" }, { titulo: "Banco", ancho: 30 }, { titulo: "Quién paga", ancho: 30 }, { titulo: "Monto", formato: "plata" },
      { titulo: "Moneda", ancho: 8 }, { titulo: "En US$", formato: "plata" }, { titulo: "¿Plata de un cliente?", ancho: 22 }, { titulo: "Referencia", ancho: 36 },
      { titulo: "De dónde sale", ancho: 34 },
    ],
    filas: filasBanco,
  };

  // ════ 3 · Cuentas por cobrar al día de hoy ════
  const periodoHoy = hoy.slice(0, 7);
  const filasCxc: Valor[][] = [];
  const contraEntrega = (cuotas: CuotaDb[]) => cuotas.find((c) => c.contraEntrega && c.estado !== "COBRADO") ?? null;
  const filaCxc = (x: { cliente: string; razon: string; numero: string; tipo: string; fecha: string; vence: string | null; pendiente: number; moneda: string; sistema: string; cuotas: CuotaDb[]; cuentaId: string | null }) => {
    const ce = contraEntrega(x.cuotas);
    let dias: number | null = x.vence ? diasEntre(x.vence, hoy) : null;
    let estado = dias === null ? "sin fecha de vencimiento" : dias > 0 ? "vencida" : "al día";
    if (ce) {
      const entregado = iso(ce.entregadoEn);
      const credito = (x.cuentaId ? creditoDe.get(x.cuentaId) : null) ?? 0;
      if (!entregado) {
        dias = null;
        estado = "contra entrega: no vence por tiempo (sin entregar)";
      } else {
        dias = diasEntre(entregado, hoy) - credito;
        estado = `contra entrega: entregado el ${entregado}${dias > 0 ? ", vencida desde la entrega" : ", al día desde la entrega"}`;
      }
    }
    filasCxc.push([x.cliente, x.razon, x.numero, x.tipo, x.fecha, x.vence, x.pendiente, x.moneda, aUsd(x.pendiente, x.moneda, periodoHoy), dias !== null && dias > 0 ? dias : dias === null ? null : 0, estado, x.sistema, unicos(x.cuotas.map((c) => etiquetaServicio(c.servicio.tipoServicio)))]);
  };
  for (const f of facturasOdooDb) {
    if (f.state !== "posted" || !(Number(f.montoResidual) > 0.005)) continue;
    const esNota = f.moveType === "out_refund";
    const cli = clienteDeOdoo(f);
    filaCxc({
      cliente: cli.nombre, razon: f.odooPartnerNombre, numero: f.numero, tipo: esNota ? "Nota de crédito sin aplicar" : "Factura", fecha: iso(f.invoiceDate)!,
      vence: esNota ? null : iso(f.invoiceDateDue), pendiente: (esNota ? -1 : 1) * Number(f.montoResidual), moneda: f.moneda, sistema: `Odoo (${(f.odooCompanyId !== null && sociedadOdoo.get(f.odooCompanyId)) || "sin dato"})`,
      cuotas: cuotasDe("ODOO", f.numero), cuentaId: cli.cuentaId,
    });
  }
  for (const f of mercuryVigentes) {
    if (f.estado !== "Unpaid" && f.estado !== "Processing") continue;
    const cli = clienteDeMercury(f);
    filaCxc({
      cliente: cli.nombre, razon: f.clienteNombre, numero: f.numero, tipo: f.estado === "Processing" ? "Factura (en proceso de pago)" : "Factura", fecha: f.invoiceDate,
      vence: f.dueDate, pendiente: f.monto, moneda: f.moneda, sistema: `Mercury (${sociedadMercury})`, cuotas: cuotasDe("MERCURY", f.numero), cuentaId: cli.cuentaId,
    });
  }
  filasCxc.sort((a, b) => String(a[0]).localeCompare(String(b[0])) || String(a[4]).localeCompare(String(b[4])));
  const cxcPorMoneda = new Map<string, number>();
  for (const f of filasCxc) cxcPorMoneda.set(String(f[7]), r2((cxcPorMoneda.get(String(f[7])) ?? 0) + Number(f[6])));
  const hoja3: Hoja = {
    nombre: "3 Por cobrar hoy",
    nota: `Lo pendiente al ${hoy}: Odoo con saldo (montoResidual > 0) y Mercury sin pagar. Días de vencida desde la fecha de vencimiento; las contra entrega no vencen por tiempo hasta la entrega.`,
    columnas: [
      { titulo: "Cliente (Nexus)", ancho: 28 }, { titulo: "Razón social", ancho: 32 }, { titulo: "Factura", ancho: 16 }, { titulo: "Tipo", ancho: 22 },
      { titulo: "Fecha", ancho: 12, formato: "dia" }, { titulo: "Vence", ancho: 12, formato: "dia" }, { titulo: "Pendiente", formato: "plata" }, { titulo: "Moneda", ancho: 8 },
      { titulo: "En US$ (tasa de este mes)", formato: "plata" }, { titulo: "Días de vencida", formato: "entero" }, { titulo: "Estado", ancho: 44 }, { titulo: "Sistema", ancho: 30 },
      { titulo: "Tipo de servicio", ancho: 22 },
    ],
    filas: filasCxc,
    pie: [
      ...[...cxcPorMoneda].map(([m, v]) => [`Total pendiente en ${m}`, null, null, null, null, null, v, m] as Valor[]),
      ["Total en US$", null, null, null, null, null, null, null, r2(filasCxc.reduce((n, f) => n + (typeof f[8] === "number" ? f[8] : 0), 0))],
    ],
  };

  // ════ 4 · Gastos por mes y por categoría ════
  const filasGasto: Valor[][] = [];
  const gastoLineas = new Map<string, number>();
  const CATEGORIA: Record<string, string> = {
    PLANILLA: "Planilla", RESERVA_AGUINALDO: "Reserva de aguinaldo (estimada)", HERRAMIENTA: "Herramientas y licencias de software", FIJO_OPERACION: "Costos fijos de operación",
    TARJETA: "Tarjeta (Excel)", LICENCIA: "Licencias revendidas (costo estimado)", FINANCIERO: "Gastos financieros",
  };
  const TIPO_DE_GASTO: Record<string, string> = { REPRESENTACION: "Representación", TARJETA_CORPORATIVA: "Tarjeta corporativa", OTRO: "Otro" };
  for (const anio of anios) {
    const { egresos } = await cargarEgresosDelAnio(anio, hoy, 12);
    const diarias = tasasPorAnio.get(anio)!.tasasDiarias;
    /* Convierte igual que el punto de equilibrio: con la tasa del día si la línea trae día, si no con la del mes. */
    const enUsd = (monto: number, moneda: string, periodo: string, fechaISO?: string) => {
      const delDia = moneda !== "USD" && fechaISO ? tasaDelDia(diarias, fechaISO) : null;
      const tasa = delDia ? { periodo, crcPorUsd: delDia.venta, fuente: "día" } : tasaDelMes(periodo);
      return { usd: convertir(monto, moneda as MonedaEq, "USD", tasa)?.monto ?? null, tasa: moneda === "USD" ? null : (tasa?.crcPorUsd ?? null) };
    };
    const puntuales = await prisma.gastoPuntual.findMany({
      where: { fecha: { gte: new Date(`${anio}-01-01T00:00:00Z`), lt: new Date(`${anio + 1}-01-01T00:00:00Z`) } },
      select: { fecha: true, nombre: true, monto: true, moneda: true, tipo: true, rubro: true },
      orderBy: { fecha: "asc" },
    });
    for (const e of egresos) {
      if (e.periodo < periodoDesde || e.periodo > periodoHasta) continue;
      const fuente = egresoDesdeNexus(e.periodo) ? "Nexus" : "Excel de egresos";
      if (e.conceptoClave === "gastos-del-mes") {
        /* «Gastos del mes» es la suma de los gastos puntuales del mes en esa moneda: se abre gasto por gasto. */
        for (const g of puntuales.filter((g) => iso(g.fecha)!.slice(0, 7) === e.periodo && g.moneda === e.moneda)) {
          const { usd, tasa } = enUsd(Number(g.monto), g.moneda, e.periodo);
          filasGasto.push([e.periodo, CATEGORIA[e.rubro], g.tipo ? TIPO_DE_GASTO[g.tipo] ?? g.tipo : "Gasto del mes", g.nombre, iso(g.fecha), Number(g.monto), g.moneda, tasa, usd, "Medido", "Nexus (gastos del mes)"]);
          if (usd !== null) gastoLineas.set(e.periodo, r2((gastoLineas.get(e.periodo) ?? 0) + usd));
        }
        continue;
      }
      const { usd, tasa } = enUsd(e.monto, e.moneda, e.periodo, e.fechaISO);
      const calidad = { MEDIDO: "Medido", PLANIFICADO: "Planificado", ESTIMADO: "Estimado" }[e.calidad];
      filasGasto.push([e.periodo, CATEGORIA[e.rubro] ?? etiquetaRubro(e.rubro), e.rubro === "PLANILLA" ? "Planilla" : etiquetaRubro(e.rubro), e.concepto, e.fechaISO ?? null, e.monto, e.moneda, tasa, usd, calidad, fuente]);
      if (usd !== null) gastoLineas.set(e.periodo, r2((gastoLineas.get(e.periodo) ?? 0) + usd));
    }
  }
  filasGasto.sort((a, b) => String(a[0]).localeCompare(String(b[0])) || String(a[1]).localeCompare(String(b[1])) || String(a[3]).localeCompare(String(b[3])));
  const pieGasto: Valor[][] = [];
  const cuadre: Array<{ periodo: string; lineas: number; pantalla: number; gasto: number; firmeza: string }> = [];
  for (const p of mesesDelRango) {
    const r = reportes.get(Number(p.slice(0, 4)))!;
    const m = r.meses.find((x) => x.periodo === p)!;
    const g = gastosDelAnio([m], { hoyISO: hoy, piso: r.pisoVigente, cierres: r.cierres })[0]!;
    const lineas = gastoLineas.get(p) ?? 0;
    cuadre.push({ periodo: p, lineas, pantalla: m.egresos, gasto: g.monto, firmeza: g.firmeza });
    pieGasto.push([p, `Total ${nombreDelMes(p)}`, null, `En la pantalla: anotado ${r2(m.egresos)}; «Gasto del mes» ${r2(g.monto)} (${{ REAL: "real", REGISTRADO: "registrado", PROYECTADO: "proyectado" }[g.firmeza]})${Math.abs(lineas - m.egresos) > 1 ? ` · ⚠ las líneas suman ${r2(lineas)}: difieren en ${r2(m.egresos - lineas)}` : ""}`, null, null, null, null, r2(lineas)]);
  }
  const reporteDeHoy = reportes.get(Number(hoy.slice(0, 4))) ?? reportes.get(anios[anios.length - 1]!)!;
  const { piso } = pisoDe(reporteDeHoy);
  pieGasto.push([]);
  pieGasto.push([null, "Piso de hoy (punto de equilibrio)", null, "Lo que cuesta un mes con los costos vigentes de hoy", null, null, null, null, r2(piso)]);
  for (const rubro of RUBROS) {
    const v = reporteDeHoy.pisoVigente?.porRubro[rubro] ?? 0;
    if (v) pieGasto.push([null, `   del piso: ${CATEGORIA[rubro] ?? etiquetaRubro(rubro)}`, null, null, null, null, null, null, r2(v)]);
  }
  pieGasto.push([null, `Piso con colchón del ${COLCHON_POR_DEFECTO} %`, null, null, null, null, null, null, r2(pisoConColchon(piso, COLCHON_POR_DEFECTO))]);
  const hoja4: Hoja = {
    nombre: "4 Gastos",
    nota: `Las líneas de gasto del punto de equilibrio, de ${nombreDelMes(periodoDesde)} a ${nombreDelMes(periodoHasta)}. Hasta septiembre de 2026 salen del Excel de egresos; desde octubre, de Nexus. La planilla va por quincena, sin nombres (las personas están en la hoja 5).`,
    columnas: [
      { titulo: "Mes", ancho: 9 }, { titulo: "Categoría", ancho: 34 }, { titulo: "Subcategoría", ancho: 22 }, { titulo: "Proveedor o concepto", ancho: 40 },
      { titulo: "Día", ancho: 12, formato: "dia" }, { titulo: "Monto", formato: "plata" }, { titulo: "Moneda", ancho: 8 }, { titulo: "Tipo de cambio (₡ por US$)", formato: "tasa" },
      { titulo: "En US$", formato: "plata" }, { titulo: "Calidad", ancho: 12 }, { titulo: "De dónde sale", ancho: 24 },
    ],
    filas: filasGasto,
    pie: pieGasto,
  };

  // ════ 5 · Planilla ════
  const [salarios, pagos, comisiones] = await Promise.all([
    prisma.costoRecurrente.findMany({
      where: { categoria: "SALARIO" },
      select: {
        nombre: true, monto: true, moneda: true, frecuencia: true, montoBase: true, factorCargas: true, notas: true, activo: true, finalizadoEl: true, createdAt: true,
        teamMemberId: true, teamMember: { select: { name: true, roleEnum: true, area: true } },
      },
      orderBy: { nombre: "asc" },
    }),
    prisma.pagoPlanilla.findMany({
      where: { periodo: { gte: periodoDesde, lte: periodoHasta } },
      select: { sujetoTeamMemberId: true, sujetoNombre: true, monto: true, moneda: true, estado: true },
    }),
    prisma.cuotaComisionVendedor.findMany({
      where: { periodo: { gte: periodoDesde, lte: periodoHasta } },
      select: { teamMemberId: true, monto: true, moneda: true, estado: true },
    }),
  ]);
  const sumaPor = <T extends { monto: unknown; moneda: string }>(xs: T[]) => {
    const t = new Map<string, number>();
    for (const x of xs) t.set(x.moneda, r2((t.get(x.moneda) ?? 0) + Number(x.monto)));
    return [...t].map(([m, v]) => `${m} ${v.toLocaleString("es-CR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`).join(" + ");
  };
  const paisDe = (notas: string | null) => {
    const n = (notas ?? "").trim();
    const m = n.match(/Pa[ií]s:\s*([^.\n]+)/i);
    if (m) return m[1]!.trim();
    return /^(Costa Rica|Colombia|Ecuador|Nicaragua|México|Mexico|Guatemala|Honduras|El Salvador|Panamá|Perú|Venezuela|Argentina|Chile|Estados Unidos)$/i.test(n) ? n : null;
  };
  const viaExplicita = (notas: string | null) => {
    const n = (notas ?? "").toLowerCase();
    if (n.includes("ontop")) return "Ontop";
    if (n.includes("llc")) return "LLC";
    if (n.includes("planilla")) return "Planilla CR";
    return null;
  };
  const filasPlanilla: Valor[][] = salarios.map((s) => {
    const pais = paisDe(s.notas);
    const via = viaExplicita(s.notas);
    const mensual = s.frecuencia === "ANUAL" ? r2(Number(s.monto) / 12) : Number(s.monto);
    const pagosDe = s.teamMemberId ? pagos.filter((p) => p.sujetoTeamMemberId === s.teamMemberId) : pagos.filter((p) => p.sujetoNombre === s.nombre);
    const comisionesDe = s.teamMemberId ? comisiones.filter((c) => c.teamMemberId === s.teamMemberId) : [];
    return [
      s.teamMember?.name ?? s.nombre, s.teamMember ? `${ROLE_LABEL[s.teamMember.roleEnum]}${s.teamMember.area ? ` · ${s.teamMember.area}` : ""}` : "sin dato",
      mensual, s.moneda, aUsd(mensual, s.moneda, periodoHoy),
      s.montoBase !== null ? Number(s.montoBase) : "sin dato", s.factorCargas !== null ? Number(s.factorCargas) : "sin dato",
      pais ?? "sin dato", via ?? "sin dato", pais ? (/costa rica/i.test(pais) ? "Planilla CR" : "Fuera de CR (Ontop o LLC)") : "sin dato",
      sumaPor(pagosDe.filter((p) => p.estado === "PAGADO")) || "—",
      sumaPor(comisionesDe.filter((c) => c.estado === "PAGADA")) || "—", sumaPor(comisionesDe.filter((c) => c.estado !== "PAGADA")) || "—",
      crDateParts(s.createdAt).dateKey, iso(s.finalizadoEl) ?? (s.activo ? "" : "pausado"), s.notas ?? "",
    ];
  });
  /* Comisiones de quien no tiene un salario en Nexus. */
  const conSalario = new Set(salarios.map((s) => s.teamMemberId).filter(Boolean));
  const sinSalario = [...new Set(comisiones.map((c) => c.teamMemberId))].filter((id) => !conSalario.has(id));
  if (sinSalario.length) {
    const nombres = new Map((await prisma.teamMember.findMany({ where: { id: { in: sinSalario } }, select: { id: true, name: true } })).map((t) => [t.id, t.name]));
    for (const id of sinSalario) {
      const cs = comisiones.filter((c) => c.teamMemberId === id);
      filasPlanilla.push([nombres.get(id) ?? "sin dato", "sin dato (sin salario en Nexus)", null, null, null, "sin dato", "sin dato", "sin dato", "sin dato", "sin dato", "—", sumaPor(cs.filter((c) => c.estado === "PAGADA")) || "—", sumaPor(cs.filter((c) => c.estado !== "PAGADA")) || "—", "", "", ""]);
    }
  }
  const estadosDePago = [...new Set(pagos.map((p) => p.estado))].join(", ");
  const hoja5: Hoja = {
    nombre: "5 Planilla",
    nota: `⚠ CONFIDENCIAL: salarios. Un salario por persona como lo tiene Nexus (monto mensual all-in estimado). Lo pagado y las comisiones, de ${nombreDelMes(periodoDesde)} a ${nombreDelMes(periodoHasta)}. Estados de pago en el libro: ${estadosDePago || "ninguno"}.`,
    columnas: [
      { titulo: "Persona", ancho: 28 }, { titulo: "Puesto", ancho: 28 }, { titulo: "Salario mensual (Nexus)", formato: "plata" }, { titulo: "Moneda", ancho: 8 },
      { titulo: "En US$ (tasa de este mes)", formato: "plata" }, { titulo: "Salario base", ancho: 12 }, { titulo: "Factor de cargas sociales", ancho: 12 },
      { titulo: "País (según las notas)", ancho: 16 }, { titulo: "Vía de pago (anotada)", ancho: 14 }, { titulo: "Vía probable por el país (confirmar)", ancho: 26 },
      { titulo: "Pagado en el período (libro de planilla)", ancho: 26 }, { titulo: "Comisiones pagadas", ancho: 20 }, { titulo: "Comisiones por confirmar", ancho: 20 },
      { titulo: "Desde (alta en Nexus)", ancho: 12, formato: "dia" }, { titulo: "Hasta", ancho: 12, formato: "dia" }, { titulo: "Notas", ancho: 40 },
    ],
    filas: filasPlanilla,
  };

  // ════ 6 · Punto de equilibrio ════
  const filasEq: Valor[][] = [];
  for (const p of mesesDelRango) {
    const r = reporteConRecurrenciaProyectada(reportes.get(Number(p.slice(0, 4)))!);
    const m = r.meses.find((x) => x.periodo === p)!;
    const g = gastosDelAnio([m], { hoyISO: hoy, piso: r.pisoVigente, cierres: r.cierres })[0]!;
    const pisoMes = pisoDe(r).piso;
    const ingresos = m.ingresosTotales;
    filasEq.push([
      p, m.futuro ? null : m.vendido, m.pendienteFacturar, m.futuro ? null : m.facturado, m.futuro ? null : m.cobrado, m.partnership, m.futuro ? null : ingresos,
      g.monto, { REAL: "Real (mes cerrado)", REGISTRADO: "Registrado", PROYECTADO: "Proyectado" }[g.firmeza], r2(pisoMes), r2(pisoConColchon(pisoMes, COLCHON_POR_DEFECTO)),
      m.futuro ? null : r2(ingresos - g.monto), m.estado === "COMPLETO" ? "Completo" : `Parcial: ${m.faltantes.join(", ")}`,
    ]);
  }
  const hoja6: Hoja = {
    nombre: "6 Punto de equilibrio",
    nota: "La tabla «Mes a mes» de Finanzas › Punto de equilibrio, en US$. Un mes que no pasó no tiene vendido, facturado ni cobrado. El piso es el de hoy (los costos vigentes), igual en todos los meses, como en la pantalla.",
    columnas: [
      { titulo: "Mes", ancho: 9 }, { titulo: "Vendido", formato: "plata" }, { titulo: "Por facturar", formato: "plata" }, { titulo: "Facturado", formato: "plata" },
      { titulo: "Cobrado", formato: "plata" }, { titulo: "Aliados", formato: "plata" }, { titulo: "Ingresos totales", formato: "plata" }, { titulo: "Gasto del mes", formato: "plata" },
      { titulo: "Firmeza del gasto", ancho: 18 }, { titulo: "Piso", formato: "plata" }, { titulo: `Piso con colchón (${COLCHON_POR_DEFECTO} %)`, formato: "plata" },
      { titulo: "Ingresos − gasto", formato: "plata" }, { titulo: "Datos del mes", ancho: 40 },
    ],
    filas: filasEq,
  };

  // ════ Cómo se armó ════
  const tasasUsadas = mesesDelRango.map((p) => `${p}: ${tasaDelMes(p)?.crcPorUsd ?? "sin tasa"} (${tasaDelMes(p)?.fuente ?? "—"})`).join(" · ");
  const porGrupo = (g: Grupo) => conciliacion.clasificadas.filter((k) => k.grupo === g).length;
  const difGasto = cuadre.filter((c) => Math.abs(c.lineas - c.pantalla) > 1);
  const como: Valor[][] = [
    ["General", "Período", `Del ${desde} al ${hasta}. Leído de la base de producción en solo lectura el ${hoy}. Ningún dato se cambió.`],
    ["General", "Moneda y tipo de cambio", `Cada monto va en su moneda original y en US$. El tipo de cambio es el que usa Finanzas para el mes: la venta del BCCR promediada en el mes, o la tasa que una persona confirmó cuando al BCCR le faltan días. ${tasasUsadas}`],
    ["General", "Empresa que emite", `Odoo es ${[...sociedadOdoo.values()].join(", ") || "sin dato"} (por odooCompanyId). Mercury es ${sociedadMercury}. Smart Agro y Flywheel no facturan desde ninguno de los dos.`],
    ["1 Facturación", "De dónde sale", "FacturaOdoo (out_invoice y out_refund, publicadas, vigentes en la copia) y FacturaMercury (no canceladas). El tipo de servicio sale de la cuota de Nexus que anota el número de la factura."],
    ["1 Facturación", "Qué no incluye", "Facturas anuladas (cancel), facturas que desaparecieron de Odoo y las canceladas de Mercury. Mercury no lleva IVA: el total es el monto."],
    ["1 Facturación", "Qué no cuadra todavía", `«¿Tiene su cobro en Nexus?» es la conciliación de hoy (docs/conciliacion-2026-12-11.md): A ${porGrupo("A")}, A con duda ${porGrupo("A_DUDA")}, B ${porGrupo("B")}, C ${porGrupo("C")}, D ${porGrupo("D")}. Una factura reversada y la nota de crédito que la anula se marcan y no suman al total del mes (por ejemplo FAC/2026/0232, ₡11,5 M cargada como dólares, la anula la 0243). Odoo no copia qué nota anula qué factura: se emparejan por cliente, moneda y monto. ${[
      conFacturas.length
        ? `${conCuotas.length ? `En ${conFacturas.join(", ")}, l` : "L"}o facturado del punto de equilibrio (hoja 6, y al pie de esta hoja mes a mes) sale de estas mismas facturas, en el mes de la factura: el servicio y, ${licenciasCuentan ? "como las licencias cuentan, las licencias" : "si contaran, las licencias (hoy no cuentan: solo la parte de servicio)"}. Las comisiones con factura van en Aliados (son la misma plata que la comisión) y lo que no es venta (entre sociedades) no cuenta. El pie dice cuánto va a cada línea.`
        : "",
      conCuotas.length
        ? `${conFacturas.length ? `En ${conCuotas.join(", ")}, l` : "L"}o facturado del punto de equilibrio (hoja 6, y al pie de esta hoja mes a mes) no es la suma de estas facturas: cuenta las cuotas de Nexus, sin las facturas que no tienen la suya (grupos B y C) ni las que no son venta (D); una cuota cobrada cuenta en el mes del pago y no en el de la factura; y de los contratos con licencias revendidas cuenta solo la parte de servicio (${[...reportes.values()][0]?.licencias.modo === "SOLO_SERVICIO" ? "así está decidido hoy" : "hoy se cuenta el ingreso entero"}).`
        : "",
    ].filter(Boolean).join(" ")}`],
    ["2 Pagos recibidos", "De dónde sale", `Odoo: el pago con que se concilió cada factura (día y diario), leído de Odoo por XML-RPC, como «Lo pagado».${avisoOdoo ? ` ⚠ ${avisoOdoo}` : ""} Mercury: el día del cobro en Nexus; si no hay, el día en que la copia de Mercury la vio pagada (aproximado: no entra al promedio). Nexus: los cobros marcados cobrados que no tienen factura en Odoo o Mercury.`],
    [
      "2 Pagos recibidos",
      "Por qué suma más que «Cobrado»",
      conFacturas.length
        ? `Los pagos son lo que entró al banco, con IVA. ${conCuotas.length ? `En ${conFacturas.join(", ")}, e` : "E"}l «Cobrado» del punto de equilibrio son estos mismos pagos de Odoo y Mercury, en el día de cada pago y sin IVA (la columna «Sin IVA en US$»), también los de facturas de 2025; sin los de las comisiones con factura (van en Aliados) ni los de lo que no es venta${licenciasCuentan ? "" : ", y sin la parte de licencias"}. Los cobros de Nexus sin factura no entran, y lo que Odoo o Mercury da por pagado sin un pago con su día tampoco: no se le inventa un mes.${conCuotas.length ? ` En ${conCuotas.join(", ")}, el «Cobrado» cuenta solo las cuotas de Nexus, sin IVA.` : ""}`
        : "Los pagos son lo que entró al banco: con IVA, también de facturas que no tienen su cuota en Nexus (los grupos A a D de la conciliación, sobre todo kölbi y JUDESUR) y de facturas de 2025. El «Cobrado» del punto de equilibrio cuenta solo las cuotas de Nexus, sin IVA. La columna «Sin IVA en US$» quita el IVA en la proporción de la factura.",
    ],
    ["2 Pagos recibidos", "Qué no incluye", "Pagos de facturas de Odoo anteriores al año previo al período. Una factura aplicada con nota de crédito aparece, pero no es plata: no suma al total ni al promedio."],
    ["2 Pagos recibidos", "Qué no cuadra todavía", "El banco de Mercury es la cuenta de la LLC (no se sabe cuál de sus cuentas sin cruzar el depósito). La hoja 2c trae las entradas de banco para cruzarlas; la copia de Odoo solo trae líneas de extracto desde agosto de 2026."],
    ["2b Días de cobro", "Cómo se calcula", "Días entre la fecha de la factura y la del pago, por pago. Promedio simple y ponderado por el monto en US$. Solo pagos con fecha exacta y que son plata."],
    ["3 Por cobrar hoy", "De dónde sale", "Odoo: facturas publicadas con saldo pendiente (montoResidual) y su fecha de vencimiento. Mercury: facturas sin pagar con su dueDate. Las notas de crédito sin aplicar van en negativo."],
    ["3 Por cobrar hoy", "Contra entrega", "Si la cuota de Nexus de esa factura es contra entrega y no se entregó, no vence por tiempo: va sin días de vencida. Entregada, vence a los días de crédito de la cuenta desde la entrega."],
    ["3 Por cobrar hoy", "Qué no cuadra todavía", "Una factura de Odoo «en proceso de pago» ya no tiene saldo y no aparece. Lo pendiente de Odoo es el saldo de Odoo, no el de Nexus."],
    ["4 Gastos", "De dónde sale", "Las mismas líneas que suma el punto de equilibrio (cargarEgresosDelAnio): hasta septiembre de 2026 del Excel de egresos; desde octubre, de Nexus (los recurrentes sin salarios, los gastos del mes abiertos gasto por gasto, la planilla por quincena, los gastos financieros) más la reserva de aguinaldo (estimada: lo proyectado del año entre 12)."],
    ["4 Gastos", "Qué no cuadra todavía", `Los gastos de antes de septiembre de 2026 no están depurados (salen del Excel tal cual). Las comisiones a vendedores se pagan con la planilla: no son una línea aparte. ${difGasto.length ? `⚠ En ${difGasto.map((d) => d.periodo).join(", ")} las líneas no suman lo de la pantalla: la diferencia es el costo estimado de las licencias revendidas, que el reporte suma aparte.` : "Las líneas de cada mes suman lo mismo que la pantalla (diferencia menor a US$1)."} El mes en curso se proyecta en la pantalla con el piso: el total de la hoja es lo anotado hasta hoy.`],
    ["4 Gastos", "El piso", `El piso de hoy es US$${r2(piso).toLocaleString("es-CR")}: lo que cuestan los costos vigentes (salarios, herramientas y costos fijos activos) en un mes, más la reserva de aguinaldo. Es el titular de la pantalla.`],
    ["4 Gastos", "Por qué el piso no es US$39.831", "Hoy se dieron de baja dos salarios (Andrés y Liz, efectivos el 2026-12-10): el piso pasa de unos US$39.831 a lo que dice esta hoja. Los costos dados de baja ya no cuentan en el piso; sí cuentan en el gasto de los meses en que estuvieron."],
    ["5 Planilla", "De dónde sale", "CostoRecurrente de la categoría Salario (lo que Nexus usa para el piso), con su persona del equipo. Lo pagado sale del libro de planilla (PagoPlanilla) y las comisiones de CuotaComisionVendedor."],
    ["5 Planilla", "Qué no se sabe", "Ningún salario trae el salario base ni el factor de cargas: el monto es el total estimado que usa Nexus («sin dato» en esas columnas). La vía de pago (planilla CR, Ontop o LLC) no está anotada en Nexus: la columna «probable» la deduce del país de las notas y hay que confirmarla. «Hasta» es la fecha de baja (Andrés y Liz: 2026-12-10)."],
    ["6 Punto de equilibrio", "De dónde sale", "El mismo reporte que la pantalla (loadReporteAnual) con la recurrencia por cargar sumada a «Por facturar». Gasto del mes: real si el mes se cerró, registrado si pasó sin cerrar, proyectado desde el día 1 del mes en curso."],
    [
      "6 Punto de equilibrio",
      "Fuente de lo facturado",
      `${conFacturas.length ? `${conFacturas.join(", ")}: lo facturado, lo cobrado y lo por cobrar salen de las facturas de Odoo y Mercury y de sus pagos` : ""}${conFacturas.length && conCuotas.length ? "; " : ""}${conCuotas.length ? `${conCuotas.join(", ")}: salen de las cuotas de Nexus` : ""}. «Por facturar» son siempre las cuotas programadas que todavía no tienen factura; antes de 2026 todo sale de las cuotas. ${
        fuentePedida
          ? `⚠ Este Excel se armó con --fuente ${fuentePedida} para ver cómo quedaría: en Nexus la fuente es ${decisionFuente?.fuente === "FACTURAS" ? "las facturas" : "las cuotas"}.`
          : decisionFuente?.decididoPor
            ? `La fuente la eligió ${decisionFuente.decididoPor} el ${decisionFuente.decididoEn?.slice(0, 10)}, en Finanzas › Punto de equilibrio.`
            : "Nadie la cambió todavía: son las cuotas, como siempre."
      }`,
    ],
  ];
  const hojaComo: Hoja = { nombre: "Cómo se armó", nota: "De dónde sale cada hoja, qué no incluye y qué no cuadra todavía.", columnas: [{ titulo: "Hoja", ancho: 22 }, { titulo: "Tema", ancho: 24 }, { titulo: "Detalle", ancho: 140 }], filas: como };

  const libro = new ExcelJS.Workbook();
  libro.creator = "Nexus";
  libro.created = new Date();
  for (const h of [hojaComo, hoja1, hoja2, hoja2b, hoja2c, hoja3, hoja4, hoja5, hoja6]) escribirHoja(libro, h);
  libro.getWorksheet("Cómo se armó")!.getColumn(3).alignment = { wrapText: true, vertical: "top" };
  mkdirSync(dirname(salida), { recursive: true });
  await libro.xlsx.writeFile(salida);

  /* El resumen, sin salarios: va a la consola. */
  const usdDe = (filas: Valor[][], i: number) => r2(filas.reduce((n, f) => n + (typeof f[i] === "number" ? (f[i] as number) : 0), 0));
  console.log(`Excel: ${salida}`);
  console.log(`1 Facturación: ${filasFacturacion.length} documentos (${filasFacturacion.filter((f) => f[3] === "Nota de crédito").length} notas de crédito); sin IVA US$${usdDe(filasFacturacion.filter((f) => !f[14]), 10)} sin las reversadas ni sus notas; sin cobro en Nexus: A ${porGrupo("A")}, A con duda ${porGrupo("A_DUDA")}, B ${porGrupo("B")}, C ${porGrupo("C")}, D ${porGrupo("D")}.`);
  console.log(`2 Pagos recibidos: ${filasPagos.length} pagos, US$${totalPagosUsd} (sin IVA US$${totalPagosSinIva}); días de cobro de ${porCliente.size} clientes, promedio ${hoja2b.pie?.[0]?.[2] ?? "—"} (ponderado ${hoja2b.pie?.[0]?.[3] ?? "—"}); ${filasBanco.length} entradas de banco.`);
  console.log(`3 Por cobrar hoy: ${filasCxc.length} documentos, US$${usdDe(filasCxc, 8)} (${[...cxcPorMoneda].map(([m, v]) => `${m} ${v}`).join(" + ")}); ${filasCxc.filter((f) => String(f[10]).startsWith("vencida")).length} vencidas, ${filasCxc.filter((f) => String(f[10]).startsWith("contra entrega")).length} contra entrega.`);
  console.log(`4 Gastos: ${filasGasto.length} líneas; por mes (US$): ${cuadre.map((c) => `${c.periodo.slice(5)} ${r2(c.lineas)}${Math.abs(c.lineas - c.pantalla) > 1 ? ` (pantalla ${r2(c.pantalla)})` : ""}`).join(" · ")}; piso US$${r2(piso)}.`);
  console.log(`5 Planilla: ${filasPlanilla.length} personas (${salarios.filter((s) => s.finalizadoEl).length} con fecha de baja).`);
  console.log(`6 Punto de equilibrio: ${filasEq.length} meses; facturado US$${usdDe(filasEq, 3)}, cobrado US$${usdDe(filasEq, 4)}, gasto US$${usdDe(filasEq, 7)}.`);
  await prisma.$disconnect();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
