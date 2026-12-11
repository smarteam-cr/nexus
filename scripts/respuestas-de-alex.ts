/**
 * scripts/respuestas-de-alex.ts — LO QUE ALEX ARRIETA RESPONDIÓ EL 2026-12-11, PASADO A NEXUS EN SIMULACRO.
 *
 * Seis cambios de cobranza y de Finanzas que salen de sus respuestas a la conciliación de facturas de 2026
 * (docs/conciliacion-2026-12-11.md) y a las preguntas de la planilla. La planilla va aparte, en
 * scripts/planilla-desde-diciembre.ts. Cada sección se puede correr sola con `--solo=<sección>`:
 *
 *   aliados       Las facturas del grupo C que son COMISIONES («Esos clientes son correspondientes a comisiones»):
 *                 cada una como comisión de aliado (`ComisionPartner`), cobrada o por cobrar según Odoo o Mercury. Las
 *                 que ya están como comisión (Atom Chat, Cooby) se saltan.
 *   carrillo      La Municipalidad de Carrillo, la única del grupo C que es cliente («se le acaba de facturar»): crea la
 *                 empresa. La cuenta, el vínculo con Odoo y el cobro de la FAC/2026/0399 los hace después
 *                 scripts/cargar-cuenta-desde-odoo.ts (el comando sale impreso).
 *   multiquimica  Las cuotas de «Implementación multicuentas»: la de octubre es la INV-56 (pagada el 29 de octubre) y la
 *                 de noviembre la INV-74 (sin pagar). Las dos anotaban la INV-99, que es otra cosa (ver abajo).
 *   publimark     FAC/2026/0332 y 0334 de la cuenta de kölbi: «Sí, ya fueron pagadas». Se cobran con el día de pago de
 *                 Odoo, confirmadas por quien dice `--firma-de-cobro` (Alex).
 *   cemaco        La Fase 2 de Cemaco Costa Rica (venta ganada del 8 de diciembre, US$6.000): un servicio con cuatro
 *                 cuotas de US$1.500 contra entrega, que no se vencen por el paso del tiempo.
 *   smartagro     Los pagos de Smarteam LLC (Mercury) por Smart Agro: los dos a ABC Circle y la proforma de Delta
 *                 Diagnostica. Van a «Lo que se le pasa a Smart Agro» (inversión, fuera del punto de equilibrio) como
 *                 movimientos anotados entre sociedades.
 *
 * ⛔ POR DEFECTO ES UN SIMULACRO: la base se abre en solo lectura, Odoo y Mercury se leen y se imprime el plan.
 * Para escribir: `--apply`, `--firma=<correo de quien registra>` y `ALLOW_PROD_WRITE=1` (el guard respalda las tablas).
 * ⛔ Nada de esto escribe en Odoo, Mercury ni HubSpot.
 *
 * Uso (PowerShell, en la carpeta del proyecto):
 *   npx tsx scripts/respuestas-de-alex.ts                                   # todo, en simulacro
 *   npx tsx scripts/respuestas-de-alex.ts --solo=publimark,cemaco           # algunas secciones
 *   $env:ALLOW_PROD_WRITE="1"; npx tsx scripts/respuestas-de-alex.ts --solo=<…> --firma=<correo> --firma-de-cobro=<correo> --apply
 *
 * Se puede volver a correr: lo que ya está hecho se dice y se salta.
 */
import "dotenv/config";
import "./lib/permitir-server-only";

const QUIERE_ESCRIBIR = process.argv.includes("--apply");
/* ⚠ Antes de la primera consulta: `pg` lee PGOPTIONS al abrir cada conexión. Sin --apply la base no se puede escribir. */
if (!QUIERE_ESCRIBIR) {
  process.env.PGOPTIONS = [process.env.PGOPTIONS, "-c default_transaction_read_only=on -c statement_timeout=60000"].filter(Boolean).join(" ");
}

const SECCIONES = ["aliados", "carrillo", "multiquimica", "publimark", "cemaco", "smartagro"] as const;
type Seccion = (typeof SECCIONES)[number];
const FUENTE = "Alex Arrieta, 2026-12-11";

