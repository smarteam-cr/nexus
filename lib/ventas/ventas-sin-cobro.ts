/**
 * lib/ventas/ventas-sin-cobro.ts — los negocios ganados que no tienen cobro, uno por uno y con su responsable
 * (2026-11-13). PURO: sin Prisma, sin red, sin reloj.
 *
 * ── QUÉ ES «SIN COBRO» ──────────────────────────────────────────────────────────
 * Lo MISMO que la línea «Ventas ganadas que no están en cobranza» de Finanzas (VENTAS_SIN_COBRANZA,
 * lib/finanzas/inconsistencias.ts): una venta del año que cuenta como vendida (lib/ventas/regla-de-lo-vendido.ts: ganada,
 * de cualquier pipeline, no excluida), que nadie marcó como «no genera cobro», con parte de su monto sin
 * respaldo (`descubierto > 0`). El respaldo se mide por MONTO con `clasificarVentas`: primero lo facturado del cliente en
 * el año, después las cuotas cargadas que todavía no se facturan. Una venta cuyo cobro ya está cargado en cuotas deja de
 * ser pendiente: está en cobranza, y desde ahí la persigue la cola de siempre. Una empresa con unidades se mide entera
 * (2026-12-13, lib/ventas/grupo-de-empresa.ts): lo vendido en cualquiera de sus fichas contra lo de todas sus cuentas.
 *
 * ⚠ La cuenta de lo facturado por cliente repite, paso por paso, la de `armarEstadoParaAuditar` (lib/cobranza/queries.ts)
 * con las mismas funciones puras (`tipoIngresoDeCobro`, `sumarPorClienteEnPresentacion`, `convertir`, `clasificarVentas`).
 * No se llama al reporte anual porque ese carga también la planilla y los salarios, y «Para ti» de quien cobra no tiene por
 * qué leerlos. Si una de las dos cambia de regla, cambia la otra: la prueba `ventas-sin-cobro.test.ts` fija los bordes.
 *
 * ── CADA VENTA CONTRA SUS SERVICIOS (tanda 2.2 del plan «Finanzas para 2027», 2026-12-14) ─────────────────────────
 * Con `amarres`, cada venta se respalda con lo facturado y lo programado de los servicios que la cobran
 * (lib/ventas/amarre-de-ventas.ts, `clasificarVentasPorServicio`), no con lo de su cliente: una venta sin servicio
 * amarrado aparece aunque su cliente haya facturado mucho (kölbi Q1, US$48.000). Los dos lectores de producción (esta
 * lista y la línea de Finanzas) pasan los amarres; sin ellos se mide por cliente, como antes, para comparar.
 *
 * ── LA LICENCIA QUE EL CLIENTE LE PAGA A HUBSPOT (2026-12-14) ──────────────────────────────────────────────────────────
 * Con `parteQueNoSeCobra` (lib/ventas/licencia-de-la-venta.ts), esa parte de la venta no se respalda ni es hueco:
 * Smarteam solo cobra la comisión. Entera, la venta no aparece; mixta, `descubierto` es solo lo de servicio (o de
 * reventa). `monto` sigue siendo lo vendido. Los dos lectores de producción la pasan; sin ella todo cuenta como antes.
 *
 * ── HASTA CUÁNDO ────────────────────────────────────────────────────────────────
 * Hasta que el cobro quede cargado (sale sola de la lista) o alguien diga que no genera cobro, con una razón
 * (`noGeneraCobroEn` + motivo y quién). ⚠ Eso NO es `excluida` («no es una venta»): descartar desde esta lista no le saca
 * la venta al vendido, a la cuota del vendedor, al bono de las metas ni a la comisión (DECISIONS «Cobranza: cada pendiente
 * con su responsable»).
 */
import { clasificarVentas, clasificarVentasPorServicio, type ClaseHueco, type CobranzaDeServicio } from "./clasificar-huecos";
import type { AmarreDeUnaVenta, EstadoDelAmarre } from "./amarre-de-ventas";
import { convertir, sumarPorClienteEnPresentacion, tipoIngresoDeCobro, type CobroDeCliente, type MonedaEq, type TasaDeMes } from "@/lib/finanzas/equilibrio";
import { responsableDeLaVenta } from "@/lib/cobranza/responsables";

