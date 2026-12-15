/**
 * lib/conector-claude/finanzas-server.ts — las lecturas de FINANZAS del conector de Claude (2026-12-15): lo que Alex
 * (CFO), Marco (CEO) y Elías le preguntan a Claude sobre la plata, contestado con los números de Nexus. SERVER-ONLY.
 *
 * ⛔ Las reglas, iguales para todas:
 *  - Cada una se define con `definirDeFinanzas` (./finanzas-acceso-server.ts): pide el permiso de la pantalla de donde
 *    salen sus números, y quien no lo tiene no la ve ni la puede usar. La prueba ./finanzas-guarda.test.ts lo exige.
 *  - Los números salen de los MISMOS cargadores que las pantallas (la cola de Cobranza, el reporte del punto de
 *    equilibrio, los saldos de «Dónde está la plata», las listas de Pendientes y de Conciliación). Lo que se arma
 *    encima está en ./finanzas-lecturas.ts, puro y probado.
 *  - Cada respuesta dice de dónde sale (`fuente`). El interruptor «Usar las facturas» decide lo facturado del punto de
 *    equilibrio; la cola de Cobranza siempre son las cuotas.
 *  - Los montos van con su moneda y nunca se suman dólares con colones.
 *  - Ninguna escribe: las que guardan están en ./finanzas-escrituras-server.ts.
 */
import "server-only";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { esquemaDesactualizado } from "@/lib/db/esquema";
import { crDateParts } from "@/lib/jobs/time";
import { getCuentaDetail, loadColaCobros, loadComisionesPartner, loadReporteAnual, type ColaCobroRow } from "@/lib/cobranza";
import { clasificarCobro, type GrupoCobro } from "@/lib/cobranza/antiguedad";
import { finQuincenaISO } from "@/lib/cobranza/engine";
import { quienNosDebe } from "@/lib/cobranza/quien-debe";
import { cargarUltimosContactos } from "@/lib/cobranza/quien-debe-server";
import { esNombreDeHubspot } from "@/lib/cobranza/comision-hubspot-server";
import { esEntradaDeCliente } from "@/lib/cobranza/mercury/espejo";
import { cargarDiferencias } from "@/lib/cobranza/odoo/servicio";
import { cargarDiferenciasMercury } from "@/lib/cobranza/mercury/servicio";
import { puedePorPersona } from "@/lib/auth/salarios-por-persona";
import { isCostosRole } from "@/lib/auth/cobranza-roles";
import { cargarSaldosDeBancos } from "@/lib/finanzas/caja/caja-server";
import { leerExtracto } from "@/lib/finanzas/caja/extracto-server";
import { NOMBRE_DEL_TIPO as NOMBRE_DEL_MOVIMIENTO, TIPOS_DE_MOVIMIENTO, type TipoDeMovimiento } from "@/lib/finanzas/caja/extracto";
import { cargarDocumentosDelAnio } from "@/lib/finanzas/documentos-server";
import { partesDeLaFactura } from "@/lib/finanzas/antes-y-despues";
import { cargarCuotasSinFactura } from "@/lib/finanzas/cuotas-sin-factura-server";
import { cargarCuentaDosVeces } from "@/lib/finanzas/cuenta-dos-veces-server";
import { cargarRecurrentesVendidos, lineasDeLosServicios } from "@/lib/finanzas/lo-recurrente-server";
import { cargarLicencias } from "@/lib/finanzas/licencias-server";
import { cargarPagosAHubspot } from "@/lib/finanzas/pagos-a-hubspot-server";
import { soloLosPagos } from "@/lib/finanzas/pagos-a-hubspot";
import { sinSalariosPorPersona } from "@/lib/finanzas/equilibrio-sin-salarios";
import { reporteConRecurrenciaProyectada } from "@/lib/finanzas/recurrencia-proyectada";
import { gastoDelMes } from "@/lib/finanzas/panorama";
import { pisoDe, respuestaDelAnio } from "@/lib/finanzas/lectura-equilibrio";
import { NOMBRE_DEL_TIPO as NOMBRE_DEL_TIPO_FIN, esTipoFinanzas, proponerTipo } from "@/lib/finanzas/tipo-de-servicio";
import { VENTA_QUE_CUENTA } from "@/lib/ventas/regla-de-lo-vendido";
import { cargarVentasSinServicio } from "@/lib/ventas/ventas-sin-servicio-server";
import type { ContextoDeNexus } from "@/lib/operaciones/contexto-server";
import type { Inconsistencia } from "@/lib/finanzas/inconsistencias";
import type { Resultado } from "./base-server";
import { calzaParaBuscar } from "./cuenta-por-nombre";
import { definirDeFinanzas } from "./finanzas-acceso-server";
import {
  cuentaDeCobroPorNombre,
  diarioDeLaCuenta,
  mensajeDeNingunaDeCobro,
  mensajeDeVariasDeCobro,
  monto,
  montosPorMoneda,
  recurrentePorTipo,
  sumarPorMoneda,
  tipoDeLineaDeOdoo,
  tipoDeMovimientoDeMercury,
  vendidoPorCliente,
  type CuentaDeCobro,
} from "./finanzas-lecturas";

const hoyDe = (ctx: ContextoDeNexus) => crDateParts(ctx.ahora).dateKey;
const fechaISO = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "La fecha va como AAAA-MM-DD.");
const mesISO = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "El mes va como AAAA-MM.");
const dia = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 10) : null);
const num = (d: { toString(): string } | null | undefined) => (d == null ? 0 : Number(d.toString()));

/** De dónde salen los números de Cobranza: las cuotas, siempre (la cola no lee las facturas). */
const FUENTE_COBRANZA = "Las cuotas de Cobranza (la cola, «Quién nos debe» y el cronograma de cada cuenta), como las ve la pantalla de Cobranza.";

/** Lo que pide de un cliente cada herramienta que es de una cuenta. */
const clienteDeCobro = z
  .string()
  .trim()
  .min(1)
  .max(120)
  .describe("El cliente: su nombre como lo dijo la persona («RC Inmobiliaria»), o el id de su cuenta de Cobranza. Si el nombre calza con varias, Nexus responde cuáles.");

/** Las cuentas de Cobranza, para buscarlas por el nombre del cliente. */
async function cuentasDeCobro(): Promise<CuentaDeCobro[]> {
  const filas = await prisma.cuentaFinanciera.findMany({ select: { id: true, clientId: true, tipo: true, client: { select: { name: true } } } });
  return filas.map((c) => ({ id: c.id, clientId: c.clientId, nombre: c.client.name, tipo: c.tipo }));
}

/** La cuenta de Cobranza que pidió la persona, o la respuesta que dice cuáles calzan (o que ninguna). */
export async function laCuentaDeCobro(pedida: string, opciones: { exacto?: boolean } = {}): Promise<CuentaDeCobro | Resultado> {
  const r = cuentaDeCobroPorNombre(pedida, await cuentasDeCobro(), opciones);
  if (r.tipo === "una") return r.cuenta;
  if (r.tipo === "varias") return { ok: false, texto: mensajeDeVariasDeCobro(pedida, r.cuentas, !!opciones.exacto) };
  return { ok: false, texto: mensajeDeNingunaDeCobro(pedida) };
}
const esRespuesta = (x: CuentaDeCobro | Resultado): x is Resultado => "ok" in x;

const cuota = (r: ColaCobroRow) => ({
  cliente: r.clienteNombre,
  servicio: r.servicioDescripcion ?? r.servicioTipo,
  periodo: r.periodo,
  fecha: r.fechaProgramada,
  monto: monto(r.monto, r.moneda),
  ...(r.fechaEmision ? { facturada: r.fechaEmision, numero: r.numeroFactura ?? undefined } : {}),
  ...(r.promesaPago ? { promesaDePago: r.promesaPago } : {}),
});

const VENCIDOS: ReadonlySet<GrupoCobro> = new Set<GrupoCobro>(["d0_30", "d31_60", "d61_90", "d90mas"]);
const TOPE_DE_FILAS = 40;

// ── Facturación y cobranza ──────────────────────────────────────────────────────