function arg(nombre: string): string | null {
  const x = process.argv.find((a) => a.startsWith(`--${nombre}=`));
  return x ? x.slice(nombre.length + 3).trim() || null : null;
}
const iso = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 10) : null);
const sumarDias = (f: string, n: number) => new Date(Date.parse(`${f}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const r2 = (n: number) => Math.round(n * 100) / 100;

/* ── Las facturas del grupo C que son comisiones (todas menos la de Carrillo) ───────────────────────────────────── */
const GRUPO_C_COMISIONES = [
  "FAC/2026/0202", "INV-11", "FAC/2026/0220", "FAC/2026/0222", "INV-21", "INV-26", "FAC/2026/0297", "INV-27", "INV-44",
  "FAC/2026/0358", "FAC/2026/0371", "FAC/2026/0374", "FAC/2026/0378", "INV-82", "FAC/2026/0389", "INV-88", "FAC/2026/0411",
];
/** El nombre corto de quien paga la comisión. Navis One Lab es como paga Cooby (su comisión de julio ya está así). */
const ALIADO_DE: Array<[RegExp, string]> = [
  [/B B CONSULTORES/i, "B B Consultores Artavia"],
  [/Atom Chat/i, "Atom Chat"],
  [/FRUITPOINT/i, "Fruitpoint"],
  [/INSIDER DIGITAL/i, "Insider Digital"],
  [/Navis One Lab/i, "Cooby"],
  [/AGRIKOVA/i, "Agrikova"],
  [/SOLIDARISTA/i, "Asociación Solidarista Finca Muelle"],
  [/CTA Soluciones/i, "CTA Soluciones"],
  [/DUORENTAN/i, "Duorentan"],
  [/ALPI[ÑN]A/i, "Alpiña"],
];

/* ── Multiquímica ──────────────────────────────────────────────────────────────────────────────────────────────── */
const MQ_CUOTA_OCTUBRE = "cmtua1fp8006y07lgi29zwyt6";
const MQ_CUOTA_NOVIEMBRE = "cmtua1fp8006z07lgcgf4h2x4";

/* ── Publimark (cuenta de kölbi) ───────────────────────────────────────────────────────────────────────────────── */
const PUBLIMARK = [
  { cobroId: "cmv666f7a0021f4ijy6s8ev9j", numero: "FAC/2026/0332" },
  { cobroId: "cmv666gl90025f4ijkkr5d2zr", numero: "FAC/2026/0334" },
];

/* ── Cemaco Fase 2 ─────────────────────────────────────────────────────────────────────────────────────────────── */
const CEMACO_CUENTA = "cmumvbucm000s07pb5qbna6eh";
const CEMACO_DEAL = "66277985126";
/** Una entrega por semana desde la venta (Alex: «estaban colocadas una por semana, y el servicio es un mes»). */
const CEMACO_FECHAS = ["2026-12-15", "2026-12-22", "2026-12-29", "2027-01-05"];

/* ── Smart Agro: lo que Smarteam LLC pagó por ella desde Mercury ──────────────────────────────────────────────── */
const SMARTAGRO_MOVIMIENTOS = ["cmurnpheq007907nvsl8pwwx3", "cmurnphf500h307nvf0xpfmf3", "cmxdvjs2801bl07qr4esdagy8"];

async function main() {
  const { prisma } = await import("@/lib/db/prisma");
  const { describirDestino, resolverApply } = await import("./lib/guard");
  const solo = (arg("solo") ?? SECCIONES.join(",")).split(",").map((s) => s.trim()) as Seccion[];
  const malas = solo.filter((s) => !SECCIONES.includes(s));
  if (malas.length) throw new Error(`--solo no conoce: ${malas.join(", ")}. Las secciones: ${SECCIONES.join(", ")}.`);
  const firma = arg("firma");
  const firmaDeCobro = arg("firma-de-cobro");
  const APPLY = resolverApply({
    tablas: ["ComisionPartner", "Client", "Cobro", "BitacoraCobro", "AlertaCobro", "ServicioContratado", "PlanDePago", "CuotaPlan", "MovimientoEntreSociedades"],
  });
  console.log(`Destino: ${describirDestino(process.env.DATABASE_URL)}`);
  console.log(`Secciones: ${solo.join(", ")}`);
  const hoy = new Date().toISOString().slice(0, 10);

  const cerrados = new Set((await prisma.cierreMes.findMany({ where: { estado: "CERRADO" }, select: { periodo: true } })).map((c) => c.periodo));
  const marcaMes = (f: string | null) => (f && cerrados.has(f.slice(0, 7)) ? `${f.slice(0, 7)} ⚠ CERRADO` : (f?.slice(0, 7) ?? "—"));

  type Paso = { seccion: Seccion; titulo: string; hacer: () => Promise<void> };
  const pasos: Paso[] = [];
  const yaHechos: string[] = [];
  const preguntas: string[] = [];
  /** Lo que cambia en cada mes, por sección: para la tabla de efectos. */
  const efectos: string[] = [];

  /* El transporte de Odoo (solo lectura), si alguna sección lo necesita. */
  let odoo: Awaited<ReturnType<typeof crearOdoo>> | null = null;
  async function crearOdoo() {
    const { crearTransporteXmlRpc, configDesdeEntorno } = await import("@/lib/cobranza/odoo/transporte-xmlrpc");
    const { fechasDePagoEnOdoo } = await import("@/lib/cobranza/odoo/fechas-de-pago");
    const t = crearTransporteXmlRpc({ ...configDesdeEntorno(), timeoutMs: 60_000 });
    return { fechas: (ids: number[]) => fechasDePagoEnOdoo(t, ids) };
  }
  const fechasOdoo = async (ids: number[]) => {
    odoo ??= await crearOdoo();
    return odoo.fechas(ids);
  };

  /* ═══ aliados ═══════════════════════════════════════════════════════════════════════════════════════════════════ */
  if (solo.includes("aliados")) {
    const { createComisionPartner } = await import("@/lib/cobranza/mutations");
    const { comisionPartnerCreateSchema } = await import("@/lib/cobranza/schema");
    const [odooFs, mercuryFs, comisiones, partners, decision] = await Promise.all([
      prisma.facturaOdoo.findMany({ where: { numero: { in: GRUPO_C_COMISIONES } }, select: { numero: true, odooMoveId: true, invoiceDate: true, montoNeto: true, moneda: true, paymentState: true, odooPartnerNombre: true, estadoEspejo: true } }),
      prisma.facturaMercury.findMany({ where: { numero: { in: GRUPO_C_COMISIONES } }, select: { numero: true, invoiceDate: true, monto: true, moneda: true, estado: true, clienteNombre: true, pagadaVistaEn: true, estadoEspejo: true } }),
      prisma.comisionPartner.findMany({ select: { partner: true, monto: true, moneda: true, fecha: true, facturaAliado: true } }),
      prisma.partnerComercial.findMany({ select: { id: true, nombre: true } }),
      prisma.decisionFinanzas.findUnique({ where: { clave: "aliados-cubren-piso" }, select: { valor: true } }).catch(() => null),
    ]);
    const pagosOdoo = await fechasOdoo(odooFs.filter((f) => f.paymentState === "paid" || f.paymentState === "in_payment").map((f) => f.odooMoveId));
    type Fila = { numero: string; fecha: string; monto: number; moneda: "USD" | "CRC"; pagada: boolean; fechaCobro: string | null; deDondeLaFecha: string; cliente: string };
    const filas: Fila[] = [];
    for (const f of odooFs) {
      if (f.estadoEspejo !== "VIGENTE") continue;
      const pagada = f.paymentState === "paid" || f.paymentState === "in_payment";
      const cobro = pagada ? (pagosOdoo.get(f.odooMoveId) ?? null) : null;
      filas.push({ numero: f.numero, fecha: iso(f.invoiceDate)!, monto: Number(f.montoNeto), moneda: f.moneda as "USD" | "CRC", pagada, fechaCobro: cobro, deDondeLaFecha: cobro ? "el pago en Odoo" : "—", cliente: f.odooPartnerNombre });
    }
    for (const f of mercuryFs) {
      if (f.estadoEspejo !== "VIGENTE" || f.estado === "Cancelled") continue;
      const pagada = f.estado === "Paid";
      let fechaCobro: string | null = null;
      let deDonde = "—";
      if (pagada) {
        if (f.pagadaVistaEn) {
          fechaCobro = iso(f.pagadaVistaEn);
          deDonde = "el día que la copia la vio pagada";
        } else {
          /* La entrada al banco por ese monto, en los 90 días siguientes a la factura. */
          const desde = iso(f.invoiceDate)!;
          const mov = await prisma.movimientoMercury.findFirst({
            where: { monto: f.monto, creadoEnMercury: { gte: new Date(`${desde}T00:00:00Z`), lte: new Date(`${sumarDias(desde, 90)}T23:59:59Z`) }, estado: { in: ["sent", "completed"] } },
            orderBy: { creadoEnMercury: "asc" },
            select: { posteadoEn: true, creadoEnMercury: true },
          });
          fechaCobro = mov ? iso(mov.posteadoEn ?? mov.creadoEnMercury) : desde;
          deDonde = mov ? "la entrada en Mercury por ese monto" : "⚠ la fecha de la factura (no se encontró la entrada)";
        }
      }
      filas.push({ numero: f.numero, fecha: iso(f.invoiceDate)!, monto: Number(f.monto), moneda: f.moneda as "USD" | "CRC", pagada, fechaCobro, deDondeLaFecha: deDonde, cliente: f.clienteNombre });
    }
    const faltan = GRUPO_C_COMISIONES.filter((n) => !filas.some((f) => f.numero === n));
    if (faltan.length) preguntas.push(`aliados: no están en las copias de Odoo o Mercury: ${faltan.join(", ")}.`);
    filas.sort((a, b) => a.fecha.localeCompare(b.fecha));
    const porMes = new Map<string, Record<string, number>>();
    console.log("\n═══ aliados · las facturas del grupo C que son comisiones");
    console.log(`   ¿Las comisiones de aliados cubren el piso? ${decision ? (decision.valor === "SI" ? "sí (decisión de dirección)" : "no (decisión de dirección)") : "sin decidir (manda la constante del código)"}`);
    for (const f of filas) {
      const aliado = ALIADO_DE.find(([re]) => re.test(f.cliente))?.[1] ?? f.cliente.slice(0, 80);
      const ya = comisiones.find(
        (c) =>
          c.facturaAliado === f.numero ||
          (Number(c.monto) === f.monto && c.moneda === f.moneda && Math.abs(Date.parse(iso(c.fecha)!) - Date.parse(f.fecha)) <= 75 * 86_400_000),
      );
      if (ya) {
        yaHechos.push(`aliados: ${f.numero} (${f.moneda} ${f.monto}) ya está como comisión de ${ya.partner} del ${iso(ya.fecha)}.`);
        continue;
      }
      const partnerId = partners.find((p) => p.nombre.localeCompare(aliado, "es", { sensitivity: "base" }) === 0)?.id ?? null;
      const datos = comisionPartnerCreateSchema.parse({
        partner: aliado,
        partnerId,
        concepto: `Comisión · factura ${f.numero}`.slice(0, 160),
        monto: f.monto,
        montoReal: true,
        facturaAliado: f.numero,
        moneda: f.moneda,
        fecha: f.fecha,
        estado: f.pagada ? "COBRADO" : "POR_COBRAR",
        fechaCobro: f.pagada ? f.fechaCobro : null,
        notas: `Factura que Smarteam emitió a ${f.cliente} por una comisión (${FUENTE}: «Esos clientes son correspondientes a comisiones»). Estaba en el grupo C de la conciliación de 2026.`,
      });
      /* El reporte cuenta la comisión de un aliado en el mes de su `fecha` (lib/cobranza/queries.ts), no en el del cobro. */
      const mes = f.fecha.slice(0, 7);
      const m = porMes.get(mes) ?? {};
      m[f.moneda] = r2((m[f.moneda] ?? 0) + f.monto);
      porMes.set(mes, m);
      pasos.push({
        seccion: "aliados",
        titulo: `COMISIÓN  ${aliado.padEnd(36)} ${f.numero.padEnd(14)} ${f.moneda} ${f.monto.toFixed(2).padStart(12)} · factura ${f.fecha} · ${f.pagada ? `cobrada ${f.fechaCobro} (${f.deDondeLaFecha})` : "por cobrar"}${partnerId ? "" : " · aliado nuevo (sin ficha)"}`,
        hacer: async () => {
          await createComisionPartner(datos, firma!);
        },
      });
    }
    for (const [mes, m] of [...porMes.entries()].sort()) {
      efectos.push(`aliados · ${marcaMes(`${mes}-01`)}: comisiones de aliados +${Object.entries(m).map(([mo, v]) => `${mo} ${v.toFixed(2)}`).join(" + ")}`);
    }
  }

  /* ═══ carrillo ══════════════════════════════════════════════════════════════════════════════════════════════════ */
  if (solo.includes("carrillo")) {
    console.log("\n═══ carrillo · la Municipalidad de Carrillo, cliente nuevo");
    const NOMBRE = "Municipalidad de Carrillo";
    const ya = await prisma.client.findMany({ where: { name: { contains: "Carrillo", mode: "insensitive" } }, select: { id: true, name: true } });
    const fichas = await prisma.odooPartnerVinculo.findMany({ where: { odooPartnerNombre: { contains: "CARRILLO", mode: "insensitive" } }, select: { odooPartnerId: true, cuentaId: true } });
    const facturas = await prisma.facturaOdoo.findMany({ where: { odooPartnerNombre: { contains: "CARRILLO", mode: "insensitive" } }, orderBy: { invoiceDate: "asc" }, select: { numero: true, invoiceDate: true, montoNeto: true, moneda: true, paymentState: true } });
    for (const f of facturas) console.log(`   en Odoo: ${f.numero} · ${iso(f.invoiceDate)} · ${f.moneda} ${Number(f.montoNeto).toFixed(2)} · ${f.paymentState}`);
    if (ya.length) {
      yaHechos.push(`carrillo: la empresa ya existe (${ya.map((c) => `${c.name} ${c.id}`).join(" · ")}).`);
    } else {
      pasos.push({
        seccion: "carrillo",
        titulo: `EMPRESA   ${NOMBRE} · cliente, sin empresa de HubSpot (la cuenta la abre el paso siguiente)`,
        hacer: async () => {
          await prisma.client.create({ data: { name: NOMBRE, kind: "CLIENTE", emailDomains: [], source: "manual" } });
        },
      });
    }
    const ids = fichas.map((f) => f.odooPartnerId).filter((x): x is number => x != null).sort((a, b) => a - b);
    console.log(`   Después (otro script, con su propio simulacro): npx tsx scripts/cargar-cuenta-desde-odoo.ts --empresa="${NOMBRE}" --fichas=${ids.join(",")} --anio=2026 --moneda=CRC --firma=<correo>`);
    const del2026 = facturas.filter((f) => iso(f.invoiceDate)!.startsWith("2026"));
    for (const f of del2026) efectos.push(`carrillo · ${marcaMes(iso(f.invoiceDate))}: facturado +${f.moneda} ${Number(f.montoNeto).toFixed(2)} (${f.numero}, sin pagar)`);
  }

  /* ═══ multiquimica ══════════════════════════════════════════════════════════════════════════════════════════════ */
  if (solo.includes("multiquimica")) {
    const { cambiarEstadoCobroTx } = await import("@/lib/cobranza/mutations");
    console.log("\n═══ multiquimica · las cuotas de «Implementación multicuentas»");
    const facturas = await prisma.facturaMercury.findMany({ where: { numero: { in: ["INV-55", "INV-56", "INV-74", "INV-99"] } }, select: { numero: true, invoiceDate: true, monto: true, estado: true, pagadaVistaEn: true } });
    for (const f of facturas.sort((a, b) => a.numero.localeCompare(b.numero, "es", { numeric: true })))
      console.log(`   Mercury ${f.numero} · ${iso(f.invoiceDate)} · USD ${Number(f.monto).toFixed(2)} · ${f.estado}${f.pagadaVistaEn ? ` (vista pagada el ${iso(f.pagadaVistaEn)})` : ""}`);
    console.log("   INV-55, INV-56 e INV-74 dicen «Implementación multicuentas» (1.627); la INV-99 dice «Implementación de CRM Octubre» y «… Noviembre» (1.626,67 cada una).");
    const inv56 = facturas.find((f) => f.numero === "INV-56");
    const cambios = [
      { id: MQ_CUOTA_OCTUBRE, numero: "INV-56", fechaEmision: "2026-10-09", cobrar: inv56?.estado === "Paid" ? (iso(inv56.pagadaVistaEn) ?? null) : null },
      { id: MQ_CUOTA_NOVIEMBRE, numero: "INV-74", fechaEmision: "2026-11-09", cobrar: null as string | null },
    ];
    for (const c of cambios) {
      const cobro = await prisma.cobro.findUnique({ where: { id: c.id }, select: { periodo: true, monto: true, estado: true, numeroFactura: true, fechaEmision: true, fechaCobro: true } });
      if (!cobro) {
        preguntas.push(`multiquimica: la cuota ${c.id} ya no existe.`);
        continue;
      }
      const listo = cobro.numeroFactura === c.numero && iso(cobro.fechaEmision) === c.fechaEmision && (c.cobrar ? cobro.estado === "COBRADO" : true);
      if (listo) {
        yaHechos.push(`multiquimica: la cuota de ${cobro.periodo} ya anota ${c.numero}.`);
        continue;
      }
      pasos.push({
        seccion: "multiquimica",
        titulo: `CUOTA     ${cobro.periodo} · USD ${Number(cobro.monto).toFixed(2)} · ${cobro.numeroFactura ?? "—"} → ${c.numero}, facturada el ${c.fechaEmision}${c.cobrar ? `, cobrada el ${c.cobrar}` : ", por cobrar"} (antes: ${cobro.estado}, emitida ${iso(cobro.fechaEmision) ?? "—"})`,
        hacer: async () => {
          await prisma.$transaction((tx) =>
            cambiarEstadoCobroTx(tx, c.id, { numeroFactura: c.numero, fechaEmision: c.fechaEmision, ...(c.cobrar ? { estado: "COBRADO" as const, fechaCobro: c.cobrar } : {}) }, firma!),
          );
        },
      });
      efectos.push(`multiquimica · ${marcaMes(c.fechaEmision)}: facturado +USD ${Number(cobro.monto).toFixed(2)} (sale de ${marcaMes(iso(cobro.fechaEmision))})${c.cobrar ? ` · cobrado +USD ${Number(cobro.monto).toFixed(2)} en ${marcaMes(c.cobrar)}` : ""}`);
    }
    preguntas.push(
      "multiquimica: la INV-99 (USD 3.253,34, sin pagar) cobra «Implementación de CRM» de octubre y noviembre. ¿Es un servicio aparte que falta en Nexus, o reemplaza a la INV-56 (ya pagada) y a la INV-74? Con la respuesta se le arma su servicio o se anula la que sobra.",
    );
  }

  /* ═══ publimark ═════════════════════════════════════════════════════════════════════════════════════════════════ */
  if (solo.includes("publimark")) {
    const { cambiarEstadoCobroTx } = await import("@/lib/cobranza/mutations");
    console.log("\n═══ publimark · FAC/2026/0332 y 0334 (cuenta de kölbi), pagadas según Alex");
    const fs = await prisma.facturaOdoo.findMany({ where: { numero: { in: PUBLIMARK.map((p) => p.numero) } }, select: { numero: true, odooMoveId: true, paymentState: true, montoNeto: true } });
    const pagos = await fechasOdoo(fs.map((f) => f.odooMoveId));
    for (const p of PUBLIMARK) {
      const f = fs.find((x) => x.numero === p.numero);
      const cobro = await prisma.cobro.findUnique({ where: { id: p.cobroId }, select: { cuentaId: true, periodo: true, monto: true, moneda: true, estado: true, numeroFactura: true } });
      if (!f || !cobro) {
        preguntas.push(`publimark: no encuentro ${p.numero} o su cobro.`);
        continue;
      }
      if (cobro.estado === "COBRADO") {
        yaHechos.push(`publimark: ${p.numero} ya está cobrada.`);
        continue;
      }
      const fecha = pagos.get(f.odooMoveId) ?? null;
      if (!fecha) {
        preguntas.push(`publimark: Odoo no da el día de pago de ${p.numero} (estado ${f.paymentState}).`);
        continue;
      }
      pasos.push({
        seccion: "publimark",
        titulo: `COBRO     ${p.numero} · ${cobro.moneda} ${Number(cobro.monto).toFixed(2)} · ${cobro.estado} → COBRADO el ${fecha} (pago en Odoo) · confirma ${firmaDeCobro ?? "<--firma-de-cobro>"}`,
        hacer: async () => {
          await prisma.$transaction(async (tx) => {
            await cambiarEstadoCobroTx(tx, p.cobroId, { estado: "COBRADO", fechaCobro: fecha }, firmaDeCobro!);
            await tx.bitacoraCobro.create({
              data: {
                cuentaId: cobro.cuentaId,
                cobroId: p.cobroId,
                tipo: "NOTA",
                contenido: `${p.numero}: ${FUENTE} confirmó que fue pagada («Sí, ya fueron pagadas»). Se cobra con el día de pago de Odoo (${fecha}); se había sacado de Cobrado el 16 de octubre.`,
                usuarioEmail: firma,
              },
            });
          });
        },
      });
      efectos.push(`publimark · ${marcaMes(fecha)}: cobrado +${cobro.moneda} ${Number(cobro.monto).toFixed(2)} (${p.numero})`);
    }
  }

  /* ═══ cemaco ════════════════════════════════════════════════════════════════════════════════════════════════════ */
  if (solo.includes("cemaco")) {
    const { createServicio, setPlanActivo, generateCobros } = await import("@/lib/cobranza/mutations");
    const { servicioCreateSchema, planPutSchema } = await import("@/lib/cobranza/schema");
    console.log("\n═══ cemaco · la Fase 2 de Cemaco Costa Rica");
    const venta = await prisma.ventaGanada.findUnique({ where: { hubspotDealId: CEMACO_DEAL }, select: { nombre: true, fechaCierre: true, monto: true, moneda: true, clientId: true } });
    const cuenta = await prisma.cuentaFinanciera.findUnique({ where: { id: CEMACO_CUENTA }, select: { clientId: true, client: { select: { name: true } }, servicios: { select: { id: true, descripcion: true, montoTotal: true } } } });
    if (!venta || !cuenta) {
      preguntas.push("cemaco: no encuentro la venta ganada o la cuenta de Cemaco Costa Rica.");
    } else if (venta.clientId !== cuenta.clientId) {
      preguntas.push(`cemaco: la venta «${venta.nombre}» no es de la empresa de la cuenta (${cuenta.client.name}).`);
    } else {
      console.log(`   Venta: ${venta.nombre} · cerrada ${iso(venta.fechaCierre)} · ${venta.moneda} ${Number(venta.monto)}`);
      const ya = cuenta.servicios.find((s) => s.descripcion?.includes(CEMACO_DEAL));
      if (ya) {
        yaHechos.push(`cemaco: la Fase 2 ya tiene servicio (${ya.id}).`);
      } else {
        const monto = Number(venta.monto);
        const cuota = r2(monto / CEMACO_FECHAS.length);
        const servicio = servicioCreateSchema.parse({
          tipoServicio: "OTRO",
          modalidad: "PROYECTO",
          montoTotal: monto,
          moneda: "USD",
          fechaInicioFacturacion: iso(venta.fechaCierre),
          duracionMeses: 1,
          descripcion: `Fase 2: Marketing (venta ganada en HubSpot ${CEMACO_DEAL}). Cuatro entregas, contra entrega.`,
        });
        const plan = planPutSchema.parse({
          template: "PERSONALIZADO",
          cuotas: CEMACO_FECHAS.map((fecha, i) => ({ orden: i + 1, base: "MONTO_FIJO", valor: cuota, offsetMeses: 0, fecha, contraEntrega: true, descripcion: `Entrega ${i + 1} de 4` })),
          notas: `Contra entrega: se cobra cuando Customer Success entrega, no por fecha (${FUENTE}: «Las entregas varían, aunque estaban colocadas una por semana, y el servicio es un mes»). Las fechas son las estimadas.`,
        });
        pasos.push({
          seccion: "cemaco",
          titulo: `SERVICIO  ${cuenta.client.name} · Fase 2 · USD ${monto} · 4 cuotas de USD ${cuota} contra entrega, estimadas ${CEMACO_FECHAS.join(", ")}`,
          hacer: async () => {
            const s = await createServicio(CEMACO_CUENTA, servicio);
            await setPlanActivo(s.id, plan);
            await generateCobros(s.id, firma!, hoy);
          },
        });
        for (const f of CEMACO_FECHAS) efectos.push(`cemaco · ${marcaMes(f)}: cuota contra entrega USD ${cuota} (se cobra al entregar; no vence)`);
      }
    }
  }

  /* ═══ smartagro ═════════════════════════════════════════════════════════════════════════════════════════════════ */
  if (solo.includes("smartagro")) {
    const { anotarMovimiento } = await import("@/lib/sociedades/server");
    console.log("\n═══ smartagro · lo que Smarteam LLC pagó por Smart Agro desde Mercury");
    const [llc, agro] = await Promise.all([
      prisma.sociedadPropia.findUnique({ where: { clave: "smarteam-llc" }, select: { id: true } }),
      prisma.sociedadPropia.findUnique({ where: { clave: "smartagro" }, select: { id: true } }),
    ]);
    const movs = await prisma.movimientoMercury.findMany({ where: { id: { in: SMARTAGRO_MOVIMIENTOS } }, orderBy: { creadoEnMercury: "asc" } });
    if (!llc || !agro) preguntas.push("smartagro: falta la sociedad smarteam-llc o smartagro.");
    for (const m of movs) {
      if (!llc || !agro) break;
      const fecha = iso(m.posteadoEn ?? m.creadoEnMercury)!;
      const monto = Math.abs(Number(m.monto));
      const concepto = `Pago desde Mercury a ${m.contraparteNombre ?? "—"}${m.memoExterno ? ` («${m.memoExterno}»)` : ""} por Smart Agro`.slice(0, 300);
      const ya = await prisma.movimientoEntreSociedades.findFirst({ where: { origen: "MANUAL", sociedadId: llc.id, contraparteId: agro.id, fecha: new Date(`${fecha}T00:00:00Z`), monto, estado: "VIGENTE" }, select: { id: true } });
      if (ya) {
        yaHechos.push(`smartagro: el pago del ${fecha} (USD ${monto}) ya está anotado.`);
        continue;
      }
      pasos.push({
        seccion: "smartagro",
        titulo: `PASE      ${fecha} · USD ${monto.toFixed(2).padStart(9)} · ${m.contraparteNombre}${m.memoExterno ? ` · «${m.memoExterno}»` : ""} (Smarteam LLC → Smart Agro)`,
        hacer: async () => {
          await anotarMovimiento({ acreedoraId: llc.id, deudoraId: agro.id, fecha, monto, moneda: "USD", concepto, factura: null }, firma!);
        },
      });
      efectos.push(`smartagro · ${fecha.slice(0, 7)}: «Lo que se le pasa a Smart Agro» +USD ${monto.toFixed(2)} (inversión: no toca el punto de equilibrio ni los egresos)`);
    }
  }

  /* ═══ Lo que se haría ═══════════════════════════════════════════════════════════════════════════════════════════ */
  if (yaHechos.length) {
    console.log(`\nYa hecho, se salta (${yaHechos.length}):`);
    for (const y of yaHechos) console.log(`   · ${y}`);
  }
  console.log(`\nLo que se haría (${pasos.length}):`);
  for (const p of pasos) console.log(`   ${p.titulo}`);
  if (efectos.length) {
    console.log("\nEn qué mes cae cada cambio (⚠ = mes cerrado: su número cambia y el cierre lo avisa):");
    for (const e of efectos) console.log(`   · ${e}`);
  }
  if (preguntas.length) {
    console.log(`\nPreguntas abiertas (${preguntas.length}):`);
    for (const q of preguntas) console.log(`   · ${q}`);
  }
  if (!APPLY) {
    console.log("\nSimulacro: no se escribió nada.");
    return;
  }
  if (!firma) throw new Error("Para aplicar hace falta --firma=<correo de quien registra>.");
  if (solo.includes("publimark") && pasos.some((p) => p.seccion === "publimark") && !firmaDeCobro) {
    throw new Error("Publimark se cobra con la firma de quien lo confirmó: --firma-de-cobro=<correo>.");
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
  .finally(async () => {
    const { prisma } = await import("@/lib/db/prisma");
    await prisma.$disconnect();
  });
