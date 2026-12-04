/**
 * lib/firmas/firmas.ts — LAS FIRMAS DE UN DOCUMENTO, sin candados (Elías, 4 dic: el Diseño de la integración). PURO y
 * client-safe: lo usan la ruta que firma, la pantalla y las pruebas.
 *
 * Tres firmas, en este orden natural (que nadie impone):
 *   · CSE — quien es dueño del diseño (la celda de generar del tipo).
 *   · Técnica — el equipo técnico, Alejandro (la celda `desarrollo.estimate`, la de quien estima el requerimiento).
 *   · Validado — Alex Vanegas, Marco o Elías, después de la mesa de alineación, que es una reunión fuera de Nexus (la celda
 *     `desarrollo.validate`: SUPER_ADMIN siempre y la CSL; a alguien más se le prende desde /team).
 *
 * ── SIN CANDADOS ─────────────────────────────────────────────────────────────
 * Cualquiera con su permiso firma aunque falte otra firma o no haya hecho el recorrido: al firmar acepta en un clic lo que
 * falta, en palabras simples («Valido sin la firma técnica de Alejandro»), y eso queda escrito en su firma y se ve. El botón
 * dice lo que significa firmar: «Lo leí, lo entiendo y lo puedo defender con el cliente».
 *
 * ── LAS FIRMAS SE CAEN SOLAS ─────────────────────────────────────────────────
 * Al firmar se guarda la HUELLA del contenido (lib/firmas/huella-server.ts); al mostrar se compara con la de hoy: si el
 * documento cambió después, esa firma ya no vale (como la confirmación de los resultados del handoff,
 * lib/handoff/resultados-medibles.ts, que se cae si cambió la frase). No se borra: se ve que se cayó, y se firma de nuevo.
 *
 * Qué documentos se firman lo dice `tieneRecorrido` (lib/artefactos/recorrido-del-tipo.ts): los mismos que se recorren.
 *
 * Viven en la entry reservada `__firmas` del Json `ProjectCanvas.sections`: sin SQL, como `__comentarios`. Firmar no es
 * contenido: no cambia la huella ni `contentUpdatedAt`.
 */

export const CLAVE_DE_LAS_FIRMAS = "__firmas";

export type PapelDeLaFirma = "cse" | "tecnica" | "validado";

/** `corto`: quién firma, en pocas palabras (la franja de pasos de la portada lo lee de acá: un solo lugar para el equipo). */
export const PAPELES: readonly { id: PapelDeLaFirma; nombre: string; quien: string; corto: string }[] = [
  { id: "cse", nombre: "CSE", quien: "Quien es dueño del diseño", corto: "El CSE" },
  { id: "tecnica", nombre: "Técnica", quien: "Alejandro, desarrollo", corto: "Alejandro" },
  { id: "validado", nombre: "Validado", quien: "Alex Vanegas, Marco o Elías, después de la mesa de alineación", corto: "Alex, Marco o Elías" },
];

/** Lo que dice el botón de firmar: lo que significa firmar. */
export const LO_QUE_SIGNIFICA_FIRMAR = "Lo leí, lo entiendo y lo puedo defender con el cliente";

export interface Firma {
  papel: PapelDeLaFirma;
  /** Su nombre (o su correo, si no hay nombre). */
  por: string;
  porEmail: string;
  /** ISO. */
  en: string;
  /** La huella del contenido al firmar. */
  huella: string;
  /** Lo que aceptó que faltaba, en sus palabras («Valido sin la firma técnica de Alejandro»). */
  sinCumplir: string[];
}

export interface EstadoDeLaFirma {
  papel: PapelDeLaFirma;
  firma: Firma | null;
  /** Firmada y el documento no cambió desde entonces. */
  vigente: boolean;
}

type Entry = Record<string, unknown>;
const entradas = (sections: unknown): Entry[] => (Array.isArray(sections) ? sections.filter((x): x is Entry => !!x && typeof x === "object") : []);
const texto = (v: unknown): string => (typeof v === "string" ? v : "");
const esPapel = (v: unknown): v is PapelDeLaFirma => PAPELES.some((p) => p.id === v);