export interface VentaParaRevisar {
  id: string;
  hubspotDealId: string;
  nombre: string;
  /** AAAA-MM-DD. */
  fechaCierre: string;
  monto: number | null;
  moneda: string;
  /** Lo que HubSpot dice que vale en la moneda de la casa. Manda sobre `monto`, como en el reporte. */
  montoConvertidoHubspot: number | null;
  pipelineId: string;
  clientId: string | null;
  clienteNombre: string | null;
  excluida: boolean;
  /** Alguien dijo que no genera cobro (Cobranza › Seguimiento). Sigue siendo venta. */
  noGeneraCobro: boolean;
  responsableCobroEmail: string | null;
  /** La parte (0 a 1) que es licencia que el cliente le paga a HubSpot (`licenciaDeLaVenta`): no es hueco. Ausente = 0. */
  parteQueNoSeCobra?: number;
}

export interface CobroParaRespaldo {
  clientId: string;
  /** El servicio que la cobra: con los amarres, cada venta se respalda con sus servicios. */
  servicioId?: string;
  estado: string;
  periodo: string;
  /** AAAA-MM-DD. */
  fechaProgramada: string;
  fechaEmision: string | null;
  fechaCobro: string | null;
  monto: number;
  moneda: MonedaEq;
}

export interface VentaSinCobro {
  id: string;
  hubspotDealId: string;
  nombre: string;
  fechaCierre: string;
  clientId: string | null;
  clienteNombre: string | null;
  /** Lo vendido, en la moneda de presentación. */
  monto: number;
  /** Lo que no tiene respaldo, en la moneda de presentación. */
  descubierto: number;
  clase: Extract<ClaseHueco, "PARCIAL" | "SIN_COBRANZA" | "SIN_CLIENTE">;
  /** El correo de quien la persigue (el suyo o el por defecto). */
  responsable: string;
  /** Lo eligió alguien (false = es el por defecto). */
  reasignada: boolean;
  /**
   * Con qué servicio se amarró (tanda 2.2): el estado, lo que propone Nexus y la pregunta para dirección, en palabras.
   * Ausente = se midió por cliente.
   */
  amarre?: { estado: EstadoDelAmarre; propuesta: string | null; pregunta: string | null };
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * Lo que cobra cada servicio, en la moneda de presentación: lo facturado del año (cobrado y por cobrar, cada cuota con
 * la tasa de su mes) y lo programado del año en adelante (un mes por venir, con la última tasa conocida; sin tasa no
 * suma). La misma regla que el respaldo por cliente, cuota por cuota.
 */
export function respaldoPorServicio(
  cobros: ReadonlyArray<Omit<CobroParaRespaldo, "clientId"> & { servicioId: string }>,
  o: { anio: number; hoyISO: string; monedaPresentacion: MonedaEq; tasas: readonly TasaDeMes[] },
): Map<string, CobranzaDeServicio> {
  const tasaDelPeriodo = new Map(o.tasas.map((t) => [t.periodo, t]));
  const ultimaTasa = o.tasas[o.tasas.length - 1] ?? null;
  const programado = new Map<string, number>();
  const delAnio: CobroDeCliente[] = [];
  for (const c of cobros) {
    const t = tipoIngresoDeCobro(
      { estado: c.estado, periodo: c.periodo, fechaProgramadaISO: c.fechaProgramada, fechaEmisionISO: c.fechaEmision, fechaCobroISO: c.fechaCobro },
      o.hoyISO,
      { anioDeLaFactura: true },
    );
    if (t.tipo === "PROGRAMADO" && t.periodo >= `${o.anio}-01`) {
      const tasa = tasaDelPeriodo.get(t.periodo) ?? (t.periodo > o.hoyISO.slice(0, 7) ? ultimaTasa : null);
      const r = convertir(c.monto, c.moneda, o.monedaPresentacion, tasa);
      if (r) programado.set(c.servicioId, round2((programado.get(c.servicioId) ?? 0) + r.monto));
      continue;
    }
    if (!t.periodo.startsWith(`${o.anio}-`)) continue;
    delAnio.push({ clave: c.servicioId, tipo: t.tipo, periodo: t.periodo, monto: c.monto, moneda: c.moneda, concepto: c.servicioId });
  }
  const { facturado } = sumarPorClienteEnPresentacion(delAnio, { monedaPresentacion: o.monedaPresentacion, tasas: o.tasas });
  const out = new Map<string, CobranzaDeServicio>();
  for (const id of new Set([...facturado.keys(), ...programado.keys()])) {
    out.set(id, { facturado: facturado.get(id) ?? 0, programado: programado.get(id) ?? 0 });
  }
  return out;
}

/** El amarre de una venta en palabras, para la lista. */
export function amarreEnPalabras(a: AmarreDeUnaVenta, descripcionDe: (servicioId: string) => string | null): NonNullable<VentaSinCobro["amarre"]> {
  const propuesto = a.propuesta ? (descripcionDe(a.propuesta.servicioId) ?? "un servicio sin descripción") : null;
  return { estado: a.estado, propuesta: propuesto, pregunta: a.estado === "ESPERA_A_ALEX" ? (a.pregunta?.texto ?? null) : null };
}

export function ventasSinCobro(input: {
  anio: number;
  hoyISO: string;
  monedaPresentacion: MonedaEq;
  tasas: readonly TasaDeMes[];
  ventas: readonly VentaParaRevisar[];
  cobros: readonly CobroParaRespaldo[];
  /** Las empresas con unidades (`gruposDeEmpresa`): sus ventas se respaldan con lo de todas sus cuentas. */
  grupos?: ReadonlyMap<string, string>;
  /**
   * El amarre de cada venta, por id (`amarrarVentas`). Con él, cada venta se mide contra sus servicios (los cobros tienen
   * que traer `servicioId`); sin él, por cliente.
   */
  amarres?: ReadonlyMap<string, AmarreDeUnaVenta>;
  /** La descripción de un servicio, para decir lo que propone Nexus. */
  descripcionDe?: (servicioId: string) => string | null;
}): VentaSinCobro[] {
  if (input.amarres) return porServicio({ ...input, amarres: input.amarres });
  const { anio, hoyISO } = input;
  const tasaDelPeriodo = new Map(input.tasas.map((t) => [t.periodo, t]));
  const ultimaTasa = input.tasas[input.tasas.length - 1] ?? null;
  const programado = new Map<string, number>();
  const cobrosDeCliente: CobroDeCliente[] = [];
  for (const c of input.cobros) {
    const t = tipoIngresoDeCobro(
      { estado: c.estado, periodo: c.periodo, fechaProgramadaISO: c.fechaProgramada, fechaEmisionISO: c.fechaEmision, fechaCobroISO: c.fechaCobro },
      hoyISO,
      { anioDeLaFactura: true },
    );
    if (t.tipo === "PROGRAMADO" && t.periodo >= `${anio}-01`) {
      // Un mes por venir, con la última tasa conocida (la regla del tipo de cambio). Sin tasa no suma: queda descubierta.
      const tasa = tasaDelPeriodo.get(t.periodo) ?? (t.periodo > hoyISO.slice(0, 7) ? ultimaTasa : null);
      const r = convertir(c.monto, c.moneda, input.monedaPresentacion, tasa);
      if (r) programado.set(c.clientId, round2((programado.get(c.clientId) ?? 0) + r.monto));
      continue;
    }
    if (!t.periodo.startsWith(`${anio}-`)) continue;
    cobrosDeCliente.push({ clave: c.clientId, tipo: t.tipo, periodo: t.periodo, monto: c.monto, moneda: c.moneda, concepto: c.clientId });
  }
  const { facturado } = sumarPorClienteEnPresentacion(cobrosDeCliente, { monedaPresentacion: input.monedaPresentacion, tasas: input.tasas });

  const delAnio = input.ventas.filter((v) => v.fechaCierre.startsWith(`${anio}-`));
  const resumen = clasificarVentas(
    delAnio.map((v) => ({
      hubspotDealId: v.hubspotDealId,
      nombre: v.nombre,
      fechaCierre: v.fechaCierre,
      monto: v.montoConvertidoHubspot ?? v.monto,
      pipelineId: v.pipelineId,
      clientId: v.clientId,
      excluida: v.excluida,
      sospechaPrueba: false,
      noGeneraCobro: v.noGeneraCobro,
      parteQueNoSeCobra: v.parteQueNoSeCobra,
    })),
    [...new Set([...facturado.keys(), ...programado.keys()])].map((clientId) => ({
      clientId,
      facturado: facturado.get(clientId) ?? 0,
      programado: programado.get(clientId) ?? 0,
    })),
    // Sin filtro de pipeline: la regla única de lo vendido (todos los ganados). Una empresa con unidades, entera.
    { anio, grupos: input.grupos },
  );

  const porDeal = new Map(delAnio.map((v) => [v.hubspotDealId, v]));
  return resumen.ventas
    .filter((v) => v.descubierto > 0 && (v.clase === "PARCIAL" || v.clase === "SIN_COBRANZA" || v.clase === "SIN_CLIENTE"))
    .map((v): VentaSinCobro => {
      const cruda = porDeal.get(v.hubspotDealId)!;
      return {
        id: cruda.id,
        hubspotDealId: v.hubspotDealId,
        nombre: v.nombre,
        fechaCierre: v.fechaCierre,
        clientId: v.clientId,
        clienteNombre: cruda.clienteNombre,
        monto: v.monto ?? 0,
        descubierto: v.descubierto,
        clase: v.clase as VentaSinCobro["clase"],
        responsable: responsableDeLaVenta(cruda),
        reasignada: !!cruda.responsableCobroEmail?.trim(),
      };
    })
    .sort((a, b) => b.descubierto - a.descubierto || a.fechaCierre.localeCompare(b.fechaCierre));
}

/** La lista con cada venta medida contra sus servicios (tanda 2.2). */
function porServicio(input: Parameters<typeof ventasSinCobro>[0] & { amarres: ReadonlyMap<string, AmarreDeUnaVenta> }): VentaSinCobro[] {
  const { anio, hoyISO, amarres } = input;
  const respaldo = respaldoPorServicio(
    input.cobros.flatMap((c) => (c.servicioId ? [{ ...c, servicioId: c.servicioId }] : [])),
    { anio, hoyISO, monedaPresentacion: input.monedaPresentacion, tasas: input.tasas },
  );
  const delAnio = input.ventas.filter((v) => v.fechaCierre.startsWith(`${anio}-`));
  const resumen = clasificarVentasPorServicio(
    delAnio.map((v) => {
      const a = amarres.get(v.id);
      return {
        hubspotDealId: v.hubspotDealId,
        nombre: v.nombre,
        fechaCierre: v.fechaCierre,
        monto: v.montoConvertidoHubspot ?? v.monto,
        pipelineId: v.pipelineId,
        clientId: v.clientId,
        excluida: v.excluida,
        sospechaPrueba: false,
        noGeneraCobro: v.noGeneraCobro,
        parteQueNoSeCobra: v.parteQueNoSeCobra,
        servicioIds: a && (a.estado === "AMARRADA" || a.estado === "AMARRADA_POR_NEXUS") ? a.servicioIds : [],
      };
    }),
    respaldo,
    { anio },
  );
  const porDeal = new Map(delAnio.map((v) => [v.hubspotDealId, v]));
  const descripcionDe = input.descripcionDe ?? (() => null);
  return resumen.ventas
    .filter((v) => v.descubierto > 0 && (v.clase === "PARCIAL" || v.clase === "SIN_COBRANZA" || v.clase === "SIN_CLIENTE"))
    .map((v): VentaSinCobro => {
      const cruda = porDeal.get(v.hubspotDealId)!;
      const a = amarres.get(cruda.id);
      return {
        id: cruda.id,
        hubspotDealId: v.hubspotDealId,
        nombre: v.nombre,
        fechaCierre: v.fechaCierre,
        clientId: v.clientId,
        clienteNombre: cruda.clienteNombre,
        monto: v.monto ?? 0,
        descubierto: v.descubierto,
        clase: v.clase as VentaSinCobro["clase"],
        responsable: responsableDeLaVenta(cruda),
        reasignada: !!cruda.responsableCobroEmail?.trim(),
        ...(a ? { amarre: amarreEnPalabras(a, descripcionDe) } : {}),
      };
    })
    .sort((a, b) => b.descubierto - a.descubierto || a.fechaCierre.localeCompare(b.fechaCierre));
}

/** Las de una persona. */
export const deResponsable = (ventas: readonly VentaSinCobro[], email: string): VentaSinCobro[] =>
  ventas.filter((v) => v.responsable === email.trim().toLowerCase());