export const FINANZAS_COBROS = definirDeFinanzas({
  nombre: "finanzas_cobros",
  titulo: "Qué facturar y qué cobrar",
  guarda: "cobranza",
  descripcion:
    "Lo que toca facturar (las cuotas sin factura hasta una fecha: por defecto, el fin de esta quincena; para «mañana», pasa esa fecha), las facturas por cobrar (cuántas, el total y lo vencido, del mes y de todo) y quién nos debe (cuánto y desde cuándo, cliente por cliente). Con `cliente`, solo ese. Son los números de la pantalla de Cobranza.",
  entrada: z.object({
    que: z.enum(["todo", "por_facturar", "por_cobrar", "quien_debe"]).optional().describe("Qué parte: todo (por defecto), por_facturar, por_cobrar o quien_debe."),
    hasta: fechaISO.optional().describe("Para por_facturar: hasta qué día, AAAA-MM-DD (por defecto, el fin de esta quincena)."),
    cliente: z.string().trim().min(1).max(120).optional().describe("Solo los clientes cuyo nombre tiene estas palabras."),
  }),
  async leer(ctx, e) {
    const hoy = hoyDe(ctx);
    const que = e.que ?? "todo";
    const cola = (await loadColaCobros(hoy)).filter((r) => !e.cliente || calzaParaBuscar(e.cliente, r.clienteNombre));
    const datos: Record<string, unknown> = { hoy, fuente: FUENTE_COBRANZA };

    if (que === "todo" || que === "por_facturar") {
      const hasta = e.hasta ?? finQuincenaISO(hoy);
      // Sin factura y con su día hasta `hasta`. Un contra entrega sin entregar no se factura todavía (como la cola).
      const sinFactura = cola.filter((r) => !r.fechaEmision && r.fechaProgramada <= hasta && !(r.contraEntrega && !r.entregadoEn));
      const porCliente = new Map<string, ColaCobroRow[]>();
      for (const r of sinFactura) porCliente.set(r.cuentaId, [...(porCliente.get(r.cuentaId) ?? []), r]);
      datos.porFacturar = {
        hasta,
        cuotas: sinFactura.length,
        total: montosPorMoneda(sumarPorMoneda(sinFactura)),
        atrasadas: {
          cuotas: sinFactura.filter((r) => r.fechaProgramada < hoy).length,
          total: montosPorMoneda(sumarPorMoneda(sinFactura.filter((r) => r.fechaProgramada < hoy))),
          nota: "Su día ya pasó y no tienen factura: no es mora del cliente, falta facturar.",
        },
        clientes: [...porCliente.values()]
          .sort((a, b) => a[0].fechaProgramada.localeCompare(b[0].fechaProgramada))
          .slice(0, TOPE_DE_FILAS)
          .map((rs) => ({
            cliente: rs[0].clienteNombre,
            cuentaId: rs[0].cuentaId,
            tipoDeCuenta: rs[0].tipoCuenta === "INTERNACIONAL" ? "internacional (Mercury)" : "nacional (Odoo)",
            total: montosPorMoneda(sumarPorMoneda(rs)),
            cuotas: rs.map(cuota),
          })),
        ...(porCliente.size > TOPE_DE_FILAS ? { masClientes: porCliente.size - TOPE_DE_FILAS } : {}),
      };
    }

    if (que === "todo" || que === "por_cobrar") {
      const facturadas = cola.filter((r) => !!r.fechaEmision);
      const grupo = new Map(facturadas.map((r) => [r.id, clasificarCobro(r, hoy)]));
      const vencidas = facturadas.filter((r) => VENCIDOS.has(grupo.get(r.id)!));
      const delMes = facturadas.filter((r) => r.fechaProgramada.slice(0, 7) === hoy.slice(0, 7));
      const deLaQuincena = cola.filter((r) => clasificarCobro(r, hoy) === "quincena");
      datos.porCobrar = {
        facturas: facturadas.length,
        total: montosPorMoneda(sumarPorMoneda(facturadas)),
        vencidas: { facturas: vencidas.length, total: montosPorMoneda(sumarPorMoneda(vencidas)) },
        delMes: { mes: hoy.slice(0, 7), facturas: delMes.length, total: montosPorMoneda(sumarPorMoneda(delMes)), nota: "Facturadas y sin cobrar cuya cuota es de este mes." },
        estaQuincena: {
          cuotas: deLaQuincena.length,
          total: montosPorMoneda(sumarPorMoneda(deLaQuincena)),
          nota: "La tarjeta «Por cobrar esta quincena» de Cobranza: lo que toca cobrar hasta el fin de la quincena y no está vencido.",
        },
        nota: "Una factura vencida tiene su crédito consumido (la regla del semáforo de Cobranza). CRC y USD nunca se suman.",
      };
    }

    if (que === "todo" || que === "quien_debe") {
      const contactos = await cargarUltimosContactos(cola.map((c) => c.cuentaId));
      const { filas, totales } = quienNosDebe(cola, hoy, new Map(Object.entries(contactos)));
      datos.quienDebe = {
        totales: Object.fromEntries(
          Object.entries(totales).map(([moneda, t]) => [
            moneda,
            { vencido: monto(t.vencido, moneda), porVencer: monto(t.porVencer, moneda), faltaFacturar: monto(t.faltaFacturar, moneda), clientesConVencido: t.clientesConVencido },
          ]),
        ),
        clientes: filas.slice(0, TOPE_DE_FILAS).map((f) => ({
          cliente: f.cliente,
          cuentaId: f.cuentaId,
          vencido: montosPorMoneda(Object.fromEntries(Object.entries(f.montos).map(([m, x]) => [m, x.vencido]))),
          porVencer: montosPorMoneda(Object.fromEntries(Object.entries(f.montos).map(([m, x]) => [m, x.porVencer]))),
          faltaFacturar: montosPorMoneda(Object.fromEntries(Object.entries(f.montos).map(([m, x]) => [m, x.faltaFacturar]))),
          debeDesde: f.debeDesde,
          diasDeLaMasVieja: f.debeDesde ? f.diasMasViejo : undefined,
          promesa: f.promesa ?? undefined,
          ultimoContacto: f.ultimoContacto ?? undefined,
        })),
        ...(filas.length > TOPE_DE_FILAS ? { masClientes: filas.length - TOPE_DE_FILAS } : {}),
        nota: "«Vencido» ya pasó su crédito; «por vencer» está facturado y en plazo; «falta facturar» es atraso de Smarteam, no del cliente.",
      };
    }
    return { ok: true, datos };
  },
});

