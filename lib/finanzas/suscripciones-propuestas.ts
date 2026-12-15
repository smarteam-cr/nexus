/**
 * lib/finanzas/suscripciones-propuestas.ts — «Lo mensual que sigue solo» de Finanzas › Pendientes (plan «Finanzas para
 * 2027», tanda 3.2, 2026-12-14). PURO: sin Prisma, sin red, sin reloj.
 *
 * Nexus propone convertir en suscripción cada servicio mensual que se sigue facturando; una persona confirma con un clic
 * («Que siga sola desde…»). Una suscripción genera su cuota cada mes hasta que alguien termine el servicio: la extiende el
 * corte quincenal (lib/cobranza/digest.ts) y no la corta la duración del servicio.
 *
 * ── QUIÉN ENTRA ─────────────────────────────────────────────────────────────────
 * Un servicio ACTIVO, que se cobra todos los meses, de un tipo recurrente (hosting, smartflow o implementación
 * recurrente: el confirmado, o el que propone Nexus), sin plan de suscripción, y que se sigue facturando: tiene una cuota
 * desde el mes pasado en adelante, o, si es el único servicio mensual de la cuenta en esa moneda, una factura desde el mes
 * pasado por uno o varios meses de su monto (Electrocaribe tiene cuotas hasta julio y facturas hasta noviembre).
 *
 * ── DESDE QUÉ MES ───────────────────────────────────────────────────────────────
 * El que sigue a la última cuota cargada. Si las cuotas se quedaron atrás y la cuenta factura solo este servicio, Nexus
 * cuenta los meses facturados desde el inicio (una factura de 90 son dos meses de 45; una nota de crédito resta). A mes
 * vencido, la cuota de un mes cae al siguiente. La persona puede cambiar el mes antes de confirmar.
 *
 * ── EN EL MISMO SERVICIO O EN UNO QUE LO CONTINÚA ───────────────────────────────
 * Si el monto del servicio es el mensual, la suscripción queda en el mismo servicio (su plan pasa a ser de suscripción).
 * Si no (Fomento Urbano: 12 cuotas de 300 = 3.600), se crea un servicio que lo continúa desde ese mes, por el mensual: el
 * monto del original no se toca, porque lo leen los amarres, las comisiones y las metas.
 *
 * ── LO QUE DIJO ALEX EL 14 DIC ──────────────────────────────────────────────────
 * `LO_QUE_DIJO_ALEX`: RC Inmobiliaria no entra (terminó el 31 dic); Electrocaribe se factura a mes vencido desde octubre;
 * Iberorutas se factura atrasado; FACO · Honda tiene cuotas hasta marzo de 2027 y no se sabe si sigue: espera la
 * respuesta antes de poder confirmarse. Una cuenta que revende licencias (kölbi) espera a Alex sin botón: su trimestre se
 * arma con «Crear el plan» en «Ventas sin servicio que las cobre» (tanda 2) y después de marzo no se sabe si sigue.
 */
import { TIPOS_RECURRENTES, type TipoFinanzas } from "./tipo-de-servicio";

const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
export const mesLargo = (p: string) => `${MESES[Number(p.slice(5, 7)) - 1]} de ${p.slice(0, 4)}`;

