/**
 * lib/ventas/amarre-de-ventas.ts — cada venta ganada, con el servicio (o los servicios) que la cobran (plan «Finanzas para
 * 2027», tanda 2.2, 2026-12-14). PURO: sin Prisma, sin red, sin reloj.
 *
 * ── POR QUÉ ─────────────────────────────────────────────────────────────────────
 * Hasta este día la lista de ventas sin plan medía por CLIENTE: lo vendido en el año contra lo facturado del cliente en el
 * año. Un cliente que factura mucho tapaba cualquier venta nueva: la «Extensión de contrato · kölbi Q1» (US$48.000, 7 dic)
 * y la «Renovación de marketing» de kölbi (US$19.500, 30 oct) no aparecían porque kölbi facturó más de US$250.000 en 2026
 * por su contrato viejo. Ahora cada venta se respalda con lo que cobran SUS servicios: una venta sin servicio amarrado
 * aparece, aunque su cliente haya facturado mucho.
 *
 * ── QUIÉN AMARRA ────────────────────────────────────────────────────────────────
 *  · Una persona, con un clic (`AmarreDeVenta`, vale la más nueva de cada par venta–servicio): AMARRA o NO_ES.
 *  · Nexus, solo cuando coinciden las tres cosas: el cliente, el monto (±2 %, contra el total del servicio o lo que suman
 *    sus cuotas) y la fecha (el servicio arranca entre 60 días antes y 180 después del cierre), con un único servicio
 *    que nadie más reclama. Eso no se guarda: se calcula en cada lectura. Una empresa con unidades cuenta entera (la
 *    decisión del 2026-12-13, lib/ventas/grupo-de-empresa.ts): si en la ficha de la venta no calza ninguno, vale el
 *    único de otra ficha del grupo que calce.
 *  · Lo demás es DUDOSA (hay un servicio parecido: Nexus lo propone y una persona confirma) o SIN_SERVICIO.
 *  · ⚠ Un cliente que revende licencias (tiene un contrato vivo en LicenciaRevendida) no se amarra solo ni se ofrece
 *    confirmar: la venta espera a que dirección diga qué es (ESPERA_A_ALEX, `RespuestaSobreLaVenta`). Una venta de kölbi
 *    puede ser solo el servicio, servicio y licencia, o licencia: el monto no lo dice.
 *
 * Es la base de la tanda 4: las salidas de una venta sin servicio (se cobra en 2026, en 2027 con sus meses, otra cuenta,
 * licencia, no genera cobro, en disputa) se cuelgan del estado de acá.
 */
import { fmtMontoLibro } from "@/lib/cobranza/montos";

export type EstadoDelAmarre =
  /** Una persona la amarró a uno o más servicios. */
  | "AMARRADA"
  /** Cliente, monto y fecha coinciden con un único servicio. */
  | "AMARRADA_POR_NEXUS"
  /** Hay un servicio parecido: Nexus lo propone y una persona confirma. */
  | "DUDOSA"
  /** El cliente revende licencias: dirección dice qué es la venta antes de amarrarla. */
  | "ESPERA_A_ALEX"
  /** Ningún servicio del cliente se parece. */
  | "SIN_SERVICIO"
  | "SIN_CLIENTE"
  | "NO_GENERA_COBRO";

export type PreguntaSobreLaVenta = "SOLO_EL_SERVICIO" | "SERVICIO_O_LICENCIA";
export type RespuestaALaPregunta = "SOLO_EL_SERVICIO" | "SERVICIO_Y_LICENCIA" | "SERVICIO" | "LICENCIA" | "OTRA_COSA";

/** Las respuestas que se pueden dar a cada pregunta (el CHECK de la base acepta todas). */
export const RESPUESTAS_DE: Readonly<Record<PreguntaSobreLaVenta, readonly RespuestaALaPregunta[]>> = {
  SOLO_EL_SERVICIO: ["SOLO_EL_SERVICIO", "SERVICIO_Y_LICENCIA", "OTRA_COSA"],
  SERVICIO_O_LICENCIA: ["SERVICIO", "LICENCIA", "SERVICIO_Y_LICENCIA", "OTRA_COSA"],
};

