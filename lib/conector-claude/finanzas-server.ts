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
import { getCuentaDetail, loadColaCobros, loadComisionesPartner, loadProyeccion, loadReporteAnual, type ColaCobroRow } from "@/lib/cobranza";
import { BUCKETS_ORDEN, clasificarCobro, type GrupoCobro } from "@/lib/cobranza/antiguedad";
import { esperaLaEntrega, finQuincenaISO } from "@/lib/cobranza/engine";
import { quienNosDebe } from "@/lib/cobranza/quien-debe";
import { armarEstadoDeCuenta } from "@/lib/cobranza/estado-de-cuenta";
import { veRentabilidad } from "@/lib/rentabilidad/acceso";
import { cargarMargenDeLaCuenta, cargarRentabilidadConFotos } from "@/lib/rentabilidad/queries";
import { fuentesDelPeriodo, rotuloDelIngreso, tablaDeMargen, type FilaDeMargen } from "@/lib/rentabilidad/margen";
import { cargarUltimosContactos } from "@/lib/cobranza/quien-debe-server";
import { esNombreDeHubspot } from "@/lib/cobranza/comision-hubspot-server";
import { esEntradaDeCliente } from "@/lib/cobranza/mercury/espejo";
import { cargarDiferencias } from "@/lib/cobranza/odoo/servicio";
import { cargarDiferenciasMercury } from "@/lib/cobranza/mercury/servicio";
import { puedePorPersona } from "@/lib/auth/salarios-por-persona";
import { isCostosRole } from "@/lib/auth/cobranza-roles";
import { cargarCaja, cargarSaldosDeBancos } from "@/lib/finanzas/caja/caja-server";
import { ETIQUETA_DE_RUBRO, RUBROS_ENTRA, RUBROS_SALE } from "@/lib/finanzas/caja/proyeccion";
import { mesDelPago } from "@/lib/finanzas/licencias";
import { vencimientoDe } from "@/lib/cobranza/odoo/espejo";
import { estadoDePagoEnPalabras } from "@/lib/cobranza/odoo/diferencias";
import { leerExtracto } from "@/lib/finanzas/caja/extracto-server";
import { NOMBRE_DEL_TIPO as NOMBRE_DEL_MOVIMIENTO, TIPOS_DE_MOVIMIENTO, type TipoDeMovimiento } from "@/lib/finanzas/caja/extracto";
import { cargarDocumentosDelAnio } from "@/lib/finanzas/documentos-server";
import { juntarYaCargados, numerosYaCargados } from "@/lib/finanzas/numeros-ya-cargados";
import { normalizarNumero } from "@/lib/finanzas/clase-de-factura";
import { anuladasEnOdoo, cargarIngresoDelAnio, type IngresoDelAnioCargado, type MesesConComisiones } from "@/lib/finanzas/ingreso-de-smarteam-server";
import { PRIMER_ANIO_CON_FACTURAS } from "@/lib/finanzas/fuente-del-facturado";
import { hubspotDealUrl } from "@/lib/hubspot/urls";
import { METODO_DEL_REPARTO_DE_HUBSPOT, QUE_MIDE_EL_INGRESO, ingresoDelCliente } from "@/lib/finanzas/ingreso-de-smarteam";
import { cargarMetaYPorFacturar } from "@/lib/finanzas/meta-server";
import { partesDeLaFactura } from "@/lib/finanzas/antes-y-despues";
import { medirPendientes } from "@/lib/finanzas/pendientes-server";
import { armarPendientes } from "@/lib/finanzas/pendientes";
import { cargarFacturasPorConfirmar } from "@/lib/finanzas/clase-de-factura-server";
import { cargarPagosRetenidos } from "@/lib/cobranza/pagos-retenidos-server";
import { cargarCuotasSinFactura } from "@/lib/finanzas/cuotas-sin-factura-server";
import { cargarCuentaDosVeces } from "@/lib/finanzas/cuenta-dos-veces-server";
import { cargarListaDeTipos, cargarRecurrentesVendidos, cargarSuscripcionesPropuestas, lineasDeLosServicios } from "@/lib/finanzas/lo-recurrente-server";
import { cargarLicencias } from "@/lib/finanzas/licencias-server";
import { cargarPagosAHubspot } from "@/lib/finanzas/pagos-a-hubspot-server";
import { soloLosPagos } from "@/lib/finanzas/pagos-a-hubspot";
import { sinSalariosPorPersona } from "@/lib/finanzas/equilibrio-sin-salarios";
import { reporteConRecurrenciaProyectada } from "@/lib/finanzas/recurrencia-proyectada";
import { gastoDelMes } from "@/lib/finanzas/panorama";
import { loadGastosDelMes } from "@/lib/finanzas/gastos-server";
import { mesAnterior, mesSiguiente } from "@/lib/finanzas/gastos";
import { cargoDeTarjeta } from "@/lib/finanzas/gastos-mercury";
import { ETIQUETA_RUBRO as ETIQUETA_RUBRO_GASTO } from "@/lib/finanzas/reglas-de-gasto";
import { RUBROS, etiquetaRubro } from "@/lib/finanzas/equilibrio";
import { estadoDelMes, loQueViene, pisoDe, respuestaDelAnio } from "@/lib/finanzas/lectura-equilibrio";
import { NOMBRE_DEL_TIPO as NOMBRE_DEL_TIPO_FIN, esTipoFinanzas, proponerTipo } from "@/lib/finanzas/tipo-de-servicio";
import { VENTA_QUE_CUENTA } from "@/lib/ventas/regla-de-lo-vendido";
import { cargarVentasSinServicio } from "@/lib/ventas/ventas-sin-servicio-server";
import type { ContextoDeNexus } from "@/lib/operaciones/contexto-server";
import type { Inconsistencia } from "@/lib/finanzas/inconsistencias";
import { RESPONSABLE_DE_COBRO } from "@/lib/cobranza/responsables";
import type { Resultado } from "./base-server";
import { calzaParaBuscar, normalizarNombre } from "./cuenta-por-nombre";
import { definirDeFinanzas, NEGATIVA_DE_LAS_VENTAS, puedeEnFinanzas, veLosMontosDeLasVentas } from "./finanzas-acceso-server";
import { negativaDeFinanzas } from "./finanzas-guardas";
import {
  calzaElMonto,
  aniosDeLaDeuda,
  claveDeConciliacion,
  cuentaDeCobroPorNombre,
  deudaSinCuotaPorCliente,
  dondeEstaEnConciliacion,
  LINEAS_SIN_CUOTA,
  loPendientePorDocumento,
  type LoPendienteEnConciliacion,
  comparacionesDeLaMeta,
  faltariaSinEllas,
  listasDeMargen,
  recurrenciaQueSeCorto,
  diasPromedioDePago,
  diarioDeLaCuenta,
  facturasSinCuota,
  mensajeDeNingunaDeCobro,
  mensajeDeVariasDeCobro,
  avisoDeNoCuadra,
  monto,
  montosPorMoneda,
  QUE_REVISAR_DE_UNA_FACTURA_SIN_CUOTA,
  recurrentePorTipo,
  round2,
  sumarPorMoneda,
  tipoDeLineaDeOdoo,
  tipoDeMovimientoDeMercury,
  vendidoDeLaCuenta,
  vendidoPorCliente,
  ventasSinTipo,
  type CuentaDeCobro,
} from "./finanzas-lecturas";

const hoyDe = (ctx: ContextoDeNexus) => crDateParts(ctx.ahora).dateKey;
const fechaISO = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "La fecha va como AAAA-MM-DD.");
const mesISO = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "El mes va como AAAA-MM.");
/** El día de una columna de fecha (`@db.Date`, medianoche UTC). Para un instante (createdAt, la marca de incobrable), `diaEnCostaRica`. */
const dia = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 10) : null);
const diaEnCostaRica = (d: Date | string) => crDateParts(typeof d === "string" ? new Date(d) : d).dateKey;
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

/**
 * Lo que Finanzas › Conciliación tiene pendiente, por documento (Odoo y Mercury): LA regla de «factura sin cuota» y en qué
 * línea está cada factura. La usan la cuenta, el total de lo que nos deben y la revisión. Arma Conciliación entera (todos
 * los cobros, las facturas, el banco y las marcas), así que el total la guarda un minuto. La pregunta por UN cliente la lee
 * al momento (`fresca`): quien acaba de arreglar una factura pregunta por ese cliente, y una copia de hace un minuto le
 * diría que su arreglo no funcionó. Null si no se pudo leer: la respuesta lo dice en vez de caerse, y la falla se anota.
 */
let conciliacionGuardada: { en: number; lectura: Promise<LoPendienteEnConciliacion | null> } | null = null;
function loPendienteEnConciliacion(o: { fresca?: boolean } = {}): Promise<LoPendienteEnConciliacion | null> {
  const ahora = Date.now();
  if (!o.fresca && conciliacionGuardada && ahora - conciliacionGuardada.en < 60_000) return conciliacionGuardada.lectura;
  const guardada: { en: number; lectura: Promise<LoPendienteEnConciliacion | null> } = { en: ahora, lectura: Promise.resolve(null) };
  guardada.lectura = Promise.all([cargarDiferencias(), cargarDiferenciasMercury()])
    .then(([odoo, mercury]): LoPendienteEnConciliacion => loPendientePorDocumento([...odoo.inconsistencias, ...mercury.inconsistencias]))
    .catch((err: unknown) => {
      console.error("[conector] no se pudo leer Finanzas › Conciliación:", err instanceof Error ? err.message : String(err));
      // Solo se borra si sigue siendo la guardada: una lectura vieja que falla no se lleva una nueva.
      if (conciliacionGuardada === guardada) conciliacionGuardada = null;
      return null;
    });
  conciliacionGuardada = guardada;
  return guardada.lectura;
}

const NO_SE_LEYO_CONCILIACION =
  "No se pudo leer Finanzas › Conciliación ahora: las facturas que ninguna cuota explica no se muestran, y no es que no haya. Dile a la persona que lo mire en Finanzas › Conciliación o que lo vuelva a preguntar en un rato.";

/** Desde qué año mira lo que nos deben: 2025, la copia de Odoo más vieja que se usa (la de 2026 es la primera completa). */
const PRIMER_ANIO_DE_LA_DEUDA = PRIMER_ANIO_CON_FACTURAS - 1;

/**
 * Lo que se debe según las facturas de Odoo y Mercury (desde 2025) que ninguna cuota explica: lo que «quién nos debe» y
 * «por cobrar» de Cobranza no ven, porque salen de las cuotas. Medido el 16 dic: kölbi, US$137.453 en tres facturas. Null si
 * no se pudo leer Conciliación.
 */
async function deudaQueCobranzaNoVe(hoy: string, cliente: string | undefined) {
  const anio = Number(hoy.slice(0, 4));
  const anios = aniosDeLaDeuda(anio, PRIMER_ANIO_DE_LA_DEUDA);
  const [cargas, pendiente, cuentas, yaCargados] = await Promise.all([
    Promise.all(anios.map((a) => cargarDocumentosDelAnio(a, hoy, "USD"))),
    loPendienteEnConciliacion({ fresca: !!cliente }),
    cuentasDeCobro(),
    numerosYaCargados(prisma),
  ]);
  if (!pendiente) return null;
  const nombreDeCuenta = new Map(cuentas.map((c) => [c.id, c.nombre]));
  // Cada factura de la carga de SU año: la de un año con un pago en el siguiente viene también en esa carga, sin saldo.
  const todos = cargas.flatMap((r, i) => r.documentos.filter((d) => d.fechaISO.startsWith(`${anios[i]}-`)));
  const docs = todos.filter((d) => !d.esNota && d.porCobrar > 0.005 && (!cliente || calzaParaBuscar(cliente, (d.cuentaId && nombreDeCuenta.get(d.cuentaId)) || d.cliente)));
  const deuda = deudaSinCuotaPorCliente(facturasSinCuota(docs, pendiente), nombreDeCuenta, juntarYaCargados(yaCargados));
  // Lo que Conciliación lista sin cuota y este total no lee: de antes de 2025, o lo que el punto de equilibrio no cuenta como
  // venta o no pudo convertir. Solo en el total (con un cliente no se sabe de quién es sin leerlas).
  const leidas = new Set(todos.map(claveDeConciliacion));
  const fueraDelTotal = cliente
    ? 0
    : [...pendiente].filter(([k, cs]) => (k.startsWith("f:") || k.startsWith("fm:")) && !leidas.has(k) && cs.some((c) => LINEAS_SIN_CUOTA.has(c))).length;
  return { ...deuda, fueraDelTotal, desde: anios[0] };
}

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

/** Los tramos de antigüedad de Cobranza: todos son vencido. */
const VENCIDOS: ReadonlySet<GrupoCobro> = new Set<GrupoCobro>(BUCKETS_ORDEN);
/** La regla de la entrega de Cobranza (engine.ts), con los nombres de la fila de la cola. */
const esperaSuEntrega = (r: { contraEntrega: boolean; entregadoEn: string | null }) => esperaLaEntrega({ contraEntrega: r.contraEntrega, entregadoEnISO: r.entregadoEn });
const TOPE_DE_FILAS = 40;

// ── Facturación y cobranza ──────────────────────────────────────────────────────