export const FINANZAS_CUENTA = definirDeFinanzas({
  nombre: "finanzas_cuenta",
  titulo: "La cuenta de cobro de un cliente",
  guarda: "cobranza",
  descripcion:
    "Todo lo de cobro de un cliente: sus servicios, el último mes facturado, la última cuota que tiene programada (con su nota), lo pendiente, si está marcado incobrable, y sus facturas de este año con cuánto es servicio de Smarteam y cuánto licencia (las facturas que juntan las dos, como kölbi). Son los números del cronograma de la cuenta en Cobranza.",
  entrada: z.object({ cliente: clienteDeCobro }),
  async leer(ctx, e) {
    const c = await laCuentaDeCobro(e.cliente);
    if (esRespuesta(c)) return c;
    const hoy = hoyDe(ctx);
    const [d, documentos, licencias] = await Promise.all([getCuentaDetail(c.id), cargarDocumentosDelAnio(Number(hoy.slice(0, 4)), hoy, "USD"), cargarLicencias()]);
    if (!d) return { ok: false, texto: mensajeDeNingunaDeCobro(e.cliente) };
    const cobros = d.servicios.flatMap((s) => s.cobros.map((x) => ({ ...x, servicio: s.descripcion ?? s.tipoServicio })));
    const porPeriodo = (a: (typeof cobros)[number], b: (typeof cobros)[number]) => a.periodo.localeCompare(b.periodo) || a.fechaProgramada.localeCompare(b.fechaProgramada);
    const fila = (x: (typeof cobros)[number]) => ({
      servicio: x.servicio,
      periodo: x.periodo,
      fecha: x.fechaProgramada,
      monto: monto(x.monto, x.moneda),
      estado: x.estado === "COBRADO" ? "cobrada" : x.fechaEmision ? "facturada, sin cobrar" : "programada, sin facturar",
      ...(x.fechaEmision ? { facturadaEl: x.fechaEmision } : {}),
      ...(x.numeroFactura ? { numero: x.numeroFactura } : {}),
      ...(x.fechaCobro ? { cobradaEl: x.fechaCobro } : {}),
      ...(x.promesaPago ? { promesaDePago: x.promesaPago } : {}),
      ...(x.notas ? { nota: x.notas } : {}),
    });
    const facturadas = cobros.filter((x) => !!x.fechaEmision).sort(porPeriodo);
    const cobradas = cobros.filter((x) => !!x.fechaCobro).sort((a, b) => a.fechaCobro!.localeCompare(b.fechaCobro!));
    const pendientes = cobros.filter((x) => x.estado !== "COBRADO").sort(porPeriodo);
    const ultima = [...cobros].sort(porPeriodo).at(-1);
    const licencia = licencias.filter((l) => l.cuentaId === c.id);
    const docs = documentos.documentos.filter((x) => x.cuentaId === c.id).sort((a, b) => a.fechaISO.localeCompare(b.fechaISO));
    // Las facturas del año que ninguna cuota nombra (por su número): con «Usar las facturas» apagado, Nexus no las cuenta.
    const numerosEnCuotas = new Set(cobros.flatMap((x) => (x.numeroFactura ? [x.numeroFactura.trim()] : [])));
    const facturas = docs.filter((x) => !x.esNota);
    const ultimaFactura = facturas.at(-1);
    const sinCuota = facturas.filter((x) => !numerosEnCuotas.has(x.numero.trim()));
    return {
      ok: true,
      datos: {
        cliente: d.clienteNombre,
        cuentaId: d.id,
        tipoDeCuenta: d.tipo === "INTERNACIONAL" ? "internacional (se factura en Mercury)" : "nacional (se factura en Odoo)",
        moneda: d.moneda,
        creditoDias: d.creditoDias,
        ...(d.excluidaOperacion ? { fueraDeLaOperacion: "Esta cuenta no se cobra como las demás (está fuera de la operación)." } : {}),
        incobrable: d.incobrable
          ? { desde: d.incobrable.en.slice(0, 10), laMarco: d.incobrable.por, motivo: d.incobrable.motivo, nota: "No cuenta en lo por cobrar, la cola, la caja ni lo comprometido; su monto va aparte, en «Incobrable»." }
          : null,
        servicios: d.servicios.map((s) => ({
          servicio: s.descripcion ?? s.tipoServicio,
          modalidad: s.modalidad === "RECURRENTE" ? "mensual" : "por proyecto",
          monto: monto(s.montoTotal, s.moneda),
          estado: s.estado.toLowerCase(),
          desde: s.fechaInicioFacturacion,
          ...(s.duracionMeses ? { meses: s.duracionMeses } : {}),
          ...(s.contratoFin ? { finDelContrato: s.contratoFin } : {}),
        })),
        ultimoMesFacturado: facturadas.length ? fila(facturadas.at(-1)!) : null,
        ultimaCobrada: cobradas.length ? fila(cobradas.at(-1)!) : null,
        ultimaCuotaProgramada: ultima ? fila(ultima) : null,
        ultimaFactura: ultimaFactura
          ? {
              numero: ultimaFactura.numero,
              fecha: ultimaFactura.fechaISO,
              monto: monto(ultimaFactura.neto, ultimaFactura.moneda),
              ...(ultimaFactura.porCobrar > 0 ? { porCobrarEnDolares: monto(ultimaFactura.porCobrar, "USD") } : {}),
              de: ultimaFactura.fuente === "MERCURY" ? "Mercury" : "Odoo",
            }
          : null,
        ...(sinCuota.length
          ? {
              facturasSinCuota: {
                cuantas: sinCuota.length,
                numeros: sinCuota.slice(-10).map((x) => `${x.numero} (${x.fechaISO}, ${monto(x.neto, x.moneda)})`),
                nota: "Están en Odoo o Mercury pero ninguna cuota de Cobranza las nombra: el «último mes facturado» y lo pendiente salen de las cuotas y no las cuentan. Se revisan en Finanzas › Conciliación.",
              },
            }
          : {}),
        pendientes: { cuotas: pendientes.length, total: montosPorMoneda(sumarPorMoneda(pendientes)), primeras: pendientes.slice(0, 24).map(fila) },
        licencias: licencia.length
          ? licencia.map((l) => ({
              proveedor: l.proveedor,
              contrato: monto(l.montoContrato, l.moneda),
              deEsoEsServicio: monto(l.montoServicio, l.moneda),
              deEsoEsLicencia: monto(l.montoContrato - l.montoServicio, l.moneda),
              desde: l.desde,
              hasta: l.hasta,
            }))
          : undefined,
        facturasDelAnio: docs.slice(-24).map((x) => {
          const p = partesDeLaFactura(x);
          return {
            numero: x.numero,
            fecha: x.fechaISO,
            ...(x.esNota ? { notaDeCredito: true } : {}),
            monto: monto(x.neto, x.moneda),
            ...(p.licencias > 0
              ? { servicio: monto(x.neto * p.servicio, x.moneda), licencia: monto(x.neto * p.licencias, x.moneda) }
              : {}),
            ...(x.porCobrar > 0 ? { porCobrarEnDolares: monto(x.porCobrar, "USD") } : {}),
            clase: x.porque,
          };
        }),
        fuente: `${FUENTE_COBRANZA} Las facturas del año, de la copia de Odoo y de Mercury (lo por cobrar de cada una, en dólares al tipo de cambio de su mes); la parte de licencia, del contrato de licencias de la cuenta.`,
      },
    };
  },
});

export const FINANZAS_VENDIDO_SIN_FACTURAR = definirDeFinanzas({
  nombre: "finanzas_vendido_sin_facturar",
  titulo: "Lo vendido que no se está facturando",
  guarda: "cobranzaEditar",
  descripcion:
    "Lo vendido en HubSpot que todavía no tiene cómo facturarse en Nexus: las ventas ganadas sin un servicio en Cobranza, y las líneas mensuales vendidas que no se volvieron un servicio recurrente. Son las listas de Finanzas › Pendientes; ahí se decide cada una.",
  entrada: z.object({ cliente: z.string().trim().min(1).max(120).optional().describe("Solo los clientes cuyo nombre tiene estas palabras.") }),
  async leer(ctx, e) {
    const hoy = hoyDe(ctx);
    const [ventas, recurrentes] = await Promise.all([cargarVentasSinServicio(hoy), cargarRecurrentesVendidos(hoy)]);
    const delCliente = (n: string | null) => !e.cliente || calzaParaBuscar(e.cliente, n ?? "");
    const sinServicio = ventas.pendientes.filter((v) => delCliente(v.clienteNombre));
    const mensuales = recurrentes.pendientes.filter((r) => delCliente(r.clienteNombre));
    return {
      ok: true,
      datos: {
        ventasSinServicio: {
          ventas: sinServicio.length,
          total: monto(sinServicio.reduce((s, v) => s + v.monto, 0), "USD"),
          lista: sinServicio.slice(0, TOPE_DE_FILAS).map((v) => ({
            venta: v.nombre,
            cliente: v.clienteNombre ?? "sin empresa en Nexus",
            cerrada: v.fechaCierre,
            monto: monto(v.monto, "USD"),
            ...(v.pregunta ? { pregunta: v.pregunta.texto } : {}),
          })),
          nota: "Ventas ganadas que no están amarradas a ningún servicio de Cobranza (en dólares, como las da HubSpot).",
        },
        mensualesSinServicio: {
          lineas: mensuales.length,
          porMes: montosPorMoneda(sumarPorMoneda(mensuales.map((r) => ({ monto: r.montoMensual, moneda: r.moneda })))),
          lista: mensuales.slice(0, TOPE_DE_FILAS).map((r) => ({
            cliente: r.clienteNombre ?? "sin empresa en Nexus",
            venta: r.venta,
            linea: r.linea,
            tipo: NOMBRE_DEL_TIPO_FIN[r.tipo],
            porMes: monto(r.montoMensual, r.moneda),
            ...(r.plazoMeses ? { meses: r.plazoMeses } : {}),
            desdeSugerido: r.desdeSugerido,
            ...(r.conCuenta ? {} : { sinCuentaDeCobro: true }),
          })),
          nota: "Líneas de venta que se cobran cada mes y no se volvieron un servicio recurrente en Cobranza.",
        },
        fuente: "Finanzas › Pendientes: «Ventas sin servicio» y «Lo recurrente vendido», con las ventas ganadas de HubSpot.",
      },
    };
  },
});