export const TEXTO_DE_LA_RESPUESTA: Readonly<Record<RespuestaALaPregunta, string>> = {
  SOLO_EL_SERVICIO: "Sí, es solo el servicio",
  SERVICIO_Y_LICENCIA: "Es servicio y licencia juntos",
  SERVICIO: "Es servicio",
  LICENCIA: "Es licencia",
  OTRA_COSA: "Es otra cosa",
};

export interface VentaParaAmarrar {
  id: string;
  nombre: string;
  /** AAAA-MM-DD. */
  fechaCierre: string;
  clientId: string | null;
  /** En su moneda. null = HubSpot no trae monto. */
  monto: number | null;
  moneda: string | null;
  /** En la moneda de presentación (la conversión de HubSpot o la del mes). null = no se pudo. */
  montoPresentacion: number | null;
  noGeneraCobro: boolean;
}

export interface ServicioParaAmarrar {
  id: string;
  clientId: string;
  cuentaId: string;
  descripcion: string | null;
  moneda: string;
  montoTotal: number;
  /** Lo que suman sus cuotas, en su moneda. */
  sumaDeCuotas: number;
  /** `montoTotal` y `sumaDeCuotas` en la moneda de presentación. null = sin tasa. */
  totalPresentacion: number | null;
  cuotasPresentacion: number | null;
  /** AAAA-MM-DD: el inicio de facturación, o el mes de su primera cuota, o el día en que se creó. */
  arranque: string;
  /** La parte de servicio de lo que factura (1 sin contrato de licencias). */
  parteDeServicio: number;
  /** Cuántas cuotas tiene y si tiene un plan activo: el plan que creó Nexus ya está entero y no se vuelve a ofrecer. */
  cuotas?: number;
  conPlan?: boolean;
}

export interface ClicDeAmarre {
  ventaId: string;
  servicioId: string;
  decision: "AMARRA" | "NO_ES";
  por: string;
  /** ISO. */
  en: string;
  /** El amarre que dejó «Crear el plan» con el servicio que creó (`NOTA_DEL_PLAN`): si el plan quedó a medias, se termina. */
  deNexus?: boolean;
}

/** La nota del amarre que deja «Crear el plan»: así se reconoce el servicio que creó Nexus para terminar un plan a medias. */
export const NOTA_DEL_PLAN = "Nexus creó el servicio con la cuota que dijo dirección.";

/** Con estas respuestas de dirección Nexus no amarra solo: la venta no es lo que parece, la confirma una persona. */
const RESPUESTAS_SIN_AMARRE_SOLO: ReadonlySet<RespuestaALaPregunta> = new Set(["LICENCIA", "OTRA_COSA"]);

export interface RespuestaDeDireccion {
  ventaId: string;
  pregunta: PreguntaSobreLaVenta;
  respuesta: RespuestaALaPregunta;
  cuotaMensual: number | null;
  moneda: string | null;
  nota: string | null;
  por: string;
  /** ISO. */
  en: string;
}

/** El plan que propone Nexus cuando dirección dice «es solo el servicio de ese trimestre» (kölbi Q1 de 2027). */
export interface PlanPropuesto {
  moneda: string;
  /** Lo que factura el contrato al mes (servicio y licencia), como lo dijo dirección. */
  cuotaMensual: number;
  /** `YYYY-MM`, uno por cuota. */
  meses: string[];
  /** La parte de servicio del contrato de licencias de la cuenta en esa moneda (1 sin contrato). */
  parteDeServicio: number;
  servicioPorMes: number;
  licenciaPorMes: number;
}

