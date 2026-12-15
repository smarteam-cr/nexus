/**
 * lib/ventas/ventas-sin-servicio.ts — la lista «Ventas sin servicio que las cobre» de Finanzas › Pendientes (plan
 * «Finanzas para 2027», tanda 2.2, 2026-12-14). PURO: arma lo que se muestra con la medida de Cobranza › Seguimiento
 * (`ventasSinCobro` con los amarres), así las dos listas no pueden dar distinto.
 *
 * Cada venta trae lo que hay que hacer con ella:
 *  · DUDOSA: lo que propone Nexus, con su porqué, y los servicios del cliente para elegir otro.
 *  · SIN_SERVICIO: los servicios del cliente para elegir (si no tiene, se carga en Cobranza o se descarta en Seguimiento).
 *  · ESPERA_A_ALEX: la pregunta para dirección y, si nombra un trimestre, la cuota que Nexus estima para proponérsela.
 *  · Con la respuesta «Sí, es solo el servicio» y su cuota: el plan de ese trimestre, que se crea con un clic.
 * Aparte, plegadas, las que Nexus amarró solo, con «No es este servicio».
 *
 * La licencia de cada venta (2026-12-14, lib/ventas/licencia-de-la-venta.ts): las pendientes van en tres grupos —
 * servicio, licencia que revendemos, y las que Nexus no sabe si son licencia o servicio («Por decidir»)—, y las que son
 * licencia que el cliente le paga a HubSpot salen de las pendientes a un grupo plegado, con su porqué: no son ventas sin
 * plan de cobro (Smarteam cobra la comisión). Una mixta dice cuánto es servicio y cuánto licencia; solo cuenta lo que se
 * cobra. Cada una se corrige con un clic.
 */
import { fmtMontoLibro } from "@/lib/cobranza/montos";
import type { VentaSinCobro } from "./ventas-sin-cobro";
import { partesDeLaVenta, type DecisionDeLicencia, type GrupoDeLaVenta, type LicenciaDeLaVenta } from "./licencia-de-la-venta";
import {
  TEXTO_DE_LA_RESPUESTA,
  type AmarreDeUnaVenta,
  type EstadoDelAmarre,
  type PlanPropuesto,
  type PreguntaSobreLaVenta,
  type RespuestaALaPregunta,
} from "./amarre-de-ventas";

export interface ServicioDeLaLista {
  id: string;
  descripcion: string | null;
  clientId: string;
  moneda: string;
  montoTotal: number;
  /** AAAA-MM-DD. */
  arranque: string;
}

export interface OpcionDeServicio {
  value: string;
  label: string;
  hint: string;
}

export interface VentaSinServicio {
  id: string;
  nombre: string;
  fechaCierre: string;
  clienteNombre: string | null;
  /** En dólares. */
  monto: number;
  descubierto: number;
  estado: EstadoDelAmarre;
  propuesta: { servicioId: string; texto: string; porque: string } | null;
  /** Los servicios del cliente, para amarrar a otro. */
  opciones: OpcionDeServicio[];
  pregunta: { tipo: PreguntaSobreLaVenta; texto: string } | null;
  /** Lo que ya contestó dirección, en palabras, y lo que eligió (para volver a abrir la respuesta y corregirla). */
  respuesta: { texto: string; por: string; respuesta: RespuestaALaPregunta; cuotaMensual: number | null; moneda: string | null; nota: string | null } | null;
  /** La cuota que Nexus estima para la pregunta de un trimestre (dirección la corrige). */
  cuotaSugerida: { monto: number; moneda: string } | null;
  /** El plan del trimestre, listo para crearse. */
  plan: PlanPropuesto | null;
  /** El contrato del cliente ya terminó (lo dijo Alex): la venta se marca «no genera cobro» con un clic (tanda 3.4). */
  contratoTerminado: ContratoTerminado | null;
  /** Qué es la venta: servicio, licencia que revendemos o por decidir (sin dato, servicio). */
  licencia: LicenciaEnLaLista;
}

export interface LicenciaEnLaLista {
  grupo: GrupoDeLaVenta;
  porque: string;
  fuente: LicenciaDeLaVenta["fuente"];
  propuesta: DecisionDeLicencia | null;
  /** Quién la corrigió (el correo) y qué dijo, si alguien lo hizo. */
  decididoPor: string | null;
  decision: DecisionDeLicencia | null;
  /** La venta repartida en dólares, solo si es mixta (parte servicio y parte licencia). */
  partes: { servicio: number; reventa: number; directa: number } | null;
  /** «La paga el cliente a HubSpot» solo la ofrece y la acepta dirección: el cliente revende, o la venta no tiene cliente. */
  laDecideDireccion: boolean;
}

