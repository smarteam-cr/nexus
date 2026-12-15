/**
 * lib/finanzas/tipo-de-servicio.ts — el tipo de cada servicio para Finanzas (plan «Finanzas para 2027», tanda 3.1,
 * 2026-12-14). PURO: sin Prisma, sin red, sin reloj.
 *
 * Cinco tipos: implementación recurrente, hosting, smartflow, proyecto y licencia. Es un dato nuevo del servicio
 * (`ServicioContratado.tipoFinanzas`); el tipo de cobranza (`tipoServicio`) se queda como está, porque lo usan los
 * cobros, las comisiones y las alertas (decisión 4 del plan).
 *
 * Nexus lo propone con lo que tiene escrito: la descripción del servicio (las que vinieron de la hoja de Alex traen la
 * familia adelante, `conectores-saas:`, `continuidad-web:`…), su tipo de cobranza, si se cobra todos los meses y las
 * líneas de la venta de HubSpot a la que está amarrado. Una persona lo confirma en Finanzas › Pendientes.
 * ⚠ El concepto de las facturas NO entra: Nexus no lo guarda (se lee en vivo de Odoo y Mercury, una factura a la vez).
 */

export const TIPOS_FINANZAS = ["IMPLEMENTACION_RECURRENTE", "HOSTING", "SMARTFLOW", "PROYECTO", "LICENCIA"] as const;
export type TipoFinanzas = (typeof TIPOS_FINANZAS)[number];

export const NOMBRE_DEL_TIPO: Record<TipoFinanzas, string> = {
  IMPLEMENTACION_RECURRENTE: "Implementación recurrente",
  HOSTING: "Hosting",
  SMARTFLOW: "Smartflow",
  PROYECTO: "Proyecto",
  LICENCIA: "Licencia",
};

/** Los tipos que se cobran todos los meses mientras nadie los termine (los que pueden seguir solos, tanda 3.2). */
export const TIPOS_RECURRENTES: ReadonlySet<TipoFinanzas> = new Set<TipoFinanzas>(["IMPLEMENTACION_RECURRENTE", "HOSTING", "SMARTFLOW"]);

export const esTipoFinanzas = (t: unknown): t is TipoFinanzas => typeof t === "string" && (TIPOS_FINANZAS as readonly string[]).includes(t);

const plano = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();

/**
 * El tipo que dice un texto (la descripción de un servicio o el nombre de una línea de venta), o null si no dice nada.
 * El orden importa: «Licenciamiento mensual» es licencia aunque sea mensual, y un conector de SAP es smartflow aunque su
 * descripción hable de la implementación.
 */
export function tipoPorTexto(texto: string | null | undefined): { tipo: TipoFinanzas; porque: string } | null {
  const t = plano(texto ?? "");
  if (!t.trim()) return null;
  if (/\blicencia|\blicenciamiento|\blicen[cs]e\b|\bseats?\b/.test(t)) return { tipo: "LICENCIA", porque: "dice «licencia»" };
  if (/conectores-saas|\bconector|\bconnector|smartflow|smartconnect|\(saas\)|\bsaas\b|quickbooks|hub\s*&\s*sap/.test(t)) {
    return { tipo: "SMARTFLOW", porque: "es un conector" };
  }
  if (/continuidad-web|\bhosting\b|continuidad (operativa )?web|mantenimiento web/.test(t)) {
    return { tipo: "HOSTING", porque: "es la continuidad de un sitio web" };
  }
  if (/continuidad-crm|continuidad crm|revenue operations|programa anual|smartloop|acuerdo macro|evolucion continua|soporte mensual|bolsa mensual/.test(t)) {
    return { tipo: "IMPLEMENTACION_RECURRENTE", porque: "es un acompañamiento de todos los meses" };
  }
  return null;
}

/** Las familias que la hoja de Alex escribió adelante de la descripción: con una de ellas, la propuesta es segura. */
const FAMILIA_SEGURA = /^\s*(conectores-saas|continuidad-web|continuidad-crm|implementaciones-[a-z]+|sitios-web-[a-z]+):/i;

export interface LineaParaTipo {
  nombre: string;
  descripcion: string | null;
  /** `recurringbillingfrequency` de HubSpot. null = de una sola vez. */
  frecuencia: string | null;
}