export interface AmarreDeUnaVenta {
  ventaId: string;
  estado: EstadoDelAmarre;
  /** Los servicios que la cobran (AMARRADA o AMARRADA_POR_NEXUS). */
  servicioIds: string[];
  /** Por qué Nexus la amarró sola, o por qué propone lo que propone. */
  porque: string | null;
  /** DUDOSA: el servicio que más se parece. */
  propuesta: { servicioId: string; porque: string } | null;
  /** ESPERA_A_ALEX (o ya contestada): la pregunta, en palabras. */
  pregunta: { tipo: PreguntaSobreLaVenta; texto: string } | null;
  /** Lo que contestó dirección (vale la más nueva). */
  respuesta: RespuestaDeDireccion | null;
  /** Con «Sí, es solo el servicio»: el plan de ese trimestre. Se crea con un clic. */
  plan: PlanPropuesto | null;
  /** Quién la amarró (AMARRADA). */
  amarradaPor: string | null;
}

const DIA = 86_400_000;
const dias = (desde: string, hasta: string) => (Date.parse(`${hasta.slice(0, 10)}T00:00:00Z`) - Date.parse(`${desde.slice(0, 10)}T00:00:00Z`)) / DIA;
const round2 = (n: number) => Math.round(n * 100) / 100;
/** ±2 % (o un peso): lo mismo, con el redondeo de HubSpot. */
/** Cuánto puede diferir la venta de su servicio y seguir «valiendo lo mismo»: 2 % o un dólar. La clasificación usa la
 *  misma vara para no contar como hueco el redondeo de una venta amarrada (lib/ventas/clasificar-huecos.ts). */
export const TOLERANCIA_DEL_AMARRE = 0.02;
const cerca = (a: number, b: number, tol = TOLERANCIA_DEL_AMARRE) => b > 0 && Math.abs(a - b) <= Math.max(1, b * tol);

/** Cuánto antes y cuánto después del cierre puede arrancar el servicio de una venta. */
export const DIAS_ANTES_DEL_CIERRE = 60;
export const DIAS_DESPUES_DEL_CIERRE = 180;

/** Lo que vale el servicio contra esta venta: el total y lo que suman sus cuotas; con «solo el servicio», su parte. */
function calzaElMonto(v: VentaParaAmarrar, s: ServicioParaAmarrar, soloElServicio: boolean): boolean {
  const parte = soloElServicio ? s.parteDeServicio : 1;
  if (v.monto !== null && v.moneda === s.moneda) {
    return [s.montoTotal, s.sumaDeCuotas].some((x) => cerca(v.monto!, x * parte));
  }
  if (v.montoPresentacion === null) return false;
  // En otra moneda la conversión de HubSpot y la del mes no son la misma tasa: un poco más de tolerancia.
  return [s.totalPresentacion, s.cuotasPresentacion].some((x) => x !== null && cerca(v.montoPresentacion!, x * parte, 0.03));
}

function calzaLaFecha(v: VentaParaAmarrar, s: ServicioParaAmarrar): boolean {
  const d = dias(v.fechaCierre, s.arranque);
  return d >= -DIAS_ANTES_DEL_CIERRE && d <= DIAS_DESPUES_DEL_CIERRE;
}

/** Qué tan lejos está un servicio de la venta (menos es más parecido): el monto relativo más la fecha en años. */
function distancia(v: VentaParaAmarrar, s: ServicioParaAmarrar): number {
  const venta = v.monto !== null && v.moneda === s.moneda ? v.monto : v.montoPresentacion;
  const servicio = v.monto !== null && v.moneda === s.moneda ? s.montoTotal : s.totalPresentacion;
  const monto = venta && servicio ? Math.abs(venta - servicio) / Math.max(venta, servicio) : 1;
  return monto + Math.abs(dias(v.fechaCierre, s.arranque)) / 365;
}

const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const nombreDelServicio = (s: ServicioParaAmarrar) => s.descripcion?.trim() || "el servicio sin descripción";

/**
 * El trimestre que nombra la venta («… | KOLBI Q1»): el de ese año si todavía no terminó al cierre, o el del año que
 * sigue. null = no nombra ninguno.
 */
