/**
 * lib/business-cases/antes-de-subir.ts — lo que hay que mirar antes de subir la propuesta. PURO.
 *
 * Rediseño del 2026-10-05: los frenos aparecían recién al tocar «Subir al cliente», como un aviso
 * rojo. Ahora se ven ANTES, en el paso Propuesta, con lo mismo que el servidor revisa al subir
 * (app/api/business-cases/[id]/publish): si la pantalla dijera «lista» y el servidor la frenara,
 * el aviso no serviría de nada.
 *
 * Tres niveles:
 *   · frena — el servidor no la deja subir (sin contenido, licencias sin monto).
 *   · aviso — se puede subir, pero el cliente vería algo raro (un Hub vendido sin su licencia).
 *   · ok    — lo que ya está bien, para que se lea que se revisó.
 */
import { isBlank } from "@/lib/landing/is-blank";
import { conciliarLicenciasHub, esInversionLegacy, INVERSION_SECTION_KEY, licenciasDeHubSinMonto, type InversionData } from "@/lib/landing/inversion";
import { hubsVendidosDe, SOLUCION_SECTION_KEY } from "@/lib/landing/hubs-solucion";
import { labelForTag } from "@/lib/tags/catalog";
import { FORMA_DE_PAGO_SECTION_KEY, problemaDeLaFormaDePago, problemaDeLaVigencia } from "@/lib/landing/forma-de-pago";
import { contratoDe, esLineaActiva, montoDeLinea } from "@/lib/landing/inversion";
import { debajoDelMinimo, monedaDeLaPropuesta, textoDelMinimo } from "./casos-a-la-propuesta";

export interface SeccionParaRevisar {
  key: string;
  hidden?: boolean;
  data: unknown;
}

export type NivelDelAviso = "frena" | "aviso" | "ok";

export interface AvisoAntesDeSubir {
  nivel: NivelDelAviso;
  texto: string;
}

/**
 * «AAAA-MM-DD» de hoy en Costa Rica (UTC−6, sin horario de verano). Con la fecha en UTC, después de las 18:00 una
 * propuesta que vence hoy salía vencida (revisión del 2026-12-02).
 */
export function hoyEnCostaRica(ahora: number = Date.now()): string {
  return new Date(ahora - 6 * 3_600_000).toISOString().slice(0, 10);
}

/** Las secciones donde el agente escribe montos de IMPACTO: tienen que ir en la moneda de la propuesta (2026-12-02). */
export const SECCIONES_CON_IMPACTO = ["hero", "dolores", "antes_despues", "roi"] as const;

/** Las monedas que un texto nombra sin duda («$» solo no cuenta: lo usan USD, COP, MXN…). */
const MONEDAS_EN_TEXTO: Array<[string, RegExp]> = [
  // Los códigos, en mayúsculas y sin `i`: «pen» o «cop» en minúscula son palabras, no monedas.
  ["USD", /\bUSD\b|US\$|\b[dD][oó]lares?\b/],
  ["COP", /\bCOP\b|\b[pP]esos colombianos\b/],
  ["CRC", /\bCRC\b|₡|\b[cC]olones\b/],
  ["MXN", /\bMXN\b|\b[pP]esos mexicanos\b/],
  ["EUR", /\bEUR\b|€|\b[eE]uros?\b/],
  ["GTQ", /\bGTQ\b|\b[qQ]uetzales\b/],
  ["PEN", /\bPEN\b|\b[sS]oles\b/],
];

/** Los textos de un Json (las hojas string), para buscarles una moneda. */
function textosDe(x: unknown, out: string[] = []): string[] {
  if (typeof x === "string") out.push(x);
  else if (Array.isArray(x)) for (const v of x) textosDe(v, out);
  else if (x && typeof x === "object") for (const [k, v] of Object.entries(x)) if (!k.startsWith("__")) textosDe(v, out);
  return out;
}

/** Las monedas que nombra una sección y que NO son la de la propuesta. */
export function monedasAjenas(data: unknown, moneda: string): string[] {
  const texto = textosDe(data).join("\n");
  return MONEDAS_EN_TEXTO.filter(([codigo, re]) => codigo !== moneda && re.test(texto)).map(([codigo]) => codigo);
}

const NOMBRE_DE_SECCION: Record<string, string> = {
  hero: "La portada habla",
  dolores: "Los dolores hablan",
  antes_despues: "El antes y después habla",
  roi: "El impacto (ROI) habla",
};