// ── Incobrables ─────────────────────────────────────────────────────────────────

export const FINANZAS_INCOBRABLES = definirDeFinanzas({
  nombre: "finanzas_incobrables",
  titulo: "Las cuentas incobrables",
  guarda: "cobranza",
  descripcion:
    "Las cuentas marcadas incobrables en Cobranza: desde cuándo, quién las marcó y por qué, y lo que quedó sin cobrar (facturado y por facturar), con el total. Ese monto no cuenta en lo por cobrar ni en lo comprometido: va aparte, en «Incobrable», en el punto de equilibrio.",
  entrada: z.object({}),
  async leer() {
    let cuentas;
    try {
      cuentas = await prisma.cuentaFinanciera.findMany({
        where: { incobrableEn: { not: null } },
        orderBy: { incobrableEn: "asc" },
        select: {
          id: true,
          incobrableEn: true,
          incobrablePor: true,
          incobrableMotivo: true,
          client: { select: { name: true } },
          servicios: { select: { cobros: { where: { estado: { not: "COBRADO" } }, select: { monto: true, moneda: true, fechaEmision: true } } } },
        },
      });
    } catch (e) {
      if (esquemaDesactualizado(e)) return { ok: false, texto: "Las cuentas incobrables todavía no están instaladas en esta base de Nexus (falta su paso de la base)." };
      throw e;
    }
    const filas = cuentas.map((c) => {
      const cobros = c.servicios.flatMap((s) => s.cobros).map((x) => ({ monto: num(x.monto), moneda: x.moneda, facturada: !!x.fechaEmision }));
      return {
        cliente: c.client.name,
        cuentaId: c.id,
        desde: dia(c.incobrableEn),
        laMarco: c.incobrablePor,
        motivo: c.incobrableMotivo,
        facturadoSinCobrar: montosPorMoneda(sumarPorMoneda(cobros.filter((x) => x.facturada))),
        programadoSinFacturar: montosPorMoneda(sumarPorMoneda(cobros.filter((x) => !x.facturada))),
        total: montosPorMoneda(sumarPorMoneda(cobros)),
      };
    });
    const todos = cuentas.flatMap((c) => c.servicios.flatMap((s) => s.cobros)).map((x) => ({ monto: num(x.monto), moneda: x.moneda }));
    return {
      ok: true,
      datos: {
        cuentas: filas.length,
        total: montosPorMoneda(sumarPorMoneda(todos)),
        lista: filas,
        fuente: "Cobranza: las cuentas marcadas incobrables y sus cuotas sin cobrar.",
      },
    };
  },
});

// ── Bancos ──────────────────────────────────────────────────────────────────────

/** Las empresas de la casa, para reconocer un traslado entre cuentas propias. */
async function empresasPropias(): Promise<string[]> {
  const sociedades = await prisma.sociedadPropia.findMany({ select: { nombre: true } });
  return ["Smarteam", ...sociedades.map((s) => s.nombre)];
}

const ESTADOS_QUE_NO_ENTRARON = ["failed", "cancelled", "reversed", "blocked"];

const textoDelBanco = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/**
 * Cómo se busca una cuenta de banco: su nombre, su moneda y su banco. El banco no siempre está en el nombre (la del BCR en
 * dólares se llama «Cuenta en dólares»): las de Mercury lo dicen por su origen, las del BAC por su nombre, y las demás
 * que se cargan a mano son del BCR (la misma regla que `finanzas_registrar_extracto_bcr`).
 */
export function comoSeBuscaElBanco(c: { nombre: string; moneda: string; origen: string }): string {
  const nombre = textoDelBanco(c.nombre);
  const banco = c.origen === "MERCURY" ? "mercury" : nombre.startsWith("bac") ? "bac" : "bcr banco de costa rica";
  return `${c.nombre} ${c.moneda === "CRC" ? "colones" : "dolares"} ${banco}`;
}

export const FINANZAS_BANCOS = definirDeFinanzas({
  nombre: "finanzas_bancos",
  titulo: "Los bancos: saldos y movimientos",
  guarda: "caja",
  descripcion:
    "Los saldos de las cuentas de banco (Mercury, BAC y BCR), en colones y en dólares: el de hoy o, con `al`, el último que Nexus tiene hasta ese día (para el 1 de enero, al: «2026-01-01»). Con `banco` y `mes`, los movimientos de esa cuenta en el mes, cada uno marcado como pago de un cliente, traslado entre cuentas propias, pago nuestro, intereses u otro. Son los números de «Dónde está la plata».",
  entrada: z.object({
    al: fechaISO.optional().describe("El saldo a este día (AAAA-MM-DD): el último cargado hasta ese día. Sin esto, el de hoy."),
    banco: z.string().trim().min(1).max(120).optional().describe("Una cuenta de banco por su nombre («BCR», «BAC dólares», «Mercury Checking») o su id."),
    mes: mesISO.optional().describe("Con banco: el mes de sus movimientos, AAAA-MM."),
  }),
  async leer(ctx, e) {
    const hoy = hoyDe(ctx);
    const cuentas = await prisma.cuentaDeBanco.findMany({ where: { activa: true }, orderBy: [{ orden: "asc" }, { nombre: "asc" }], select: { id: true, nombre: true, moneda: true, origen: true, mercuryAccountId: true } });
    const nombreDe = (c: { nombre: string; moneda: string }) =>
      textoDelBanco(c.nombre).includes(c.moneda === "CRC" ? "colon" : "dolar") ? c.nombre : `${c.nombre} (${c.moneda === "CRC" ? "colones" : "dólares"})`;

    if (e.banco) {
      const buscada = e.banco.trim();
      const exacta = cuentas.filter((c) => c.id === buscada);
      const calzan = exacta.length ? exacta : cuentas.filter((c) => calzaParaBuscar(buscada, comoSeBuscaElBanco(c)));
      if (calzan.length !== 1) {
        const lista = (calzan.length ? calzan : cuentas).map((c) => `«${nombreDe(c)}» (id ${c.id})`).join("; ");
        return {
          ok: false,
          texto: calzan.length
            ? `«${buscada}» calza con ${calzan.length} cuentas: ${lista}. Pregúntale a la persona cuál y vuelve a llamar con su id.`
            : `No hay una cuenta de banco que se llame «${buscada}». Las cuentas: ${lista}. Vuelve a llamar con su id.`,
        };
      }
      const c = calzan[0];
      const saldo = await prisma.saldoDeCuenta.findFirst({ where: { cuentaId: c.id, fecha: { lte: new Date(`${e.al ?? hoy}T00:00:00Z`) } }, orderBy: { fecha: "desc" }, select: { fecha: true, monto: true, registradoPor: true } });
      const datos: Record<string, unknown> = {
        cuenta: nombreDe(c),
        saldo: saldo ? { monto: monto(num(saldo.monto), c.moneda), del: dia(saldo.fecha), cargadoPor: saldo.registradoPor } : null,
        ...(e.al && saldo && dia(saldo.fecha) !== e.al ? { aviso: `Nexus no tiene el saldo del ${e.al}: el último antes es del ${dia(saldo.fecha)}.` } : {}),
        ...(e.al && !saldo ? { aviso: `Nexus no tiene ningún saldo de esta cuenta hasta el ${e.al}.` } : {}),
      };
      if (e.mes) datos.movimientos = await movimientosDelMes(c, e.mes);
      return { ok: true, datos: { ...datos, fuente: "Finanzas › Caja › «Dónde está la plata»: los saldos cargados (Mercury, de su copia diaria)." } };
    }

    if (!e.al) {
      const s = await cargarSaldosDeBancos(hoy);
      return {
        ok: true,
        datos: {
          hoy,
          cuentas: s.cuentas.map((c) => ({ cuenta: nombreDe(c), saldo: c.saldo === null ? null : monto(c.saldo, c.moneda), del: c.fechaISO, ...(c.viejo ? { viejo: true } : {}) })),
          enColones: monto(s.porMoneda.CRC, "CRC"),
          enDolares: monto(s.porMoneda.USD, "USD"),
          todoEnDolares: s.enDolares === null ? null : monto(s.enDolares, "USD"),
          ...(s.tasa ? { tipoDeCambio: `₡${s.tasa.crcPorUsd} por dólar, del ${s.tasa.fechaISO}` } : {}),
          ...(s.sinSaldo.length ? { sinSaldo: s.sinSaldo } : {}),
          ...(s.viejos.length ? { saldosViejos: s.viejos } : {}),
          fuente: "Finanzas › Caja › «Dónde está la plata» (el mismo total que «Lo que hay en caja» del punto de equilibrio).",
        },
      };
    }

    const al = e.al;
    const saldos = await Promise.all(
      cuentas.map(async (c) => ({
        c,
        s: await prisma.saldoDeCuenta.findFirst({ where: { cuentaId: c.id, fecha: { lte: new Date(`${al}T00:00:00Z`) } }, orderBy: { fecha: "desc" }, select: { fecha: true, monto: true } }),
      })),
    );
    const con = saldos.filter((x) => x.s);
    const sinSaldo = saldos.filter((x) => !x.s);
    // De las que no tienen saldo hasta ese día, el primero que Nexus sí tiene: para que se sepa desde cuándo hay dato.
    const primeros = new Map(
      await Promise.all(
        sinSaldo.map(async ({ c }) => [c.id, await prisma.saldoDeCuenta.findFirst({ where: { cuentaId: c.id }, orderBy: { fecha: "asc" }, select: { fecha: true, monto: true } })] as const),
      ),
    );
    // Sin ningún saldo de esa moneda, el total no es cero: es que no se sabe.
    const total = (moneda: "CRC" | "USD") => {
      const de = con.filter((x) => x.c.moneda === moneda);
      return de.length ? monto(de.reduce((n, x) => n + num(x.s!.monto), 0), moneda) : null;
    };
    return {
      ok: true,
      datos: {
        al,
        cuentas: saldos.map(({ c, s }) => {
          const primero = primeros.get(c.id);
          return {
            cuenta: nombreDe(c),
            saldo: s ? monto(num(s.monto), c.moneda) : null,
            del: dia(s?.fecha),
            ...(s && dia(s.fecha) !== al ? { aviso: `No hay saldo del ${al}: es el último antes, del ${dia(s.fecha)}.` } : {}),
            ...(!s
              ? { aviso: `Nexus no tiene ningún saldo de esta cuenta hasta el ${al}${primero ? `: el primero que tiene es del ${dia(primero.fecha)} (${monto(num(primero.monto), c.moneda)})` : ""}.` }
              : {}),
          };
        }),
        enColones: total("CRC"),
        enDolares: total("USD"),
        ...(sinSaldo.length
          ? {
              nota: con.length
                ? `Los totales suman solo las ${con.length} cuentas con saldo hasta ese día; a ${sinSaldo.length} les falta.`
                : `Nexus no tiene ningún saldo hasta el ${al}: no se puede decir cuánto había ese día. Si alguien tiene los saldos de ese día, se cargan en Finanzas › Caja.`,
            }
          : {}),
        fuente: "Los saldos cargados en Finanzas › Caja (Mercury, de su copia diaria desde que existe). Un día sin saldo cargado no se inventa.",
      },
    };
  },
});