export function trimestreDeLaVenta(nombre: string, fechaCierre: string): { anio: number; meses: string[] } | null {
  const m = /\bQ([1-4])\b/i.exec(nombre);
  if (!m) return null;
  const q = Number(m[1]);
  const anioCierre = Number(fechaCierre.slice(0, 4));
  const ultimoMes = q * 3;
  const anio = ultimoMes < Number(fechaCierre.slice(5, 7)) ? anioCierre + 1 : anioCierre;
  return { anio, meses: [0, 1, 2].map((i) => `${anio}-${String(ultimoMes - 2 + i).padStart(2, "0")}`) };
}

/** La pregunta para dirección, en palabras. */
export function preguntaDe(v: Pick<VentaParaAmarrar, "nombre" | "fechaCierre" | "monto" | "moneda">): { tipo: PreguntaSobreLaVenta; texto: string } {
  const t = trimestreDeLaVenta(v.nombre, v.fechaCierre);
  const monto = v.monto !== null ? fmtMontoLibro(v.monto, v.moneda) : "lo vendido";
  if (t) {
    const desde = MESES[Number(t.meses[0]!.slice(5, 7)) - 1];
    const hasta = MESES[Number(t.meses[2]!.slice(5, 7)) - 1];
    return { tipo: "SOLO_EL_SERVICIO", texto: `¿Los ${monto} son solo el servicio de ${desde} a ${hasta} de ${t.anio}?` };
  }
  return { tipo: "SERVICIO_O_LICENCIA", texto: `¿Los ${monto} son servicio o licencia?` };
}

/** El plan de un trimestre con lo que dijo dirección y la parte de servicio del contrato de licencias. */
export function planDelTrimestre(
  v: Pick<VentaParaAmarrar, "nombre" | "fechaCierre">,
  r: Pick<RespuestaDeDireccion, "respuesta" | "cuotaMensual" | "moneda">,
  parteDeServicio: number,
): PlanPropuesto | null {
  const t = trimestreDeLaVenta(v.nombre, v.fechaCierre);
  if (!t || r.respuesta !== "SOLO_EL_SERVICIO" || !r.cuotaMensual || !r.moneda) return null;
  const servicio = round2(r.cuotaMensual * parteDeServicio);
  return {
    moneda: r.moneda,
    cuotaMensual: r.cuotaMensual,
    meses: t.meses,
    parteDeServicio,
    servicioPorMes: servicio,
    licenciaPorMes: round2(r.cuotaMensual - servicio),
  };
}

/**
 * La regla de la espera, una sola para la lista (`amarrarVentas`) y para la escritura (`esperaADireccion`): ¿el cliente
 * revende licencias? Sí si tiene un contrato (a mano o de una propuesta ganada) o si lo tiene otra ficha de su empresa:
 * en una empresa con unidades, todas sus ventas esperan a dirección.
 */
export function revendeLicencias(clientesConLicencias: ReadonlySet<string>, grupos?: ReadonlyMap<string, string>): (clientId: string) => boolean {
  const grupoDe = (clientId: string) => grupos?.get(clientId) ?? null;
  const gruposConLicencias = new Set([...clientesConLicencias].flatMap((c) => (grupoDe(c) ? [grupoDe(c)!] : [])));
  return (clientId) => clientesConLicencias.has(clientId) || gruposConLicencias.has(grupoDe(clientId) ?? "");
}

const indiceDelMes = (periodo: string) => Number(periodo.slice(0, 4)) * 12 + Number(periodo.slice(5, 7)) - 1;

/**
 * ¿Un servicio de la cuenta (en la moneda del plan y no terminado) ya cobra los meses del plan del trimestre? Crear otro
 * los cobraría dos veces. Sí, si tiene cuotas en esos meses, si arranca en ellos, si es un contrato con plazo que arrancó
 * antes y todavía los cubre, o si no tiene fecha y vale lo mismo que el plan o que una de sus cuotas (cargado a mano,
 * esperando la confirmación). Una suscripción abierta que arrancó antes no: es otro contrato (el del año de kölbi).
 */
