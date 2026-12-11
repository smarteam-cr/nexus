/**
 * lib/plantillas/secciones/chips.ts — LOS CHIPS de las plantillas del conector (11 dic). PURO.
 *
 * El catálogo de Claude Design lo dice así: «Tres familias y nunca otras: de dónde sale (una fila, una etapa, una
 * decisión), qué le pasa a una propiedad y cómo va algo que se construye o se entrega. Mismo color, misma palabra.» Aquí
 * vive esa regla: una palabra tiene UNA clase de color en todas las plantillas (lo prueba secciones.test.ts), y las semillas
 * nunca escriben un chip a mano (`class="c …"` no puede aparecer en una semilla).
 *
 * Fuera de las tres familias quedan dos chips de forma, no de estado: el gris de un objeto de HubSpot o de un sistema que
 * hace el trabajo (`sistema`, «POS · trama T1») y el de si una decisión bloquea.
 */

/** De dónde sale una fila, una etapa o una decisión. */
export const ORIGEN = {
  Acordado: { clase: "c-ac", significa: "lo respalda una reunión con el cliente, que se nombra" },
  Propuesta: { clase: "c-pr", significa: "diseño de Smarteam" },
  Supuesto: { clase: "c-su", significa: "nadie lo dijo; se valida o pasa a «Lo que falta decidir»" },
} as const;

/** Qué le pasa a una propiedad. */
export const ESTADO_DE_PROPIEDAD = {
  Nueva: { clase: "c-pr", significa: "se crea" },
  Ajustar: { clase: "c-su", significa: "existe y se cambia" },
  "De HubSpot": { clase: "c-no", significa: "ya viene en el portal" },
} as const;

/**
 * Cómo va algo que se construye o se entrega. La clave es el estado (el color); el texto puede decirlo con otras palabras
 * de ese mismo estado («Entregado» es Listo, «En construcción» es En curso). Una palabra nueva se suma a su estado aquí.
 */
export const AVANCE = {
  Listo: { clase: "c-ok", palabras: ["Listo", "Entregado", "Listo para recibir", "Cumplido", "Hecho"] },
  "En curso": { clase: "c-cur", palabras: ["En curso", "En construcción", "En pruebas"] },
  Pendiente: { clase: "c-pen", palabras: ["Pendiente", "Por confirmar", "Por conectar", "Por construir", "Solo el contacto", "Por revisar", "Atrasado"] },
  "Roto hoy": { clase: "c-roto", palabras: ["Roto hoy", "Roto: no existe", "No manda nada", "No se cumplió"] },
} as const;

export type Origen = keyof typeof ORIGEN;
export type EstadoDePropiedad = keyof typeof ESTADO_DE_PROPIEDAD;
export type Avance = keyof typeof AVANCE;
type PalabraDe<A extends Avance> = (typeof AVANCE)[A]["palabras"][number];

const pintar = (texto: string, clase: string) => `<span class="c ${clase}">${texto}</span>`;

/** El chip de origen. Con detalle, lo nombra: «Acordado · Sesión de procesos, 21 nov». */
export const origen = (o: Origen, detalle?: string) => pintar(detalle ? `${o} · ${detalle}` : o, ORIGEN[o].clase);

/** El chip de lo que le pasa a una propiedad. */
export const estadoDePropiedad = (e: EstadoDePropiedad) => pintar(e, ESTADO_DE_PROPIEDAD[e].clase);

/** El chip de cómo va algo, con una de las palabras de su estado. */
export function avance<A extends Avance>(estado: A, palabra?: PalabraDe<A>): string {
  return pintar(palabra ?? estado, AVANCE[estado].clase);
}

/** Lo hace un sistema, no una persona («POS · trama T1»), o el objeto de HubSpot de un pipeline («Negocios»). */
export const sistema = (texto: string) => pintar(texto, "c-sist");

/** Si una decisión frena el trabajo mientras no se toma. */
export const bloquea = (si: boolean) => (si ? pintar("Bloquea", "c-roto") : pintar("No bloquea", "c-no"));

/** La franja de la leyenda (arriba del documento) y la de un bloque: las palabras de una familia con lo que significan. */
export function leyendaDe(familia: "origen" | "propiedad"): string {
  const f = familia === "origen" ? ORIGEN : ESTADO_DE_PROPIEDAD;
  return Object.entries(f)
    .map(([palabra, v]) => `<span>${pintar(palabra, v.clase)} ${v.significa}</span>`)
    .join("");
}

/** La leyenda de las tres familias en palabras, para las instrucciones de Claude. */
export function chipsEnPalabras(): string {
  const o = Object.entries(ORIGEN).map(([p, v]) => `«${p}» (${v.significa})`).join(", ");
  const e = Object.entries(ESTADO_DE_PROPIEDAD).map(([p, v]) => `«${p}» (${v.significa})`).join(", ");
  const a = Object.entries(AVANCE).map(([p, v]) => `${p}: ${v.palabras.map((x) => `«${x}»`).join(", ")}`).join("; ");
  return [
    `- **De dónde sale** cada fila, etapa o decisión: ${o}. «Acordado» siempre nombra la reunión.`,
    `- **Qué le pasa a una propiedad:** ${e}.`,
    `- **Cómo va** algo que se construye o se entrega (cada estado tiene su color y sus palabras): ${a}.`,
    "- Un chip gris nombra al sistema que hace el trabajo («POS · trama T1») o el objeto de un pipeline; «Bloquea» y «No bloquea» dicen si una decisión frena el trabajo.",
    "- No inventes otra palabra ni otro color: copia el chip de la plantilla con la clase que trae (c-ac, c-pr, c-su, c-no, c-ok, c-cur, c-pen, c-roto, c-sist).",
  ].join("\n");
}