/** Las firmas guardadas (una por papel). Tolerante a basura. */
export function firmasDe(sections: unknown): Firma[] {
  const lista = entradas(sections).find((e) => e.key === CLAVE_DE_LAS_FIRMAS)?.firmas;
  if (!Array.isArray(lista)) return [];
  const out = new Map<PapelDeLaFirma, Firma>();
  for (const f of lista) {
    if (!f || typeof f !== "object") continue;
    const o = f as Entry;
    if (!esPapel(o.papel) || !texto(o.huella) || !texto(o.en)) continue;
    out.set(o.papel, {
      papel: o.papel,
      por: texto(o.por),
      porEmail: texto(o.porEmail),
      en: texto(o.en),
      huella: texto(o.huella),
      sinCumplir: Array.isArray(o.sinCumplir) ? o.sinCumplir.filter((x): x is string => typeof x === "string" && !!x.trim()) : [],
    });
  }
  return PAPELES.flatMap((p) => (out.has(p.id) ? [out.get(p.id)!] : []));
}

function conLista(sections: unknown, firmas: readonly Firma[]): Entry[] {
  return [...entradas(sections).filter((e) => e.key !== CLAVE_DE_LAS_FIRMAS), { key: CLAVE_DE_LAS_FIRMAS, label: CLAVE_DE_LAS_FIRMAS, firmas: [...firmas] }];
}

/** Firma (reemplaza la de ese papel, vigente o caída). */
export function conFirma(sections: unknown, firma: Firma): Entry[] {
  return conLista(sections, [...firmasDe(sections).filter((f) => f.papel !== firma.papel), firma]);
}

export function sinFirma(sections: unknown, papel: PapelDeLaFirma): Entry[] {
  return conLista(
    sections,
    firmasDe(sections).filter((f) => f.papel !== papel),
  );
}

/** Cada papel con su firma y si sigue valiendo contra la huella de hoy. */
export function estadoDeLasFirmas(firmas: readonly Firma[], huellaDeHoy: string): EstadoDeLaFirma[] {
  return PAPELES.map((p) => {
    const firma = firmas.find((f) => f.papel === p.id) ?? null;
    return { papel: p.id, firma, vigente: !!firma && firma.huella === huellaDeHoy };
  });
}

/**
 * Lo que falta cuando ese papel firma, en las palabras que quedan escritas en su firma. Solo lo de ANTES en el orden
 * natural (la técnica no espera a «Validado») y el recorrido, que lo dice quien firma.
 */
export function loQueFaltaAlFirmar(papel: PapelDeLaFirma, estado: readonly EstadoDeLaFirma[], hizoElRecorrido: boolean): string[] {
  const vale = (p: PapelDeLaFirma) => estado.some((e) => e.papel === p && e.vigente);
  const verbo = papel === "validado" ? "Valido" : "Firmo";
  const out: string[] = [];
  if (papel !== "cse" && !vale("cse")) out.push(`${verbo} sin la firma del CSE`);
  if (papel === "validado" && !vale("tecnica")) out.push(`${verbo} sin la firma técnica de Alejandro`);
  if (!hizoElRecorrido) out.push(`${verbo} sin haber hecho el recorrido`);
  return out;
}

/** ¿Lo que se aceptó cubre lo que falta hoy? (Si alguien firmó o algo cambió en el medio, se vuelve a mostrar.) */
export function aceptoLoQueFalta(falta: readonly string[], aceptado: readonly string[]): boolean {
  const a = new Set(aceptado);
  return falta.every((f) => a.has(f));
}

/** La celda que pide cada firma. La del CSE es la de generar el tipo del documento (`del tipo`). */
export const CELDA_DE_LA_FIRMA: Record<PapelDeLaFirma, { seccion: "del tipo" | "desarrollo"; accion: "generate" | "estimate" | "validate" }> = {
  cse: { seccion: "del tipo", accion: "generate" },
  tecnica: { seccion: "desarrollo", accion: "estimate" },
  validado: { seccion: "desarrollo", accion: "validate" },
};