/** 'AAAA-MM' + n meses. */
export function sumarMeses(periodo: string, n: number): string {
  const total = Number(periodo.slice(0, 4)) * 12 + (Number(periodo.slice(5, 7)) - 1) + n;
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, "0")}`;
}

export const esPeriodo = (p: unknown): p is string => typeof p === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(p);

export interface LoQueDijoAlex {
  cliente: RegExp;
  /** No entra a la lista: el porqué se muestra aparte. */
  fuera?: string;
  /** La cuota de un mes cae al mes siguiente. */
  mesVencido?: boolean;
  /** Lo que se muestra en la fila. */
  nota?: string;
  /** La propuesta espera esta respuesta de dirección antes de poder confirmarse. */
  pregunta?: string;
  /** Revende licencias aunque su contrato no esté cargado en el punto de equilibrio: espera sin botón. */
  revendeLicencias?: true;
}

/** Lo que respondió Alex el 14 dic (docs/plan-finanzas-2027.md › Tanda 3). */
export const LO_QUE_DIJO_ALEX: readonly LoQueDijoAlex[] = [
  { cliente: /\brc inmobiliaria\b/i, fuera: "Su contrato terminó el 31 de diciembre de 2026: nada de RC en 2027 (Alex, 14 dic)." },
  { cliente: /electrocaribe/i, mesVencido: true, nota: "Se factura a mes vencido desde octubre: la cuota de cada mes cae al mes siguiente (Alex, 14 dic)." },
  { cliente: /iberorutas/i, nota: "Se factura atrasado: agosto a noviembre salieron juntos el 1 dic (Alex, 14 dic)." },
  { cliente: /honda/i, pregunta: "¿sigue después de marzo?", nota: "Tiene cuotas hasta marzo de 2027; Alex no ha dicho si sigue después." },
  { cliente: /k[öo]lbi/i, revendeLicencias: true },
];

export const NOTA_DE_LICENCIAS =
  "Revende licencias: el primer trimestre de 2027 se arma con «Crear el plan» en «Ventas sin servicio que las cobre». Después de marzo no se sabe si sigue.";

export interface CobroParaSuscripcion {
  numCuota: number | null;
  /** 'AAAA-MM'. */
  periodo: string;
  monto: number;
}

export interface FacturaParaSuscripcion {
  /** AAAA-MM-DD. */
  fecha: string;
  monto: number;
  moneda: string;
  /** Una nota de crédito resta los meses que devuelve. */
  notaDeCredito: boolean;
}

export interface ServicioParaSuscripcion {
  id: string;
  cuentaId: string;
  clienteNombre: string;
  descripcion: string | null;
  estado: string;
  modalidad: string;
  montoTotal: number;
  moneda: string;
  /** AAAA-MM-DD. */
  fechaInicioFacturacion: string | null;
  duracionMeses: number | null;
  /** El confirmado o, si nadie lo confirmó, el que propone Nexus. */
  tipo: TipoFinanzas;
  planActivo: string | null;
  cobros: readonly CobroParaSuscripcion[];
}

export type DecisionDeSuscripcionTipo = "SIGUE_SOLA" | "NO_ES_MENSUAL" | "SIGUE_DESPUES" | "NO_SIGUE";

export interface DecisionSobreLaSuscripcion {
  servicioId: string;
  decision: DecisionDeSuscripcionTipo;
  desdePeriodo: string | null;
  nuevoServicioId: string | null;
  nota: string | null;
  por: string;
  /** ISO. */
  en: string;
}

export type EstadoDeLaPropuesta = "PROPUESTA" | "ESPERA_A_ALEX" | "ESPERA_SIN_BOTON";

export interface SuscripcionPropuesta {
  servicioId: string;
  clienteNombre: string;
  servicio: string;
  tipo: TipoFinanzas;
  montoMensual: number;
  moneda: string;
  /** El primer mes de la suscripción que propone Nexus ('AAAA-MM'). */
  desde: string;
  porqueDesde: string;
  /** Los meses entre la última cuota y `desde` que ya pasaron sin factura: confirmar los crea como cuotas atrasadas. */
  mesesAtrasados: string[];
  /** true = la suscripción queda en el mismo servicio; false = se crea uno que lo continúa desde `desde`. */
  enElMismoServicio: boolean;
  estado: EstadoDeLaPropuesta;
  pregunta: string | null;
  notas: string[];
  /** Lo que contestó dirección, si la propuesta esperaba a Alex. */
  respuesta: { texto: string; por: string } | null;
}

export interface SuscripcionDecidida {
  servicioId: string;
  clienteNombre: string;
  servicio: string;
  texto: string;
  por: string;
  en: string;
}

export interface ListaDeSuscripciones {
  propuestas: SuscripcionPropuesta[];
  decididas: SuscripcionDecidida[];
  fuera: Array<{ clienteNombre: string; servicio: string; porque: string }>;
  /** false = falta el SQL de la tanda 3: la lista se ve, pero los clics responden 503. */
  conSql: boolean;
}

const nombreDe = (s: { descripcion: string | null }) => s.descripcion?.trim() || "Servicio sin descripción";

/** El monto que más se repite entre las últimas tres cuotas (empate: el más nuevo). Sin cuotas, el del servicio. */
export function montoMensualDe(s: Pick<ServicioParaSuscripcion, "cobros" | "montoTotal" | "duracionMeses">): number {
  const ultimas = [...s.cobros].sort((a, b) => b.periodo.localeCompare(a.periodo)).slice(0, 3);
  if (!ultimas.length) return Math.round((s.montoTotal / (s.duracionMeses && s.duracionMeses > 0 ? s.duracionMeses : 1)) * 100) / 100;
  const veces = new Map<number, number>();
  for (const c of ultimas) veces.set(c.monto, (veces.get(c.monto) ?? 0) + 1);
  let mejor = ultimas[0]!.monto;
  for (const c of ultimas) if ((veces.get(c.monto) ?? 0) > (veces.get(mejor) ?? 0)) mejor = c.monto;
  return mejor;
}

/** Cuántos meses de `mensual` es una factura (1 a 12), o null si no es un múltiplo (con 1 % de holgura). */
export function mesesDeLaFactura(monto: number, mensual: number): number | null {
  if (!(mensual > 0) || !(monto > 0)) return null;
  const k = Math.round(monto / mensual);
  if (k < 1 || k > 12) return null;
  return Math.abs(monto - k * mensual) <= mensual * 0.01 ? k : null;
}

/**
 * Los meses facturados de un servicio con las facturas de su cuenta (solo si es el único mensual en esa moneda), desde el
 * mes en que empezó (la factura de ese mes cuenta aunque sea de antes del día de inicio).
 */
export function mesesFacturados(facturas: readonly FacturaParaSuscripcion[], mensual: number, moneda: string, desdeISO: string): { meses: number; ultima: string | null } {
  let meses = 0;
  let ultima: string | null = null;
  for (const f of facturas) {
    if (f.moneda !== moneda || f.fecha.slice(0, 7) < desdeISO.slice(0, 7)) continue;
    const k = mesesDeLaFactura(f.monto, mensual);
    if (k === null) continue;
    meses += f.notaDeCredito ? -k : k;
    if (!f.notaDeCredito && (ultima === null || f.fecha > ultima)) ultima = f.fecha;
  }
  return { meses: Math.max(0, meses), ultima };
}

const DIA = (iso: string) => `${Number(iso.slice(8, 10))} ${MESES[Number(iso.slice(5, 7)) - 1]!.slice(0, 3)}`;

export function armarSuscripciones(p: {
  servicios: readonly ServicioParaSuscripcion[];
  /** Las facturas de cada cuenta (Odoo y Mercury), por `cuentaId`. */
  facturas: ReadonlyMap<string, readonly FacturaParaSuscripcion[]>;
  decisiones: readonly DecisionSobreLaSuscripcion[];
  /** ¿La cuenta revende licencias? (los contratos del punto de equilibrio). */
  revendeLicencias: (cuentaId: string) => boolean;
  hoyISO: string;
  conSql: boolean;
}): ListaDeSuscripciones {
  const mesHoy = p.hoyISO.slice(0, 7);
  const mesPasado = sumarMeses(mesHoy, -1);
  const ultimaDecision = new Map<string, DecisionSobreLaSuscripcion>();
  for (const d of [...p.decisiones].sort((a, b) => a.en.localeCompare(b.en))) ultimaDecision.set(d.servicioId, d);
  // Los mensuales de cada cuenta y moneda: con uno solo, sus facturas son suyas.
  const mensualesPorCuenta = new Map<string, number>();
  for (const s of p.servicios) {
    if (s.estado !== "ACTIVO" || s.modalidad !== "RECURRENTE") continue;
    const k = `${s.cuentaId}|${s.moneda}`;
    mensualesPorCuenta.set(k, (mensualesPorCuenta.get(k) ?? 0) + 1);
  }

  const lista: ListaDeSuscripciones = { propuestas: [], decididas: [], fuera: [], conSql: p.conSql };
  for (const s of p.servicios) {
    if (s.estado !== "ACTIVO" || s.modalidad !== "RECURRENTE" || !TIPOS_RECURRENTES.has(s.tipo)) continue;
    const alex = LO_QUE_DIJO_ALEX.filter((a) => a.cliente.test(s.clienteNombre));
    const d = ultimaDecision.get(s.id);
    if (d && (d.decision === "SIGUE_SOLA" || d.decision === "NO_ES_MENSUAL" || d.decision === "NO_SIGUE")) {
      lista.decididas.push({
        servicioId: s.id,
        clienteNombre: s.clienteNombre,
        servicio: nombreDe(s),
        texto:
          d.decision === "SIGUE_SOLA"
            ? `Sigue sola desde ${mesLargo(d.desdePeriodo ?? mesHoy)}${d.nuevoServicioId ? ", en un servicio que lo continúa" : ""}`
            : d.decision === "NO_SIGUE"
              ? "Dirección dijo que no sigue"
              : `No es mensual${d.nota ? ` («${d.nota}»)` : ""}`,
        por: d.por,
        en: d.en,
      });
      continue;
    }
    // Ya es una suscripción (y nadie la confirmó aquí): no hay nada que proponer. La confirmada aquí sale arriba, decidida.
    if (s.planActivo === "SUSCRIPCION") continue;
    const fuera = alex.find((a) => a.fuera);
    if (fuera) {
      lista.fuera.push({ clienteNombre: s.clienteNombre, servicio: nombreDe(s), porque: fuera.fuera! });
      continue;
    }
    const revende = p.revendeLicencias(s.cuentaId) || alex.some((a) => a.revendeLicencias);
    const mensual = montoMensualDe(s);
    const unico = (mensualesPorCuenta.get(`${s.cuentaId}|${s.moneda}`) ?? 0) === 1;
    const facturas = unico ? (p.facturas.get(s.cuentaId) ?? []) : [];
    const recientes = facturas.some((f) => !f.notaDeCredito && f.moneda === s.moneda && f.fecha.slice(0, 7) >= mesPasado && mesesDeLaFactura(f.monto, mensual) !== null);
    const ultimaCuota = s.cobros.reduce<string | null>((m, c) => (m === null || c.periodo > m ? c.periodo : m), null);
    const sigue = (ultimaCuota !== null && ultimaCuota >= mesPasado) || recientes;
    // La cuenta que revende licencias entra aunque sus cuotas estén atrás: espera a Alex (kölbi factura con otro ritmo).
    const deEsteAno = ultimaCuota !== null && ultimaCuota >= sumarMeses(mesHoy, -6);
    if (!sigue && !(revende && deEsteAno)) continue;
    if (!(mensual > 0)) continue;

    const vencido = alex.some((a) => a.mesVencido);
    let desde: string;
    let porqueDesde: string;
    const inicio = s.fechaInicioFacturacion?.slice(0, 7) ?? null;
    if (ultimaCuota !== null && ultimaCuota >= mesPasado) {
      desde = sumarMeses(ultimaCuota, 1);
      porqueDesde = `la última cuota cargada es la de ${mesLargo(ultimaCuota)}`;
    } else if (unico && inicio && s.fechaInicioFacturacion) {
      const f = mesesFacturados(facturas, mensual, s.moneda, s.fechaInicioFacturacion);
      const porFacturas = sumarMeses(inicio, f.meses + (vencido ? 1 : 0));
      const porCuotas = ultimaCuota ? sumarMeses(ultimaCuota, 1) : inicio;
      desde = porFacturas > porCuotas ? porFacturas : porCuotas;
      porqueDesde =
        f.meses > 0
          ? `las cuotas llegan a ${ultimaCuota ? mesLargo(ultimaCuota) : "ningún mes"}, pero Nexus contó ${f.meses} ${f.meses === 1 ? "mes facturado" : "meses facturados"} desde ${mesLargo(inicio)} (la última factura, del ${DIA(f.ultima!)})${vencido ? ", a mes vencido" : ""}`
          : `la última cuota cargada es la de ${ultimaCuota ? mesLargo(ultimaCuota) : "ningún mes"}`;
    } else {
      desde = ultimaCuota ? sumarMeses(ultimaCuota, 1) : (inicio ?? mesHoy);
      porqueDesde = ultimaCuota ? `la última cuota cargada es la de ${mesLargo(ultimaCuota)}` : "el servicio no tiene cuotas";
    }
    const mesesAtrasados: string[] = [];
    for (let m = desde; m < mesHoy; m = sumarMeses(m, 1)) mesesAtrasados.push(m);

    const pregunta = alex.find((a) => a.pregunta)?.pregunta ?? null;
    const respondida = d?.decision === "SIGUE_DESPUES" ? d : null;
    const estado: EstadoDeLaPropuesta = revende ? "ESPERA_SIN_BOTON" : pregunta && !respondida ? "ESPERA_A_ALEX" : "PROPUESTA";
    const notas = alex.map((a) => a.nota).filter((n): n is string => !!n);
    if (revende) notas.push(NOTA_DE_LICENCIAS);
    lista.propuestas.push({
      servicioId: s.id,
      clienteNombre: s.clienteNombre,
      servicio: nombreDe(s),
      tipo: s.tipo,
      montoMensual: mensual,
      moneda: s.moneda,
      desde,
      porqueDesde,
      mesesAtrasados,
      enElMismoServicio: Math.abs(s.montoTotal - mensual) <= 0.01,
      estado,
      pregunta: revende ? "¿sigue después de marzo?" : pregunta,
      notas,
      respuesta: respondida ? { texto: `Sí, sigue${respondida.nota ? ` («${respondida.nota}»)` : ""}`, por: respondida.por } : null,
    });
  }
  const orden: Record<EstadoDeLaPropuesta, number> = { PROPUESTA: 0, ESPERA_A_ALEX: 1, ESPERA_SIN_BOTON: 2 };
  lista.propuestas.sort((a, b) => orden[a.estado] - orden[b.estado] || a.clienteNombre.localeCompare(b.clienteNombre, "es"));
  lista.decididas.sort((a, b) => b.en.localeCompare(a.en));
  return lista;
}

/** Lo que se valida al confirmar, con la propuesta recién armada: el mes elegido y si se puede confirmar. */
export function problemaAlConfirmar(prop: SuscripcionPropuesta | undefined, desde: string, ultimaCuota: string | null, hoyISO: string): string | null {
  if (!prop) return "Nexus ya no propone que este servicio siga solo: recarga la página.";
  if (prop.estado === "ESPERA_SIN_BOTON") return "Esta cuenta revende licencias: su plan se arma con «Crear el plan» en «Ventas sin servicio que las cobre».";
  if (prop.estado === "ESPERA_A_ALEX") return `Espera a Alex: ${prop.pregunta ?? "falta su respuesta"}`;
  if (!esPeriodo(desde)) return "El mes tiene que ser AAAA-MM.";
  if (desde > sumarMeses(hoyISO.slice(0, 7), 12)) return "El primer mes no puede estar a más de un año.";
  if (desde < sumarMeses(hoyISO.slice(0, 7), -12)) return "El primer mes no puede ser de hace más de un año.";
  // Empezar en un mes que ya tiene cuota la cobraría dos veces (en el mismo servicio, si esa cuota no tiene número; en
  // uno que lo continúa, siempre).
  if (ultimaCuota && desde <= ultimaCuota) {
    return `El servicio tiene cuotas hasta ${mesLargo(ultimaCuota)}: la suscripción empieza después.`;
  }
  // Antes del mes propuesto, Nexus contó cuotas o facturas: empezar ahí cobraría dos veces esos meses.
  if (desde < prop.desde) return `Nexus propone ${mesLargo(prop.desde)} porque ${prop.porqueDesde}: empezar antes cobraría dos veces esos meses. Si falta alguno, cárgalo en Cobranza.`;
  return null;
}