/** Los movimientos de una cuenta en un mes, marcados. Mercury de su copia, BAC de la copia de Odoo, el BCR de su extracto. */
async function movimientosDelMes(c: { id: string; nombre: string; moneda: string; mercuryAccountId: string | null }, mes: string): Promise<Record<string, unknown>> {
  const desde = new Date(`${mes}-01T00:00:00Z`);
  const hasta = new Date(Date.UTC(desde.getUTCFullYear(), desde.getUTCMonth() + 1, 1));
  const propias = await empresasPropias();
  type Fila = { fecha: string; detalle: string; monto: number; tipo: TipoDeMovimiento };
  let filas: Fila[] = [];
  let fuente = "";
  let aviso: string | undefined;

  if (c.mercuryAccountId) {
    // Un día de margen a cada lado: el día de un movimiento es el de Costa Rica.
    const ms = await prisma.movimientoMercury.findMany({
      where: {
        mercuryAccountId: c.mercuryAccountId,
        estadoEspejo: "VIGENTE",
        estado: { notIn: ESTADOS_QUE_NO_ENTRARON },
        creadoEnMercury: { gte: new Date(desde.getTime() - 86_400_000), lt: new Date(hasta.getTime() + 86_400_000) },
      },
      orderBy: { creadoEnMercury: "asc" },
      select: { monto: true, estado: true, tipo: true, contraparteNombre: true, conTarjeta: true, nota: true, posteadoEn: true, creadoEnMercury: true },
    });
    filas = ms
      .map((m) => {
        const fecha = crDateParts(m.posteadoEn ?? m.creadoEnMercury).dateKey;
        const base = { monto: num(m.monto), estado: m.estado, tipo: m.tipo, contraparteNombre: m.contraparteNombre, conTarjeta: m.conTarjeta };
        return {
          fecha,
          detalle: [m.contraparteNombre, m.nota].filter(Boolean).join(" · ") || m.tipo,
          monto: base.monto,
          tipo: tipoDeMovimientoDeMercury({ ...base, esDeCliente: esEntradaDeCliente(base, propias.map((p) => p.toLowerCase())) }, propias),
        };
      })
      .filter((f) => f.fecha.startsWith(mes));
    fuente = "La copia diaria de Mercury. Un pago de un cliente es la misma regla con que Cobranza da por pagada una factura.";
  } else {
    const diarios = await prisma.movimientoBancoOdoo.groupBy({ by: ["diario", "moneda"] });
    const diario = diarioDeLaCuenta(c, diarios);
    if (diario) {
      const ls = await prisma.movimientoBancoOdoo.findMany({
        where: { diario: diario.diario, fecha: { gte: desde, lt: hasta }, estadoEspejo: { not: "DESAPARECIDA" } },
        orderBy: { fecha: "asc" },
        select: { fecha: true, monto: true, referencia: true, odooPartnerNombre: true, estadoEspejo: true },
      });
      filas = ls.map((l) => ({
        fecha: dia(l.fecha)!,
        detalle: [l.referencia, l.odooPartnerNombre].filter(Boolean).join(" · ") || "(sin referencia)",
        monto: num(l.monto),
        tipo: tipoDeLineaDeOdoo({ monto: num(l.monto), referencia: l.referencia, partner: l.odooPartnerNombre }, propias),
      }));
      fuente = `La copia de Odoo del diario «${diario.diario}».`;
      aviso = "De este banco Nexus solo tiene las líneas que Odoo tuvo alguna vez sin conciliar: no es el extracto completo. Odoo no dice de qué cliente es una entrada, así que quedan como «otro».";
    } else {
      let extracto;
      try {
        extracto = await leerExtracto(c.id, mes);
      } catch (e) {
        if (!esquemaDesactualizado(e)) throw e;
        return { mes, aviso: "El extracto del BCR todavía no está instalado en esta base de Nexus (falta su paso de la base)." };
      }
      if (!extracto) return { mes, aviso: `Nadie registró el extracto de ${mes} de esta cuenta. Se registra con finanzas_registrar_extracto_bcr.` };
      filas = extracto.movimientos.map((m) => ({ fecha: m.fecha, detalle: [m.descripcion, m.referencia].filter(Boolean).join(" · "), monto: m.monto, tipo: m.tipo }));
      fuente = `El extracto de ${mes} que registró ${extracto.registradoPor} el ${extracto.registradoEl}: saldo inicial ${monto(extracto.saldoInicial, c.moneda)}, saldo final ${monto(extracto.saldoFinal, c.moneda)}.`;
    }
  }

  const porTipo = TIPOS_DE_MOVIMIENTO.map((t) => {
    const del = filas.filter((f) => f.tipo === t);
    return {
      tipo: NOMBRE_DEL_MOVIMIENTO[t],
      movimientos: del.length,
      entradas: monto(del.filter((f) => f.monto > 0).reduce((n, f) => n + f.monto, 0), c.moneda),
      salidas: monto(del.filter((f) => f.monto < 0).reduce((n, f) => n - f.monto, 0), c.moneda),
    };
  }).filter((t) => t.movimientos > 0);
  return {
    mes,
    movimientos: filas.length,
    porTipo,
    lista: filas.slice(0, 80).map((f) => ({ fecha: f.fecha, detalle: f.detalle, monto: monto(f.monto, c.moneda), es: NOMBRE_DEL_MOVIMIENTO[f.tipo] })),
    ...(filas.length > 80 ? { masMovimientos: filas.length - 80 } : {}),
    ...(aviso ? { aviso } : {}),
    fuente,
  };
}