/** Una venta que es licencia que el cliente le paga a HubSpot: no va a las pendientes. */
export interface LicenciaDelCliente {
  id: string;
  nombre: string;
  clienteNombre: string | null;
  fechaCierre: string;
  /** En dólares. null = HubSpot no trae monto. */
  monto: number | null;
  porque: string;
  fuente: LicenciaDeLaVenta["fuente"];
  decididoPor: string | null;
  /** Como en la lista: «La paga el cliente a HubSpot» ahí la decide dirección. */
  laDecideDireccion: boolean;
}

export interface ContratoTerminado {
  /** 'AAAA-MM', el último mes del contrato. */
  mes: string;
  /** El texto del botón: «No genera cobro: el contrato terminó en junio». */
  boton: string;
  /** El motivo que queda escrito en la venta. */
  motivo: string;
}

/**
 * Los contratos que ya terminaron según dirección (plan «Finanzas para 2027», tanda 3.4, 2026-12-14). Su venta sale de
 * la lista con «No genera cobro» cuando una persona lo confirma, y sus servicios quedan terminados en ese mes.
 */
export const CONTRATOS_TERMINADOS: ReadonlyArray<{ cliente: RegExp } & ContratoTerminado> = [
  {
    cliente: /\bacccsa\b/i,
    mes: "2026-06",
    boton: "No genera cobro: el contrato terminó en junio",
    motivo: "El contrato terminó en junio de 2026 (Alex, 14 dic).",
  },
];

/** Solo para una venta cerrada hasta el último mes del contrato: una renovación ganada después no es de ese contrato. */
export const contratoTerminadoDe = (clienteNombre: string | null, fechaCierre?: string | null): ContratoTerminado | null => {
  const c = clienteNombre ? CONTRATOS_TERMINADOS.find((x) => x.cliente.test(clienteNombre)) : undefined;
  if (!c || (fechaCierre && fechaCierre.slice(0, 7) > c.mes)) return null;
  return { mes: c.mes, boton: c.boton, motivo: c.motivo };
};

export interface AmarradaPorNexus {
  id: string;
  nombre: string;
  clienteNombre: string | null;
  monto: number | null;
  servicioId: string;
  servicio: string;
  porque: string;
}

export interface ListaDeVentasSinServicio {
  pendientes: VentaSinServicio[];
  amarradasPorNexus: AmarradaPorNexus[];
  /** Las ventas del año que son licencia que el cliente le paga a HubSpot, enteras (no son pendientes). */
  pagaElCliente: LicenciaDelCliente[];
  /** false = falta el SQL de la tanda 2: los clics responden 503. */
  conSql: boolean;
  /** false = falta el SQL de las correcciones de la licencia: esos clics responden 503. */
  conSqlDeLicencias: boolean;
}

const SIN_DATO: LicenciaDeLaVenta = { grupo: "SERVICIO", directa: 0, reventa: 0, fuente: "NOMBRE", porque: "", propuesta: null, decision: null, laDecideDireccion: false };

/** Lo que muestra la lista de la licencia de una venta. */
export function licenciaEnLaLista(l: LicenciaDeLaVenta | undefined, montoUsd: number | null): LicenciaEnLaLista {
  const x = l ?? SIN_DATO;
  const mixta = (x.directa > 0 && x.directa < 1) || (x.reventa > 0 && x.reventa < 1);
  return {
    grupo: x.grupo,
    porque: x.porque,
    fuente: x.fuente,
    propuesta: x.propuesta,
    decididoPor: x.decision?.por ?? null,
    decision: x.decision?.decision ?? null,
    partes: mixta && montoUsd !== null ? partesDeLaVenta(montoUsd, x) : null,
    laDecideDireccion: x.laDecideDireccion,
  };
}

const nombreDe = (s: ServicioDeLaLista | undefined) => s?.descripcion?.trim() || "Servicio sin descripción";
const opcion = (s: ServicioDeLaLista): OpcionDeServicio => ({
  value: s.id,
  label: nombreDe(s),
  hint: `${fmtMontoLibro(s.montoTotal, s.moneda)} · desde ${s.arranque}`,
});