export interface ServicioParaTipo {
  tipoServicio: string;
  modalidad: string;
  descripcion: string | null;
  /** Las líneas de las ventas amarradas al servicio (tanda 2.2). */
  lineas?: readonly LineaParaTipo[];
}

export interface TipoPropuesto {
  tipo: TipoFinanzas;
  /** En palabras, para la lista: «es un conector (la descripción)». */
  porque: string;
  /** La descripción lo dice con su familia o con una palabra que no deja dudas: se puede confirmar junto con otros. */
  seguro: boolean;
}

/** Lo que propone Nexus para un servicio. Siempre propone algo: sin ninguna pista, «Proyecto». */
export function proponerTipo(s: ServicioParaTipo): TipoPropuesto {
  const porDescripcion = tipoPorTexto(s.descripcion);
  if (porDescripcion) {
    return { tipo: porDescripcion.tipo, porque: `${porDescripcion.porque} (la descripción)`, seguro: FAMILIA_SEGURA.test(s.descripcion ?? "") || porDescripcion.tipo !== "IMPLEMENTACION_RECURRENTE" };
  }
  for (const l of s.lineas ?? []) {
    const porLinea = tipoPorTexto(`${l.nombre} ${l.descripcion ?? ""}`);
    if (porLinea) return { tipo: porLinea.tipo, porque: `${porLinea.porque} (la línea «${l.nombre.trim()}» de su venta)`, seguro: false };
    if (l.frecuencia) return { tipo: "IMPLEMENTACION_RECURRENTE", porque: `su venta lo vende cada mes («${l.nombre.trim()}»)`, seguro: false };
  }
  if (s.tipoServicio === "CONECTOR") return { tipo: "SMARTFLOW", porque: "en Cobranza es un conector", seguro: true };
  if (s.tipoServicio === "WEB") return { tipo: "PROYECTO", porque: "en Cobranza es un sitio web y no dice que sea su continuidad", seguro: FAMILIA_SEGURA.test(s.descripcion ?? "") };
  if (s.modalidad === "RECURRENTE") return { tipo: "IMPLEMENTACION_RECURRENTE", porque: "se cobra todos los meses", seguro: false };
  return { tipo: "PROYECTO", porque: "se cobra por un proyecto", seguro: FAMILIA_SEGURA.test(s.descripcion ?? "") };
}

// ── La lista de Pendientes ────────────────────────────────────────────────────

export interface ServicioDeLaListaDeTipos extends ServicioParaTipo {
  id: string;
  clienteNombre: string;
  monto: number;
  moneda: string;
  /** El tipo ya confirmado. null = nadie lo confirmó. */
  tipoFinanzas: string | null;
}

export interface FilaDeTipo {
  servicioId: string;
  clienteNombre: string;
  servicio: string;
  monto: number;
  moneda: string;
  propuesto: TipoPropuesto;
}

export interface ListaDeTipos {
  /** Los que nadie confirmó todavía: primero los seguros, por cliente. */
  pendientes: FilaDeTipo[];
  confirmados: number;
  /** false = falta el SQL de la tanda 3: la lista se ve, pero confirmar responde 503. */
  conSql: boolean;
}

export function armarListaDeTipos(servicios: readonly ServicioDeLaListaDeTipos[], conSql: boolean): ListaDeTipos {
  const pendientes: FilaDeTipo[] = [];
  let confirmados = 0;
  for (const s of servicios) {
    if (esTipoFinanzas(s.tipoFinanzas)) {
      confirmados++;
      continue;
    }
    pendientes.push({
      servicioId: s.id,
      clienteNombre: s.clienteNombre,
      servicio: s.descripcion?.trim() || "Servicio sin descripción",
      monto: s.monto,
      moneda: s.moneda,
      propuesto: proponerTipo(s),
    });
  }
  pendientes.sort((a, b) => Number(b.propuesto.seguro) - Number(a.propuesto.seguro) || a.clienteNombre.localeCompare(b.clienteNombre, "es") || a.servicio.localeCompare(b.servicio, "es"));
  return { pendientes, confirmados, conSql };
}