// ── Revisión de errores ─────────────────────────────────────────────────────────

/**
 * Una línea de «Lo que no cuadra» como respuesta: qué es, cuánta plata (por moneda, si la línea la trae) y sus filas.
 * El monto de cada fila no va suelto: no trae su moneda, y el texto de la fila ya lo dice con ella.
 */
function lineaDeConciliacion(d: Inconsistencia & { montos?: readonly { moneda: string; monto: number }[] }) {
  return {
    que: d.titulo,
    detalle: d.detalle,
    ...(d.montos?.length ? { plata: montosPorMoneda(Object.fromEntries(d.montos.map((m) => [m.moneda, m.monto]))) } : {}),
    filas: (d.items ?? []).slice(0, 20).map((i) => ({
      fila: i.texto,
      ...(i.nota ? { nota: i.nota } : {}),
    })),
    ...((d.items?.length ?? 0) > 20 ? { masFilas: d.items!.length - 20 } : {}),
  };
}

export const FINANZAS_REVISION = definirDeFinanzas({
  nombre: "finanzas_revision",
  titulo: "Lo que no cuadra en Finanzas",
  guarda: "cobranzaEditar",
  descripcion:
    "La revisión de errores: cuotas cobradas sin factura, entradas de plata en Mercury sin una factura pagada, notas de crédito que no rebajan ninguna factura, ventas o facturas que parecen contadas o cobradas dos veces, y facturas pagadas sin el día del pago. Son las listas de Finanzas › Pendientes y Conciliación; ahí se corrige o se marca «está bien así».",
  entrada: z.object({
    que: z.enum(["todo", "cobros_sin_factura", "notas_de_credito", "dos_veces", "pagadas_sin_fecha"]).optional().describe("Qué parte: todo (por defecto) o una de las cuatro."),
  }),
  async leer(ctx, e) {
    const hoy = hoyDe(ctx);
    const que = e.que ?? "todo";
    const datos: Record<string, unknown> = { hoy };
    const necesita = (k: string) => que === "todo" || que === k;
    const [cuotas, odoo, mercury, dobles, documentos] = await Promise.all([
      necesita("cobros_sin_factura") ? cargarCuotasSinFactura(hoy) : null,
      necesita("cobros_sin_factura") || necesita("notas_de_credito") || necesita("dos_veces") ? cargarDiferencias() : null,
      necesita("cobros_sin_factura") ? cargarDiferenciasMercury() : null,
      necesita("dos_veces") ? cargarCuentaDosVeces(hoy) : null,
      necesita("pagadas_sin_fecha") ? cargarDocumentosDelAnio(Number(hoy.slice(0, 4)), hoy, "USD") : null,
    ]);
    const linea = (lista: readonly Inconsistencia[] | undefined, codigo: string) => {
      const d = lista?.find((x) => x.codigo === codigo);
      return d ? lineaDeConciliacion(d) : null;
    };

    if (cuotas) {
      const cobradas = cuotas.pendientes.filter((c) => c.cobrada);
      datos.cobrosSinFactura = {
        cuotasCobradasSinFactura: {
          cuotas: cobradas.length,
          total: montosPorMoneda(sumarPorMoneda(cobradas)),
          lista: cobradas.slice(0, TOPE_DE_FILAS).map((c) => ({
            cliente: c.cuenta,
            periodo: c.periodo,
            monto: monto(c.monto, c.moneda),
            porque: c.motivo === "SIN_NUMERO" ? "no tiene número de factura" : `su número (${c.numeroQueTiene}) no está en Odoo ni en Mercury`,
            ...(c.propuesta ? { facturaQuePropone: `${c.propuesta.numero} del ${c.propuesta.fechaISO} por ${monto(c.propuesta.neto, c.propuesta.moneda)}` } : {}),
          })),
          ...(cuotas.marcadas.length ? { marcadasSinFactura: cuotas.marcadas.length } : {}),
        },
        entradasDeMercurySinFactura: linea(mercury?.inconsistencias, "MERCURY-ENTRADA-SIN-FACTURA"),
        cobrosConFacturaQueNoEstaEnOdoo: linea(odoo?.inconsistencias, "ODOO-COBRO-SIN-FACTURA"),
      };
    }
    if (odoo && necesita("notas_de_credito")) datos.notasDeCreditoSinAplicar = linea(odoo.inconsistencias, "ODOO-NOTA-SIN-APLICAR");
    if (dobles) {
      datos.dosVeces = {
        paraRevisar: dobles.length,
        lista: dobles.slice(0, TOPE_DE_FILAS).map((d) => ({
          a: `${d.a.nombre} · ${monto(d.a.monto, d.a.moneda)} · ${d.a.fechaISO}${d.a.cobrada ? " · cobrada" : ""}`,
          b: `${d.b.nombre} · ${monto(d.b.monto, d.b.moneda)} · ${d.b.fechaISO}${d.b.cobrada ? " · cobrada" : ""}`,
          porque: d.porque,
        })),
        ventasContadasDosVeces: linea(odoo?.inconsistencias, "VENTA-CONTADA-DOS-VECES"),
        facturasQueCubrenVariasCuotas: linea(odoo?.inconsistencias, "ODOO-FACTURA-VARIAS-CUOTAS"),
        nota: "Son las que Nexus detecta (Pendientes › «Contado dos veces» y Conciliación). Que dos cosas se parezcan no prueba un doble cobro: un cliente que pasa de pago adelantado a mes vencido tiene dos facturas seguidas que nombran el mismo mes. Para mirar un cliente en particular, sus facturas del año están en finanzas_cuenta. Nexus no junta ni revierte nada solo.",
      };
    }
    if (documentos) {
      const sinFecha = documentos.documentos.filter((d) => d.pagadoSinFecha > 0);
      datos.pagadasSinFecha = {
        facturas: sinFecha.length,
        total: monto(sinFecha.reduce((n, d) => n + d.pagadoSinFecha, 0), "USD"),
        lista: sinFecha.slice(0, TOPE_DE_FILAS).map((d) => ({ numero: d.numero, cliente: d.cliente, fecha: d.fechaISO, pagadoSinFechaEnDolares: monto(d.pagadoSinFecha, "USD") })),
        nota: "Facturas que Odoo o Mercury dan por pagadas sin un pago con su día: con «Usar las facturas», esa plata no entra en lo cobrado de ningún mes.",
      };
    }
    datos.fuente = "Finanzas › Pendientes («Cuotas cobradas sin factura», «Contado dos veces») y Conciliación («Lo que no cuadra» de Odoo y de Mercury), y las facturas del año.";
    return { ok: true, datos };
  },
});

// ── Plan de crecimiento ─────────────────────────────────────────────────────────