export function cobraLosMeses(
  s: { /** AAAA-MM, o null sin fecha de inicio. */ inicio: string | null; duracionMeses: number | null; montoTotal: number; cuotasEnLosMeses: number },
  plan: { meses: readonly string[]; cuotaMensual: number },
): boolean {
  const primero = plan.meses[0];
  const ultimo = plan.meses[plan.meses.length - 1];
  if (!primero || !ultimo) return false;
  if (s.cuotasEnLosMeses > 0) return true;
  if (s.inicio === null) return cerca(s.montoTotal, plan.cuotaMensual * plan.meses.length) || cerca(s.montoTotal, plan.cuotaMensual);
  if (s.inicio >= primero) return s.inicio <= ultimo;
  return s.duracionMeses !== null && indiceDelMes(s.inicio) + s.duracionMeses > indiceDelMes(primero);
}

/**
 * Lo que vale la cuota mensual del contrato según la venta, para proponérsela a dirección: la venta repartida en los
 * meses del trimestre y dividida por la parte de servicio del contrato, en la moneda del contrato. null sin trimestre.
 */
export function cuotaMensualEstimada(
  v: Pick<VentaParaAmarrar, "nombre" | "fechaCierre" | "montoPresentacion">,
  parteDeServicio: number,
  /** Pasa un monto de la moneda de presentación a la del contrato. */
  aLaMonedaDelContrato: (monto: number) => number | null,
): number | null {
  const t = trimestreDeLaVenta(v.nombre, v.fechaCierre);
  if (!t || v.montoPresentacion === null || !(parteDeServicio > 0)) return null;
  const enLaMoneda = aLaMonedaDelContrato(v.montoPresentacion / t.meses.length / parteDeServicio);
  return enLaMoneda === null ? null : Math.round(enLaMoneda);
}

/**
 * El amarre de cada venta. `clientesConLicencias`: los clientes con un contrato de licencias vivo; sus ventas, y las de
 * las otras fichas de su empresa, esperan a dirección. `parteDeServicioDe`: la parte de servicio del contrato del cliente
 * en una moneda, para el plan propuesto. `grupos`: las empresas con unidades (`gruposDeEmpresa`); un servicio de otra
 * ficha del grupo se amarra solo cuando la ficha de la venta no tiene ninguno que calce y ese es el único.
 *
 * Un clic «Amarrar» a un servicio que ya no existe (borrado, o en la papelera) no cuenta: la venta vuelve a estar sin
 * servicio, y si el servicio vuelve de la papelera con su id, el amarre vuelve con él.
 */