export const FINANZAS_COBROS = definirDeFinanzas({
  nombre: "finanzas_cobros",
  titulo: "Qué facturar y qué cobrar",
  guarda: "cobranza",
  descripcion:
    "Para «qué facturo esta quincena / mañana», «qué facturas hay por cobrar», «quién nos debe y desde cuándo» y «qué cuentas son incobrables». Da lo que toca facturar (las cuotas sin factura hasta una fecha: por defecto, el fin de esta quincena; para «mañana», pasa esa fecha), las facturas por cobrar (cuántas, el total y lo vencido, del mes y de todo), quién nos debe (cuánto y desde cuándo, cliente por cliente) y las cuentas incobrables con su total. Con `cliente`, solo ese. Son los números de la pantalla de Cobranza, que salen de las cuotas: si hay facturas de Odoo o Mercury que ninguna cuota explica y siguen sin pagar, lo avisa aparte, cliente por cliente, con qué revisar y quién. Para TODO lo de un cliente, usa finanzas_cuenta.",
  entrada: z.object({
    que: z
      .enum(["todo", "por_facturar", "por_cobrar", "quien_debe", "incobrables"])
      .optional()
      .describe("Qué parte: todo (por defecto), por_facturar, por_cobrar, quien_debe o incobrables (las cuentas marcadas incobrables, con lo que quedó sin cobrar)."),
    hasta: fechaISO.optional().describe("Para por_facturar: hasta qué día, AAAA-MM-DD (por defecto, el fin de esta quincena)."),
    cliente: z.string().trim().min(1).max(120).optional().describe("Solo los clientes cuyo nombre tiene estas palabras."),
  }),
  async leer(ctx, e) {
    const hoy = hoyDe(ctx);
    const que = e.que ?? "todo";
    // Las incobrables no salen de la cola (no están en ella): sin leerla.
    const cola = que === "incobrables" ? [] : (await loadColaCobros(hoy)).filter((r) => !e.cliente || calzaParaBuscar(e.cliente, r.clienteNombre));
    const datos: Record<string, unknown> = { hoy, fuente: FUENTE_COBRANZA };

    if (que === "todo" || que === "por_facturar") {
      const hasta = e.hasta ?? finQuincenaISO(hoy);
      // Sin factura y con su día hasta `hasta`. Un contra entrega sin entregar no se factura todavía (como la cola).
      const sinFactura = cola.filter((r) => !r.fechaEmision && r.fechaProgramada <= hasta && !esperaSuEntrega(r));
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

    if (que === "todo" || que === "por_cobrar" || que === "quien_debe") {
      // Lo por cobrar y quién nos debe salen de las cuotas: lo que deben las facturas que ninguna cuota explica, aparte y avisado.
      const sinCuota = await deudaQueCobranzaNoVe(hoy, e.cliente);
      const aparte = sinCuota ? facturasQueVanAparte(sinCuota) : {};
      if (!sinCuota) datos.noCuadraConLasFacturas = NO_SE_LEYO_CONCILIACION;
      else if (sinCuota.total <= 1 && Object.keys(aparte).length) {
        datos.facturasAparte = { nota: "Ninguna factura que ninguna cuota explica sigue sin pagar: lo de arriba no cambia. Solo esto, que va aparte.", ...aparte };
      } else if (sinCuota.total > 1) {
        datos.noCuadraConLasFacturas = {
          aviso: `⚠ Además de lo de arriba, que sale de las cuotas de Cobranza: según Odoo y Mercury (las facturas desde ${sinCuota.desde}), ${sinCuota.facturas === 1 ? "una factura que ninguna cuota explica sigue sin pagar" : `${sinCuota.facturas} facturas que ninguna cuota explica siguen sin pagar`}, por ${monto(sinCuota.total, "USD")} (en dólares al tipo de cambio de su mes). Son las que Finanzas › Conciliación lista sin cuota o sin cuenta en Nexus. Cobranza no las cuenta en lo por cobrar ni en quién nos debe. Díselo a la persona junto al total, sin sumarlo a los montos de Cobranza (que van por moneda).`,
          facturas: sinCuota.facturas,
          total: monto(sinCuota.total, "USD"),
          porCliente: sinCuota.porCliente.slice(0, TOPE_DE_FILAS).map((g) => ({
            cliente: g.cuentaId ? g.cliente : `${g.cliente} (la factura no está ligada a una cuenta de Nexus)`,
            debe: monto(g.porCobrar, "USD"),
            facturas: g.facturas,
            desde: g.desde,
          })),
          ...(sinCuota.porCliente.length > TOPE_DE_FILAS ? { masClientes: sinCuota.porCliente.length - TOPE_DE_FILAS } : {}),
          queRevisar: QUE_REVISAR_DE_UNA_FACTURA_SIN_CUOTA,
          quien: `${RESPONSABLE_DE_COBRO.nombre}, que cobra y factura.`,
          comoSeMide: `Con esta misma pregunta: cuando una cuota la explica (con su número o por su monto) o alguien la desestima en Finanzas › Conciliación, sale de esta lista. Si es de una cuota, entra en lo por cobrar de Cobranza.${e.cliente ? "" : " El total lee Conciliación guardada hasta un minuto: lo arreglado recién se ve al preguntar por ese cliente."}`,
          paraUnCliente: "Cuáles son las facturas de un cliente y lo que debe según cada lado: finanzas_cuenta.",
          ...aparte,
        };
      }
    }

    if (que === "todo" || que === "incobrables") {
      const inc = await leerIncobrables(e.cliente);
      if (!inc) datos.incobrables = "Las cuentas incobrables todavía no están instaladas en esta base de Nexus (falta su paso de la base).";
      else if (que === "incobrables") datos.incobrables = inc;
      else datos.incobrables = { cuentas: inc.cuentas, total: inc.total, nota: "El detalle, con que: incobrables." };
    }
    return { ok: true, datos };
  },
});

export const FINANZAS_CUENTA = definirDeFinanzas({
  nombre: "finanzas_cuenta",
  titulo: "El estado de cuenta de un cliente",
  guarda: "cobranza",
  descripcion:
    "Para TODO lo de un cliente: «¿cómo está RC Inmobiliaria?», «¿cuándo fue lo último que le facturamos a kölbi?», «¿cuánto nos debe y desde cuándo?», «¿cuánto tarda en pagar?», «¿cuánto pesa kölbi en nuestros ingresos?», «¿cuánto nos deja kölbi en comisiones de HubSpot?», «¿cuánto le vendimos este año?». Da su ingreso de Smarteam del año (servicio facturado más su comisión de HubSpot estimada; con la Caja, su parte del total) y su estado de cuenta: los servicios con su tipo y su plan de cuotas, lo facturado, pagado, por pagar y vencido por moneda, el último mes facturado y la última cuota programada (con su nota), las facturas de este año y el anterior de Odoo o Mercury con su estado, sus pagos y la parte de servicio y de licencia (las de kölbi juntan las dos), las facturas que ninguna cuota explica (con el aviso si las cuotas y las facturas no cuadran), los días promedio de pago, las licencias que se le revenden, las comisiones de aliados de la cuenta, lo vendido en HubSpot este año y el anterior (aparte de lo facturado), si está marcada incobrable y, para Super Admin, su rentabilidad. Son los números del cronograma de la cuenta en Cobranza.",
  entrada: z.object({ cliente: clienteDeCobro }),
  async leer(ctx, e) {
    const c = await laCuentaDeCobro(e.cliente);
    if (esRespuesta(c)) return c;
    const hoy = hoyDe(ctx);
    const anio = Number(hoy.slice(0, 4));
    const conRentabilidad = veRentabilidad(ctx.persona.roleEnum);
    // ⛔ Los contratos de licencias (montos y lo que se le paga a HubSpot) se ven en Punto de equilibrio, que pide la
    // Caja: con Cobranza sola no llegan (la API de licencias es solo de dirección).
    const conLicencias = await puedeEnFinanzas(ctx.persona, "caja");
    // ⛔ Lo vendido trato por trato, con su monto: con el permiso de ver Ventas (el del monto de un negocio en Nexus).
    const conVentas = await veLosMontosDeLasVentas(ctx.persona);
    // Este año y el anterior: en enero, una factura de diciembre sin pagar no puede desaparecer.
    // El reporte del punto de equilibrio (sus comisiones, para la parte del total) se pide a la vez que lo demás: solo con la Caja.
    const [d, documentosDelAnterior, documentos, licencias, comisiones, serviciosConTipo, lineas, margen, comisionesDelAnio, ventasDeLaCuenta, pendiente, yaCargados] = await Promise.all([
      getCuentaDetail(c.id),
      cargarDocumentosDelAnio(anio - 1, hoy, "USD"),
      cargarDocumentosDelAnio(anio, hoy, "USD"),
      conLicencias ? cargarLicencias() : Promise.resolve([]),
      loadComisionesPartner(),
      prisma.servicioContratado.findMany({ where: { cuentaId: c.id }, select: { id: true, tipoServicio: true, modalidad: true, descripcion: true, tipoFinanzas: true } }),
      lineasDeLosServicios(),
      // Si falla, se dice: no es lo mismo que «no tiene rentabilidad».
      conRentabilidad ? cargarMargenDeLaCuenta(c.clientId, ctx.ahora).catch(() => "fallo" as const) : Promise.resolve(null),
      conLicencias ? reporteComoLaPantalla(ctx, anio, hoy).then((r): MesesConComisiones => r.reporte) : Promise.resolve(null),
      conVentas
        ? prisma.ventaGanada.findMany({
            where: { ...VENTA_QUE_CUENTA, clientId: c.clientId, fechaCierre: { gte: new Date(`${anio - 1}-01-01T00:00:00Z`), lt: new Date(`${anio + 1}-01-01T00:00:00Z`) } },
            select: { nombre: true, fechaCierre: true, monto: true, moneda: true, montoConvertidoHubspot: true, tipoDeNegocio: true },
          })
        : Promise.resolve([]),
      loPendienteEnConciliacion(),
      numerosYaCargados(prisma).then(juntarYaCargados),
    ]);
    if (!d) return { ok: false, texto: mensajeDeNingunaDeCobro(e.cliente) };
    const tipoDe = new Map(
      serviciosConTipo.map((s) => [s.id, esTipoFinanzas(s.tipoFinanzas) ? NOMBRE_DEL_TIPO_FIN[s.tipoFinanzas] : `${NOMBRE_DEL_TIPO_FIN[proponerTipo({ ...s, lineas: lineas.get(s.id) ?? [] }).tipo]} (lo propone Nexus)`]),
    );
    const cobros = d.servicios.flatMap((s) => s.cobros.map((x) => ({ ...x, servicio: s.descripcion ?? s.tipoServicio, tipoServicio: s.tipoServicio })));
    // Las facturas de Odoo de las cuotas sin cobrar que Odoo anuló (RC Inmobiliaria, 15 dic: la FAC/2026/0409 con su nota
    // de crédito). Por el número: la cuota no siempre está cruzada con su factura.
    const anuladas = await anuladasEnOdoo(cobros.filter((x) => x.estado !== "COBRADO" && x.numeroFactura).map((x) => x.numeroFactura!));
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
      // La factura de la cuota, anulada en Odoo (RC Inmobiliaria, 15 dic: la FAC/2026/0409 con su nota de crédito).
      ...(x.estado !== "COBRADO" && x.numeroFactura && anuladas.has(x.numeroFactura.trim())
        ? { avisoDeOdoo: `Odoo anuló la ${x.numeroFactura.trim()} (con una nota de crédito o cancelada): esta cuota sigue por cobrar en Nexus, pero quizá ya no se cobra. Se revisa en Finanzas › Conciliación.` }
        : {}),
    });
    const facturadas = cobros.filter((x) => !!x.fechaEmision).sort(porPeriodo);
    const cobradas = cobros.filter((x) => !!x.fechaCobro).sort((a, b) => a.fechaCobro!.localeCompare(b.fechaCobro!));
    const pendientes = cobros.filter((x) => x.estado !== "COBRADO").sort(porPeriodo);
    const ultima = [...cobros].sort(porPeriodo).at(-1);
    const licencia = licencias.filter((l) => l.cuentaId === c.id);
    // Cada factura de la carga de SU año: la del año anterior con un pago este año también viene en la carga de este año,
    // como «de otro año» y sin saldo, y saldría dos veces (una «pagada» aunque deba).
    const deSuAnio = (r: typeof documentos, a: number) => r.documentos.filter((x) => x.cuentaId === c.id && x.fechaISO.startsWith(`${a}-`));
    const docs = [...deSuAnio(documentosDelAnterior, anio - 1), ...deSuAnio(documentos, anio)].sort((a, b) => a.fechaISO.localeCompare(b.fechaISO));
    // Los pagos de cada factura del año (la copia de Odoo y de Mercury).
    const pagos = docs.length
      ? await prisma.pagoDeFactura.findMany({
          where: { estadoEspejo: "VIGENTE", OR: [{ facturaOdooId: { in: docs.filter((x) => x.fuente === "ODOO").map((x) => x.id) } }, { facturaMercuryId: { in: docs.filter((x) => x.fuente === "MERCURY").map((x) => x.id) } }] },
          orderBy: { fecha: "asc" },
          select: { facturaOdooId: true, facturaMercuryId: true, fecha: true, monto: true, moneda: true, tipo: true },
        })
      : [];
    const pagosDe = new Map<string, string[]>();
    for (const p of pagos) {
      const id = p.facturaOdooId ?? p.facturaMercuryId;
      if (!id) continue;
      pagosDe.set(id, [...(pagosDe.get(id) ?? []), `${dia(p.fecha)} · ${monto(num(p.monto), p.moneda)}${p.tipo === "NOTA_DE_CREDITO" ? " (nota de crédito)" : ""}`]);
    }
    // Las facturas (de este año y el anterior) que ninguna cuota explica, con la regla de Finanzas › Conciliación: con «Usar
    // las facturas» apagado, Nexus no las cuenta.
    const facturas = docs.filter((x) => !x.esNota);
    const ultimaFactura = facturas.at(-1);
    // Las de años anteriores al anterior (desde 2025): el 1 de enero una factura sin pagar de hace dos años no puede
    // desaparecer de la cuenta. Hoy no hay ninguno.
    const aniosViejos = aniosDeLaDeuda(anio, PRIMER_ANIO_DE_LA_DEUDA).filter((a) => a < anio - 1);
    const viejas = (await Promise.all(aniosViejos.map((a) => cargarDocumentosDelAnio(a, hoy, "USD")))).flatMap((r, i) =>
      r.documentos.filter((x) => x.cuentaId === c.id && !x.esNota && x.fechaISO.startsWith(`${aniosViejos[i]}-`) && x.porCobrar > 0.005),
    );
    // Conciliación ya deja fuera las anuladas, las liberadas y lo desestimado: una sola regla.
    const sinCuota = pendiente ? facturasSinCuota([...viejas, ...facturas], pendiente) : [];
    // Las que ya están en la comisión de un aliado o en un ingreso variable: no les falta una cuota (se siguen ahí).
    const enOtroLado = (x: { numero: string }) => yaCargados.get(normalizarNumero(x.numero));
    // Lo que debe según las facturas que ninguna cuota explica: la diferencia que el estado de cuenta de Cobranza no ve.
    const porCobrarSinCuota = Math.round(sinCuota.filter((x) => !enOtroLado(x)).reduce((n, x) => n + x.porCobrar, 0) * 100) / 100;
    const porCobrarEnOtroLado = Math.round(sinCuota.filter((x) => enOtroLado(x)).reduce((n, x) => n + x.porCobrar, 0) * 100) / 100;
    // Las facturas sin pagar que alguna cuota explica, con su línea de Conciliación (si está en alguna): lo que explica el
    // resto cuando las cuotas dicen que no debe nada.
    const sinCuotaIds = new Set(sinCuota.map((x) => x.id));
    const conCuotaSinPagar = [...viejas, ...facturas].filter((x) => x.porCobrar > 0.005 && !sinCuotaIds.has(x.id)).sort((a, b) => b.porCobrar - a.porCobrar);
    const estado = armarEstadoDeCuenta(
      cobros.map((x) => ({ estado: x.estado, periodo: x.periodo, fechaProgramada: x.fechaProgramada, fechaEmision: x.fechaEmision, fechaCobro: x.fechaCobro, numeroFactura: x.numeroFactura, monto: x.monto, moneda: x.moneda, tipoServicio: x.tipoServicio, contraEntrega: x.contraEntrega, entregadoEn: x.entregadoEn })),
      { hoy, creditoDias: d.creditoDias, monedaDeLaCuenta: d.moneda },
    );
    // Lo por cobrar según Odoo y Mercury (las facturas de este año y el anterior), contra el de las cuotas: con «Usar las facturas» apagado
    // manda el de las cuotas, y una factura sin cuota no está en él (kölbi, 15 dic: ₡20,8 millones que las cuotas no ven).
    const porCobrarFacturas = Math.round([...viejas, ...docs].reduce((n, x) => n + x.porCobrar, 0) * 100) / 100;
    const porPagarCuotas = estado.totales.reduce((n, t) => n + t.porPagar, 0);
    const avisoDeLaCuenta = {
      segunLasCuotas: porPagarCuotas < 1 ? "no debe nada" : `debe ${montosPorMoneda(Object.fromEntries(estado.totales.map((t) => [t.moneda, t.porPagar])))}`,
      cuotasEnCero: porPagarCuotas < 1,
      porCobrarFacturas,
      sinCuotaSinPagar: sinCuota.filter((x) => x.porCobrar > 0.005 && !enOtroLado(x)).length,
      porCobrarSinCuota,
      porCobrarEnOtroLado,
    };
    const unAnioAtras = `${anio - 1}${hoy.slice(4)}`;
    const pago = diasPromedioDePago(cobros, unAnioAtras);
    const deLaCuenta = comisiones.comisiones.filter((x) => x.clientId === c.clientId);
    // Su ingreso de Smarteam del año (servicio + su comisión de HubSpot). La parte del total, solo con la Caja: el total es
    // del Punto de equilibrio. Sin la Caja no hace falta su reporte (las comisiones del total no se usan).
    const ingreso = await cargarIngresoDelAnio(anio, hoy, comisionesDelAnio, documentos);
    const suIngreso = ingresoDelCliente(ingreso, c.clientId);
    const usdC = (n: number) => monto(n, "USD");
    const comisionAlMes = ingreso.comisionMensualDeHoy.get(c.clientId) ?? 0;
    // Las facturas del año que no suman a su servicio porque su plata ya está en una comisión o un ingreso variable.
    const yaEnOtroLado = new Map(ingreso.yaCargadas.facturas.map((f) => [f.numero.trim(), f.en] as const));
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
          ? { desde: diaEnCostaRica(d.incobrable.en), laMarco: d.incobrable.por, motivo: d.incobrable.motivo, nota: "No cuenta en lo por cobrar, la cola, la caja ni lo comprometido; su monto va aparte, en «Incobrable»." }
          : null,
        estadoDeCuenta: estado.totales.map((t) => ({
          moneda: t.moneda,
          facturado: monto(t.facturado, t.moneda),
          pagado: monto(t.pagado, t.moneda),
          porPagar: monto(t.porPagar, t.moneda),
          vencido: monto(t.vencido, t.moneda),
          ...(t.nVencidas ? { facturasVencidas: t.nVencidas } : {}),
        })),
        porCobrarSegunLasFacturas: {
          total: monto(porCobrarFacturas, "USD"),
          nota: `Lo que Odoo y Mercury dan por cobrar en las facturas de este año y el anterior${viejas.length ? ` (y ${viejas.length} sin pagar de antes)` : ""}, en dólares al tipo de cambio de su mes.`,
          ...(!pendiente
            ? { conciliacion: NO_SE_LEYO_CONCILIACION }
            : porCobrarSinCuota > 1
              ? { aviso: avisoDeNoCuadra(avisoDeLaCuenta) }
              : porCobrarFacturas > 1 && porPagarCuotas < 1
                ? { aviso: avisoDeNoCuadra(avisoDeLaCuenta) }
                : {}),
          ...(pendiente && porPagarCuotas < 1 && conCuotaSinPagar.length
            ? {
                facturasConCuotaSinPagar: conCuotaSinPagar
                  .slice(0, 12)
                  .map((x) => `${x.numero} (${x.fechaISO}, debe ${monto(x.porCobrar, "USD")}): ${dondeEstaEnConciliacion(pendiente.get(claveDeConciliacion(x)))}`),
              }
            : {}),
        },
        ...(estado.porPagar.some((f) => f.estado === "vencida")
          ? {
              vencidas: estado.porPagar
                .filter((f) => f.estado === "vencida")
                .slice(0, 12)
                .map((f) => ({ numero: f.numero, periodo: f.periodo, monto: monto(f.monto, f.moneda), vencio: f.vence, diasVencida: f.diasVencida })),
            }
          : {}),
        diasPromedioDePago: pago.dias === null ? "sin cuotas cobradas con su factura en el último año" : { dias: pago.dias, deCuotas: pago.cuotas, laMasLarga: pago.laMasLarga, nota: "De la factura al cobro, en las cuotas cobradas del último año. Ninguna pantalla lo muestra todavía: lo arma Nexus con las cuotas de la cuenta." },
        servicios: d.servicios.map((s) => ({
          servicio: s.descripcion ?? s.tipoServicio,
          tipo: tipoDe.get(s.id) ?? s.tipoServicio,
          modalidad: s.modalidad === "RECURRENTE" ? "mensual" : "por proyecto",
          monto: monto(s.montoTotal, s.moneda),
          estado: s.estado.toLowerCase(),
          desde: s.fechaInicioFacturacion,
          ...(s.duracionMeses ? { meses: s.duracionMeses } : {}),
          ...(s.contratoFin ? { finDelContrato: s.contratoFin } : {}),
          plan: s.planActivo
            ? `${s.planActivo.numCuotas ?? s.planActivo.cuotas.length} cuotas (${s.planActivo.template.toLowerCase()})${s.planActivo.desdePeriodo ? ` desde ${s.planActivo.desdePeriodo}` : ""}`
            : "sin plan de pago: no genera cuotas",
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
                ...(porCobrarSinCuota > 1 ? { porCobrar: `${monto(porCobrarSinCuota, "USD")} (en dólares al tipo de cambio de su mes)` } : {}),
                // Las sin pagar primero (de la que más debe a la que menos), después las pagadas, de la más nueva a la más vieja.
                numeros: [...sinCuota]
                  .sort((a, b) => b.porCobrar - a.porCobrar || b.fechaISO.localeCompare(a.fechaISO))
                  .slice(0, 12)
                  .map((x) => {
                    const en = enOtroLado(x);
                    return `${x.numero} (${x.fechaISO}, ${monto(x.neto, x.moneda)}, ${x.porCobrar > 0 ? `sin pagar: debe ${monto(x.porCobrar, "USD")}` : "pagada"})${en ? `: ya está en ${en}, no le falta una cuota (no suma a lo que debe según las facturas sin cuota)` : ""}`;
                  }),
                ...(sinCuota.length > 12 ? { masFacturas: sinCuota.length - 12 } : {}),
                nota: "Están en Odoo o Mercury pero ninguna cuota de Cobranza las explica (ni con su número ni por su monto): el «último mes facturado» y lo pendiente salen de las cuotas y no las cuentan.",
                queRevisar: QUE_REVISAR_DE_UNA_FACTURA_SIN_CUOTA,
                quien: `${RESPONSABLE_DE_COBRO.nombre}, que cobra y factura.`,
                comoSeMide: "Con esta misma pregunta: cuando una cuota la explica (con su número o por su monto) o alguien la desestima en Finanzas › Conciliación, sale de esta lista. Si es de una cuota, entra en lo que Cobranza dice que debe.",
              },
            }
          : {}),
        pendientes: { cuotas: pendientes.length, total: montosPorMoneda(sumarPorMoneda(pendientes)), primeras: pendientes.slice(0, 24).map(fila) },
        licencias: licencia.length
          ? licencia.map((l) => ({
              proveedor: l.proveedor,
              // Como la pantalla de licencias: el % de servicio y lo que se le paga al proveedor, con la Caja; el monto
              // del contrato, solo dirección.
              ...(isCostosRole(ctx.persona.roleEnum)
                ? { contrato: monto(l.montoContrato, l.moneda), deEsoEsServicio: monto(l.montoServicio, l.moneda), deEsoEsLicencia: monto(l.montoContrato - l.montoServicio, l.moneda) }
                : { servicio: pctDeServicio(l) }),
              desde: l.desde,
              hasta: l.hasta,
              ...(l.costos.length ? { seLePagaAlProveedor: l.costos.map((x) => `${x.proveedor}: ${monto(x.monto, x.moneda)} cada ${x.cadaMeses === 1 ? "mes" : `${x.cadaMeses} meses`}${x.mesesDeCredito ? `, ${x.mesesDeCredito} meses de crédito` : ""}`) } : {}),
            }))
          : conLicencias
            ? undefined
            : "Los contratos de licencias se ven con el permiso de la Caja (Finanzas › Punto de equilibrio): esta persona no lo tiene.",
        enElIngresoDeSmarteam: {
          anio,
          ingreso: usdC(suIngreso?.ingreso ?? 0),
          servicioFacturado: usdC(suIngreso?.servicio ?? 0),
          comisionDeHubspotEstimada: usdC(suIngreso?.comisionDeHubspot ?? 0),
          ...(conLicencias && suIngreso
            ? {
                parte: `${suIngreso.parte} % del ingreso de Smarteam del año (${usdC(ingreso.ingreso)})`,
                otrasMedidas: { parteSoloServicio: `${suIngreso.parteSoloServicio} %`, parteConLicencias: `${suIngreso.parteConLicencias} %`, conLicencias: usdC(suIngreso.servicio + suIngreso.licencias) },
              }
            : conLicencias
              ? {}
              : { parte: "Su parte del total pide el permiso de la Caja (Finanzas › Punto de equilibrio): esta persona no lo tiene." }),
          queMide: QUE_MIDE_EL_INGRESO,
        },
        ...(comisionAlMes || suIngreso?.comisionDeHubspot
          ? {
              comisionDeHubspot: {
                alMesHoy: usdC(comisionAlMes),
                enElAnioEstimada: usdC(suIngreso?.comisionDeHubspot ?? 0),
                ...(ingreso.copiaDePartner ? { copiaDePartnerDel: ingreso.copiaDePartner } : {}),
                comoSeReparte: repartoDeHubspotEnPalabras(ingreso),
                nota: `Al mes hoy: lo que HubSpot Partner proyecta de esta cuenta en la copia ${ingreso.copiaDePartner ? `del ${ingreso.copiaDePartner}` : "de Partner (no hay ninguna)"} (el 20 % de lo que paga de licencias al mes). ${LA_COMISION_DE_HUBSPOT_ES_INTERNA}`,
              },
            }
          : {}),
        ...(!conVentas
          ? { vendidoEnHubspot: "Lo vendido en HubSpot trato por trato, con su monto, lo ve quien tiene el permiso de ver Ventas: esta persona no lo tiene." }
          : ventasDeLaCuenta.length
          ? {
              vendidoEnHubspot: {
                ...vendidoDeLaCuenta(
                  ventasDeLaCuenta.map((v) => ({
                    trato: v.nombre,
                    fecha: dia(v.fechaCierre)!,
                    monto: v.montoConvertidoHubspot !== null ? num(v.montoConvertidoHubspot) : v.monto !== null ? num(v.monto) : null,
                    moneda: v.montoConvertidoHubspot !== null ? "USD" : v.moneda,
                    tipoDeNegocio: v.tipoDeNegocio,
                  })),
                  anio,
                ),
                nota: "Lo VENDIDO: lo ganado en HubSpot por la fecha de cierre del trato (lo firmado). NO es lo facturado (arriba, en las facturas y las cuotas): un trato se factura en los meses que siguen. No se suman ni se restan. Di siempre cuál de los dos estás dando.",
                fuente: "Las ventas ganadas de la copia de HubSpot (las que cuentan como venta: ganadas y no excluidas) a nombre de esta empresa en Nexus. Solo esta ficha: las de otra ficha del mismo grupo (otra unidad, la empresa de arriba) no salen.",
              },
            }
          : {
              vendidoEnHubspot: `Ninguna venta ganada en HubSpot a nombre de esta empresa en ${anio - 1} ni en ${anio}. Lo vendido NO es lo facturado (arriba): una cuenta factura sus cuotas sin ventas nuevas. Solo mira esta ficha: las ventas de otra ficha del mismo grupo (otra unidad, la empresa de arriba) no salen.`,
            }),
        ...(deLaCuenta.length
          ? {
              comisionesDeAliados: {
                comisiones: deLaCuenta.length,
                total: montosPorMoneda(sumarPorMoneda(deLaCuenta)),
                cobradas: montosPorMoneda(sumarPorMoneda(deLaCuenta.filter((x) => x.estado === "COBRADO"))),
                ultimas: deLaCuenta
                  .sort((a, b) => b.fecha.localeCompare(a.fecha))
                  .slice(0, 6)
                  .map((x) => `${x.fecha} · ${x.partner} · ${monto(x.monto, x.moneda)} · ${x.estado === "COBRADO" ? "cobrada" : x.montoEsProyeccion ? "estimada" : "por cobrar"}`),
              },
            }
          : {}),
        facturas: docs.slice(-24).map((x) => {
          const p = partesDeLaFactura(x);
          return {
            numero: x.numero,
            fecha: x.fechaISO,
            ...(x.esNota ? { notaDeCredito: true } : {}),
            monto: monto(x.neto, x.moneda),
            ...(p.licencias > 0 ? { servicio: monto(x.neto * p.servicio, x.moneda), licencia: monto(x.neto * p.licencias, x.moneda) } : {}),
            ...(x.esNota ? {} : x.porCobrar > 0 ? { porCobrarEnDolares: monto(x.porCobrar, "USD") } : { pagada: true }),
            ...(pagosDe.get(x.id) ? { pagos: pagosDe.get(x.id) } : {}),
            clase: x.porque,
            ...(x.fechaISO.startsWith(`${anio}-`) && yaEnOtroLado.has(x.numero.trim())
              ? { noSumaAlServicio: `Ya está en ${yaEnOtroLado.get(x.numero.trim())}: no suma a su servicio facturado (enElIngresoDeSmarteam) para no contarla dos veces.` }
              : {}),
          };
        }),
        ...(conRentabilidad
          ? {
              rentabilidad: margen === "fallo"
                ? "No se pudo cargar la rentabilidad de la cuenta ahora: no es que no tenga. Que la persona la mire en Customer Success › Rentabilidad."
                : margen?.total
                ? {
                    periodo: margen.etiqueta,
                    ingreso: monto(margen.total.ingreso, "USD"),
                    costoDeLasHoras: monto(margen.total.costo, "USD"),
                    margen: monto(margen.total.margen, "USD"),
                    ...(margen.total.margenPct !== null ? { margenPct: `${Math.round(margen.total.margenPct * 100)} %` } : {}),
                    horas: Math.round(margen.total.horas * 10) / 10,
                    nota: "Customer Success › Rentabilidad de la cuenta (el último trimestre cerrado). Solo Super Admin.",
                  }
                : "Sin rentabilidad para esta cuenta en el último trimestre cerrado.",
            }
          : {}),
        fuente: `${FUENTE_COBRANZA} El estado de cuenta, con la misma regla que el que se le manda al cliente (lo vencido pasó su crédito). Las facturas de este año y el anterior y sus pagos, de la copia de Odoo y de Mercury (lo por cobrar de cada una, en dólares al tipo de cambio de su mes); la parte de licencia, del contrato de licencias de la cuenta; las comisiones, de Finanzas › Comisiones de aliados.`,
      },
    };
  },
});