export function antesDeSubir(secciones: readonly SeccionParaRevisar[], o: { hoy?: string } = {}): AvisoAntesDeSubir[] {
  const visibles = secciones.filter((s) => !s.hidden);
  const conContenido = visibles.filter((s) => !isBlank(s.data));
  const ocultas = secciones.length - visibles.length;

  if (conContenido.length === 0) {
    return [{ nivel: "frena", texto: "Todavía no hay contenido: genera la propuesta o escríbela antes de publicarla." }];
  }

  const avisos: AvisoAntesDeSubir[] = [];
  const inversion = visibles.find((s) => s.key === INVERSION_SECTION_KEY)?.data as InversionData | null | undefined;
  const sinMonto = licenciasDeHubSinMonto(inversion);
  if (sinMonto.length) {
    avisos.push({
      nivel: "frena",
      texto: `Falta el monto de ${sinMonto.length === 1 ? "una licencia" : `${sinMonto.length} licencias`}: ${sinMonto.join(" · ")}. Pon el monto o borra la línea.`,
    });
  }

  // Un Hub vendido sin su línea de licencia: el cliente ve el Hub en la solución y no lo ve cobrado.
  // El shape viejo de la inversión no tiene licencias por Hub: ahí no se puede saber.
  if (inversion && !esInversionLegacy(inversion)) {
    const vendidos = hubsVendidosDe(visibles.find((s) => s.key === SOLUCION_SECTION_KEY)?.data);
    const conciliadas = conciliarLicenciasHub(inversion.licencias, vendidos);
    for (const hub of conciliadas.faltan) {
      avisos.push({ nivel: "aviso", texto: `${labelForTag(hub)} está en «Qué se implementa» y no tiene licencia en «Inversión».` });
    }
    // Y al revés (2026-12-02, «lista 6 hubs y cobra 3»): una licencia de un Hub que no está en «Qué se implementa».
    // Sin `activos` no se sabe qué se vendió: ahí no se avisa (lo mismo que el editor de la Inversión).
    if (vendidos.length) {
      for (const hub of conciliadas.sobran) {
        avisos.push({ nivel: "aviso", texto: `${labelForTag(hub)} se cobra en «Inversión» y no está en «Qué se implementa».` });
      }
    }
    // Un caso cobrado por debajo de su precio mínimo (horas × tarifa del segmento): se puede, pero se dice.
    const moneda = monedaDeLaPropuesta(inversion);
    for (const l of inversion.lineas ?? []) {
      if (!l || !esLineaActiva(l)) continue;
      const m = montoDeLinea(l, moneda, contratoDe(inversion));
      if (m.rango && debajoDelMinimo(l, moneda, m.rango.min)) {
        avisos.push({ nivel: "aviso", texto: `«${(l.concepto ?? "").trim() || "Un caso"}» está por debajo de su precio mínimo (${textoDelMinimo(l, moneda)}).` });
      }
    }
    if (!sinMonto.length && (inversion.licencias ?? []).length > 0) {
      avisos.push({ nivel: "ok", texto: "Todas las licencias tienen precio" });
    }
  }

  // La forma de pago reparte la inversión: si sus porcentajes no cierran, el cliente vería pagos que no suman.
  const forma = visibles.find((s) => s.key === FORMA_DE_PAGO_SECTION_KEY);
  const problema = forma ? problemaDeLaFormaDePago(forma.data, inversion) : null;
  if (problema) avisos.push({ nivel: "aviso", texto: `Forma de pago: ${problema}` });
  // La vigencia: sin ella la propuesta no dice hasta cuándo vale; vencida, ya no vale (2026-12-02).
  if (forma && !isBlank(forma.data)) {
    const hoy = o.hoy ?? hoyEnCostaRica();
    const vigencia = problemaDeLaVigencia(forma.data, hoy);
    if (vigencia) avisos.push({ nivel: "aviso", texto: `Condiciones: ${vigencia}` });
  }
  // UNA moneda en todo el documento (2026-12-02): el impacto que nombra otra moneda que la Inversión.
  // Solo con la moneda DECLARADA: sin ella, la Inversión no dice en qué moneda está la propuesta.
  const declarada = (inversion?.moneda ?? "").trim().toUpperCase();
  if (inversion && declarada && !isBlank(inversion)) {
    for (const key of SECCIONES_CON_IMPACTO) {
      const sec = visibles.find((s) => s.key === key);
      const ajenas = sec ? monedasAjenas(sec.data, declarada) : [];
      if (ajenas.length) {
        avisos.push({
          nivel: "aviso",
          texto: `${NOMBRE_DE_SECCION[key]} en ${ajenas.join(" y ")} y la propuesta está en ${declarada}: deja una sola moneda.`,
        });
      }
    }
  }

  avisos.push({
    nivel: "ok",
    texto: `${conContenido.length} ${conContenido.length === 1 ? "sección" : "secciones"} con contenido${ocultas ? ` · ${ocultas} ${ocultas === 1 ? "oculta" : "ocultas"}` : ""}`,
  });
  return avisos;
}

/** ¿Algún aviso frena la subida? */
export const frenaLaSubida = (avisos: readonly AvisoAntesDeSubir[]) => avisos.some((a) => a.nivel === "frena");