export function amarrarVentas(p: {
  ventas: readonly VentaParaAmarrar[];
  servicios: readonly ServicioParaAmarrar[];
  clics: readonly ClicDeAmarre[];
  respuestas: readonly RespuestaDeDireccion[];
  clientesConLicencias: ReadonlySet<string>;
  parteDeServicioDe?: (clientId: string, moneda: string, periodo: string) => number;
  grupos?: ReadonlyMap<string, string>;
}): Map<string, AmarreDeUnaVenta> {
  // Lo que decidió una persona: la más nueva de cada par, de los servicios que existen.
  const existe = new Set(p.servicios.map((s) => s.id));
  const ultimo = new Map<string, ClicDeAmarre>();
  for (const c of [...p.clics].sort((a, b) => a.en.localeCompare(b.en))) {
    if (existe.has(c.servicioId)) ultimo.set(`${c.ventaId}|${c.servicioId}`, c);
  }
  const amarrados = new Map<string, ClicDeAmarre[]>();
  const descartados = new Set<string>();
  const reclamadoPorPersona = new Map<string, string>(); // servicio → venta que una persona le amarró
  for (const [clave, c] of ultimo) {
    if (c.decision === "NO_ES") {
      descartados.add(clave);
      continue;
    }
    amarrados.set(c.ventaId, [...(amarrados.get(c.ventaId) ?? []), c]);
    reclamadoPorPersona.set(c.servicioId, c.ventaId);
  }
  const respuesta = new Map<string, RespuestaDeDireccion>();
  for (const r of [...p.respuestas].sort((a, b) => a.en.localeCompare(b.en))) respuesta.set(r.ventaId, r);

  const serviciosDe = new Map<string, ServicioParaAmarrar[]>();
  for (const s of p.servicios) serviciosDe.set(s.clientId, [...(serviciosDe.get(s.clientId) ?? []), s]);
  const grupoDe = (clientId: string) => p.grupos?.get(clientId) ?? null;
  const conLicencias = revendeLicencias(p.clientesConLicencias, p.grupos);
  const servicioDe = new Map(p.servicios.map((s) => [s.id, s]));
  const planEntero = (servicioId: string, plan: PlanPropuesto | null) => {
    const s = servicioDe.get(servicioId);
    return !!s && !!plan && s.conPlan === true && (s.cuotas ?? 0) >= plan.meses.length;
  };
  const delGrupo = (clientId: string) => {
    const g = grupoDe(clientId);
    if (!g) return [];
    return p.servicios.filter((s) => s.clientId !== clientId && grupoDe(s.clientId) === g);
  };

  /* Primera vuelta: los candidatos de cada venta que se puede amarrar sola. Un servicio que calza con dos ventas no lo
     amarra Nexus con ninguna: las dos quedan dudosas. Los de otra ficha del grupo, solo si en la suya no calza ninguno. */
  const calzanCon = new Map<string, string[]>(); // venta → servicios que calzan en monto y fecha
  const ventasDeServicio = new Map<string, string[]>(); // servicio → ventas con las que calza
  for (const v of p.ventas) {
    if (!v.clientId || v.noGeneraCobro || amarrados.has(v.id)) continue;
    const r = respuesta.get(v.id) ?? null;
    if (conLicencias(v.clientId) && !r) continue;
    const soloElServicio = r?.respuesta === "SOLO_EL_SERVICIO";
    const calza = (s: ServicioParaAmarrar) => !descartados.has(`${v.id}|${s.id}`) && calzaElMonto(v, s, soloElServicio) && calzaLaFecha(v, s);
    const propios = (serviciosDe.get(v.clientId) ?? []).filter(calza);
    const calzan = propios.length ? propios : delGrupo(v.clientId).filter(calza);
    calzanCon.set(v.id, calzan.map((s) => s.id));
    for (const s of calzan) ventasDeServicio.set(s.id, [...(ventasDeServicio.get(s.id) ?? []), v.id]);
  }

  const out = new Map<string, AmarreDeUnaVenta>();
  for (const v of p.ventas) {
    const r = respuesta.get(v.id) ?? null;
    const base: AmarreDeUnaVenta = {
      ventaId: v.id,
      estado: "SIN_SERVICIO",
      servicioIds: [],
      porque: null,
      propuesta: null,
      pregunta: v.clientId && conLicencias(v.clientId) ? preguntaDe(v) : null,
      respuesta: r,
      plan: null,
      amarradaPor: null,
    };
    if (v.noGeneraCobro) {
      out.set(v.id, { ...base, estado: "NO_GENERA_COBRO" });
      continue;
    }
    if (!v.clientId) {
      out.set(v.id, { ...base, estado: "SIN_CLIENTE" });
      continue;
    }
    // El plan del trimestre, cuando dirección ya dijo «es solo el servicio».
    if (r && p.parteDeServicioDe && r.moneda) {
      const t = trimestreDeLaVenta(v.nombre, v.fechaCierre);
      if (t) base.plan = planDelTrimestre(v, r, p.parteDeServicioDe(v.clientId, r.moneda, t.meses[0]!));
    }
    const dePersona = amarrados.get(v.id);
    if (dePersona) {
      out.set(v.id, {
        ...base,
        // El plan solo se ofrece para terminar el que dejó Nexus a medias; con el servicio que eligió una persona, o con
        // el plan ya entero (plan activo y todas sus cuotas), no.
        plan: dePersona.every((c) => c.deNexus) && !dePersona.every((c) => planEntero(c.servicioId, base.plan)) ? base.plan : null,
        estado: "AMARRADA",
        servicioIds: dePersona.map((c) => c.servicioId),
        amarradaPor: [...dePersona].sort((a, b) => b.en.localeCompare(a.en))[0]!.por,
      });
      continue;
    }
    if (conLicencias(v.clientId) && !r) {
      out.set(v.id, { ...base, estado: "ESPERA_A_ALEX" });
      continue;
    }
    const soloElServicio = r?.respuesta === "SOLO_EL_SERVICIO";
    const calzan = calzanCon.get(v.id) ?? [];
    const unico = calzan.length === 1 ? calzan[0]! : null;
    const sinAmarreSolo = r !== null && RESPUESTAS_SIN_AMARRE_SOLO.has(r.respuesta);
    if (unico && !sinAmarreSolo && (ventasDeServicio.get(unico) ?? []).length === 1 && !reclamadoPorPersona.has(unico)) {
      const s = p.servicios.find((x) => x.id === unico)!;
      const quien = s.clientId === v.clientId ? "es del mismo cliente" : "es de otra ficha de la misma empresa";
      out.set(v.id, {
        ...base,
        estado: "AMARRADA_POR_NEXUS",
        servicioIds: [unico],
        porque: `«${nombreDelServicio(s)}» ${quien}, vale lo mismo (±2 %) y arranca cerca del cierre: es el único que coincide.`,
      });
      continue;
    }
    // Lo más parecido: de su ficha primero; si no hay, de otra ficha de su grupo.
    const propios = (serviciosDe.get(v.clientId) ?? []).filter((s) => !descartados.has(`${v.id}|${s.id}`));
    const ajenos = delGrupo(v.clientId).filter((s) => !descartados.has(`${v.id}|${s.id}`));
    const parecidos = (lista: ServicioParaAmarrar[]) =>
      lista
        .filter((s) => calzaElMonto(v, s, soloElServicio) || calzaLaFecha(v, s))
        .sort((a, b) => {
          const ca = Number(calzaElMonto(v, a, soloElServicio)) * 2 + Number(calzaLaFecha(v, a));
          const cb = Number(calzaElMonto(v, b, soloElServicio)) * 2 + Number(calzaLaFecha(v, b));
          return cb - ca || distancia(v, a) - distancia(v, b);
        });
    const mejorPropio = parecidos(propios)[0];
    const mejor = mejorPropio ?? parecidos(ajenos)[0];
    if (!mejor) {
      out.set(v.id, base);
      continue;
    }
    const monto = calzaElMonto(v, mejor, soloElServicio);
    const fecha = calzaLaFecha(v, mejor);
    const motivo = sinAmarreSolo && unico
      ? `Dirección dijo «${TEXTO_DE_LA_RESPUESTA[r!.respuesta].toLowerCase()}»: confirma que este servicio la cobra.`
      : calzan.length > 1
        ? `${calzan.length} servicios del cliente coinciden en monto y fecha: elige cuál la cobra.`
        : unico
          ? "Otra venta coincide con el mismo servicio: confirma cuál la cobra."
          : !mejorPropio
            ? "Es de otra ficha de la misma empresa: confirma que la cobra."
            : monto && !fecha
              ? `Vale lo mismo, pero arranca el ${mejor.arranque}, lejos del cierre (${v.fechaCierre}).`
              : `Arranca cerca del cierre, pero no vale lo mismo que la venta.`;
    out.set(v.id, { ...base, estado: "DUDOSA", propuesta: { servicioId: mejor.id, porque: `«${nombreDelServicio(mejor)}». ${motivo}` } });
  }
  return out;
}

/** Los estados que dejan la venta cubierta por sus servicios (el resto no tiene servicio que la respalde). */
export const ESTADOS_CON_SERVICIO: ReadonlySet<EstadoDelAmarre> = new Set(["AMARRADA", "AMARRADA_POR_NEXUS"]);