// ── Buscar facturas ─────────────────────────────────────────────────────────────

const ESTADO_DE_MERCURY: Record<string, string> = { Paid: "pagada", Unpaid: "sin pagar", Cancelled: "anulada", Processing: "pago en proceso" };
const TOPE_DE_FACTURAS = 25;

/** «16,5 % servicio»: lo que la pantalla de licencias le muestra a quien no es dirección (sin el monto del contrato). */
const pctDeServicio = (l: { montoContrato: number; montoServicio: number }) =>
  l.montoContrato > 0 ? `${(Math.round((l.montoServicio / l.montoContrato) * 1000) / 10).toLocaleString("es-CR")} % servicio` : "sin monto del contrato";

export const FINANZAS_FACTURAS = definirDeFinanzas({
  nombre: "finanzas_facturas",
  titulo: "Buscar facturas",
  guarda: "cobranza",
  descripcion:
    "Para «¿de quién es la FAC/2026/0398?», «¿qué facturas tiene Teamnet este año?» o «¿hay una factura por US$2.800?». Busca en las facturas de Odoo (las nacionales) y de Mercury (las internacionales), también las notas de crédito, por número, cliente o monto (sin o con impuestos), y entre dos fechas. Cada una con su fecha, su vencimiento, el monto sin y con impuestos, lo que queda por pagar, su estado y sus pagos (día y monto). Hace falta al menos uno: numero, cliente o monto.",
  entrada: z.object({
    numero: z.string().trim().min(2).max(40).optional().describe("El número o un pedazo («0398», «FAC/2026/0398», «INV-26»)."),
    cliente: z.string().trim().min(2).max(120).optional().describe("El cliente, por su nombre."),
    monto: z.number().positive().optional().describe("El monto, sin o con impuestos, en la moneda de la factura."),
    desde: fechaISO.optional().describe("Desde qué día de factura (AAAA-MM-DD). Por defecto, el 1 de enero del año pasado."),
    hasta: fechaISO.optional().describe("Hasta qué día de factura (AAAA-MM-DD)."),
    soloPorCobrar: z.boolean().optional().describe("true: solo las que tienen algo por pagar."),
  }),
  async leer(ctx, e) {
    if (!e.numero && !e.cliente && e.monto === undefined) return { ok: false, texto: "Dime qué buscar: numero, cliente o monto." };
    const hoy = hoyDe(ctx);
    const desde = e.desde ?? (e.numero ? "2000-01-01" : `${Number(hoy.slice(0, 4)) - 1}-01-01`);
    const fechas = { gte: new Date(`${desde}T00:00:00Z`), ...(e.hasta ? { lte: new Date(`${e.hasta}T00:00:00Z`) } : {}) };
    const numero = e.numero?.trim();
    const [odoo, mercury, clientesMercury] = await Promise.all([
      prisma.facturaOdoo.findMany({
        where: { estadoEspejo: "VIGENTE", invoiceDate: fechas, ...(numero ? { numero: { contains: numero, mode: "insensitive" } } : {}) },
        orderBy: { invoiceDate: "desc" },
        select: {
          id: true, numero: true, moveType: true, state: true, paymentState: true, invoiceDate: true, invoiceDateDue: true, montoNeto: true, montoTotal: true, montoResidual: true, moneda: true, odooPartnerNombre: true,
          cuenta: { select: { client: { select: { name: true } } } },
          pagos: { where: { estadoEspejo: "VIGENTE" }, orderBy: { fecha: "asc" }, select: { fecha: true, monto: true, moneda: true, tipo: true } },
        },
      }),
      prisma.facturaMercury.findMany({
        where: { estadoEspejo: "VIGENTE", invoiceDate: fechas, ...(numero ? { numero: { contains: numero, mode: "insensitive" } } : {}) },
        orderBy: { invoiceDate: "desc" },
        select: {
          id: true, numero: true, invoiceDate: true, dueDate: true, monto: true, moneda: true, estado: true, clienteNombre: true, mercuryCustomerId: true,
          pagos: { where: { estadoEspejo: "VIGENTE" }, orderBy: { fecha: "asc" }, select: { fecha: true, monto: true, moneda: true, tipo: true } },
        },
      }),
      prisma.clienteMercury.findMany({ where: { cuentaId: { not: null } }, select: { mercuryCustomerId: true, cuenta: { select: { client: { select: { name: true } } } } } }),
    ]);
    const cuentaMercury = new Map(clientesMercury.map((c) => [c.mercuryCustomerId, c.cuenta?.client.name ?? null]));
    const pago = (p: { fecha: Date; monto: { toString(): string }; moneda: string; tipo: string }) =>
      `${dia(p.fecha)} · ${monto(num(p.monto), p.moneda)}${p.tipo === "NOTA_DE_CREDITO" ? " (nota de crédito)" : p.tipo === "PAGO" ? "" : ` (${p.tipo.toLowerCase()})`}`;
    const filas = [
      ...odoo.map((f) => {
        const esNota = f.moveType === "out_refund";
        const signo = esNota ? -1 : 1;
        // Lo que el cliente debe: el saldo de una factura vigente. El de una nota de crédito sin aplicar, una anulada, un
        // borrador o una revertida no es deuda (Odoo igual lo deja como residual). Solo los estados que dicen «se debe»:
        // uno que Nexus no conoce no se cuenta como deuda (se muestra su saldo de Odoo aparte).
        const esDeuda = !esNota && f.state === "posted" && (f.paymentState === "not_paid" || f.paymentState === "partial");
        return {
          orden: dia(f.invoiceDate)!,
          clientes: [f.odooPartnerNombre, f.cuenta?.client.name ?? ""],
          montos: [num(f.montoNeto), num(f.montoTotal)],
          porPagar: esDeuda ? num(f.montoResidual) : 0,
          fila: {
            de: "Odoo",
            numero: f.numero,
            ...(esNota ? { notaDeCredito: true } : {}),
            fecha: dia(f.invoiceDate),
            ...(f.invoiceDateDue ? { vence: dia(f.invoiceDateDue) } : {}),
            cliente: f.cuenta?.client.name ?? f.odooPartnerNombre,
            ...(f.cuenta && f.cuenta.client.name !== f.odooPartnerNombre ? { enOdoo: f.odooPartnerNombre } : {}),
            sinImpuestos: monto(signo * num(f.montoNeto), f.moneda),
            conImpuestos: monto(signo * num(f.montoTotal), f.moneda),
            porPagar: monto(esDeuda ? num(f.montoResidual) : 0, f.moneda),
            ...(!esDeuda && num(f.montoResidual) > 0.005 ? { saldoEnOdoo: monto(num(f.montoResidual), f.moneda) } : {}),
            estado: f.state === "draft" ? "borrador" : estadoDePagoEnPalabras(f),
            ...(f.pagos.length ? { pagos: f.pagos.map(pago) } : {}),
            ...(f.cuenta ? {} : { sinCuentaEnNexus: true }),
          },
        };
      }),
      ...mercury.map((f) => {
        const cuenta = cuentaMercury.get(f.mercuryCustomerId) ?? null;
        const porPagar = f.estado === "Unpaid" || f.estado === "Processing" ? num(f.monto) : 0;
        return {
          orden: dia(f.invoiceDate)!,
          clientes: [f.clienteNombre, cuenta ?? ""],
          montos: [num(f.monto)],
          porPagar,
          fila: {
            de: "Mercury",
            numero: f.numero,
            fecha: dia(f.invoiceDate),
            ...(f.dueDate ? { vence: dia(f.dueDate) } : {}),
            cliente: cuenta ?? f.clienteNombre,
            ...(cuenta && cuenta !== f.clienteNombre ? { enMercury: f.clienteNombre } : {}),
            monto: monto(num(f.monto), f.moneda),
            porPagar: monto(porPagar, f.moneda),
            estado: ESTADO_DE_MERCURY[f.estado] ?? f.estado,
            ...(f.pagos.length ? { pagos: f.pagos.map(pago) } : {}),
            ...(cuenta ? {} : { sinCuentaEnNexus: true }),
          },
        };
      }),
    ]
      .filter((x) => !e.cliente || x.clientes.some((c) => c && calzaParaBuscar(e.cliente!, c)))
      .filter((x) => e.monto === undefined || calzaElMonto(e.monto, ...x.montos))
      .filter((x) => !e.soloPorCobrar || x.porPagar > 0.005)
      // Las más nuevas primero; con un monto, las que calzan al centavo antes que las que calzan con la holgura.
      .sort((a, b) => {
        if (e.monto !== undefined) {
          const exacta = (x: typeof a) => (x.montos.some((m) => Math.abs(Math.abs(m) - e.monto!) < 0.005) ? 0 : 1);
          const d = exacta(a) - exacta(b);
          if (d) return d;
        }
        return b.orden.localeCompare(a.orden);
      });
    if (!filas.length)
      return {
        ok: false,
        texto: `${e.soloPorCobrar ? "Ninguna factura de Odoo ni de Mercury con eso tiene saldo por pagar" : "No hay facturas de Odoo ni de Mercury con eso"} desde el ${desde}${e.hasta ? ` hasta el ${e.hasta}` : ""}.`,
      };
    return {
      ok: true,
      datos: {
        encontradas: filas.length,
        desde,
        ...(e.hasta ? { hasta: e.hasta } : {}),
        facturas: filas.slice(0, TOPE_DE_FACTURAS).map((x) => x.fila),
        ...(filas.length > TOPE_DE_FACTURAS ? { masFacturas: filas.length - TOPE_DE_FACTURAS, nota: "Son las más nuevas: acota con fechas o con el número." } : {}),
        fuente: "La copia de Odoo (facturas nacionales) y la de Mercury (internacionales), con los pagos que cada una trae. Lo «por pagar» de Odoo es el saldo con impuestos que Odoo da.",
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

/**
 * Las cuentas marcadas incobrables (finanzas_cobros, que: "incobrables"): desde cuándo, quién y por qué, y lo que quedó
 * sin cobrar. `null` si la base todavía no tiene las columnas (el SQL del 2026-12-15 sin aplicar).
 */
async function leerIncobrables(cliente?: string) {
  let todas;
  try {
    todas = await prisma.cuentaFinanciera.findMany({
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
    if (esquemaDesactualizado(e)) return null;
    throw e;
  }
  // Con `cliente`, la cantidad y el total son de las suyas, no de todas.
  const cuentas = cliente ? todas.filter((c) => calzaParaBuscar(cliente, c.client.name)) : todas;
  const filas = cuentas.map((c) => {
    const cobros = c.servicios.flatMap((s) => s.cobros).map((x) => ({ monto: num(x.monto), moneda: x.moneda, facturada: !!x.fechaEmision }));
    return {
      cliente: c.client.name,
      cuentaId: c.id,
      desde: c.incobrableEn ? diaEnCostaRica(c.incobrableEn) : null,
      laMarco: c.incobrablePor,
      motivo: c.incobrableMotivo,
      facturadoSinCobrar: montosPorMoneda(sumarPorMoneda(cobros.filter((x) => x.facturada))),
      programadoSinFacturar: montosPorMoneda(sumarPorMoneda(cobros.filter((x) => !x.facturada))),
      total: montosPorMoneda(sumarPorMoneda(cobros)),
    };
  });
  const todos = cuentas.flatMap((c) => c.servicios.flatMap((s) => s.cobros)).map((x) => ({ monto: num(x.monto), moneda: x.moneda }));
  return {
    cuentas: filas.length,
    total: montosPorMoneda(sumarPorMoneda(todos)),
    lista: filas,
    nota: "Estos montos son las cuotas sin cobrar de cada cuenta, de todos los años y en su moneda, con licencias. No cuentan en lo por cobrar, la cola, la caja ni lo comprometido. La línea «Incobrable» del punto de equilibrio es otro número: solo el año que se mira, en dólares y con la parte que cuenta ese reporte (sin licencias, si así está). Se marca o se deshace en la cuenta de Cobranza (o con finanzas_marcar_incobrable).",
  };
}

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

export interface CuentaDeBancoDelConector {
  id: string;
  nombre: string;
  moneda: string;
  origen: string;
  mercuryAccountId: string | null;
}

/** Las cuentas de banco activas, en el orden de «Dónde está la plata». */
export async function cuentasDeBanco(): Promise<CuentaDeBancoDelConector[]> {
  return prisma.cuentaDeBanco.findMany({ where: { activa: true }, orderBy: [{ orden: "asc" }, { nombre: "asc" }], select: { id: true, nombre: true, moneda: true, origen: true, mercuryAccountId: true } });
}

/** El nombre de una cuenta con su moneda, si el nombre no la dice. */
export const nombreDelBanco = (c: { nombre: string; moneda: string }) =>
  textoDelBanco(c.nombre).includes(c.moneda === "CRC" ? "colon" : "dolar") ? c.nombre : `${c.nombre} (${c.moneda === "CRC" ? "colones" : "dólares"})`;

/** La cuenta de banco que pidió la persona (por su id o su nombre), o la respuesta que dice cuáles calzan. */
export function elBanco(pedida: string, cuentas: CuentaDeBancoDelConector[]): CuentaDeBancoDelConector | { ok: false; texto: string } {
  const buscada = pedida.trim();
  const exacta = cuentas.filter((c) => c.id === buscada);
  const calzan = exacta.length ? exacta : cuentas.filter((c) => calzaParaBuscar(buscada, comoSeBuscaElBanco(c)));
  if (calzan.length === 1) return calzan[0];
  const lista = (calzan.length ? calzan : cuentas).map((c) => `«${nombreDelBanco(c)}» (id ${c.id})`).join("; ");
  return {
    ok: false,
    texto: calzan.length
      ? `«${buscada}» calza con ${calzan.length} cuentas: ${lista}. Pregúntale a la persona cuál y vuelve a llamar con su id.`
      : `No hay una cuenta de banco que se llame «${buscada}». Las cuentas: ${lista}. Vuelve a llamar con su id.`,
  };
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
    const cuentas = await cuentasDeBanco();
    const nombreDe = nombreDelBanco;

    if (e.banco) {
      const c = elBanco(e.banco, cuentas);
      if ("ok" in c) return c;
      const saldo = await prisma.saldoDeCuenta.findFirst({ where: { cuentaId: c.id, fecha: { lte: new Date(`${e.al ?? hoy}T00:00:00Z`) } }, orderBy: { fecha: "desc" }, select: { fecha: true, monto: true, registradoPor: true } });
      const datos: Record<string, unknown> = {
        cuenta: nombreDe(c),
        saldo: saldo ? { monto: monto(num(saldo.monto), c.moneda), del: dia(saldo.fecha), cargadoPor: saldo.registradoPor } : null,
        ...(e.al && saldo && dia(saldo.fecha) !== e.al ? { aviso: `Nexus no tiene el saldo del ${e.al}: el último antes es del ${dia(saldo.fecha)}.` } : {}),
        ...(e.al && !saldo ? { aviso: `Nexus no tiene ningún saldo de esta cuenta hasta el ${e.al}.` } : {}),
      };
      if (e.mes)
        datos.movimientos = await movimientosDelMes(c, e.mes, {
          veLaPlanilla: await puedeEnFinanzas(ctx.persona, "planilla"),
          veLaCobranza: await puedeEnFinanzas(ctx.persona, "cobranza"),
        });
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
/** ⛔ Sin la planilla, las salidas que no son traslados ni intereses no se listan una por una (una transferencia puede
 *  ser el salario o la comisión de una persona: DECISIONS «ninguna LÍNEA sea de una persona»); sin Cobranza, las
 *  entradas tampoco (son pagos de clientes). Van sumadas en `porTipo`, como en la Caja. */
async function movimientosDelMes(
  c: { id: string; nombre: string; moneda: string; mercuryAccountId: string | null },
  mes: string,
  ve: { veLaPlanilla: boolean; veLaCobranza: boolean },
): Promise<Record<string, unknown>> {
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
  // ⛔ Una por una: una salida puede ser el pago a una persona (la planilla) y una entrada, el pago de un cliente
  // (Cobranza); «Dónde está la plata» no lista ninguna. Los traslados y los intereses, siempre.
  const sePuedeListar = (f: Fila) => f.tipo === "TRASLADO" || f.tipo === "INTERES" || (f.monto < 0 ? ve.veLaPlanilla : ve.veLaCobranza);
  const listables = filas.filter(sePuedeListar);
  const salidasSinDetalle = filas.filter((f) => !sePuedeListar(f) && f.monto < 0).length;
  const entradasSinDetalle = filas.filter((f) => !sePuedeListar(f) && f.monto >= 0).length;
  return {
    mes,
    movimientos: filas.length,
    porTipo,
    lista: listables.slice(0, 80).map((f) => ({ fecha: f.fecha, detalle: f.detalle, monto: monto(f.monto, c.moneda), es: NOMBRE_DEL_MOVIMIENTO[f.tipo] })),
    ...(listables.length > 80 ? { masMovimientos: listables.length - 80 } : {}),
    ...(salidasSinDetalle > 0
      ? {
          salidasSoloSumadas: `${salidasSinDetalle} salidas no van una por una: pueden ser pagos a personas, y eso solo lo ve quien tiene la planilla en Nexus. Están sumadas arriba, en porTipo.`,
        }
      : {}),
    ...(entradasSinDetalle > 0
      ? {
          entradasSoloSumadas: `${entradasSinDetalle} entradas no van una por una: son pagos de clientes, y cliente por cliente lo ve quien tiene Cobranza en Nexus. Están sumadas arriba, en porTipo.`,
        }
      : {}),
    ...(aviso ? { aviso } : {}),
    fuente,
  };
}

// ── El flujo de las próximas semanas ────────────────────────────────────────────

const totales = (t: { CRC: number; USD: number }) => montosPorMoneda({ CRC: t.CRC, USD: t.USD });
const conAlgo = (t: { CRC: number; USD: number }) => Math.abs(t.CRC) >= 0.005 || Math.abs(t.USD) >= 0.005;

export const FINANZAS_FLUJO = definirDeFinanzas({
  nombre: "finanzas_flujo",
  titulo: "El flujo de las próximas semanas",
  guarda: "caja",
  descripcion:
    "Para «¿nos alcanza la plata en enero?», «¿qué pagos vienen esta semana?» o «¿qué cobros esperamos y cuándo?». Da lo que hay hoy en los bancos y, quincena por quincena, lo que entra (cobros y comisiones de aliados) y lo que sale (personal, impuestos, pagos comprometidos, gastos, fijos y herramientas) con lo que queda libre al final; los pagos de estas dos semanas con su día; los cobros esperados por fecha (los contra entrega aparte, porque esperan la entrega); y las licencias de HubSpot con sus meses de crédito. Son los números de Finanzas › «Dónde está la plata».",
  entrada: z.object({
    semanas: z.number().int().min(1).max(26).optional().describe("Cuántas semanas hacia adelante (por defecto 6)."),
  }),
  async leer(ctx, e) {
    const hoy = hoyDe(ctx);
    const semanas = e.semanas ?? 6;
    const hasta = new Date(Date.parse(`${hoy}T00:00:00Z`) + semanas * 7 * 86_400_000).toISOString().slice(0, 10);
    const conCobranza = await puedeEnFinanzas(ctx.persona, "cobranza");
    let caja;
    try {
      caja = await cargarCaja(hoy);
    } catch (err) {
      if (esquemaDesactualizado(err)) return { ok: false, texto: "La caja todavía no está instalada en esta base de Nexus." };
      throw err;
    }
    const [cola, proyeccion, licencias] = await Promise.all([
      conCobranza ? loadColaCobros(hoy) : Promise.resolve(null),
      conCobranza ? loadProyeccion(hoy) : Promise.resolve(null),
      cargarLicencias(),
    ]);
    const p = caja.proyeccion;
    const cortes = p.cortes.filter((c) => c.desdeISO <= hasta);
    const pago = (x: (typeof caja.semanas)[number]["pagos"][number]) => ({
      concepto: x.concepto,
      ...(x.beneficiario ? { a: x.beneficiario } : {}),
      tipo: x.tipo,
      monto: monto(x.monto, x.moneda),
      dia: x.fechaISO ?? `hacia el ${x.fechaEstimadaISO}`,
      ...(x.atrasado ? { atrasado: true } : {}),
      porQue: x.porQue,
    });

    // Los cobros esperados por fecha, con la MISMA proyección que la caja (`loadProyeccion`): cada cuota en el día de su
    // cuota, y la que ya pasó sin vencer, hoy. Lo vencido y lo pasado sin factura no entran (van en «aparte»). Una contra
    // entrega sin entregar que la caja cuenta en su fecha va en la lista, marcada (no se suma aparte: ya está en el libre).
    let cobrosEsperados: Record<string, unknown> | string = "Para ver los cobros uno por uno hace falta el permiso de Cobranza.";
    if (cola && proyeccion) {
      const esperando = cola.filter(esperaSuEntrega);
      const conFecha = proyeccion.buckets
        .filter((b) => b.desdeISO <= hasta)
        .flatMap((b) => b.cobros)
        .map((c) => ({ c, dia: c.fechaProgramadaISO < hoy ? hoy : c.fechaProgramadaISO }))
        .filter((x) => x.dia <= hasta)
        .sort((a, b) => a.dia.localeCompare(b.dia));
      cobrosEsperados = {
        entreHoyY: hasta,
        cuotas: conFecha.length,
        total: montosPorMoneda(sumarPorMoneda(conFecha.map((x) => x.c))),
        lista: conFecha.slice(0, TOPE_DE_FILAS).map((x) => ({
          dia: x.dia,
          cliente: x.c.clienteNombre,
          monto: monto(x.c.monto, x.c.moneda),
          es: esperaLaEntrega(x.c)
            ? "contra entrega, sin entregar: la caja la cuenta en esta fecha, pero entra cuando se entregue"
            : x.c.fechaEmisionISO
              ? `facturada; vence el ${vencimientoDe(x.c.fechaEmisionISO, x.c.creditoDias)}`
              : "cuota sin facturar",
        })),
        ...(conFecha.length > TOPE_DE_FILAS ? { masCuotas: conFecha.length - TOPE_DE_FILAS } : {}),
        comoSeFecha: "Como en «Dónde está la plata»: cada cuota en el día de su cuota; la que ya pasó y no venció, hoy.",
        contraEntrega: {
          cuotas: esperando.length,
          total: montosPorMoneda(sumarPorMoneda(esperando)),
          lista: esperando.slice(0, 20).map((r) => ({ cliente: r.clienteNombre, servicio: r.servicioDescripcion ?? r.servicioTipo, cuota: r.periodo, monto: monto(r.monto, r.moneda) })),
          nota: "Se facturan cuando se entrega. Las que caen hasta esa fecha ya están en la lista y en las quincenas, como las cuenta la caja: NO las sumes otra vez. Esta lista es para decir cuáles esperan la entrega.",
        },
        vencidoYaAparte: "Lo vencido no está en esta lista (finanzas_cobros, quien_debe).",
      };
    }

    // Los contratos de licencias de HubSpot: lo que se le paga y cuándo (sus meses de crédito). Un contrato sin ese costo
    // cargado se dice: sin él, Nexus no sabe cuándo sale la plata.
    // ⛔ Como la pantalla de licencias: con la Caja, cada contrato con su cliente, su % de servicio y lo que se le paga a
    // HubSpot; el monto del contrato, solo dirección.
    const direccion = isCostosRole(ctx.persona.roleEnum);
    const contratosDeHubspot = licencias.filter((l) => esNombreDeHubspot(l.proveedor) || l.costos.some((c) => esNombreDeHubspot(c.proveedor)));
    // Sin el pago cargado se decide por CUENTA, como la pantalla («el costo va en el otro contrato de la cuenta»), y solo
    // en los contratos que tienen licencia (uno que es todo servicio no le paga nada a HubSpot).
    const cuentasConPago = new Set(contratosDeHubspot.filter((l) => l.costos.some((c) => esNombreDeHubspot(c.proveedor))).map((l) => l.cuentaId));
    const contratosSinPago = contratosDeHubspot.filter((l) => !cuentasConPago.has(l.cuentaId) && l.montoContrato - l.montoServicio > 0.005);
    const sinCosto = contratosSinPago.map((l) =>
      direccion ? `${l.cuentaNombre} (contrato de ${monto(l.montoContrato, l.moneda)}, ${monto(l.montoContrato - l.montoServicio, l.moneda)} de licencia)` : `${l.cuentaNombre} · ${l.moneda} (${pctDeServicio(l)})`,
    );
    const deHubspot = contratosDeHubspot.flatMap((l) =>
      l.costos
        .filter((c) => esNombreDeHubspot(c.proveedor))
        .map((c) => ({
          cliente: l.cuentaNombre,
          seLePaga: monto(c.monto, c.moneda),
          cada: c.cadaMeses === 1 ? "mes" : `${c.cadaMeses} meses`,
          mesesDeCredito: c.mesesDeCredito ?? 0,
          regla: `Se paga ${c.mesesDeCredito ? `${c.mesesDeCredito} ${c.mesesDeCredito === 1 ? "mes" : "meses"} después del mes de` : "el mes de"} cada factura (una factura de ${hoy.slice(0, 7)} se paga en ${mesDelPago(c, hoy.slice(0, 7))}).`,
          ...(c.desdeMes || c.hastaMes ? { vale: `${c.desdeMes ?? "desde siempre"} a ${c.hastaMes ?? "sin fin"}` } : {}),
        })),
    );

    return {
      ok: true,
      datos: {
        hoy,
        hasta,
        enLosBancosHoy: totales(p.saldoHoy),
        ...(conAlgo(p.apartadoHoy) ? { apartadoHoy: totales(p.apartadoHoy) } : {}),
        libreHoy: totales(p.libreHoy),
        ...(p.libreHoyEnUsd !== null ? { libreHoyEnDolares: monto(p.libreHoyEnUsd, "USD") } : {}),
        ...(p.cuentasSinSaldo.length ? { cuentasSinSaldo: p.cuentasSinSaldo } : {}),
        porQuincena: cortes.map((c) => ({
          periodo: c.etiqueta,
          desde: c.desdeISO,
          hasta: c.hastaISO,
          entra: Object.fromEntries(RUBROS_ENTRA.filter((r) => conAlgo(c.entra[r])).map((r) => [ETIQUETA_DE_RUBRO[r], totales(c.entra[r])])),
          sale: Object.fromEntries(RUBROS_SALE.filter((r) => conAlgo(c.sale[r])).map((r) => [ETIQUETA_DE_RUBRO[r], totales(c.sale[r])])),
          libreAlFinal: totales(c.libreAlFinal),
          ...(c.libreEnUsd !== null ? { libreAlFinalEnDolares: monto(c.libreEnUsd, "USD") } : {}),
        })),
        ...(p.primerFaltante
          ? { primerFaltante: { en: p.primerFaltante.etiqueta, hasta: p.primerFaltante.hastaISO, libre: totales(p.primerFaltante.libre) } }
          : { alcanza: `Lo libre no baja de cero hasta el ${p.hastaISO}.` }),
        ...(p.hastaISO < hasta
          ? { avisoDelHorizonte: `La caja proyecta por quincena hasta el ${p.hastaISO} (como «Dónde está la plata»). De ahí al ${hasta}, solo los cobros esperados de abajo: los pagos de esas semanas no están proyectados.` }
          : {}),
        pagosDeEstasSemanas: caja.semanas.map((s) => ({
          semana: `${s.desdeISO} al ${s.hastaISO}`,
          total: totales(s.total),
          pagos: s.pagos.map(pago),
          ...(s.esperando.length ? { esperanAlgo: s.esperando.map(pago) } : {}),
        })),
        cobrosEsperados,
        aparte: {
          vencidos: { cuotas: caja.aparte.vencidos.count, total: totales(caja.aparte.vencidos.totales) },
          porFacturar: { cuotas: caja.aparte.porFacturar.count, total: totales(caja.aparte.porFacturar.totales) },
          comisionesAtrasadas: { comisiones: caja.aparte.comisionesAtrasadas.count, total: totales(caja.aparte.comisionesAtrasadas.totales) },
          nota: "No entran a la proyección: si entran, suman.",
        },
        licenciasDeHubspot: contratosDeHubspot.length
          ? {
              ...(deHubspot.length ? { contratos: deHubspot } : {}),
              ...(sinCosto.length
                ? { sinElPagoCargado: sinCosto, aviso: "Estos contratos no tienen cargado lo que se le paga a HubSpot ni cada cuánto ni sus meses de crédito: Nexus no sabe cuándo sale esa plata. Se carga en Finanzas › Punto de equilibrio › licencias." }
                : {}),
              nota: "La proyección de la caja todavía no cuenta los pagos a HubSpot. Los pagos ya hechos, en finanzas_licencias.",
            }
          : "No hay contratos de licencias de HubSpot cargados.",
        fuente:
          "Finanzas › Caja › «Dónde está la plata»: los saldos de los bancos, los cobros por quincena de la cola de Cobranza, la planilla sumada (cada quincena), los pagos comprometidos, los gastos anotados y los costos fijos y herramientas (sin día: caen en su quincena). Sin convertir: colones y dólares por separado.",
      },
    };
  },
});

// ── Revisión de errores ─────────────────────────────────────────────────────────

/**
 * Una línea de «Lo que no cuadra» como respuesta: qué es, cuánta plata (por moneda, si la línea la trae) y sus filas.
 * El monto de cada fila no va suelto: no trae su moneda, y el texto de la fila ya lo dice con ella.
 */
function lineaDeConciliacion(d: Inconsistencia & { montos?: readonly { moneda: string; monto: number }[]; pasos?: readonly string[] }) {
  return {
    que: d.titulo,
    detalle: d.detalle,
    ...(d.montos?.length ? { plata: montosPorMoneda(Object.fromEntries(d.montos.map((m) => [m.moneda, m.monto]))) } : {}),
    queHacer: d.queHacer,
    ...(d.pasos?.length ? { pasos: d.pasos } : {}),
    quienLoResuelve: quienResuelveEnPalabras(d.resuelve),
    filas: (d.items ?? []).slice(0, 20).map((i) => ({
      fila: i.texto,
      ...(i.nota ? { nota: i.nota } : {}),
    })),
    ...((d.items?.length ?? 0) > 20 ? { masFilas: d.items!.length - 20 } : {}),
  };
}

/** El dueño de una línea de «Lo que no cuadra» (la columna «resuelve» de la pantalla), con nombre cuando es una persona. */
function quienResuelveEnPalabras(r: Inconsistencia["resuelve"]): string {
  if (r === "COBRANZA") return `${RESPONSABLE_DE_COBRO.nombre}, que cobra y factura: carga o corrige el dato en Nexus.`;
  if (r === "DIRECCION") return "Dirección: es una decisión de negocio, se toma en Finanzas › Conciliación.";
  return "Nadie: se arregla con código o con la próxima copia.";
}

/** finanzas_revision, que: "pendientes": lo mismo que Finanzas › Pendientes, contado. */
async function pendientesDeFinanzas(ctx: ContextoDeNexus, hoy: string): Promise<Resultado> {
  // Lo devuelto es de quien lo registró; un Super Admin ve todo lo devuelto (como la página).
  const quien = ctx.persona.roleEnum === "SUPER_ADMIN" ? null : ctx.persona.email;
  const nada = <T,>(cual: string) => (err: unknown): T | null => {
    console.error(`[conector] finanzas_revision: no se pudo cargar «${cual}»:`, err instanceof Error ? err.message : String(err));
    return null;
  };
  const [datos, porConfirmar, sinFactura, retenidos, dobles, sinServicio, suscripciones, recurrentes, tipos] = await Promise.all([
    medirPendientes(hoy, quien),
    cargarFacturasPorConfirmar(hoy, ctx.ahora).catch(nada<Awaited<ReturnType<typeof cargarFacturasPorConfirmar>>>("Facturas por confirmar")),
    cargarCuotasSinFactura(hoy).catch(nada<Awaited<ReturnType<typeof cargarCuotasSinFactura>>>("Cobros sin factura")),
    cargarPagosRetenidos().catch(nada<Awaited<ReturnType<typeof cargarPagosRetenidos>>>("Pagos retenidos")),
    cargarCuentaDosVeces(hoy).catch(nada<Awaited<ReturnType<typeof cargarCuentaDosVeces>>>("Cuenta dos veces")),
    cargarVentasSinServicio(hoy).catch(nada<Awaited<ReturnType<typeof cargarVentasSinServicio>>>("Ventas sin servicio")),
    cargarSuscripcionesPropuestas(hoy).catch(nada<Awaited<ReturnType<typeof cargarSuscripcionesPropuestas>>>("Lo mensual que sigue solo")),
    cargarRecurrentesVendidos(hoy).catch(nada<Awaited<ReturnType<typeof cargarRecurrentesVendidos>>>("Recurrente vendido sin facturar")),
    cargarListaDeTipos().catch(nada<Awaited<ReturnType<typeof cargarListaDeTipos>>>("El tipo de cada servicio")),
  ]);
  const tareas = armarPendientes(datos);
  const tarea = (t: (typeof tareas)[number]) => ({ que: t.titulo, ...(t.plata ? { plata: t.plata } : {}), detalle: t.detalle });
  const cuantas = (n: number | null) => (n === null ? "no se pudo leer" : n);
  return {
    ok: true,
    datos: {
      hoy,
      paraHoy: tareas.filter((t) => t.cuando === "hoy").map(tarea),
      estaSemana: tareas.filter((t) => t.cuando === "semana").map(tarea),
      ...(datos.devueltos?.length ? { devueltos: datos.devueltos.length } : {}),
      // El recuadro «Esperan a…» de la página: preguntas de negocio que decide dirección, no la persona.
      ...(datos.decisiones > 0 ? { esperanADireccion: `${datos.decisiones} ${datos.decisiones === 1 ? "diferencia es una pregunta" : "diferencias son preguntas"} de negocio («¿entró esta plata?») que decide dirección en Finanzas › Conciliación: no le toca a esta persona.` } : {}),
      listas: {
        "Cuenta dos veces": cuantas(dobles?.length ?? null),
        "Ventas sin servicio que las cobre": cuantas(sinServicio?.pendientes.length ?? null),
        "Lo mensual que sigue solo": cuantas(suscripciones?.propuestas.length ?? null),
        "Recurrente vendido sin facturar": cuantas(recurrentes?.pendientes.length ?? null),
        "Facturas por confirmar": cuantas(porConfirmar?.pendientes.length ?? null),
        "Pagos retenidos": cuantas(retenidos?.pagos.length ?? null),
        "Cobros sin factura": cuantas(sinFactura?.pendientes.length ?? null),
        "El tipo de cada servicio": cuantas(tipos?.pendientes.length ?? null),
      },
      nota: "«Para hoy» va primero: es lo más urgente. Cada lista se decide en Finanzas › Pendientes; el detalle de las que buscan errores, con que: todo.",
      fuente: "Finanzas › Pendientes: las mismas tareas y las mismas listas.",
    },
  };
}

export const FINANZAS_REVISION = definirDeFinanzas({
  nombre: "finanzas_revision",
  titulo: "Lo que no cuadra en Finanzas",
  guarda: "cobranzaEditar",
  descripcion:
    "Para «¿qué me toca hoy en finanzas?», «¿cuántos pendientes hay?» (con que: pendientes: las tareas de hoy y de la semana, y cuántos hay en cada lista de Finanzas › Pendientes) y para «¿qué no cuadra?» (los errores, cada uno con qué hacer y quién lo resuelve): facturas de Odoo o Mercury que ninguna cuota explica (lo que el cliente debe según las facturas y Cobranza no ve), cuotas cobradas sin factura, entradas de plata en Mercury sin una factura pagada, notas de crédito que no rebajan ninguna factura, ventas o facturas que parecen contadas o cobradas dos veces, y facturas pagadas sin el día del pago. Son las listas de Finanzas › Pendientes y Conciliación; ahí se corrige o se marca «está bien así».",
  entrada: z.object({
    que: z
      .enum(["pendientes", "todo", "facturas_sin_cuota", "cobros_sin_factura", "notas_de_credito", "dos_veces", "pagadas_sin_fecha"])
      .optional()
      .describe("pendientes (lo que toca hoy y esta semana, y cuántos hay en cada lista), todo (por defecto: los errores con su detalle) o una de las cinco."),
  }),
  async leer(ctx, e) {
    const hoy = hoyDe(ctx);
    if (e.que === "pendientes") return pendientesDeFinanzas(ctx, hoy);
    const que = e.que ?? "todo";
    const datos: Record<string, unknown> = { hoy };
    const necesita = (k: string) => que === "todo" || que === k;
    const [cuotas, odoo, mercury, dobles, documentos] = await Promise.all([
      necesita("cobros_sin_factura") ? cargarCuotasSinFactura(hoy) : null,
      necesita("cobros_sin_factura") || necesita("notas_de_credito") || necesita("dos_veces") || necesita("facturas_sin_cuota") ? cargarDiferencias() : null,
      necesita("cobros_sin_factura") || necesita("facturas_sin_cuota") ? cargarDiferenciasMercury() : null,
      necesita("dos_veces") ? cargarCuentaDosVeces(hoy) : null,
      necesita("pagadas_sin_fecha") ? cargarDocumentosDelAnio(Number(hoy.slice(0, 4)), hoy, "USD") : null,
    ]);
    const linea = (lista: readonly Inconsistencia[] | undefined, codigo: string) => {
      const d = lista?.find((x) => x.codigo === codigo);
      return d ? lineaDeConciliacion(d) : null;
    };

    if (necesita("facturas_sin_cuota")) {
      const deOdoo = linea(odoo?.inconsistencias, "ODOO-FACTURA-SIN-COBRO");
      // La fila nombra al cliente de Odoo (kölbi factura por sus agencias: «MCCANN ERICKSON…»): se le suma la cuenta de Nexus.
      if (deOdoo?.filas.length) {
        const numeroDe = (f: { nota?: string }) => f.nota?.split(" · ")[0]?.trim() ?? "";
        const [deLasFacturas, cuentas] = await Promise.all([
          prisma.facturaOdoo.findMany({ where: { estadoEspejo: "VIGENTE", numero: { in: deOdoo.filas.map(numeroDe).filter(Boolean) } }, select: { numero: true, cuentaId: true } }),
          cuentasDeCobro(),
        ]);
        const nombreDe = new Map(cuentas.map((c) => [c.id, c.nombre]));
        const cuentaDe = new Map(deLasFacturas.flatMap((f) => (f.cuentaId && nombreDe.has(f.cuentaId) ? [[f.numero.trim(), nombreDe.get(f.cuentaId)!] as const] : [])));
        deOdoo.filas = deOdoo.filas.map((f) => (cuentaDe.has(numeroDe(f)) ? { ...f, cuentaEnNexus: cuentaDe.get(numeroDe(f))! } : f));
      }
      const deuda = await deudaQueCobranzaNoVe(hoy, undefined);
      datos.facturasSinCuota = {
        deOdoo,
        deMercury: linea(mercury?.inconsistencias, "MERCURY-FACTURA-SIN-COBRO"),
        sinCuentaEnNexus: {
          deOdoo: linea(odoo?.inconsistencias, "ODOO-SIN-CUENTA"),
          deMercury: linea(mercury?.inconsistencias, "MERCURY-SIN-CUENTA"),
          nota: "Facturas de un cliente que no tiene cuenta en Nexus: tampoco tienen cuota. Cuentan en lo que se debe (abajo).",
        },
        ...(deuda
          ? {
              loQueSeDebePorEllas: {
                facturas: deuda.facturas,
                total: monto(deuda.total, "USD"),
                nota: "Las sin pagar de estas líneas (sin cobro y sin cuenta), sin las ya cargadas en otro lado: el mismo número que da «¿cuánto nos deben?» (finanzas_cobros).",
              },
              ...facturasQueVanAparte(deuda),
              ojo: deuda.enOtroLado.length
                ? "Las facturas de yaCargadasEnOtroLado también salen en las filas de arriba: a esas no les falta una cuota (ni cargar el servicio), ya están en una comisión o un ingreso variable."
                : undefined,
            }
          : { loQueSeDebePorEllas: NO_SE_LEYO_CONCILIACION }),
        porQueImporta:
          "Lo que Cobranza dice que un cliente debe sale de las cuotas. Una factura que ninguna cuota explica no está ahí: si sigue sin pagar, el cliente debe más de lo que dice Cobranza. Las filas van de la que más plata mueve a la que menos (cada una dice si está sin pagar o pagada); una pagada solo falta en lo facturado de la cuota.",
        paraUnCliente: "El detalle de un cliente, con lo que debe según cada lado, está en finanzas_cuenta.",
      };
    }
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
    datos.fuente = "Finanzas › Pendientes («Cuotas cobradas sin factura», «Contado dos veces») y Conciliación («Lo que no cuadra» de Odoo y de Mercury: «Facturas de Odoo sin un cobro que las explique» y las demás), y las facturas del año.";
    return { ok: true, datos };
  },
});

// ── Plan de crecimiento ─────────────────────────────────────────────────────────

/** Las cuentas de Cobranza de kölbi (por el nombre del cliente, sin tildes). */
async function cuentasDeKolbi(): Promise<CuentaDeCobro[]> {
  return (await cuentasDeCobro()).filter((c) => normalizarNombre(c.nombre).includes("kolbi"));
}

/** finanzas_crecimiento, que: "comprometido": lo de un año que ya está facturado o programado contra el piso, con y sin kölbi. */
async function comprometidoDelAnio(ctx: ContextoDeNexus, anio: number, hoy: string, sinKolbiDesde?: string): Promise<Resultado> {
  const { reporte } = await reporteComoLaPantalla(ctx, anio, hoy);
  const lv = loQueViene(reporte, hoy);
  if (!lv) return { ok: false, texto: `${anio} ya terminó: lo comprometido es de lo que viene.` };
  const usd = (n: number) => monto(n, reporte.monedaPresentacion);
  const { piso } = pisoDe(reporte);
  // Lo de un cliente (kölbi) es de Cobranza: sin ese permiso, solo el total, como la pantalla.
  if (!(await puedeEnFinanzas(ctx.persona, "cobranza")))
    return {
      ok: true,
      datos: {
        anio,
        meses: `${lv.meses[0]} a ${lv.meses.at(-1)}`,
        facturadoYProgramado: usd(lv.facturadoYProgramado),
        pisoDelPeriodo: usd(lv.pisoDelPeriodo),
        ...(lv.falta > 0 ? { falta: usd(lv.falta) } : { sobra: usd(-lv.falta) }),
        sinKolbi: "Separar lo de un cliente pide el permiso de Cobranza.",
        fuente: `Finanzas › Punto de equilibrio de ${anio} («Lo que viene»). En dólares.`,
      },
    };
  // «Sin kölbi» es el MISMO reporte sin sus cuentas (sus cuotas con la parte de servicio, sus facturas ligadas a la cuenta
  // y su recurrencia): lo de kölbi es la diferencia, mes por mes, con la regla de la pantalla.
  const kolbi = await cuentasDeKolbi();
  const sinElReporte = kolbi.length ? (await reporteComoLaPantalla(ctx, anio, hoy, new Set(kolbi.map((c) => c.id)))).reporte : reporte;
  const lvSin = loQueViene(sinElReporte, hoy) ?? lv;
  const sinKolbi = lvSin.facturadoYProgramado;
  const comprometidoSin = new Map(sinElReporte.meses.map((m) => [m.periodo, m.facturado + m.pendienteFacturar]));
  const meses = reporte.meses.filter((m) => lv.meses.includes(m.periodo));
  const kolbiPorMes = meses.map((m) => ({ mes: m.periodo, n: round2(m.facturado + m.pendienteFacturar - (comprometidoSin.get(m.periodo) ?? m.facturado + m.pendienteFacturar)) }));
  const kolbiTotal = round2(lv.facturadoYProgramado - sinKolbi);
  return {
    ok: true,
    datos: {
      anio,
      meses: `${lv.meses[0]} a ${lv.meses.at(-1)}`,
      conKolbi: {
        facturadoYProgramado: usd(lv.facturadoYProgramado),
        pisoDelPeriodo: usd(lv.pisoDelPeriodo),
        ...(lv.falta > 0 ? { falta: usd(lv.falta) } : { sobra: usd(-lv.falta) }),
      },
      kolbi: {
        cuentas: kolbi.map((c) => c.nombre),
        enLoComprometido: usd(kolbiTotal),
        porMes: kolbiPorMes.filter((x) => x.n !== 0).map((x) => `${x.mes}: ${usd(x.n)}`),
      },
      ...(kolbi.length && kolbiTotal === 0
        ? { avisoDeKolbi: `⚠ En lo comprometido de ${anio} no hay nada de kölbi: no tiene cuotas ni facturas ligadas a su cuenta en esos meses (se factura desde Odoo sin plan de pago). Lo que va a pagar ese año NO está en lo comprometido: con y sin kölbi da lo mismo por eso, no porque kölbi no pague.` }
        : {}),
      sinKolbi: {
        facturadoYProgramado: usd(sinKolbi),
        ...(lvSin.falta > 0 ? { falta: usd(lvSin.falta) } : { sobra: usd(-lvSin.falta) }),
      },
      sinKolbiPorMes: kolbiPorMes.map((x) => ({ mes: x.mes, sinKolbi: usd(comprometidoSin.get(x.mes) ?? 0) })),
      // «Sin kölbi desde abril»: con kölbi antes de ese mes, sin kölbi desde él. Lo suma Nexus, con los mismos meses.
      ...(sinKolbiDesde
        ? (() => {
            const total = round2(meses.reduce((n, m) => n + (m.periodo < sinKolbiDesde ? m.facturado + m.pendienteFacturar : (comprometidoSin.get(m.periodo) ?? 0)), 0));
            const falta = round2(lv.pisoDelPeriodo - total);
            return { sinKolbiDesde: { desde: sinKolbiDesde, facturadoYProgramado: usd(total), ...(falta > 0 ? { falta: usd(falta) } : { sobra: usd(-falta) }) } };
          })()
        : {}),
      porMes: meses.map((m, i) => ({ mes: m.periodo, comprometido: usd(m.facturado + m.pendienteFacturar), piso: usd(piso), ...(kolbiPorMes[i]!.n ? { deEsoKolbi: usd(kolbiPorMes[i]!.n) } : {}) })),
      nota: "«Comprometido» es la tarjeta «Lo que viene» del punto de equilibrio: lo ya facturado más lo programado sin factura (las cuotas y la recurrencia del contrato que falta cargar), contra el piso de hoy por cada mes. «Sin kölbi» es el mismo reporte sin las cuentas de kölbi (sus cuotas, sus facturas ligadas a la cuenta y su recurrencia), con la regla de la pantalla: solo la parte de servicio y cada monto en el mes en que la pantalla lo pone. Una factura de kölbi en Odoo que no está ligada a su cuenta queda en «sin kölbi». Para «sin kölbi desde abril», llama con sinKolbiDesde: AAAA-04 (lo suma Nexus): no restes montos a mano. No incluye lo que pagan los aliados.",
      fuente: `Finanzas › Punto de equilibrio de ${anio} («Lo que viene»): ${fuenteDelFacturado(reporte.fuenteDelFacturado.activa)}. Lo de kölbi, el mismo reporte sin sus cuentas. En dólares.`,
    },
  };
}

/**
 * El ingreso de Smarteam sale de las facturas de Odoo y Mercury, y Nexus las tiene completas desde
 * PRIMER_ANIO_CON_FACTURAS: la copia de un año anterior está incompleta (medido el 16 dic: de 2025, ninguna de enero a marzo
 * y unas 80 en todo el año). Con ella saldría un número más bajo que el real, sin aviso: se dice que no se mide.
 */
function ingresoQueNoSeMideEn(anio: number) {
  return {
    anio,
    seMide: false,
    porQue: `El ingreso de Smarteam sale de las facturas de Odoo y Mercury, y Nexus las tiene completas desde ${PRIMER_ANIO_CON_FACTURAS}: la copia de ${anio} está incompleta y daría un número más bajo que el real.`,
    loMasCercano: `Lo facturado del Punto de equilibrio de ${anio}, que sale de las cuotas de Cobranza (con las licencias y sin las comisiones): finanzas_mes de cada mes. Dile a la persona que es otra medida y en qué se diferencia (queMide.otrasMedidas).`,
    queMide: QUE_MIDE_EL_INGRESO,
  };
}

/**
 * Lo que el total de lo que nos deben pone aparte, sin sumarlo: las facturas sin cuota que ya están en la comisión de un
 * aliado o en un ingreso variable, y las que Conciliación lista y este total no lee.
 */
function facturasQueVanAparte(sinCuota: NonNullable<Awaited<ReturnType<typeof deudaQueCobranzaNoVe>>>) {
  return {
    ...(sinCuota.enOtroLado.length
      ? {
          yaCargadasEnOtroLado: {
            facturas: sinCuota.enOtroLado.length,
            total: monto(round2(sinCuota.enOtroLado.reduce((n, x) => n + x.porCobrar, 0)), "USD"),
            cuales: sinCuota.enOtroLado.slice(0, 12).map((x) => `${x.numero} (${x.cliente}, ${monto(x.porCobrar, "USD")}): ya está en ${x.en}`),
            nota: "Conciliación también las lista, pero no les falta una cuota: son la comisión de un aliado o un ingreso variable (el fondo de mercadeo), y se siguen en Finanzas › Comisiones de aliados o Ingresos variables. No están en el total de lo que nos deben.",
          },
        }
      : {}),
    ...(sinCuota.fueraDelTotal
      ? { fueraDelTotal: `Conciliación lista ${sinCuota.fueraDelTotal === 1 ? "una factura más" : `${sinCuota.fueraDelTotal} facturas más`} sin cuota que este total no lee (de antes de ${sinCuota.desde}, u otras que la copia de facturas no trae), pagadas o no: se ven en Finanzas › Conciliación.` }
      : {}),
  };
}

/** La comisión de HubSpot por cliente es interna: lo dice cada respuesta que la da (concentración, resumen y cuenta). */
const LA_COMISION_DE_HUBSPOT_ES_INTERNA =
  "La comisión de HubSpot de cada cliente es dato interno (lo que HubSpot le paga a Smarteam por esa cuenta): nunca va en un documento ni en un mensaje para el cliente.";

/** Cómo se repartió lo de HubSpot, con la fecha de la copia de Partner y cuánto se repartió con la de hoy. */
function repartoDeHubspotEnPalabras(i: IngresoDelAnioCargado): string {
  const usd = (n: number) => monto(n, "USD");
  const conHoy = i.repartidosConLaCopiaDeHoy;
  return [
    METODO_DEL_REPARTO_DE_HUBSPOT,
    i.copiaDePartner ? `Copia de Partner del ${i.copiaDePartner}.` : "No hay copia de Partner: lo de HubSpot queda sin repartir.",
    conHoy.pagos && i.copiaDePartner
      ? `${conHoy.pagos} de los ${conHoy.deLosPagos} pagos del año (${usd(conHoy.monto)}) no guardaron su detalle y se repartieron con la copia de hoy: una cuenta que se fue durante el año no recibe nada de esos pagos.`
      : "",
    i.hubspotSinRepartir ? `${usd(i.hubspotSinRepartir)} de HubSpot no se pudieron repartir.` : "",
    LA_COMISION_DE_HUBSPOT_ES_INTERNA,
  ]
    .filter(Boolean)
    .join(" ");
}

/** Las comisiones del total que no son de un cliente: de otros aliados y lo de HubSpot que no se repartió, cada una con su nombre. */
function comisionesSinClienteEnPalabras(i: IngresoDelAnioCargado): string | null {
  if (!i.comisionesSinCliente) return null;
  const usd = (n: number) => monto(n, "USD");
  const deHubspot = Math.min(i.hubspotSinRepartir, i.comisionesSinCliente);
  const deOtros = Math.round((i.comisionesSinCliente - deHubspot) * 100) / 100;
  const partes = [deOtros > 0.005 ? `${usd(deOtros)} de los demás aliados` : "", deHubspot > 0.005 ? `${usd(deHubspot)} de HubSpot que no se pudieron repartir por cuenta` : ""].filter(Boolean);
  return `${usd(i.comisionesSinCliente)} cuentan en el total pero no son de un cliente: ${partes.join(" y ")}.`;
}

/**
 * Las facturas que no se suman al servicio porque su plata ya está en una comisión o en un ingreso variable. Factura por
 * factura (con su cliente) solo con Cobranza (`clientePorCliente`): sin ella, el total y cuántas son.
 */
function yaCargadasEnPalabras(i: IngresoDelAnioCargado, clientePorCliente: boolean) {
  if (!i.yaCargadas.total) return null;
  return {
    total: monto(i.yaCargadas.total, "USD"),
    cuantas: i.yaCargadas.facturas.length,
    ...(clientePorCliente
      ? {
          facturas: i.yaCargadas.facturas.slice(0, 20).map((f) => `${f.numero} · ${f.cliente} · ${monto(f.monto, "USD")} · ya está en ${f.en}`),
          ...(i.yaCargadas.facturas.length > 20 ? { masFacturas: i.yaCargadas.facturas.length - 20 } : {}),
        }
      : { facturas: "Cuáles son, cliente por cliente, pide el permiso de Cobranza: esta persona no lo tiene." }),
    nota: "No se suman al servicio. Si están en una comisión de aliado, su plata ya entra al ingreso una vez, en las comisiones. Si están en un ingreso variable (un fondo de mercadeo, como el MDF de HubSpot), no entran al ingreso de Smarteam: como en el Punto de equilibrio, esa plata suma a la caja y no a los ingresos (Finanzas › Ingresos variables). Se confirman (comisión o no es venta) en Finanzas › Pendientes › Facturas por confirmar, quien puede editar Cobranza.",
  };
}

/** finanzas_crecimiento, que: "concentracion": cuánto del ingreso de Smarteam del año se lleva cada cliente. */
async function concentracionDelAnio(ctx: ContextoDeNexus, anio: number, hoy: string): Promise<Resultado> {
  // Cliente por cliente es de Cobranza (la caja y el punto de equilibrio no los muestran uno por uno).
  if (!(await puedeEnFinanzas(ctx.persona, "cobranza"))) return { ok: false, texto: negativaDeFinanzas("cobranza") };
  if (anio < PRIMER_ANIO_CON_FACTURAS) return { ok: true, datos: { ingresoDeSmarteam: ingresoQueNoSeMideEn(anio) } };
  // El ingreso de Smarteam (servicio + comisiones): las comisiones del año son las del punto de equilibrio.
  const { reporte } = await reporteComoLaPantalla(ctx, anio, hoy);
  const i = await cargarIngresoDelAnio(anio, hoy, reporte);
  const usd = (n: number) => monto(n, "USD");
  const pctTexto = (n: number) => `${n} %`;
  return {
    ok: true,
    datos: {
      anio,
      queMide: QUE_MIDE_EL_INGRESO,
      ingresoDeSmarteam: {
        total: usd(i.ingreso),
        servicioFacturado: usd(i.servicio),
        comisionesDeAliados: usd(i.comisiones),
        deEsasDeHubspot: usd(i.comisionesDeHubspot),
        ...(i.comisionesEstimadas ? { comisionesEstimadasQueNoEntran: usd(i.comisionesEstimadas) } : {}),
        licenciasQueNoEntran: usd(i.licencias),
      },
      clientes: i.clientes.length,
      losPrimerosSeLlevan: { "1": pctTexto(i.primeros["1"]), "3": pctTexto(i.primeros["3"]), "5": pctTexto(i.primeros["5"]), "10": pctTexto(i.primeros["10"]) },
      primeros: i.clientes.slice(0, 10).map((c) => ({
        cliente: c.cliente,
        ingreso: usd(c.ingreso),
        parte: pctTexto(c.parte),
        servicio: usd(c.servicio),
        ...(c.comisionDeHubspot ? { comisionDeHubspotEstimada: usd(c.comisionDeHubspot) } : {}),
        otrasMedidas: { parteSoloServicio: pctTexto(c.parteSoloServicio), parteConLicencias: pctTexto(c.parteConLicencias), conLicencias: usd(c.servicio + c.licencias) },
      })),
      ...(i.comisionesSinCliente ? { comisionesQueNoSonDeUnCliente: comisionesSinClienteEnPalabras(i) } : {}),
      ...(i.yaCargadas.total ? { noSeSumanDosVeces: yaCargadasEnPalabras(i, true) } : {}),
      repartoDeHubspot: repartoDeHubspotEnPalabras(i),
      ...(i.sinTasa ? { sinSumar: `${i.sinTasa} montos sin tipo de cambio de su mes no se sumaron.` } : {}),
      nota: "Ordena por el ingreso de Smarteam. Si piden otra medida (solo servicio o con licencias), cada cliente la trae en otrasMedidas: di cuál es y en qué se diferencia (queMide.otrasMedidas). Ninguna pantalla de Nexus muestra esta tabla todavía.",
      fuente: `Las facturas del año de la copia de Odoo y de Mercury, con su clase (las de Finanzas › Conciliación); las comisiones confirmadas de Finanzas › Comisiones de aliados (las del Punto de equilibrio); la comisión de cada cuenta, de la copia de HubSpot Partner (la de Comisiones de aliados › HubSpot › Por cuenta). En dólares al tipo de cambio de cada mes.`,
    },
  };
}

/** finanzas_crecimiento, que: "ventas_por_mes": lo vendido en HubSpot contra lo facturado, mes a mes. */
async function ventasContraFacturado(ctx: ContextoDeNexus, anio: number, hoy: string): Promise<Resultado> {
  const { reporte } = await reporteComoLaPantalla(ctx, anio, hoy);
  const usd = (n: number) => monto(n, reporte.monedaPresentacion);
  return {
    ok: true,
    datos: {
      anio,
      porMes: reporte.meses
        .filter((m) => !m.futuro || m.vendido || m.facturado)
        .map((m) => ({ mes: m.periodo, vendido: usd(m.vendido), facturado: usd(m.facturado), ...(m.futuro ? { mesQueNoLlega: true } : {}) })),
      totales: { vendido: usd(reporte.indicadores.vendidoTotal), ventas: reporte.indicadores.ventasConMonto, facturado: usd(reporte.indicadores.facturadoTotal), ...(reporte.indicadores.ventasSinMonto ? { ventasSinMonto: reporte.indicadores.ventasSinMonto } : {}) },
      nota: "Lo vendido es por el mes en que se ganó el trato; lo facturado, por el mes de la factura. No se restan: un trato se factura en los meses que siguen. Mezclarlos contaría dos veces el mismo negocio.",
      fuente: `Finanzas › Punto de equilibrio: ${fuenteDelFacturado(reporte.fuenteDelFacturado.activa)}; lo vendido, de las ventas ganadas de HubSpot. En dólares.`,
    },
  };
}

const TOPE_DE_VENTAS_SIN_TIPO = 40;

/** finanzas_crecimiento, que: "ventas_sin_tipo": las ventas del año que no dicen si el cliente era nuevo, para corregirlas. */
/** Qué suma la barra de la meta, según la fuente de lo facturado (la misma regla que `cargarMetaYPorFacturar`). */
function queSumaLaBarraDeLaMeta(fuente: string | undefined): string {
  return fuente === "FACTURAS"
    ? "Lo facturado del Punto de equilibrio («Usar las facturas» prendido: las facturas de Odoo y Mercury clasificadas, sin entre sociedades, sin lo que no es venta y con las licencias solo si cuentan) más las comisiones de aliados confirmadas, en dólares al tipo de cambio de su mes."
    : "Las facturas enteras de Odoo y Mercury, menos las notas de crédito («Usar las facturas» apagado): también las licencias que se le pagan a HubSpot, los fondos de mercadeo y lo que no es venta. Más las comisiones de aliados confirmadas, en dólares al tipo de cambio de su mes. Una factura que ya está en una comisión puede contar dos veces.";
}

/**
 * La meta del año (que: "meta"): la barra de Finanzas › Punto de equilibrio › Meta del año, con lo que se pide para la
 * pantalla (la Caja). La misma carga que la página (`cargarMetaYPorFacturar` con el reporte de la pantalla), y al lado el
 * ingreso de Smarteam, porque la barra no es esa medida.
 */
async function metaDelAnio(ctx: ContextoDeNexus, hoy: string): Promise<Resultado> {
  const anio = Number(hoy.slice(0, 4));
  const { reporte } = await reporteComoLaPantalla(ctx, anio, hoy);
  const mesDeHoy = hoy.slice(0, 7);
  const [m, ingreso, conCobranza] = await Promise.all([
    cargarMetaYPorFacturar(hoy, reporte, { conElAporteDeCadaCuenta: true }),
    cargarIngresoDelAnio(anio, hoy, reporte),
    puedeEnFinanzas(ctx.persona, "cobranza"),
  ]);
  // Los meses que promedia la recurrencia y lo que aportó cada cuenta salen de la misma carga que la pantalla: si el
  // promedio cambia allá, el aviso cambia solo.
  const promedio = m.recurrencia?.meses ?? [];
  const aportan = (m.recurrencia?.porCuenta ?? []).filter((c) => c.usd > 0).map((c) => c.cuentaId);
  const siguen = aportan.length
    ? new Set(
        (
          await prisma.cobro.findMany({
            where: { cuentaId: { in: aportan }, periodo: { gte: mesDeHoy }, servicio: { modalidad: "RECURRENTE" } },
            select: { cuentaId: true },
            distinct: ["cuentaId"],
          })
        ).map((c) => c.cuentaId),
      )
    : new Set<string>();
  const seCorto = recurrenciaQueSeCorto(m.recurrencia?.porCuenta ?? [], promedio.length, siguen);
  const nombres = new Map(
    seCorto.length && conCobranza
      ? (await prisma.cuentaFinanciera.findMany({ where: { id: { in: seCorto.map((x) => x.cuentaId) } }, select: { id: true, client: { select: { name: true } } } })).map(
          (c) => [c.id, c.client?.name ?? c.id] as const,
        )
      : [],
  );
  const usd = (n: number) => monto(n, "USD");
  const lectura = m.meta;
  const esteAnio = m.anios.find((a) => a.anio === anio) ?? null;
  const fuentes = (a: (typeof m.anios)[number]) => ({ odoo: usd(a.usdPorFuente.odoo), mercury: usd(a.usdPorFuente.mercury), comisionesDeAliados: usd(a.usdPorFuente.aliados) });
  const diferencia = esteAnio ? Math.round((esteAnio.usd - ingreso.ingreso) * 100) / 100 : 0;
  const mesesConFacturas = (n: number) => {
    const a = m.anios.find((x) => x.anio === n);
    return a ? `facturas en ${a.meses} de 12 meses` : "sin facturas";
  };
  const cortadoAlMes = Math.round(seCorto.reduce((n, x) => n + x.alMes, 0) * 100) / 100;
  return {
    ok: true,
    datos: {
      hoy,
      queMide: queSumaLaBarraDeLaMeta(m.fuenteDelFacturado),
      meta: lectura
        ? {
            monto: usd(lectura.meta.montoUsd),
            anio: lectura.meta.anio,
            laDefinio: lectura.meta.definidaPor,
            el: diaEnCostaRica(lectura.meta.definidaAt),
            ...(lectura.meta.nota ? { nota: lectura.meta.nota } : {}),
            porMes: `Para llegar hay que facturar ${usd(lectura.porMes)} cada mes de ${lectura.meta.anio}.`,
            ...comparacionesDeLaMeta({
              meta: { anio: lectura.meta.anio, montoUsd: lectura.meta.montoUsd },
              enCurso: lectura.enCurso,
              base: lectura.base,
              crecimiento: lectura.crecimiento,
              primerAnio: PRIMER_ANIO_CON_FACTURAS,
              mesesDeLaBase: lectura.base ? mesesConFacturas(lectura.base.anio) : "",
              lleva: { barra: esteAnio?.usd ?? 0, ingreso: esteAnio ? ingreso.ingreso : null },
              usd,
            }),
          }
        : "Todavía no hay una meta definida. La define dirección en Finanzas › Punto de equilibrio › Meta del año.",
      ...(m.camino
        ? {
            queFaltaParaLaMeta: {
              anio: m.camino.anio,
              conLaRecurrenciaDeHoy: `${usd(m.camino.recurrenciaAnual)} (${usd(m.camino.recurrenciaMensual)} al mes, el promedio de las cuotas recurrentes${promedio.length ? ` de ${promedio[0]} a ${promedio.at(-1)}` : ""}, sin la parte de licencias)`,
              expansionesEnElPipeline: usd(m.camino.expansiones),
              negociosNuevosEnElPipeline: usd(m.camino.nuevos),
              falta: usd(m.camino.falta),
              enPalabras:
                m.camino.falta > 0
                  ? `Faltan ${usd(m.camino.falta)}: unos ${usd(m.camino.recurrenciaNuevaPorMes)} al mes de recurrencia nueva desde enero de ${m.camino.anio}.`
                  : "El pipeline ponderado alcanza para la meta.",
              nota: "Es una cuenta, no una predicción: no supone que la recurrencia crezca ni que se pierda. El pipeline va ponderado por la probabilidad de cada etapa.",
              ...(seCorto.length
                ? {
                    ojoConLaRecurrencia: {
                      aviso: `⚠ La recurrencia de hoy promedia ${promedio[0]} a ${promedio.at(-1)}, y ${seCorto.length === 1 ? "una cuenta que aporta" : `${seCorto.length} cuentas que aportan`} ${usd(cortadoAlMes)} al mes de ese promedio ${seCorto.length === 1 ? "ya no tiene" : "ya no tienen"} ninguna cuota recurrente de ${mesDeHoy} en adelante: o se fueron, o se les factura sin cuota. Si se fueron, la recurrencia de hoy sería ${usd(Math.max(0, m.camino.recurrenciaMensual - cortadoAlMes))} al mes y ${faltariaSinEllas(m.camino, cortadoAlMes, usd)}. Díselo a la persona.`,
                      ...(conCobranza
                        ? { cuentas: seCorto.slice(0, 10).map((x) => `${nombres.get(x.cuentaId) ?? x.cuentaId}: ${usd(x.alMes)} al mes del promedio`) }
                        : { cuentas: "Cuáles son, cuenta por cuenta, pide el permiso de Cobranza: esta persona no lo tiene." }),
                      comoSeCuenta: "Lo que cada cuenta aporta es lo que el promedio contó de ella: la parte de servicio de sus cuotas recurrentes (sin la licencia), en dólares al tipo de cambio de su mes, dividida entre los meses del promedio.",
                      queRevisar: "Si la cuenta sigue, falta cargar sus cuotas recurrentes en Cobranza (con el número de factura, si ya se facturó). Si se fue, no hay nada que corregir: la meta lo va a ver cuando el promedio deje esos meses.",
                      quien: `${RESPONSABLE_DE_COBRO.nombre}, que cobra y factura.`,
                    },
                  }
                : {}),
            },
          }
        : {}),
      anios: m.anios.map((a) => ({
        anio: a.anio,
        facturado: usd(a.usd),
        ...fuentes(a),
        ...(a.enCurso ? { enCurso: true } : {}),
        ...(a.documentos === 0
          ? { nota: "No hay facturas de ese año en la base." }
          : a.anio < PRIMER_ANIO_CON_FACTURAS
            ? { nota: `La copia de facturas de ese año está incompleta (facturas en ${a.meses} de 12 meses): no sirve para comparar.` }
            : {}),
      })),
      ...(m.sinConvertir.length ? { sinConvertir: m.sinConvertir.map((s) => `${s.anio}: ${montosPorMoneda({ [s.moneda]: s.monto })} sin tipo de cambio de su mes (no está en la barra)`) } : {}),
      ...(esteAnio
        ? {
            noEsElIngresoDeSmarteam: {
              barraDeLaMeta: usd(esteAnio.usd),
              ingresoDeSmarteam: usd(ingreso.ingreso),
              diferencia: usd(diferencia),
              // Con «Usar las facturas» y las licencias fuera, la barra ya no las trae: la diferencia no son las licencias.
              ...(m.barraConLicencias === false
                ? { licencias: "La barra no lleva las licencias (se cuentan como no ingreso): la diferencia no son las licencias, y si es grande se revisa en Finanzas › Punto de equilibrio." }
                : { deEsaLasLicencias: usd(ingreso.licencias) }),
              nota: `En ${anio} la barra de la meta lleva ${usd(esteAnio.usd)} y el ingreso de Smarteam (servicio sin licencias más comisiones) ${usd(ingreso.ingreso)}. Si preguntan por el ingreso, es el segundo; si preguntan por la meta, el primero, porque la meta se mide así. Di los dos y cuál es cuál.`,
            },
          }
        : {}),
      historial: m.historial.map((h) => `${h.anio}: ${usd(h.montoUsd)}, la definió ${h.definidaPor} el ${diaEnCostaRica(h.definidaAt)}`),
      fuente: "Finanzas › Punto de equilibrio › Meta del año (la misma carga que la pantalla): las facturas de las copias de Odoo y Mercury, las comisiones confirmadas de Finanzas › Comisiones de aliados, la recurrencia de Cobranza y el pipeline de HubSpot ponderado.",
    },
  };
}

/**
 * Qué cuentas dejan más y menos margen (que: "rentabilidad"): la tabla de Customer Success › Rentabilidad, con su regla
 * de acceso (solo dirección: muestra lo que cuestan las horas de cada persona) y su misma carga (`cargarRentabilidadConFotos`
 * y `tablaDeMargen`, con el costo por persona de la pantalla y el cargado al lado).
 */
async function rentabilidadDeLasCuentas(ctx: ContextoDeNexus): Promise<Resultado> {
  if (!veRentabilidad(ctx.persona.roleEnum)) {
    return { ok: false, texto: "No tienes acceso a esto en Nexus. La rentabilidad de las cuentas la ve solo dirección (Customer Success › Rentabilidad): muestra lo que cuesta la hora de cada persona. Quien lleva cuentas ve «Tu carga»." };
  }
  const datos = await cargarRentabilidadConFotos("trimestre", ctx.ahora);
  const tarifa = datos.costoDeLaHora.cargado ?? 0;
  const porPersona = tablaDeMargen(datos.cuentas, tarifa, datos.totales.horasPorSesion, "persona");
  const tablaCargada = tablaDeMargen(datos.cuentas, tarifa, datos.totales.horasPorSesion, "cargado");
  const cargado = new Map([...tablaCargada.conIngreso, ...tablaCargada.sinIngreso].map((f) => [f.clienteId, f] as const));
  const rotulo = rotuloDelIngreso(fuentesDelPeriodo(datos));
  // Un mes que sale de una foto de antes de restar la licencia trae la licencia en el ingreso de la cuenta (kölbi, al
  // medirlo): su margen sale inflado. La pantalla lo dice abajo, en los avisos; acá va en la fila misma.
  const conLicencia = new Set(datos.sinRestarLaLicencia ?? []);
  const usd = (n: number) => monto(n, "USD");
  const pct = (x: number | null) => (x === null ? null : `${Math.round(x * 100)} %`);
  const fila = (f: FilaDeMargen) => {
    const c = cargado.get(f.clienteId);
    return {
      cuenta: f.nombre,
      ...(f.cse ? { cse: f.cse } : {}),
      ingreso: usd(f.ingreso),
      horas: Math.round(f.horas * 10) / 10,
      costoDeLasHoras: usd(f.costo),
      margen: usd(f.margen),
      ...(f.margenPct !== null ? { margenPct: pct(f.margenPct) } : {}),
      ...(c ? { margenCargado: usd(c.margen) } : {}),
      ...(conLicencia.has(f.clienteId)
        ? { conLaLicenciaAdentro: "⚠ Su ingreso trae la licencia de HubSpot que se le revende: la foto de algún mes es de antes de restarla. Su margen real es menor. Se corrige con «Volver a tomar» la foto de esos meses en Customer Success › Rentabilidad (lo hace dirección)." }
        : {}),
      ...(f.sinEntregaEstimada ? { ojo: "Sin tareas en el período: su trabajo fuera de reunión no se ve." } : {}),
    };
  };
  const listas = listasDeMargen(porPersona.conIngreso, porPersona.sinIngreso);
  const conIngreso = porPersona.conIngreso;
  return {
    ok: true,
    datos: {
      periodo: datos.rango.etiqueta,
      elIngresoEs: rotulo.loQue,
      queMide: `Margen = ${rotulo.loQue} de la cuenta en el período menos lo que costaron sus horas (reuniones, preparación y entrega), con cada hora al costo de quien la hizo (lo que muestra la pantalla por defecto). margenCargado: cada hora paga su parte de la planilla entera (dirección, ventas, marketing, lo interno): es el que dice si una cuenta deja plata.${rotulo.nota ? ` ${rotulo.nota}` : ""}`,
      noEsElIngresoDeSmarteam: "El ingreso de esta tabla es el de la cuenta en Cobranza o en las facturas del período: no suma la comisión de HubSpot de la cuenta ni es el ingreso de Smarteam del año. Si preguntan cuánto pesa un cliente en los ingresos, es otra pregunta (que: concentracion).",
      costoDeLaHora: { porHoraPagada: datos.costoDeLaHora.directo !== null ? usd(datos.costoDeLaHora.directo) : null, cargado: datos.costoDeLaHora.cargado !== null ? usd(datos.costoDeLaHora.cargado) : null },
      ...(conLicencia.size
        ? { ojoConLaLicencia: `⚠ ${conLicencia.size === 1 ? "Una cuenta trae" : `${conLicencia.size} cuentas traen`} la licencia de HubSpot en su ingreso (fotos de antes de restarla; lo marca conLaLicenciaAdentro): no la pongas arriba de la lista sin decirlo.` }
        : {}),
      lasQueMasDejan: listas.lasQueMas.map(fila),
      lasQueMenosDejan: listas.lasQueMenos.map(fila),
      comoSeArmanLasListas: "lasQueMasDejan: las 10 de más margen entre las que tienen ingreso. lasQueMenosDejan: las 10 de menos margen del resto, también las que tienen horas y no ingreso (su margen es lo que costaron sus horas, en negativo); ninguna cuenta sale en las dos.",
      cuentasConIngreso: conIngreso.length,
      ...(porPersona.sinIngreso.length
        ? { conHorasYSinIngreso: { cuentas: porPersona.sinIngreso.length, horas: Math.round(porPersona.sinIngreso.reduce((a, f) => a + f.horas, 0) * 10) / 10, primeras: porPersona.sinIngreso.slice(0, 8).map((f) => `${f.nombre}: ${Math.round(f.horas * 10) / 10} h`) } }
        : {}),
      ...(datos.avisos.length ? { avisos: datos.avisos } : {}),
      ...(datos.personas.sinCosto.length ? { personasSinCosto: `${datos.personas.sinCosto.length} personas sin planilla ni salario en el período van al costo de una hora pagada promedio.` } : {}),
      fuente: "Customer Success › Rentabilidad (el trimestre, la misma carga que la pantalla): las horas del calendario, de Meet y de las tareas, el costo de cada persona de la planilla y el ingreso de cada cuenta. Solo dirección.",
    },
  };
}

async function ventasSinTipoDelAnio(ctx: ContextoDeNexus, anio: number, saltar: number): Promise<Resultado> {
  // Venta por venta, con su cliente, es de Cobranza (como la concentración), y con su monto, de Ventas (como un negocio).
  if (!(await puedeEnFinanzas(ctx.persona, "cobranza"))) return { ok: false, texto: negativaDeFinanzas("cobranza") };
  if (!(await veLosMontosDeLasVentas(ctx.persona))) return { ok: false, texto: NEGATIVA_DE_LAS_VENTAS };
  const [ventas, portal] = await Promise.all([
    prisma.ventaGanada.findMany({
      where: { ...VENTA_QUE_CUENTA, fechaCierre: { gte: new Date(`${anio}-01-01T00:00:00Z`), lt: new Date(`${anio + 1}-01-01T00:00:00Z`) } },
      select: {
        hubspotDealId: true, nombre: true, clientId: true, fechaCierre: true, monto: true, moneda: true, montoConvertidoHubspot: true, tipoDeNegocio: true,
        client: { select: { name: true } }, vendedor: { select: { name: true, deactivatedAt: true } },
      },
    }),
    prisma.hubspotAccount.findFirst({ where: { isSystem: true }, select: { hubspotPortalId: true } }),
  ]);
  const clientes = [...new Set(ventas.map((v) => v.clientId).filter((c): c is string => !!c))];
  const primeras = clientes.length
    ? await prisma.ventaGanada.groupBy({ by: ["clientId"], where: { clientId: { in: clientes }, ...VENTA_QUE_CUENTA }, _min: { fechaCierre: true } })
    : [];
  const sin = ventasSinTipo(
    ventas.map((v) => {
      const conMonto = v.montoConvertidoHubspot !== null || v.monto !== null;
      return {
        trato: v.nombre,
        clientId: v.clientId,
        cliente: v.client?.name ?? null,
        vendedor: v.vendedor ? `${v.vendedor.name}${v.vendedor.deactivatedAt ? " (ya no está en el equipo)" : ""}` : null,
        fecha: dia(v.fechaCierre)!,
        monto: v.montoConvertidoHubspot !== null ? num(v.montoConvertidoHubspot) : v.monto !== null ? num(v.monto) : 0,
        moneda: v.montoConvertidoHubspot !== null ? "USD" : v.moneda,
        sinMonto: !conMonto,
        tipoDeNegocio: v.tipoDeNegocio,
        enHubspot: hubspotDealUrl(portal?.hubspotPortalId, v.hubspotDealId),
      };
    }),
    new Map(primeras.flatMap((p) => (p.clientId && p._min.fechaCierre ? [[p.clientId, dia(p._min.fechaCierre)!] as const] : []))),
  );
  const porVendedor = [...sin.reduce((m, v) => m.set(v.vendedor ?? "sin dueño en Nexus", [...(m.get(v.vendedor ?? "sin dueño en Nexus") ?? []), v]), new Map<string, typeof sin>())]
    .sort((a, b) => b[1].length - a[1].length)
    .map(([vendedor, vs]) => ({ vendedor, ventas: vs.length, monto: montosPorMoneda(sumarPorMoneda(vs.filter((v) => !v.sinMonto))) }));
  const pagina = sin.slice(saltar, saltar + TOPE_DE_VENTAS_SIN_TIPO);
  return {
    ok: true,
    datos: {
      anio,
      cuantas: `${sin.length} de ${ventas.length} ventas ganadas de ${anio} no dicen en HubSpot si el cliente era nuevo (${sin.filter((v) => !v.sinMonto).length} de ellas tienen monto).`,
      mientrasTanto:
        "Nexus cuenta la primera venta ganada de cada empresa como cliente nuevo y las demás como de un cliente que ya lo era (la regla del modelo de comisiones). Con eso se arma lo vendido a clientes nuevos y la comisión: una mal deducida cambia los dos.",
      comoSeCorrige:
        "En HubSpot, en el trato, la propiedad «Motion comercial»: Nuevo negocio (o Recuperación), Expansión o Renovación. La marca el dueño del trato (si ya no está en el equipo, quien tomó sus cuentas); Nexus la lee en la siguiente copia de las ventas ganadas (una vez al día) y desde ahí manda lo que dice HubSpot. Se mide con esta misma pregunta: el número de «cuantas» tiene que bajar.",
      quienLasTiene: porVendedor,
      ventas: pagina.map((v) => ({
        trato: v.trato,
        fecha: v.fecha,
        monto: v.sinMonto ? "sin monto en HubSpot" : monto(v.monto, v.moneda),
        cliente: v.cliente ?? "sin empresa en Nexus",
        dueno: v.vendedor ?? "sin dueño en Nexus",
        nexusCuenta: v.nexusCuenta,
        porque: v.porque,
        ...(v.enHubspot ? { enHubspot: v.enHubspot } : {}),
      })),
      ...(sin.length > saltar + TOPE_DE_VENTAS_SIN_TIPO ? { siguen: `Faltan ${sin.length - saltar - TOPE_DE_VENTAS_SIN_TIPO}: pide las siguientes con saltar: ${saltar + TOPE_DE_VENTAS_SIN_TIPO}.` } : {}),
      orden: "De la venta más grande a la más chica: las primeras son las que más mueven lo vendido a clientes nuevos. Las sin monto, al final.",
      fuente: "Las ventas ganadas de la copia de HubSpot (las que cuentan como venta: ganadas y no excluidas), con su dueño, su empresa en Nexus y el tipo que dice HubSpot hoy.",
    },
  };
}

export const FINANZAS_CRECIMIENTO = definirDeFinanzas({
  nombre: "finanzas_crecimiento",
  titulo: "Crecimiento y punto de equilibrio",
  guarda: "caja",
  descripcion:
    "Lo que mira el plan de crecimiento (2x, 3x). Con que: resumen (por defecto), el ingreso recurrente de este mes por tipo (implementación recurrente, hosting, smartflow), lo vendido en el año y cuánto fue a clientes que ya lo eran, las comisiones de HubSpot y cómo va el punto de equilibrio este mes. Con que: comprometido, lo del año que viene (o el que digas) ya facturado o programado contra el piso, con y sin kölbi, mes a mes (con sinKolbiDesde, sin kölbi desde ese mes: lo suma Nexus). Con que: concentracion, cuánto se lleva cada cliente del ingreso de Smarteam del año (servicio facturado + comisiones, con la de HubSpot repartida por cliente), con su parte en solo servicio y con licencias al lado. Con que: ventas_por_mes, lo vendido en HubSpot contra lo facturado, mes a mes. Con que: ventas_sin_tipo, las ventas ganadas que no dicen en HubSpot si el cliente era nuevo, con lo que Nexus cuenta mientras tanto, quién es el dueño del trato y cómo se corrige. Con que: meta, para «¿cómo vamos con la meta?»: la meta del año más cercano que tiene una (la define dirección), lo facturado cada año con la medida de la meta, cuánto hay que crecer, cuánto por mes y qué falta con la recurrencia de hoy y el pipeline, y en qué se diferencia del ingreso de Smarteam. Con que: rentabilidad (solo dirección), qué cuentas dejan más y menos margen en el trimestre: lo facturado o cobrado menos lo que costaron sus horas (la tabla de Customer Success › Rentabilidad). Son los números de Finanzas › Punto de equilibrio.",
  entrada: z.object({
    que: z.enum(["resumen", "comprometido", "concentracion", "ventas_por_mes", "ventas_sin_tipo", "meta", "rentabilidad"]).optional().describe("resumen (por defecto), comprometido, concentracion, ventas_por_mes, ventas_sin_tipo, meta o rentabilidad."),
    saltar: z.number().int().min(0).max(1000).optional().describe("Para ventas_sin_tipo: cuántas saltar, para ver las siguientes (0, 40, 80…)."),
    anio: z.number().int().min(2025).max(2030).optional().describe("El año (por defecto: este; para comprometido, el que viene)."),
    sinKolbiDesde: mesISO.optional().describe("Para comprometido: el mes desde el que se quita kölbi («sin kölbi desde abril» = AAAA-04). Antes de ese mes, con kölbi."),
  }),
  async leer(ctx, e) {
    const hoy = hoyDe(ctx);
    const esteAnio = Number(hoy.slice(0, 4));
    // Los mismos años que la ruta del punto de equilibrio.
    if (e.anio !== undefined && e.anio > esteAnio + 1) return { ok: false, texto: `Nexus tiene el punto de equilibrio de 2025 a ${esteAnio + 1}; ${e.anio} queda afuera.` };
    if (e.que === "comprometido") return comprometidoDelAnio(ctx, e.anio ?? esteAnio + 1, hoy, e.sinKolbiDesde);
    if (e.que === "concentracion") return concentracionDelAnio(ctx, e.anio ?? esteAnio, hoy);
    if (e.que === "ventas_por_mes") return ventasContraFacturado(ctx, e.anio ?? esteAnio, hoy);
    if (e.que === "ventas_sin_tipo") return ventasSinTipoDelAnio(ctx, e.anio ?? esteAnio, e.saltar ?? 0);
    if (e.que === "meta") return metaDelAnio(ctx, hoy);
    if (e.que === "rentabilidad") return rentabilidadDeLasCuentas(ctx);
    const anio = esteAnio;
    const mes = hoy.slice(0, 7);
    // La regla de los salarios vive en `reporteComoLaPantalla`: una sola.
    const [{ reporte }, servicios, lineas, ventas, comisiones, casos] = await Promise.all([
      reporteComoLaPantalla(ctx, anio, hoy),
      prisma.servicioContratado.findMany({
        where: { modalidad: "RECURRENTE", estado: "ACTIVO" },
        select: {
          id: true, tipoServicio: true, modalidad: true, descripcion: true, tipoFinanzas: true, cuentaId: true,
          cobros: { where: { periodo: mes }, select: { monto: true, moneda: true } },
        },
      }),
      lineasDeLosServicios(),
      prisma.ventaGanada.findMany({
        where: { ...VENTA_QUE_CUENTA, fechaCierre: { gte: new Date(`${anio}-01-01T00:00:00Z`), lt: new Date(`${anio + 1}-01-01T00:00:00Z`) } },
        select: { clientId: true, fechaCierre: true, monto: true, moneda: true, montoConvertidoHubspot: true, tipoDeNegocio: true },
      }),
      loadComisionesPartner(),
      prisma.casoDeUso.groupBy({ by: ["estado"], _count: { _all: true } }),
    ]);
    const m = reporte.meses.find((x) => x.periodo === mes)!;
    const { piso, meta } = pisoDe(reporte);
    const cierre = reporte.cierres.find((x) => x.periodo === mes) ?? null;
    const gasto = gastoDelMes(m, { hoyISO: hoy, piso: reporte.pisoVigente, cierre });
    const usd = (n: number) => monto(n, reporte.monedaPresentacion);
    // El ingreso de Smarteam del año (la medida de Nexus) y, cliente por cliente, solo con Cobranza.
    const [ingreso, conCobranza] = await Promise.all([cargarIngresoDelAnio(anio, hoy, reporte), puedeEnFinanzas(ctx.persona, "cobranza")]);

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
        ingresoDeSmarteam: {
          anio,
          hastaHoy: usd(ingreso.ingreso),
          servicioFacturado: usd(ingreso.servicio),
          comisionesDeAliados: usd(ingreso.comisiones),
          ...(ingreso.comisionesEstimadas ? { comisionesEstimadasQueNoEntran: usd(ingreso.comisionesEstimadas) } : {}),
          licenciasQueNoEntran: usd(ingreso.licencias),
          ...(ingreso.yaCargadas.total ? { noSeSumanDosVeces: yaCargadasEnPalabras(ingreso, conCobranza) } : {}),
          porMes: reporte.meses
            .filter((x) => x.periodo <= mes)
            .map((x) => {
              const servicio = ingreso.servicioPorMes[x.periodo] ?? 0;
              return { mes: x.periodo, ingreso: usd(servicio + x.partnership), servicioFacturado: usd(servicio), comisionesDeAliados: usd(x.partnership) };
            }),
          queMide: QUE_MIDE_EL_INGRESO,
          porCliente: conCobranza ? "Con que: concentracion (cuánto se lleva cada cliente) o finanzas_cuenta (uno)." : "Cliente por cliente pide el permiso de Cobranza: esta persona no lo tiene.",
        },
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
          aClientesNuevos: { monto: montosPorMoneda(vendido.nuevo), ventas: vendido.ventas.nuevo, empresas: vendido.empresas.nuevas },
          aClientesQueYaLoEran: { monto: montosPorMoneda(vendido.yaCliente), ventas: vendido.ventas.yaCliente, empresas: vendido.empresas.yaClientes },
          cuantosClientesNuevos: `${vendido.empresas.nuevas} empresas compraron por primera vez (en ${vendido.ventas.nuevo - vendido.empresas.ventasNuevasSinEmpresa} ventas suyas)${vendido.empresas.ventasNuevasSinEmpresa ? `; además, ${vendido.empresas.ventasNuevasSinEmpresa} ventas marcadas «nuevo» en HubSpot no están ligadas a una empresa de Nexus y no se cuentan como empresas` : ""}. ${vendido.empresas.yaClientes} empresas compraron como clientes que ya lo eran (${vendido.ventas.yaCliente} ventas)${vendido.empresas.enLasDos ? `; ${vendido.empresas.enLasDos} de ellas compraron por primera vez este año y después ampliaron, así que están en los dos números: a ${vendido.empresas.nuevas + vendido.empresas.yaClientes - vendido.empresas.enLasDos} empresas distintas se les vendió` : ""}. Si preguntan «cuántos clientes nuevos», son empresas, no ventas.`,
          ...(vendido.ventas.sinEmpresa ? { sinEmpresaEnNexus: { monto: montosPorMoneda(vendido.sinEmpresa), ventas: vendido.ventas.sinEmpresa } } : {}),
          ...(reporte.indicadores.ventasSinMonto ? { ventasSinMonto: reporte.indicadores.ventasSinMonto } : {}),
          nota: `Lo VENDIDO: lo ganado en HubSpot por la fecha de cierre del trato (no es lo facturado). Nuevo o ya cliente: si HubSpot dice el tipo, manda; si no, la primera venta de la empresa es cliente nuevo (la regla del modelo de comisiones). ${vendido.sinTipo} de ${vendido.ventas.nuevo + vendido.ventas.yaCliente + vendido.ventas.sinEmpresa} ventas con monto no tienen el tipo marcado en HubSpot: cuáles son y cómo se corrigen, con que: ventas_sin_tipo.`,
        },
        casosDeUsoFacturados: casosDeUsoFacturados(casos, servicios, mes),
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
          ...(conCobranza
            ? {
                lasCuentasQueMasDejan: ingreso.clientes
                  .filter((c) => c.comisionDeHubspot > 0)
                  .sort((a, b) => b.comisionDeHubspot - a.comisionDeHubspot)
                  .slice(0, 5)
                  .map((c) => `${c.cliente}: ${usd(c.comisionDeHubspot)}`),
                comoSeReparte: repartoDeHubspotEnPalabras(ingreso),
              }
            : {}),
        },
        puntoDeEquilibrioDelMes: {
          mes,
          piso: usd(piso),
          ...(meta !== null ? { metaCon10PorCiento: usd(meta) } : {}),
          facturado: usd(m.facturado),
          cobrado: usd(m.cobrado),
          porCobrar: usd(m.porCobrar),
          faltaFacturar: usd(m.pendienteFacturar),
          aliadosDelMes: usd(m.partnership),
          ingresosDelMes: usd(m.ingresosTotales),
          ...(m.incobrable ? { incobrable: usd(m.incobrable) } : {}),
          gasto: { monto: usd(gasto.monto), firmeza: gasto.firmeza === "REAL" ? "real (mes cerrado)" : gasto.firmeza === "PROYECTADO" ? "proyectado con los costos de hoy" : "lo registrado" },
          faltaParaElPiso: usd(Math.max(0, piso - m.ingresosTotales)),
          nota: `${notaDeLosIngresos(m)} A inicio de mes falta la segunda tanda (kölbi y la segunda quincena), que está en «falta facturar».`,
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

/**
 * Lo que Nexus puede decir hoy de la meta de 2027 (los casos de uso activos que se facturan y su precio promedio): que no
 * se mide todavía y por qué, cuántos casos de uso hay en Nexus, y lo más cercano que sí existe (lo recurrente del mes y lo
 * que factura en promedio cada cliente recurrente, por moneda).
 */
function casosDeUsoFacturados(
  casos: ReadonlyArray<{ estado: string; _count: { _all: number } }>,
  servicios: ReadonlyArray<{ cuentaId: string; cobros: ReadonlyArray<{ monto: unknown; moneda: string }> }>,
  mes: string,
) {
  const total = casos.reduce((n, c) => n + c._count._all, 0);
  const enCiclo = casos.find((c) => c.estado === "en_ciclo")?._count._all ?? 0;
  const porMoneda = new Map<string, { monto: number; cuentas: Set<string> }>();
  for (const s of servicios) {
    for (const c of s.cobros) {
      const g = porMoneda.get(c.moneda) ?? { monto: 0, cuentas: new Set<string>() };
      g.monto += num(c.monto as { toString(): string });
      g.cuentas.add(s.cuentaId);
      porMoneda.set(c.moneda, g);
    }
  }
  return {
    seMideHoy: false,
    porQue: `Ninguna cuota dice de qué caso de uso es, y Nexus tiene ${total} casos de uso cargados (${enCiclo} en un ciclo). Sin esa liga no se puede contar cuántos se facturan ni su precio promedio: no lo estimes.`,
    loMasCercano: {
      mes,
      queEs: "Las mismas cuotas de recurrenteDelMes (facturadas o por facturar, de los servicios recurrentes activos de Cobranza), por cuenta: cuántas cuentas y lo que suman en promedio cada una. Es por cuenta, no por caso de uso.",
      porMoneda: [...porMoneda].map(([moneda, g]) => ({
        moneda,
        cuentas: g.cuentas.size,
        cuotasEsteMes: monto(g.monto, moneda),
        promedioPorCuenta: monto(g.monto / g.cuentas.size, moneda),
      })),
    },
    paraMedirlo: "Cada servicio recurrente tiene que decir qué casos de uso cubre (o cada caso de uso, con qué servicio se cobra). Hoy no lo dice: es una decisión de dirección.",
  };
}

// ── El resumen de un mes ────────────────────────────────────────────────────────

/** Qué suma «ingresos del mes»: lo de los aliados entra solo si el punto de equilibrio está puesto para que cubra el piso. */
function notaDeLosIngresos(m: { partnership: number; partnershipEnIngresos: number }): string {
  if (m.partnershipEnIngresos > 0) return "Ingresos del mes = lo facturado más lo que pagan los aliados (confirmado).";
  if (m.partnership > 0) return "Ingresos del mes = lo facturado. Lo que pagan los aliados va aparte: hoy el punto de equilibrio no lo cuenta para el piso.";
  return "Ingresos del mes = lo facturado.";
}

/**
 * El reporte del punto de equilibrio del año, como lo ve la pantalla: sin los salarios de cada persona para quien no los
 * ve, y con la recurrencia del contrato que todavía no es cuota (la línea de «falta facturar»). Con `sinLasCuentas`, el
 * mismo reporte sin esas cuentas de cobro (lo comprometido sin kölbi).
 */
export async function reporteComoLaPantalla(ctx: ContextoDeNexus, anio: number, hoy: string, sinLasCuentas?: ReadonlySet<string>) {
  const veSalarios = puedePorPersona(ctx.persona.roleEnum, ctx.persona, { section: "planilla", action: "read" });
  const completo = await loadReporteAnual(anio, hoy, sinLasCuentas?.size ? { sinLasCuentas } : undefined);
  return { reporte: reporteConRecurrenciaProyectada(veSalarios ? completo : sinSalariosPorPersona(completo)), veSalarios };
}

const fuenteDelFacturado = (activa: string) =>
  activa === "FACTURAS"
    ? "lo facturado y lo cobrado salen de las facturas de Odoo y Mercury («Usar las facturas» está prendido)"
    : "lo facturado y lo cobrado salen de las cuotas de Cobranza («Usar las facturas» está apagado)";

export const FINANZAS_MES = definirDeFinanzas({
  nombre: "finanzas_mes",
  titulo: "El resumen de un mes",
  guarda: "caja",
  descripcion:
    "Para «¿cómo cerró noviembre?», «¿cómo va diciembre?», «¿cuánto se le pasó a Smart Agro?», «¿está cerrado octubre?» o «¿a cuánto estuvo el dólar en marzo?». Da, de un mes: lo facturado, lo cobrado, lo por cobrar y lo vencido, lo que falta facturar, las comisiones de aliados (confirmadas y estimadas), lo incobrable, el gasto por rubro con su firmeza (real si el mes está cerrado), el piso y si el mes lo cubre, lo vendido, lo que se le pasó a Smart Agro (no es gasto: es inversión en otra empresa), el tipo de cambio del mes y si el mes está cerrado (quién, cuándo y si cambió algo después). También el tipo de cambio de todos los meses del año. Son los números de Finanzas › Punto de equilibrio y Cierre del mes, en dólares al tipo de cambio de cada mes.",
  entrada: z.object({ mes: mesISO.optional().describe("El mes, AAAA-MM (por defecto, este mes).") }),
  async leer(ctx, e) {
    const hoy = hoyDe(ctx);
    const mes = e.mes ?? hoy.slice(0, 7);
    const anio = Number(mes.slice(0, 4));
    if (anio < 2025 || anio > Number(hoy.slice(0, 4)) + 1) return { ok: false, texto: `Nexus tiene el punto de equilibrio de 2025 a ${Number(hoy.slice(0, 4)) + 1}; ${mes} queda afuera.` };
    const [{ reporte, veSalarios }, documentos] = await Promise.all([reporteComoLaPantalla(ctx, anio, hoy), cargarDocumentosDelAnio(anio, hoy, "USD")]);
    const m = reporte.meses.find((x) => x.periodo === mes);
    if (!m) return { ok: false, texto: `El reporte de ${anio} no trae ${mes}.` };
    const usd = (n: number) => monto(n, reporte.monedaPresentacion);
    // El ingreso de Smarteam del mes: el servicio de las facturas del mes + las comisiones confirmadas del mes, con la
    // misma regla que el del año (sin las facturas cuya plata ya está en una comisión o en un ingreso variable).
    const servicioDelMes = anio < PRIMER_ANIO_CON_FACTURAS ? 0 : ((await cargarIngresoDelAnio(anio, hoy, reporte, documentos)).servicioPorMes[mes] ?? 0);
    const { piso, meta } = pisoDe(reporte);
    const cierre = reporte.cierres.find((x) => x.periodo === mes) ?? null;
    const gasto = gastoDelMes(m, { hoyISO: hoy, piso: reporte.pisoVigente, cierre });
    const tasa = reporte.fx.tasas.find((t) => t.periodo === mes);
    const pase = reporte.paseASmartAgro?.porMes[mes];
    const ajuste = reporte.ajustesContables?.find((a) => a.periodo === mes);
    const estadoDeLaPantalla = estadoDelMes(m, cierre ?? undefined, hoy, ajuste ?? null);
    return {
      ok: true,
      datos: {
        mes,
        // El chip de la pantalla, con sus palabras (Punto de equilibrio y Cierre del mes).
        estado: `${estadoDeLaPantalla.etiqueta}: ${estadoDeLaPantalla.detalle}`,
        cierre: cierre
          ? {
              cerrado: true,
              el: cierre.cerradoEn,
              por: cierre.cerradoPor,
              cambioDespues: cierre.cambio === true ? "sí: un gasto, una factura o una quincena del mes cambió después de cerrarlo (se revisa en Finanzas › Cierre del mes)" : cierre.cambio === false ? "no" : "no se sabe (cierre sin huella)",
            }
          : { cerrado: false },
        ...(ajuste ? { ajustesContablesPendientes: ajuste.nota ?? "sí" } : {}),
        ingresos: {
          facturado: usd(m.facturado),
          cobrado: usd(m.cobrado),
          porCobrar: usd(m.porCobrar),
          deEsoVencido: usd(m.porCobrarVencido),
          faltaFacturar: usd(m.pendienteFacturar),
          aliados: { confirmado: usd(m.partnership), cobrado: usd(m.partnershipCobrado), ...(m.partnershipProyectado ? { estimado: usd(m.partnershipProyectado) } : {}) },
          ...(m.noVenta ? { noEsVenta: usd(m.noVenta) } : {}),
          ...(m.incobrable ? { incobrable: usd(m.incobrable) } : {}),
          ingresosDelMes: usd(m.ingresosTotales),
          nota: `Estos son los números del Punto de equilibrio: ${fuenteDelFacturado(reporte.fuenteDelFacturado.activa)}. ${notaDeLosIngresos(m)} Lo que no es venta (un fondo de marketing) y lo incobrable van aparte.`,
        },
        ingresoDeSmarteam: anio < PRIMER_ANIO_CON_FACTURAS ? ingresoQueNoSeMideEn(anio) : {
          delMes: usd(servicioDelMes + m.partnership),
          servicioFacturado: usd(servicioDelMes),
          comisionesDeAliados: usd(m.partnership),
          definicion: QUE_MIDE_EL_INGRESO.definicion,
          enQueSeDiferenciaDeIngresosDelMes: `El ingreso de Smarteam sale siempre de las facturas del mes (sin licencias) y suma las comisiones confirmadas; «ingresos del mes» es el del Punto de equilibrio: ${fuenteDelFacturado(reporte.fuenteDelFacturado.activa)}, y ${m.partnershipEnIngresos > 0 ? "suma las comisiones confirmadas" : "no suma las comisiones"}. Si los dos no coinciden, la diferencia son ${m.partnershipEnIngresos > 0 ? "" : "las comisiones, "}las licencias, las facturas cuya plata ya está en una comisión${reporte.fuenteDelFacturado.activa === "FACTURAS" ? "" : ", facturas sin cuota o cuotas que se facturaron otro mes"}.`,
        },
        gasto: {
          total: usd(gasto.monto),
          firmeza:
            gasto.firmeza === "REAL"
              ? `real: mes cerrado${gasto.confirmadoPor ? ` por ${gasto.confirmadoPor}` : ""}`
              : gasto.firmeza === "PROYECTADO"
                ? `proyectado: lo anotado (${usd(gasto.anotado)}) completado con los costos de hoy`
                : "lo registrado",
          porRubro: RUBROS.filter((r) => (m.egresosPorRubro[r] ?? 0) !== 0).map((r) => ({ rubro: etiquetaRubro(r), monto: usd(m.egresosPorRubro[r]) })),
          ...(veSalarios ? {} : { nota: "La planilla va sumada: los salarios de cada persona no se ven sin el permiso de la planilla." }),
        },
        piso: usd(piso),
        ...(meta !== null ? { metaCon10PorCiento: usd(meta) } : {}),
        cubreElPiso: m.futuro ? "el mes no llegó" : m.ingresosTotales >= piso ? "sí" : `no: faltan ${usd(piso - m.ingresosTotales)}`,
        // La pantalla no da resultado de un mes en curso, por venir o con el gasto incompleto: tampoco Claude.
        resultadoDelMes: ["cerrado", "cambio", "sinCerrar"].includes(estadoDeLaPantalla.clave)
          ? usd(m.ingresosTotales - gasto.monto)
          : `No se da todavía (${estadoDeLaPantalla.etiqueta.toLowerCase()}): ${estadoDeLaPantalla.detalle}`,
        // «¿Ganamos o perdimos?» tiene dos respuestas ciertas cuando las comisiones no cubren el piso: se dan las dos.
        ...(["cerrado", "cambio", "sinCerrar"].includes(estadoDeLaPantalla.clave) && m.partnership > 0 && m.partnershipEnIngresos === 0
          ? {
              resultadoContandoLasComisiones: {
                resultado: usd(m.ingresosTotales + m.partnership - gasto.monto),
                porQueElDelPuntoDeEquilibrioNoLasCuenta: reporte.decisionAliados
                  ? `Lo decidió dirección: ${reporte.decisionAliados.decididoPor}, el ${reporte.decisionAliados.decididoEn.slice(0, 10)}, dijo que lo que pagan los aliados no cubre el piso (Finanzas › Punto de equilibrio).`
                  : "Dirección todavía no decidió si lo que pagan los aliados cubre el piso, y mientras tanto el Punto de equilibrio no lo cuenta (se decide en Finanzas › Punto de equilibrio).",
                nota: `Los dos resultados son ciertos y miden cosas distintas: el del Punto de equilibrio, si lo facturado cubre el gasto; este suma además las comisiones de aliados confirmadas del mes. Las de HubSpot llegan una vez por trimestre: un mes con ese pago se ve mucho mejor que los otros. Da los dos y di cuál es cuál.${reporte.fuenteDelFacturado.activa === "FACTURAS" ? " ⚠ Con «Usar las facturas» prendido, lo facturado ya trae las facturas cuya plata está en una comisión de aliado: este resultado puede contarlas dos veces. El ingreso de Smarteam del mes (ingresoDeSmarteam) no las cuenta dos veces." : ""}`,
              },
            }
          : {}),
        vendidoEnElMes: usd(m.vendido),
        paseASmartAgro: pase
          ? { salio: usd(pase.salio), volvio: usd(pase.volvio), nota: "Lo que CR Smarteam puso por Smart Agro: es inversión en otra empresa, no gasto; no entra al punto de equilibrio." }
          : "nada este mes",
        tipoDeCambio: tasa ? { colonesPorDolar: tasa.crcPorUsd, fuente: tasa.fuente } : "sin tipo de cambio para este mes",
        tiposDeCambioDelAnio: reporte.fx.tasas.map((t) => `${t.periodo}: ₡${t.crcPorUsd.toLocaleString("es-CR", { maximumFractionDigits: 2 })}`),
        fuente: `Finanzas › Punto de equilibrio y Cierre del mes: ${fuenteDelFacturado(reporte.fuenteDelFacturado.activa)}; el gasto, de Finanzas › Gastos, Costos y la planilla. En dólares, al tipo de cambio de cada mes.`,
      },
    };
  },
});

// ── Gastos por categoría y por proveedor ────────────────────────────────────────

const CARGOS_DE_TARJETA = ["creditCardTransaction", "debitCardTransaction", "billingEngineSubscriptionFee"];

/** Los meses de `desde` a `hasta` (AAAA-MM), inclusive. */
function mesesEntre(desde: string, hasta: string): string[] {
  const out: string[] = [];
  let [a, m] = desde.split("-").map(Number) as [number, number];
  const [ah, mh] = hasta.split("-").map(Number) as [number, number];
  while (a < ah || (a === ah && m <= mh)) {
    out.push(`${a}-${String(m).padStart(2, "0")}`);
    m++;
    if (m > 12) {
      m = 1;
      a++;
    }
  }
  return out;
}

/** Lo de un mes: el cargador de Finanzas › Gastos del mes y los cargos de tarjeta de Mercury de ese mes. */
async function gastosDeUnMes(periodo: string) {
  const [g, movs] = await Promise.all([
    loadGastosDelMes(periodo),
    prisma.movimientoMercury.findMany({
      where: {
        estadoEspejo: "VIGENTE",
        monto: { lt: 0 },
        tipo: { in: CARGOS_DE_TARJETA },
        OR: [
          { posteadoEn: { gte: new Date(`${periodo}-01T00:00:00Z`), lt: new Date(`${mesSiguiente(periodo)}-01T00:00:00Z`) } },
          { posteadoEn: null, creadoEnMercury: { gte: new Date(`${periodo}-01T00:00:00Z`), lt: new Date(`${mesSiguiente(periodo)}-01T00:00:00Z`) } },
        ],
      },
      select: { id: true, monto: true, estado: true, tipo: true, contraparteNombre: true, posteadoEn: true, creadoEnMercury: true },
    }),
  ]);
  const tarjeta = movs.flatMap((x) => {
    const c = cargoDeTarjeta({ id: x.id, monto: num(x.monto), estado: x.estado, tipo: x.tipo, contraparteNombre: x.contraparteNombre, fechaISO: dia(x.posteadoEn ?? x.creadoEnMercury) ?? periodo });
    return c ? [c] : [];
  });
  return { g, tarjeta };
}

type Bloques = { planilla: Record<string, number>; recurrentes: Record<string, number>; puntuales: Record<string, number>; tarjetaMercury: number };
function bloquesDe(x: Awaited<ReturnType<typeof gastosDeUnMes>>): Bloques {
  return {
    planilla: Object.fromEntries(x.g.planilla.montos.map((m) => [m.moneda, m.monto])),
    recurrentes: sumarPorMoneda(x.g.recurrentes.flatMap((r) => r.montos)),
    puntuales: sumarPorMoneda(x.g.gastos),
    tarjetaMercury: Math.round(x.tarjeta.reduce((n, c) => n + c.monto, 0) * 100) / 100,
  };
}

export const FINANZAS_GASTOS = definirDeFinanzas({
  nombre: "finanzas_gastos",
  titulo: "Los gastos por categoría y por proveedor",
  guarda: "gastos",
  descripcion:
    "Para «¿en qué se nos fue la plata en noviembre?», «¿cuánto gastamos en herramientas?», «¿cuáles fueron los gastos más grandes?» o «¿cuánto subió el gasto contra octubre?». De un mes (o de un rango de hasta 12): la planilla sumada, los costos recurrentes por categoría (herramientas y fijos de operación), los gastos anotados por rubro y por proveedor (los más grandes primero), los cargos de tarjeta de Mercury por comercio, y la variación contra el mes anterior. Nunca trae salarios de personas. Son los números de Finanzas › Gastos del mes; el gasto total del mes en dólares, con su firmeza, está en finanzas_mes.",
  entrada: z.object({
    mes: mesISO.optional().describe("Un mes, AAAA-MM (por defecto, este mes)."),
    desde: mesISO.optional().describe("Para un rango: el primer mes, AAAA-MM."),
    hasta: mesISO.optional().describe("Para un rango: el último mes, AAAA-MM (por defecto, este mes)."),
  }),
  async leer(ctx, e) {
    const hoy = hoyDe(ctx);
    if (e.hasta && !e.desde) return { ok: false, texto: "Para un rango, pasa también `desde` (el primer mes). Para un solo mes, usa `mes`." };
    const desde = e.desde ?? e.mes ?? hoy.slice(0, 7);
    const hasta = e.desde ? (e.hasta ?? hoy.slice(0, 7)) : desde;
    if (hasta < desde) return { ok: false, texto: "El rango va de `desde` a `hasta`, y `hasta` es anterior." };
    const meses = mesesEntre(desde, hasta);
    if (meses.length > 12) return { ok: false, texto: "Hasta 12 meses por consulta." };
    // Contra la misma cantidad de meses justo antes (un rango de 3 contra los 3 anteriores, un mes contra el anterior).
    const mesesAntes: string[] = [];
    for (let p = mesAnterior(desde); mesesAntes.length < meses.length; p = mesAnterior(p)) mesesAntes.unshift(p);
    const [delRango, antes] = await Promise.all([Promise.all(meses.map(gastosDeUnMes)), Promise.all(mesesAntes.map(gastosDeUnMes))]);
    const puntuales = delRango.flatMap((x) => x.g.gastos);
    const tarjeta = delRango.flatMap((x) => x.tarjeta);
    const sumarBloques = (bs: Bloques[]): Bloques => ({
      planilla: sumarPorMoneda(bs.flatMap((b) => Object.entries(b.planilla).map(([moneda, monto]) => ({ moneda, monto })))),
      recurrentes: sumarPorMoneda(bs.flatMap((b) => Object.entries(b.recurrentes).map(([moneda, monto]) => ({ moneda, monto })))),
      puntuales: sumarPorMoneda(bs.flatMap((b) => Object.entries(b.puntuales).map(([moneda, monto]) => ({ moneda, monto })))),
      tarjetaMercury: Math.round(bs.reduce((n, b) => n + b.tarjetaMercury, 0) * 100) / 100,
    });
    const total = sumarBloques(delRango.map(bloquesDe));
    const previo = sumarBloques(antes.map(bloquesDe));
    const variacion = (ahora: Record<string, number>, antes: Record<string, number>) =>
      Object.fromEntries(
        [...new Set([...Object.keys(ahora), ...Object.keys(antes)])].map((m) => {
          const d = (ahora[m] ?? 0) - (antes[m] ?? 0);
          const pct = antes[m] ? ` (${d >= 0 ? "+" : ""}${Math.round((d / antes[m]) * 100)} %)` : "";
          return [m, `${d >= 0 ? "+" : "−"}${monto(Math.abs(d), m)}${pct}`];
        }),
      );
    const porNombre = new Map<string, { nombre: string; filas: { monto: number; moneda: string }[] }>();
    for (const x of puntuales) {
      const clave = x.nombre.trim().toLowerCase();
      const g = porNombre.get(clave) ?? { nombre: x.nombre.trim(), filas: [] };
      g.filas.push({ monto: x.monto, moneda: x.moneda });
      porNombre.set(clave, g);
    }
    const porComercio = new Map<string, number>();
    for (const c of tarjeta) porComercio.set(c.comercio, (porComercio.get(c.comercio) ?? 0) + c.monto);
    const porRubro = new Map<string, { monto: number; moneda: string }[]>();
    for (const x of puntuales) {
      const r = x.rubro ? (ETIQUETA_RUBRO_GASTO[x.rubro as keyof typeof ETIQUETA_RUBRO_GASTO] ?? x.rubro) : "sin clasificar";
      porRubro.set(r, [...(porRubro.get(r) ?? []), { monto: x.monto, moneda: x.moneda }]);
    }
    const masGrandes = (moneda: string) =>
      puntuales
        .filter((x) => x.moneda === moneda)
        .sort((a, b) => b.monto - a.monto)
        .slice(0, 8)
        .map((x) => `${x.fecha} · ${x.nombre} · ${monto(x.monto, x.moneda)}`);
    const unMes = meses.length === 1 ? delRango[0].g : null;
    return {
      ok: true,
      datos: {
        periodo: meses.length === 1 ? desde : `${desde} a ${hasta}`,
        ...(unMes ? { estadoDelMes: unMes.cerrado ? "cerrado" : unMes.gastosListos ? `abierto; los gastos están todos (lo avisó ${unMes.gastosListos.por})` : "abierto; puede faltar anotar gastos" } : {}),
        planilla: { total: montosPorMoneda(total.planilla), nota: "Sumada: sin personas (los salarios no se ven en Gastos)." },
        recurrentes: {
          total: montosPorMoneda(total.recurrentes),
          porCategoria: ["HERRAMIENTA", "FIJO_OPERACION"].map((cat) => ({
            categoria: cat === "HERRAMIENTA" ? "Herramientas" : "Fijos de operación",
            monto: montosPorMoneda(sumarPorMoneda(delRango.flatMap((x) => x.g.recurrentes.filter((r) => r.categoria === cat).flatMap((r) => r.montos)))),
          })),
          nota: "Lo que valía cada recurrente ESE mes (su historia), llevado a un mes.",
        },
        gastosAnotados: {
          gastos: puntuales.length,
          total: montosPorMoneda(total.puntuales),
          porRubro: [...porRubro.entries()].map(([rubro, fs]) => ({ rubro, monto: montosPorMoneda(sumarPorMoneda(fs)) })),
          // Los más grandes de cada moneda, sin convertir: ordenar solo por dólares dejaba fuera al más grande en colones.
          porProveedor: Object.fromEntries(
            (["USD", "CRC"] as const).map((moneda) => [
              moneda === "USD" ? "enDolares" : "enColones",
              [...porNombre.values()]
                .map((g) => ({ g, n: sumarPorMoneda(g.filas)[moneda] ?? 0 }))
                .filter((x) => x.n > 0)
                .sort((a, b) => b.n - a.n)
                .slice(0, 15)
                .map(({ g }) => ({ proveedor: g.nombre, veces: g.filas.length, monto: montosPorMoneda(sumarPorMoneda(g.filas)) })),
            ]),
          ),
          masGrandes: { enDolares: masGrandes("USD"), enColones: masGrandes("CRC") },
        },
        tarjetasDeMercury: {
          total: monto(total.tarjetaMercury, "USD"),
          porComercio: [...porComercio.entries()]
            .sort((a, b) => b[1] - a[1])
            .slice(0, 15)
            .map(([comercio, n]) => ({ comercio, monto: monto(n, "USD") })),
          nota: "Los cargos de las tarjetas y la suscripción de Mercury. Muchos son los recurrentes de arriba (herramientas): no se suman a ellos.",
        },
        contraElMesAnterior: {
          contra: mesesAntes.length === 1 ? mesesAntes[0] : `${mesesAntes[0]} a ${mesesAntes.at(-1)} (los ${mesesAntes.length} meses antes del rango)`,
          planilla: variacion(total.planilla, previo.planilla),
          recurrentes: variacion(total.recurrentes, previo.recurrentes),
          gastosAnotados: variacion(total.puntuales, previo.puntuales),
          tarjetasDeMercury: variacion({ USD: total.tarjetaMercury }, { USD: previo.tarjetaMercury }),
        },
        ...(meses.length > 1
          ? {
              porMes: delRango.map((x, i) => {
                const b = bloquesDe(x);
                return { mes: meses[i], planilla: montosPorMoneda(b.planilla), recurrentes: montosPorMoneda(b.recurrentes), gastosAnotados: montosPorMoneda(b.puntuales), tarjetasDeMercury: monto(b.tarjetaMercury, "USD") };
              }),
            }
          : {}),
        fuente: "Finanzas › Gastos del mes (los gastos anotados, los recurrentes que no son salarios y el total de la planilla) y los cargos de tarjeta de la copia de Mercury. Cada moneda por separado.",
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
    "Las licencias que Smarteam revende (HubSpot y otras): cada contrato con su cliente, qué parte es servicio (el monto del contrato, solo para dirección, como en la pantalla), lo que se le paga a cada proveedor, y los pagos a HubSpot de este año con el cliente al que corresponde cada uno (quien no es Super Admin ve los pagos sin el cliente, como en la pantalla).",
  entrada: z.object({}),
  async leer(ctx) {
    const anio = Number(hoyDe(ctx).slice(0, 4));
    const [licencias, pagosCompletos] = await Promise.all([cargarLicencias(), cargarPagosAHubspot(anio)]);
    const pagos = isCostosRole(ctx.persona.roleEnum) ? pagosCompletos : soloLosPagos(pagosCompletos);
    return {
      ok: true,
      datos: {
        // Como la pantalla: con la Caja, el % de servicio; el monto del contrato, solo dirección.
        contratos: licencias.map((l) => ({
          cliente: l.cuentaNombre,
          proveedor: l.proveedor,
          moneda: l.moneda,
          ...(isCostosRole(ctx.persona.roleEnum)
            ? { contrato: monto(l.montoContrato, l.moneda), servicioDeSmarteam: monto(l.montoServicio, l.moneda), licencia: monto(l.montoContrato - l.montoServicio, l.moneda) }
            : { servicio: pctDeServicio(l) }),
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
  FINANZAS_FACTURAS,
  FINANZAS_VENDIDO_SIN_FACTURAR,
  FINANZAS_BANCOS,
  FINANZAS_FLUJO,
  FINANZAS_REVISION,
  FINANZAS_CRECIMIENTO,
  FINANZAS_MES,
  FINANZAS_GASTOS,
  FINANZAS_PLANILLA,
  FINANZAS_LICENCIAS,
] as const;