export function armarVentasSinServicio(p: {
  lista: readonly VentaSinCobro[];
  amarres: ReadonlyMap<string, AmarreDeUnaVenta>;
  servicios: ReadonlyMap<string, ServicioDeLaLista>;
  ventas: ReadonlyArray<{ id: string; nombre: string; clienteNombre: string | null; montoUsd: number | null; fechaCierre?: string; noGeneraCobro?: boolean }>;
  /** La cuota estimada de una venta con pregunta de trimestre (lo calcula el servidor con el contrato y la tasa). */
  cuotaSugeridaDe?: (ventaId: string) => { monto: number; moneda: string } | null;
  conSql: boolean;
  /** Qué parte de cada venta es licencia (`cargarLicenciasDeLasVentas`). Sin él, todas son servicio, como antes. */
  licencias?: ReadonlyMap<string, LicenciaDeLaVenta>;
  conSqlDeLicencias?: boolean;
}): ListaDeVentasSinServicio {
  const delCliente = new Map<string, ServicioDeLaLista[]>();
  for (const s of p.servicios.values()) delCliente.set(s.clientId, [...(delCliente.get(s.clientId) ?? []), s]);
  const pendientes = p.lista.map((v): VentaSinServicio => {
    const a = p.amarres.get(v.id);
    const propio = (v.clientId ? delCliente.get(v.clientId) ?? [] : []).sort((x, y) => y.arranque.localeCompare(x.arranque));
    const propuesto = a?.propuesta ? p.servicios.get(a.propuesta.servicioId) : undefined;
    const opciones = [...propio, ...(propuesto && !propio.includes(propuesto) ? [propuesto] : [])].map(opcion);
    const r = a?.respuesta ?? null;
    return {
      id: v.id,
      nombre: v.nombre,
      fechaCierre: v.fechaCierre,
      clienteNombre: v.clienteNombre,
      monto: v.monto,
      descubierto: v.descubierto,
      estado: a?.estado ?? (v.clase === "SIN_CLIENTE" ? "SIN_CLIENTE" : "SIN_SERVICIO"),
      propuesta: a?.propuesta ? { servicioId: a.propuesta.servicioId, texto: nombreDe(propuesto), porque: a.propuesta.porque } : null,
      opciones,
      pregunta: a?.pregunta ?? null,
      respuesta: r
        ? {
            texto: `${TEXTO_DE_LA_RESPUESTA[r.respuesta]}${r.cuotaMensual && r.moneda ? `: el contrato factura ${fmtMontoLibro(r.cuotaMensual, r.moneda)} al mes` : ""}${r.nota ? ` («${r.nota}»)` : ""}`,
            por: r.por,
            respuesta: r.respuesta,
            cuotaMensual: r.cuotaMensual,
            moneda: r.moneda,
            nota: r.nota,
          }
        : null,
      cuotaSugerida: a?.estado === "ESPERA_A_ALEX" && a.pregunta?.tipo === "SOLO_EL_SERVICIO" ? (p.cuotaSugeridaDe?.(v.id) ?? null) : null,
      plan: a?.plan ?? null,
      contratoTerminado: contratoTerminadoDe(v.clienteNombre, v.fechaCierre),
      licencia: licenciaEnLaLista(p.licencias?.get(v.id), v.monto),
    };
  });
  const pagaElCliente: LicenciaDelCliente[] = [];
  for (const v of p.ventas) {
    const l = p.licencias?.get(v.id);
    if (!l || l.grupo !== "DIRECTA" || v.noGeneraCobro) continue;
    pagaElCliente.push({
      id: v.id,
      nombre: v.nombre,
      clienteNombre: v.clienteNombre,
      fechaCierre: v.fechaCierre ?? "",
      monto: v.montoUsd,
      porque: l.porque,
      fuente: l.fuente,
      decididoPor: l.decision?.por ?? null,
      laDecideDireccion: l.laDecideDireccion,
    });
  }
  pagaElCliente.sort((x, y) => (y.monto ?? 0) - (x.monto ?? 0));
  const porVenta = new Map(p.ventas.map((v) => [v.id, v]));
  const amarradasPorNexus: AmarradaPorNexus[] = [];
  for (const a of p.amarres.values()) {
    if (a.estado !== "AMARRADA_POR_NEXUS") continue;
    const v = porVenta.get(a.ventaId);
    const s = p.servicios.get(a.servicioIds[0]!);
    if (!v || !s) continue;
    amarradasPorNexus.push({ id: v.id, nombre: v.nombre, clienteNombre: v.clienteNombre, monto: v.montoUsd, servicioId: s.id, servicio: nombreDe(s), porque: a.porque ?? "" });
  }
  amarradasPorNexus.sort((x, y) => (y.monto ?? 0) - (x.monto ?? 0));
  return { pendientes, amarradasPorNexus, pagaElCliente, conSql: p.conSql, conSqlDeLicencias: p.conSqlDeLicencias ?? true };
}