export const FINANZAS_CRECIMIENTO = definirDeFinanzas({
  nombre: "finanzas_crecimiento",
  titulo: "Crecimiento y punto de equilibrio",
  guarda: "caja",
  descripcion:
    "Lo que mira el plan de crecimiento (2x, 3x): el ingreso recurrente de este mes por tipo (implementación recurrente, hosting, smartflow), lo vendido en el año y cuánto fue a clientes que ya lo eran, las comisiones de HubSpot, y cómo va el punto de equilibrio este mes (facturado, cobrado, lo que falta facturar, el gasto y el piso). Son los números de Finanzas › Punto de equilibrio.",
  entrada: z.object({}),
  async leer(ctx) {
    const hoy = hoyDe(ctx);
    const anio = Number(hoy.slice(0, 4));
    const mes = hoy.slice(0, 7);
    const veSalarios = puedePorPersona(ctx.persona.roleEnum, ctx.persona, { section: "planilla", action: "read" });
    const [completo, servicios, lineas, ventas, comisiones] = await Promise.all([
      loadReporteAnual(anio, hoy),
      prisma.servicioContratado.findMany({
        where: { modalidad: "RECURRENTE", estado: "ACTIVO" },
        select: {
          id: true, tipoServicio: true, modalidad: true, descripcion: true, tipoFinanzas: true,
          cobros: { where: { periodo: mes }, select: { monto: true, moneda: true } },
        },
      }),
      lineasDeLosServicios(),
      prisma.ventaGanada.findMany({
        where: { ...VENTA_QUE_CUENTA, fechaCierre: { gte: new Date(`${anio}-01-01T00:00:00Z`), lt: new Date(`${anio + 1}-01-01T00:00:00Z`) } },
        select: { clientId: true, fechaCierre: true, monto: true, moneda: true, montoConvertidoHubspot: true, tipoDeNegocio: true },
      }),
      loadComisionesPartner(),
    ]);
    const reporte = reporteConRecurrenciaProyectada(veSalarios ? completo : sinSalariosPorPersona(completo));
    const m = reporte.meses.find((x) => x.periodo === mes)!;
    const { piso, meta } = pisoDe(reporte);
    const cierre = reporte.cierres.find((x) => x.periodo === mes) ?? null;
    const gasto = gastoDelMes(m, { hoyISO: hoy, piso: reporte.pisoVigente, cierre });
    const usd = (n: number) => monto(n, reporte.monedaPresentacion);

    // Lo recurrente por tipo: la regla de la meta «MRR de servicios recurrentes», partida por el tipo de «Lo recurrente».
    const recurrente = recurrentePorTipo(
      servicios.map((s) => ({
        tipo: esTipoFinanzas(s.tipoFinanzas) ? s.tipoFinanzas : proponerTipo({ ...s, lineas: lineas.get(s.id) ?? [] }).tipo,
        confirmado: esTipoFinanzas(s.tipoFinanzas),
        cobrosDelMes: s.cobros.map((c) => ({ monto: num(c.monto), moneda: c.moneda })),
      })),
    );

    // Lo vendido: la regla del modelo de comisiones (la primera venta de una empresa es cliente nuevo).
    const clientes = [...new Set(ventas.map((v) => v.clientId).filter((c): c is string => !!c))];
    const primeras = clientes.length
      ? await prisma.ventaGanada.groupBy({ by: ["clientId"], where: { clientId: { in: clientes }, ...VENTA_QUE_CUENTA }, _min: { fechaCierre: true } })
      : [];
    const vendido = vendidoPorCliente(
      ventas
        .filter((v) => v.montoConvertidoHubspot !== null || v.monto !== null)
        .map((v) => ({
          clientId: v.clientId,
          fecha: dia(v.fechaCierre)!,
          monto: v.montoConvertidoHubspot !== null ? num(v.montoConvertidoHubspot) : num(v.monto),
          moneda: v.montoConvertidoHubspot !== null ? "USD" : v.moneda,
          tipoDeNegocio: v.tipoDeNegocio,
        })),
      new Map(primeras.flatMap((p) => (p.clientId && p._min.fechaCierre ? [[p.clientId, dia(p._min.fechaCierre)!] as const] : []))),
    );

    // Las comisiones de HubSpot del año (las del aliado HubSpot, o sin aliado con un nombre que es HubSpot).
    const hubspotIds = new Set(comisiones.partners.filter((p) => esNombreDeHubspot(p.nombre)).map((p) => p.id));
    const deHubspot = comisiones.comisiones.filter((c) => c.fecha.startsWith(String(anio)) && ((c.partnerId && hubspotIds.has(c.partnerId)) || (!c.partnerId && esNombreDeHubspot(c.partner))));
    const anioDelReporte = respuestaDelAnio(reporte, hoy);

    return {
      ok: true,
      datos: {
        hoy,
        recurrenteDelMes: {
          mes,
          porTipo: recurrente.porTipo.map((g) => ({ tipo: g.nombre, servicios: g.servicios, monto: montosPorMoneda(g.porMoneda), ...(g.sinConfirmar ? { conTipoSinConfirmar: g.sinConfirmar } : {}) })),
          // El total es el de la meta: todos los servicios recurrentes activos, también los de tipo Proyecto o Licencia.
          total: montosPorMoneda(
            sumarPorMoneda([...recurrente.porTipo, ...recurrente.otros].flatMap((g) => Object.entries(g.porMoneda).map(([moneda, n]) => ({ moneda, monto: n })))),
          ),
          ...(recurrente.otros.length
            ? {
                otrosQueSeCobranCadaMes: recurrente.otros.map((g) => ({ tipo: g.nombre, servicios: g.servicios, monto: montosPorMoneda(g.porMoneda) })),
                notaDeLosOtros: "Están en el total (la meta los cuenta: se cobran cada mes) pero su tipo no es de ingreso recurrente de Smarteam.",
              }
            : {}),
          ...(recurrente.sinCobroEsteMes ? { serviciosRecurrentesSinCobroEsteMes: recurrente.sinCobroEsteMes } : {}),
          nota: "Los cobros de este mes de los servicios recurrentes activos de Cobranza (la meta «MRR de servicios recurrentes»), por el tipo de «Lo recurrente»: el que confirmó una persona o, si nadie, el que propone Nexus.",
        },
        vendidoEnElAnio: {
          anio,
          total: usd(reporte.indicadores.vendidoTotal),
          ventas: reporte.indicadores.ventasConMonto,
          porArea: reporte.indicadores.vendidoPorOrigen.map((o) => ({ area: o.origen, monto: usd(o.monto), ventas: o.ventas })),
          aClientesNuevos: { monto: montosPorMoneda(vendido.nuevo), ventas: vendido.ventas.nuevo },
          aClientesQueYaLoEran: { monto: montosPorMoneda(vendido.yaCliente), ventas: vendido.ventas.yaCliente },
          ...(vendido.ventas.sinEmpresa ? { sinEmpresaEnNexus: { monto: montosPorMoneda(vendido.sinEmpresa), ventas: vendido.ventas.sinEmpresa } } : {}),
          ...(reporte.indicadores.ventasSinMonto ? { ventasSinMonto: reporte.indicadores.ventasSinMonto } : {}),
          nota: `Nuevo o ya cliente: si HubSpot dice el tipo, manda; si no, la primera venta de la empresa es cliente nuevo (la regla del modelo de comisiones). ${vendido.deducidas} de ${vendido.ventas.nuevo + vendido.ventas.yaCliente + vendido.ventas.sinEmpresa} ventas no tienen el tipo marcado en HubSpot.`,
        },
        casosDeUso: "Nexus todavía no sabe cuántos casos de uso activos se facturan cada mes ni su precio promedio: las cuotas no dicen de qué caso de uso son.",
        comisionesDeHubspot: {
          anio,
          porMes: Object.entries(
            deHubspot.reduce<Record<string, { monto: number; moneda: string; estimada: boolean; cobrada: boolean }[]>>((acc, c) => {
              (acc[c.fecha.slice(0, 7)] ??= []).push({ monto: c.monto, moneda: c.moneda, estimada: c.montoEsProyeccion, cobrada: c.estado === "COBRADO" });
              return acc;
            }, {}),
          )
            .sort(([a], [b]) => a.localeCompare(b))
            .map(([periodo, cs]) => ({
              mes: periodo,
              monto: montosPorMoneda(sumarPorMoneda(cs)),
              estado: cs.every((c) => c.cobrada) ? "cobrada" : cs.some((c) => c.estimada) ? "estimada, por cobrar" : "por cobrar",
            })),
          cobrado: montosPorMoneda(sumarPorMoneda(deHubspot.filter((c) => c.estado === "COBRADO"))),
          porCobrar: montosPorMoneda(sumarPorMoneda(deHubspot.filter((c) => c.estado !== "COBRADO"))),
        },
        puntoDeEquilibrioDelMes: {
          mes,
          piso: usd(piso),
          ...(meta !== null ? { metaCon10PorCiento: usd(meta) } : {}),
          facturado: usd(m.facturado),
          cobrado: usd(m.cobrado),
          porCobrar: usd(m.porCobrar),
          faltaFacturar: usd(m.pendienteFacturar),
          aliados: usd(m.partnershipEnIngresos),
          ingresosDelMes: usd(m.ingresosTotales),
          ...(m.incobrable ? { incobrable: usd(m.incobrable) } : {}),
          gasto: { monto: usd(gasto.monto), firmeza: gasto.firmeza === "REAL" ? "real (mes cerrado)" : gasto.firmeza === "PROYECTADO" ? "proyectado con los costos de hoy" : "lo registrado" },
          faltaParaElPiso: usd(Math.max(0, piso - m.ingresosTotales)),
          nota: "Los ingresos del mes son lo facturado más lo que pagan los aliados; a inicio de mes falta la segunda tanda (kölbi y la segunda quincena), que está en «falta facturar».",
        },
        ...(anioDelReporte
          ? {
              anioHastaHoy: {
                mesesTerminados: anioDelReporte.meses.length,
                promedioFacturado: usd(anioDelReporte.promedioFacturado),
                promedioConAliados: usd(anioDelReporte.promedioConAliados),
                piso: usd(anioDelReporte.piso),
                ...(anioDelReporte.faltaSinAliados > 0 ? { faltaPorMesSinAliados: usd(anioDelReporte.faltaSinAliados) } : {}),
                ...(anioDelReporte.sobraConAliados >= 0 ? { sobraPorMesConAliados: usd(anioDelReporte.sobraConAliados) } : { faltaPorMesConAliados: usd(-anioDelReporte.sobraConAliados) }),
              },
            }
          : {}),
        fuente: `Finanzas › Punto de equilibrio (lo facturado sale de ${reporte.fuenteDelFacturado.activa === "FACTURAS" ? "las facturas de Odoo y Mercury: «Usar las facturas» está prendido" : "las cuotas de Cobranza: «Usar las facturas» está apagado"}), las ventas ganadas de HubSpot, los servicios recurrentes de Cobranza y las comisiones de Finanzas › Comisiones de aliados. En dólares, al tipo de cambio de cada mes.`,
      },
    };
  },
});

// ── Gastos ──────────────────────────────────────────────────────────────────────

/** A dónde va cada envío de planilla en Mercury (Alex, 14 dic: Wells Fargo es Ontop; Deel, la plataforma de antes). */
const PLATAFORMAS_DE_PLANILLA = [
  { plataforma: "Ontop", contrapartes: ["Wells Fargo"], cargos: ["Ontop"] },
  { plataforma: "Deel", contrapartes: ["Deel, Inc."], cargos: ["Deel"] },
] as const;

export const FINANZAS_PLANILLA = definirDeFinanzas({
  nombre: "finanzas_planilla",
  titulo: "La planilla por plataforma",
  guarda: "planilla",
  descripcion:
    "Cuánto se paga de planilla cada mes por Ontop y por Deel (lo que salió de Mercury a cada plataforma, y sus cargos) y para cuántas personas. Sin salarios de nadie: solo los totales de cada plataforma.",
  entrada: z.object({ desde: mesISO.optional().describe("Desde qué mes, AAAA-MM (por defecto, enero de este año).") }),
  async leer(ctx, e) {
    const hoy = hoyDe(ctx);
    const desde = e.desde ?? `${hoy.slice(0, 4)}-01`;
    const nombres = PLATAFORMAS_DE_PLANILLA.flatMap((p) => [...p.contrapartes, ...p.cargos]);
    const [movimientos, cargoDeOntop] = await Promise.all([
      prisma.movimientoMercury.findMany({
        where: { contraparteNombre: { in: nombres }, monto: { lt: 0 }, estadoEspejo: "VIGENTE", estado: { notIn: ESTADOS_QUE_NO_ENTRARON }, creadoEnMercury: { gte: new Date(`${desde}-01T00:00:00Z`) } },
        select: { contraparteNombre: true, monto: true, creadoEnMercury: true, posteadoEn: true },
      }),
      prisma.costoRecurrente.findFirst({ where: { activo: true, nombre: { startsWith: "Ontop", mode: "insensitive" } }, select: { nombre: true, monto: true, moneda: true } }),
    ]);
    const plataformas = PLATAFORMAS_DE_PLANILLA.map((p) => {
      const meses = new Map<string, { envios: number; cargos: number }>();
      for (const m of movimientos) {
        const esEnvio = (p.contrapartes as readonly string[]).includes(m.contraparteNombre ?? "");
        const esCargo = (p.cargos as readonly string[]).includes(m.contraparteNombre ?? "");
        if (!esEnvio && !esCargo) continue;
        const mes = crDateParts(m.posteadoEn ?? m.creadoEnMercury).dateKey.slice(0, 7);
        const x = meses.get(mes) ?? { envios: 0, cargos: 0 };
        if (esEnvio) x.envios -= num(m.monto);
        else x.cargos -= num(m.monto);
        meses.set(mes, x);
      }
      return {
        plataforma: p.plataforma,
        porMes: [...meses.entries()]
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([mes, x]) => ({ mes, planilla: monto(x.envios, "USD"), ...(x.cargos ? { cargosDeLaPlataforma: monto(x.cargos, "USD") } : {}) })),
      };
    });
    const personasEnOntop = cargoDeOntop ? /\((\d+)\s+personas?\)/i.exec(cargoDeOntop.nombre)?.[1] : undefined;
    return {
      ok: true,
      datos: {
        plataformas,
        personas: {
          ontop: personasEnOntop ? Number(personasEnOntop) : null,
          deel: null,
          nota: `${personasEnOntop ? `Ontop: ${personasEnOntop} personas, del gasto «${cargoDeOntop!.nombre}» (${monto(num(cargoDeOntop!.monto), cargoDeOntop!.moneda)} al mes). ` : ""}Deel: Nexus no sabe para cuántas personas era.`,
        },
        nota: "Lo que salió de Mercury: un envío de planilla puede traer comisiones o una liquidación (la nota de noviembre dice «Pago de Planilla y Comisiones»). Los envíos a Wells Fargo son a Ontop (Alex, 14 dic).",
        fuente: "La copia diaria de Mercury (los envíos a cada plataforma) y Finanzas › Costos (el cargo de Ontop).",
      },
    };
  },
});

export const FINANZAS_LICENCIAS = definirDeFinanzas({
  nombre: "finanzas_licencias",
  titulo: "Las licencias revendidas",
  guarda: "caja",
  descripcion:
    "Las licencias que Smarteam revende (HubSpot y otras): cada contrato con su cliente, cuánto es licencia y cuánto servicio, lo que se le paga a cada proveedor, y los pagos a HubSpot de este año con el cliente al que corresponde cada uno (quien no es Super Admin ve los pagos sin el cliente, como en la pantalla).",
  entrada: z.object({}),
  async leer(ctx) {
    const anio = Number(hoyDe(ctx).slice(0, 4));
    const [licencias, pagosCompletos] = await Promise.all([cargarLicencias(), cargarPagosAHubspot(anio)]);
    const pagos = isCostosRole(ctx.persona.roleEnum) ? pagosCompletos : soloLosPagos(pagosCompletos);
    return {
      ok: true,
      datos: {
        contratos: licencias.map((l) => ({
          cliente: l.cuentaNombre,
          proveedor: l.proveedor,
          contrato: monto(l.montoContrato, l.moneda),
          servicioDeSmarteam: monto(l.montoServicio, l.moneda),
          licencia: monto(l.montoContrato - l.montoServicio, l.moneda),
          costos: l.costos.map((c) => ({ proveedor: c.proveedor, monto: monto(c.monto, c.moneda), cada: c.cadaMeses === 1 ? "mes" : `${c.cadaMeses} meses` })),
          desde: l.desde,
          hasta: l.hasta,
        })),
        pagosAHubspot: {
          anio,
          total: monto(pagos.total, "USD"),
          pagos: pagos.pagos.slice(-TOPE_DE_FILAS).map((p) => ({
            fecha: p.fechaISO,
            monto: monto(p.monto, p.moneda),
            desde: p.cuenta,
            ...(p.asignado ? { cliente: p.asignado.cliente ?? "sin asignar" } : p.propuesta ? { clienteQuePropone: `${p.propuesta.cliente} (sin confirmar: ${p.propuesta.porque})` } : {}),
          })),
          ...(pagos.porCliente.length ? { porCliente: pagos.porCliente.map((c) => ({ cliente: c.cliente, monto: monto(c.monto, "USD") })), sinAsignar: monto(pagos.sinAsignar, "USD") } : {}),
        },
        fuente: "Finanzas › Punto de equilibrio › licencias: los contratos de licencias y los pagos a HubSpot de Mercury y de Odoo, con el cliente que eligió una persona.",
      },
    };
  },
});

export const LECTURAS_DE_FINANZAS = [
  FINANZAS_COBROS,
  FINANZAS_CUENTA,
  FINANZAS_VENDIDO_SIN_FACTURAR,
  FINANZAS_INCOBRABLES,
  FINANZAS_BANCOS,
  FINANZAS_REVISION,
  FINANZAS_CRECIMIENTO,
  FINANZAS_PLANILLA,
  FINANZAS_LICENCIAS,
] as const;
