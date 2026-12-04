/**
 * lib/handoff/lo-comprado.ts — LO COMPRADO de un proyecto, leído de la reunión de handoff Sales→Service (2026-12-03).
 * PURO: sin Prisma, sin red, sin reloj. La base y la llamada a la IA viven en `lo-comprado-server.ts`.
 *
 * ── POR QUÉ EXISTE ───────────────────────────────────────────────────────────
 * Caso Cúprica: en la reunión de handoff Ventas dijo que el cliente compró UN loop (CRM & Sales Foundation, 8 semanas) y
 * que el de ferias «no lo contrataron». El handoff escribió los tres loops de la propuesta, con landing pages y ferias, y
 * el diagnóstico, el kickoff y las etiquetas salieron con todo eso. Elías: «lo que se habla en esa sesión es lo que se
 * vendió; el demás contexto, para nutrir». DECISIONS «Lo vendido manda: la reunión de handoff es la fuente de lo
 * comprado».
 *
 * Tres piezas, una sola regla:
 *  · `esReunionDeHandoff`: qué reunión es la de handoff (el vocabulario único de tipos de reunión).
 *  · la lectura (pedido, respuesta y citas verificadas): qué se compró, qué se ofreció sin comprar y en qué no coincide
 *    el handoff escrito.
 *  · `bloqueDeLoComprado`: el MISMO bloque para el diagnóstico, la Planificación y el cronograma.
 */
import { TITLE_RULES, normalizeTitle } from "@/lib/sessions/session-type";
import { normalizarParaCita } from "@/lib/timeline/limites";

// ─────────────────────────────────────────────────────────────────────────────
// ── QUÉ REUNIÓN ES LA DE HANDOFF ─────────────────────────────────────────────
// ─────────────────────────────────────────────────────────────────────────────

/**
 * ¿El título dice que es la reunión de handoff Sales→Service? La primera regla de título que calza decide (el mismo
 * orden que tipifica las reuniones: «Review del handoff» es un avance). El kickoff NO es la reunión de handoff: ahí ya
 * está el cliente y se habla del plan, no de qué se vendió.
 */
export function esReunionDeHandoff(titulo: string): boolean {
  const t = normalizeTitle(titulo);
  const regla = TITLE_RULES.find((r) => t.includes(r.kw));
  return regla?.type === "handoff";
}

/** Cuánto de cada reunión de handoff se lee (la de Cúprica tiene 19.000 caracteres; una de una hora, unos 60.000). */
export const MAX_REUNION_DE_HANDOFF = 45_000;

/**
 * LA REUNIÓN DE HANDOFF ENTERA: las notas de la reunión y lo que se dijo. El lector de siempre de las reuniones
 * (`fetchTranscriptContent`) entrega solo las notas de Gemini cuando son largas; en Cúprica, la frase que decía que el loop
 * de ferias «no lo contrataron» estaba solo en la transcripción. Si no entra, se corta el medio de la transcripción: el
 * principio (qué se vendió) y el final (qué sigue) quedan.
 */
export function textoEnteroDeLaReunion(notas: string | null, transcripcion: string | null, max: number = MAX_REUNION_DE_HANDOFF): string {
  const n = (notas ?? "").trim();
  const t = (transcripcion ?? "").trim();
  if (!t) return n.slice(0, max);
  const cabeza = `${n ? `${n}\n\n` : ""}**Lo que se dijo (transcripción):**\n`;
  const espacio = max - cabeza.length;
  if (espacio <= 0) return n.slice(0, max);
  if (t.length <= espacio) return cabeza + t;
  const mitad = Math.floor((espacio - 40) / 2);
  return `${cabeza}${t.slice(0, mitad)}\n[… se corta el medio de la reunión …]\n${t.slice(t.length - mitad)}`;
}

/** Como mucho dos: la más reciente primero (si hubo dos, la segunda suele ser la que corrigió a la primera). */
export const MAX_REUNIONES_DE_HANDOFF = 2;

/** Las reuniones de handoff de una lista, la más reciente primero. */
export function reunionesDeHandoff<T extends { title: string; date: number }>(sesiones: readonly T[]): T[] {
  return sesiones
    .filter((s) => esReunionDeHandoff(s.title))
    .sort((a, b) => b.date - a.date)
    .slice(0, MAX_REUNIONES_DE_HANDOFF);
}

/**
 * La regla para el AGENTE DEL HANDOFF: la reunión de handoff va primero, entera, y lo que dice es lo vendido. Las
 * reuniones ya vienen con su encabezado (título y fecha). "" sin reuniones: el mensaje queda como antes.
 */
export function bloqueDeLaReunionDeHandoffParaElHandoff(reuniones: readonly string[]): string {
  if (reuniones.length === 0) return "";
  return [
    "=== LA REUNIÓN DE HANDOFF SALES → SERVICE (FUENTE PRINCIPAL DE LO VENDIDO) ===",
    "En esta reunión Ventas le contó a Customer Success qué compró el cliente. Lo que se dice ACÁ es lo vendido: el alcance contratado, los loops o etapas, los hubs, las licencias y los tiempos salen de esta reunión.",
    "Todo lo demás de este mensaje (la propuesta comercial, la exploración de venta, los tratos de HubSpot, las otras reuniones y las notas) solo NUTRE: da contexto, dolores y detalle, pero NO agrega alcance.",
    "Si otra fuente habla de servicios, loops, etapas, hubs, licencias o entregables que esta reunión dice que no se compraron, o que se ofrecieron y quedaron para después, van en «Fuera de alcance» como «ofrecido, no comprado», nunca en el alcance contratado, las fases, las promesas, las expectativas ni las etiquetas.",
    "",
    reuniones.join("\n\n---\n\n"),
    "",
  ].join("\n");
}

/** El recordatorio del final del mensaje del handoff (el material puede ser largo). */
export const RECORDATORIO_DE_LO_VENDIDO =
  "RECORDATORIO (regla dura): lo vendido es lo que se dijo en LA REUNIÓN DE HANDOFF SALES → SERVICE del inicio. Lo que la propuesta, la exploración de venta u otra reunión ofrecen y esa reunión no da por comprado va en «Fuera de alcance» como «ofrecido, no comprado»: no entra al alcance, a las fases, a los loops del proyecto, a las promesas ni a las etiquetas. Esto vale también para el bloque de los loops de arriba: un loop que esa reunión no da por comprado no es de este proyecto.";

// ─────────────────────────────────────────────────────────────────────────────
// ── LA LECTURA: QUÉ SE COMPRÓ ────────────────────────────────────────────────
// ─────────────────────────────────────────────────────────────────────────────

export interface ItemConCita {
  texto: string;
  cita: string | null;
  /** La cita está en la reunión de handoff (palabra por palabra, con tolerancia a muletillas). */
  citaVerificada: boolean;
}

export interface NoCoincide {
  /** Lo que dice el handoff escrito. */
  enElHandoff: string;
  /** Lo que dice la reunión de handoff. */
  enLaReunion: string;
  cita: string | null;
  citaVerificada: boolean;
}

/** Una etiqueta de hub que la reunión no da por comprada, con su frase. Solo con la frase verificada cuenta. */
export interface HubSinComprar {
  clave: string;
  cita: string | null;
  citaVerificada: boolean;
}

export interface ReunionLeida {
  id: string;
  titulo: string;
  /** `YYYY-MM-DD`. */
  fecha: string;
}

export type LoComprado =
  | { estado: "sin-reunion"; huella: string }
  | {
      estado: "leido";
      huella: string;
      reuniones: ReunionLeida[];
      comprado: ItemConCita[];
      ofrecidoSinComprar: ItemConCita[];
      noCoincide: NoCoincide[];
      /** Las etiquetas de hubs del proyecto que la reunión NO da por compradas (claves de lib/tags/catalog). */
      hubsSinComprar: HubSinComprar[];
      /** ¿Había handoff escrito para comparar? Sin él, `noCoincide` queda vacío. */
      conHandoff: boolean;
      /** La huella de las reuniones leídas, sin el handoff: si la IA falla, lo comprado de la última lectura buena con las
       * MISMAS reuniones sigue valiendo para los generadores (lo comprado sale de la reunión, no del handoff). */
      huellaDeLasReuniones?: string;
    };

/** Lo que lee la IA, ya armado por el servidor. */
export interface EntradaDeLoComprado {
  cliente: string;
  proyecto: string;
  /** Cada reunión con su encabezado y su texto. */
  reuniones: Array<ReunionLeida & { texto: string }>;
  /** El handoff escrito (las secciones de alcance), o "" si no hay. */
  handoff: string;
  /** Las etiquetas de hubs del proyecto: clave y nombre. */
  hubs: Array<{ clave: string; nombre: string }>;
}

export const MODELO_DE_LO_COMPRADO = "claude-haiku-4-5";

const SISTEMA = `Lees la reunión de handoff Sales → Service de un proyecto de Smarteam (agencia de HubSpot) y dices qué compró el cliente. Lo que se dice en esa reunión es lo vendido: manda sobre la propuesta, la exploración y cualquier otra fuente.
Responde SOLO un objeto JSON, sin texto antes ni después, con esta forma:
{"comprado":[{"texto":"…","cita":"…"}],"ofrecidoSinComprar":[{"texto":"…","cita":"…"}],"noCoincide":[{"enElHandoff":"…","enLaReunion":"…","cita":"…"}],"hubsSinComprar":[{"clave":"…","cita":"…"}]}
Reglas:
- "comprado": cada servicio, loop o etapa, licencia o entregable que la reunión da por contratado. "texto" corto (una línea), SIN precios, montos, descuentos ni nombres de personas: lo leen documentos que ve el cliente.
- Los "texto" de "ofrecidoSinComprar" siguen la misma regla: sin precios, montos, descuentos ni nombres de personas.
- "ofrecidoSinComprar": lo que se ofreció o se habló como posible y la reunión dice que NO se compró o que queda para después. Si se habló de varios loops, etapas, fases, paquetes o hubs, pon CADA uno de los que no se contrataron, con lo que incluía (por ejemplo: «Loop 2 · captación en ferias con landing pages»).
- "noCoincide": solo si hay HANDOFF ESCRITO: cada loop, etapa, hub, licencia, entregable o promesa (por ejemplo, una landing page) que el handoff da por contratado, prometido o incluido y que la reunión no da por comprado. "enElHandoff" resume lo que dice el handoff; "enLaReunion", lo que dice la reunión. Solo diferencias CLARAS: si la reunión es confusa o no lo dice, no lo pongas. Sin diferencias, [].
- "hubsSinComprar": de las ETIQUETAS DE HUBS del proyecto, los hubs que la reunión NO da por comprados (ni licencia ni implementación), con la frase de la reunión que lo muestra (por ejemplo, la que dice qué licencias se contrataron, o que ese loop no se compró). Si la reunión no habla de un hub, no lo pongas.
- "cita": una frase copiada TAL CUAL de la reunión (de 8 a 40 palabras): lo que dijo UNA persona, seguido, sin saltar palabras ni juntar lo que dijeron dos personas, y sin el nombre de quien habla; o, si no está en la transcripción, una frase de las notas de la reunión. Copia, no resumas. Sin una frase que lo respalde, no lo pongas.
- No inventes. Escribe en español, con tuteo si te diriges a alguien.`;

const MAX_HANDOFF = 14_000;

/** El tope de la respuesta. Una respuesta cortada por el tope NO se guarda (lo-comprado-server.ts): se reintenta. */
export const MAX_TOKENS_DE_LO_COMPRADO = 4_000;

/** El pedido a la IA (el cuerpo de `messages.create`). */
export function pedidoDeLoComprado(e: EntradaDeLoComprado) {
  const partes = [
    `Cliente: ${e.cliente}`,
    `Proyecto: ${e.proyecto}`,
    "",
    ...e.reuniones.flatMap((r) => [`=== LA REUNIÓN DE HANDOFF «${r.titulo}» (${r.fecha}) ===`, r.texto.slice(0, MAX_REUNION_DE_HANDOFF), ""]),
    e.hubs.length ? `=== ETIQUETAS DE HUBS DEL PROYECTO ===\n${e.hubs.map((h) => `- ${h.clave}: ${h.nombre}`).join("\n")}\n` : "",
    e.handoff.trim() ? `=== HANDOFF ESCRITO (para comparar con la reunión) ===\n${e.handoff.slice(0, MAX_HANDOFF)}` : "=== HANDOFF ESCRITO ===\n(No hay: deja \"noCoincide\" vacío.)",
  ];
  return {
    model: MODELO_DE_LO_COMPRADO,
    max_tokens: MAX_TOKENS_DE_LO_COMPRADO,
    system: SISTEMA,
    messages: [{ role: "user" as const, content: partes.filter((p) => p !== "").join("\n") }],
  };
}

/** El primer objeto JSON balanceado del texto (la IA a veces lo envuelve en un cerco ```). null si no hay. */
export function primerObjeto(texto: string): unknown {
  const ini = texto.indexOf("{");
  if (ini < 0) return null;
  let prof = 0;
  let enCadena = false;
  let escape = false;
  for (let i = ini; i < texto.length; i++) {
    const c = texto[i];
    if (enCadena) {
      if (escape) escape = false;
      else if (c === "\\") escape = true;
      else if (c === '"') enCadena = false;
      continue;
    }
    if (c === '"') enCadena = true;
    else if (c === "{") prof++;
    else if (c === "}" && --prof === 0) {
      try {
        return JSON.parse(texto.slice(ini, i + 1));
      } catch {
        return null;
      }
    }
  }
  return null;
}

const MULETILLAS = new Set(["eh", "em", "este", "ehh", "mmm", "mm", "o", "sea", "digamos", "verdad", "ok", "okay", "ajá", "aja"]);
/** Las palabras que dan vuelta una frase: nunca se saltan (salvo repetidas: «no no lo contrataron»). */
const NEGACIONES = new Set(["no", "nunca", "ni", "sin", "tampoco", "jamas", "nada", "nadie", "ningun", "ninguno", "ninguna"]);
const palabras = (s: string) => normalizarParaCita(s).replace(/[^a-z0-9ñ ]+/g, " ").split(" ").filter(Boolean);

/**
 * ¿La cita está en la reunión? Exacta (normalizada) o palabra por palabra en orden, saltando muletillas y hasta dos
 * palabras de más por cada una de la cita: el modelo copia sin los «eh» y une frases que la transcripción partió.
 * ⛔ Nunca se salta una negación («ellos no lo contrataron» no respalda «ellos lo contrataron»), salvo la repetida, y
 * la cita no puede empezar justo después de una («no lo contrataron» no respalda «lo contrataron»).
 * Una cita de menos de 5 palabras no prueba nada.
 */
export function citaEnLaReunion(cita: string, reunionNormalizada: string[]): boolean {
  const c = palabras(cita).filter((w) => !MULETILLAS.has(w));
  if (c.length < 5) return false;
  const t = reunionNormalizada;
  for (let i = 0; i < t.length; i++) {
    if (t[i] !== c[0]) continue;
    // Una negación justo antes del principio da vuelta la frase citada (si la cita no la trae).
    if (i > 0 && NEGACIONES.has(t[i - 1]) && t[i - 1] !== c[0]) continue;
    let j = 1;
    let k = i + 1;
    let saltos = 0;
    while (j < c.length && k < t.length && saltos <= c.length * 2) {
      if (t[k] === c[j]) j++;
      else if (NEGACIONES.has(t[k]) && t[k] !== t[k - 1]) break;
      else saltos++;
      k++;
    }
    if (j === c.length && saltos <= Math.max(3, c.length)) return true;
  }
  return false;
}

/** Las palabras de las reuniones, una vez, para verificar todas las citas. */
export function palabrasDeLasReuniones(textos: readonly string[]): string[] {
  return textos.flatMap(palabras);
}

const esObjeto = (x: unknown): x is Record<string, unknown> => !!x && typeof x === "object" && !Array.isArray(x);
const str = (x: unknown, max = 400): string => (typeof x === "string" ? x.trim().slice(0, max) : "");

/** Los montos con moneda o «por 3800»: la reunión de handoff es interna y nombra precios; lo que va a los documentos, no. */
const MONTO_EN_EL_TEXTO =
  /\s*(?:\bpor\s+|\bde\s+)?(?:US\$|\$|₡|\bUSD\s?|\bCRC\s?)\s?\d[\d.,]*(?:\s*(?:usd|d[oó]lares|colones))?|\s*\bpor\s+\d{3,}[\d.,]*(?:\s*(?:usd|d[oó]lares|colones))?|\s*\b\d[\d.,]*\s*(?:usd|d[oó]lares|colones)\b/gi;
const NEGOCIACION_EN_EL_TEXTO = /\b(?:descuentos?|precios?|tarifas?|cotizaci[oó]n|pago (?:anual|mensual|adelantado|anticipado)|\d\s?%)/i;

/**
 * El texto de un punto, sin montos ni condiciones de pago: lo leen los generadores de documentos que ve el cliente. El
 * pedido ya lo prohíbe; esto no depende de que la IA obedezca. "" si sin eso no queda nada.
 */
export function sinMontos(texto: string): string {
  const limpio = texto.replace(MONTO_EN_EL_TEXTO, "").replace(/\(\s*\)/g, "").replace(/\s{2,}/g, " ").trim();
  if (NEGOCIACION_EN_EL_TEXTO.test(limpio)) {
    // Una condición de pago sola no es lo comprado: se corta desde ahí (o el punto entero, si empieza así).
    const corte = limpio.search(NEGOCIACION_EN_EL_TEXTO);
    return limpio.slice(0, corte).replace(/[\s,;:(—-]+$/, "").trim();
  }
  return limpio;
}

/* ── Los montos DICHOS (quitarMontos, 4 dic) ──────────────────────────────────────────────────────────────────────
   Una transcripción no escribe «US$3,800»: dice «cinco mil quinientos dólares al mes», «son 3 mil 800 dólares», «el fee es
   de 3.800 mensuales», «el proyecto vale 15 mil» o «15k». Cada forma tiene su patrón, y ninguno toca un número sin una señal
   de plata cerca (moneda, «k» suelta o una palabra de cobro): «10 mil registros», «el 15 de marzo», «la versión 2.3» y «Q4»
   se quedan. Un año (1990-2099, cuatro cifras sin separador) tampoco es plata aunque venga detrás de una palabra de cobro:
   «lo cerramos en 2025», «el presupuesto 2026». «Cuesta 2,000» sí sale (con separador ya no es un año). */
const NUM = String.raw`\d+(?:[.,]\d+)*`;
const ESCALA = String.raw`(?:millones|mill[oó]n|mil)\b`;
const MONEDA_EN_PALABRAS = String.raw`(?:us\s?d[oó]lares|d[oó]lares|d[oó]lar|usd|dls|colones|col[oó]n|quetzales|quetzal|soles|pesos|euros|lempiras|c[oó]rdobas|balboas|gtq|crc|mxn|cop|eur)\b`;
const MONEDA_DELANTE = String.raw`(?:US\$|\$|₡|€|S\/\.?|Q(?=\s?\d{1,3}(?:[.,]\d{3})+\b|\s?\d{4,})|\b(?:USD|CRC|GTQ|PEN|MXN|COP|EUR)\b)`;
const PERIODO = String.raw`(?:(?:al|por|cada)\s+(?:mes|año|ano|trimestre|usuario|licencia)|mensuales|mensual|anuales|anual|de\s+setup|de\s+implementaci[oó]n|(?:\+|m[aá]s)\s?iva)\b`;
/** Una letra del español: `\b` no sirve con «dieciséis» o «veintiún» (la tilde no es una letra para `\b`). */
const LETRA = "a-záéíóúüñ";
const EN_PALABRAS = String.raw`(?<![${LETRA}])(?:un|una|uno|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|once|doce|trece|catorce|quince|dieci[${LETRA}]+|veinte|veinti[${LETRA}]+|treinta|cuarenta|cincuenta|sesenta|setenta|ochenta|noventa|cien|ciento|doscientos|trescientos|cuatrocientos|quinientos|seiscientos|setecientos|ochocientos|novecientos|medio)(?![${LETRA}])`;
/** Una pieza de un número dicho: «3.800», «cinco», «mil». */
const PIEZA = String.raw`(?:(?<![${LETRA}\d])${NUM}|${EN_PALABRAS}|(?<![${LETRA}])${ESCALA})`;
/** Un número dicho entero, con todas sus piezas: «cinco mil quinientos», «3 mil 800», «treinta y cinco mil», «15k». */
const NUMERO_DICHO = String.raw`${PIEZA}(?:[^\S\n]+(?:y[^\S\n]+)?${PIEZA})*(?:[^\S\n]?[kK]\b)?`;
/** Lo que deja un monto al salir: fin de frase, «por usuario», «más IVA»… nunca un sustantivo («15k contactos» se queda). */
const DESPUES_DE_UN_MONTO = String.raw`(?=\s*(?:$|[.,;:!?)\]\n]|por\b|m[aá]s\b|\+|y\b))`;
/** Las palabras de cobro: un número que viene poco después (y no antes de un sustantivo) es plata. Con «vale», «sale en» y
    «cuesta», un número sin moneda es ambiguo, y se prefiere quitarlo: lo lee el cliente. */
const PALABRA_DE_COBRO = String.raw`(?:fee|precios?|costos?|cuestan?|costar[ií]an?|valen?|valdr[ií]an?|sal(?:e|en|i[oó]|dr[ií]a)\s+en|cobr(?:a|an|amos|ar|aron|o|ó|ando)|pag(?:a|an|amos|ar|aron|o|ó|ando)|inversi[oó]n|tarifas?|mensualidad(?:es)?|presupuesto|cotizaci[oó]n|cotiz(?:amos|aron|ó)|cerr(?:amos|aron|ó)\s+en|monto|descuento|suscripci[oó]n|retainer|setup)`;
/**
 * ¿El número que viene detrás de una palabra de cobro es plata? Sí con un período («al mes»), con «mil», «k» o tres cifras.
 * No un año (1990-2099 sin separador), ni uno chico en palabras («el precio de uno y otro»), ni uno chico seguido de «y»
 * («el setup 2 y 3 los hace TI»).
 */
function esPlataTrasElCobro(numero: string, periodo: string, sigue: string): boolean {
  const n = numero.trim();
  if (periodo.trim()) return true;
  if (/^(?:199\d|20\d\d)$/.test(n)) return false;
  const grande = /mil|mill|cien|cientos|[kK]$/i.test(n) || /\d{3}/.test(n.replace(/[.,]/g, ""));
  if (!grande && (!/\d/.test(n) || /^y$/i.test(sigue))) return false;
  return true;
}
/** Lo que queda de una frase de cobro sin su número: «el fee es de» → «el fee es», «sale en» → «sale». */
function sinElNumero(m: string, palabra: string, entre: string, numero: string, periodo: string, sigue: string): string {
  if (!esPlataTrasElCobro(numero, periodo ?? "", sigue ?? "")) return m;
  return `${palabra}${entre}`.replace(/(?:[^\S\n]+(?:de|en|por|a))+$/i, "");
}
type Reemplazo = string | ((m: string, ...grupos: string[]) => string);
const MONTOS_DICHOS: ReadonlyArray<[RegExp, Reemplazo]> = [
  // «US$ 3,800 al mes», «Q15,000», «S/ 1.500», «€500», «USD 5k».
  [new RegExp(String.raw`\s*(?:\b(?:por|de|en)\s+)?${MONEDA_DELANTE}\s?${NUM}(?:\s?(?:${ESCALA}|[kK]\b))?(?:\s*(?:de\s+)?${MONEDA_EN_PALABRAS})?(?:\s*${PERIODO})?`, "gi"), ""],
  /* Un número dicho con su moneda, entero: «5 mil dólares al mes», «2 millones de colones», «cinco mil quinientos dólares al
     mes», «son 3 mil 800 dólares», «quinientos dólares mensuales». */
  [new RegExp(String.raw`\s*(?:\b(?:por|de|en)\s+)?${NUMERO_DICHO}\s*(?:de\s+)?${MONEDA_EN_PALABRAS}(?:\s*${PERIODO})?`, "gi"), ""],
  // «15k», «15k al mes»: la «k» suelta, sin un sustantivo detrás.
  [new RegExp(String.raw`\s*(?:\b(?:por|de|en)\s+)?\b${NUM}\s?[kK]\b(?:\s*${PERIODO})?${DESPUES_DE_UN_MONTO}`, "g"), ""],
  // «el fee es de 3.800 mensuales», «lo cerramos en 15 mil al mes», «cuesta 50 por usuario», «el proyecto vale 15 mil».
  [
    new RegExp(
      String.raw`\b(${PALABRA_DE_COBRO})(?![${LETRA}])((?:[^\S\n]+[^\s\d.,;:!?]+){0,3}?)[^\S\n]+(${NUMERO_DICHO})((?:\s*${PERIODO})?)(?=\s*($|[.,;:!?)\]\n]|por\b|m[aá]s\b|\+|y\b))`,
      "gi",
    ),
    sinElNumero as Reemplazo,
  ],
];

/**
 * Solo los MONTOS fuera, sin cortar nada más: para el texto ENTERO de una reunión que va a un documento que lee el cliente
 * (el diseño de la integración, 4 dic). Además de los escritos (US$, $, ₡, USD, CRC, «por 3800 dólares»), los dichos de viva
 * voz (`MONTOS_DICHOS`). `sinMontos` corta desde la primera palabra de negociación, y eso se comería media transcripción.
 */
export function quitarMontos(texto: string): string {
  // Los dichos primero: son más largos («US$3,800 al mes» sale entero, con su «al mes»).
  let t = texto;
  for (const [re, por] of MONTOS_DICHOS) t = typeof por === "string" ? t.replace(re, por) : t.replace(re, por);
  t = t.replace(MONTO_EN_EL_TEXTO, "");
  return t.replace(/\(\s*\)/g, "").replace(/[ \t]{2,}/g, " ").replace(/[ \t]+([.,;:!?])/g, "$1");
}

function items(x: unknown, reunion: string[]): ItemConCita[] {
  if (!Array.isArray(x)) return [];
  const out: ItemConCita[] = [];
  for (const it of x.slice(0, 12)) {
    const texto = esObjeto(it) ? str(it.texto, 240) : str(it, 240);
    if (!texto) continue;
    const cita = esObjeto(it) ? str(it.cita, 600) || null : null;
    out.push({ texto, cita, citaVerificada: !!cita && citaEnLaReunion(cita, reunion) });
  }
  return out;
}

/**
 * La respuesta de la IA, leída y con las citas verificadas. `hubs` son las claves de hubs del proyecto: un
 * `hubsSinComprar` que no esté ahí se descarta. Un `noCoincide` sin handoff escrito se descarta. Nunca tira.
 */
export function leerLoComprado(
  textoDeLaRespuesta: string,
  ctx: { huella: string; reuniones: Array<ReunionLeida & { texto: string }>; hubs: readonly string[]; conHandoff: boolean },
): LoComprado {
  const o = primerObjeto(textoDeLaRespuesta);
  const r = esObjeto(o) ? o : {};
  const reunion = palabrasDeLasReuniones(ctx.reuniones.map((x) => x.texto));
  const noCoincide: NoCoincide[] = [];
  if (ctx.conHandoff && Array.isArray(r.noCoincide)) {
    for (const it of r.noCoincide.slice(0, 10)) {
      if (!esObjeto(it)) continue;
      const enElHandoff = str(it.enElHandoff, 300);
      const enLaReunion = str(it.enLaReunion, 300);
      if (!enElHandoff) continue;
      const cita = str(it.cita, 600) || null;
      noCoincide.push({ enElHandoff, enLaReunion, cita, citaVerificada: !!cita && citaEnLaReunion(cita, reunion) });
    }
  }
  const delProyecto = new Set(ctx.hubs);
  const hubsSinComprar: HubSinComprar[] = [];
  for (const h of Array.isArray(r.hubsSinComprar) ? r.hubsSinComprar : []) {
    const clave = esObjeto(h) ? str(h.clave, 60) : str(h, 60);
    if (!delProyecto.has(clave) || hubsSinComprar.some((x) => x.clave === clave)) continue;
    const cita = esObjeto(h) ? str(h.cita, 600) || null : null;
    hubsSinComprar.push({ clave, cita, citaVerificada: !!cita && citaEnLaReunion(cita, reunion) });
  }
  return {
    estado: "leido",
    huella: ctx.huella,
    reuniones: ctx.reuniones.map(({ id, titulo, fecha }) => ({ id, titulo, fecha })),
    comprado: items(r.comprado, reunion),
    ofrecidoSinComprar: items(r.ofrecidoSinComprar, reunion),
    noCoincide,
    hubsSinComprar,
    conHandoff: ctx.conHandoff,
  };
}

/** Lo guardado en la corrida, leído con cuidado (una corrida vieja o rota no rompe nada). null si no sirve. */
export function leerLoCompradoGuardado(v: unknown): LoComprado | null {
  if (!esObjeto(v) || typeof v.huella !== "string") return null;
  if (v.estado === "sin-reunion") return { estado: "sin-reunion", huella: v.huella };
  if (v.estado !== "leido" || !Array.isArray(v.reuniones)) return null;
  const arr = <T>(x: unknown): T[] => (Array.isArray(x) ? (x as T[]) : []);
  return {
    estado: "leido",
    huella: v.huella,
    reuniones: arr<ReunionLeida>(v.reuniones),
    comprado: arr<ItemConCita>(v.comprado),
    ofrecidoSinComprar: arr<ItemConCita>(v.ofrecidoSinComprar),
    noCoincide: arr<NoCoincide>(v.noCoincide),
    // Una lectura vieja guardaba solo la clave, sin frase: no cuenta.
    hubsSinComprar: arr<unknown>(v.hubsSinComprar).flatMap((h): HubSinComprar[] =>
      typeof h === "string" ? [{ clave: h, cita: null, citaVerificada: false }] : esObjeto(h) && typeof h.clave === "string" ? [h as unknown as HubSinComprar] : [],
    ),
    conHandoff: v.conHandoff === true,
    ...(typeof v.huellaDeLasReuniones === "string" ? { huellaDeLasReuniones: v.huellaDeLasReuniones } : {}),
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// ── LO QUE VE EL CS Y LO QUE LEEN LOS GENERADORES ────────────────────────────
// ─────────────────────────────────────────────────────────────────────────────

/** Las claves de los hubs que la reunión no da por comprados, con su frase verificada. Las demás no cuentan. */
export function hubsSinComprarVerificados(lc: LoComprado | null): string[] {
  return lc?.estado === "leido" ? lc.hubsSinComprar.filter((h) => h.citaVerificada).map((h) => h.clave) : [];
}

/**
 * Las etiquetas del proyecto que SÍ son frentes del documento: sin los hubs que la reunión de handoff no da por comprados
 * (con frase verificada). La usan el diagnóstico y la Planificación, para que los dos digan lo mismo.
 */
export function etiquetasQueCuentan(tags: readonly string[], lc: LoComprado | null): string[] {
  const fuera = new Set(hubsSinComprarVerificados(lc));
  return tags.filter((t) => !fuera.has(t));
}

/**
 * ¿Hay que avisarle al CS? Cuando el handoff no coincide con lo comprado o el proyecto tiene etiquetas de hubs que no se
 * compraron, SIEMPRE con una frase de la reunión que lo respalde (en Cúprica, «tres licencias C6» era la transcripción
 * confundida, no una diferencia). Sin reunión de handoff no avisa: Desarrollo, Web y los proyectos viejos no la tienen, y
 * el aviso fijo en todos ellos era ruido (revisión del 2026-12-03).
 */
export function hayQueAvisar(lc: LoComprado | null): boolean {
  if (!lc || lc.estado !== "leido") return false;
  return lc.noCoincide.some((x) => x.citaVerificada) || hubsSinComprarVerificados(lc).length > 0;
}

/** ¿El bloque de lo comprado limita a los generadores? (Si no, el aviso no puede decir que se genera solo sobre lo comprado.) */
export function limitaALosGeneradores(lc: LoComprado | null): boolean {
  return bloqueDeLoComprado(lc, "diagnosis") !== "";
}

/** Para quién se arma el bloque: cambia solo la última línea de la regla. */
export type LectorDeLoComprado = "diagnosis" | "planning" | "timeline" | "integration-design";

const QUE_NO_HACER: Record<LectorDeLoComprado, string> = {
  diagnosis:
    "Los retos, las causas, los objetivos y las acciones del informe salen SOLO de lo comprado. Lo que las reuniones, la exploración, la propuesta o el handoff mencionan fuera de esto no entra como reto, objetivo ni acción; si es importante para el cliente, a lo sumo una línea como oportunidad para después.",
  planning:
    "Lo que se configura, se construye y se capacita en este plan sale SOLO de lo comprado. Lo que las reuniones, el diagnóstico, la exploración o el handoff mencionan fuera de esto no entra al plan; a lo sumo, una línea como oportunidad para después.",
  timeline:
    "Las fases y las tareas salen SOLO de lo comprado. No armes fases ni tareas para lo ofrecido sin comprar, aunque una reunión lo mencione.",
  // El diseño de la integración (4 dic): lo que se integra sale de lo comprado.
  "integration-design":
    "Las tramas, los objetos y lo que cambia salen SOLO de lo comprado. Lo ofrecido sin comprar va, a lo sumo, en la fase 2; nunca como una trama de la primera entrega.",
};

/**
 * ⭐ EL BLOQUE COMPARTIDO de los tres generadores. Solo con lo que tiene cita verificada: lo que la IA no pudo respaldar
 * con una frase de la reunión se le muestra al CS, pero no limita a nadie. "" si no hay nada que decir (sin reunión de
 * handoff, o sin nada verificado): el mensaje queda como antes.
 */
export function bloqueDeLoComprado(lc: LoComprado | null, lector: LectorDeLoComprado): string {
  if (!lc || lc.estado !== "leido") return "";
  const paraElDocumento = (xs: ItemConCita[]) => xs.filter((i) => i.citaVerificada).map((i) => ({ ...i, texto: sinMontos(i.texto) })).filter((i) => i.texto);
  const comprado = paraElDocumento(lc.comprado);
  const sinComprar = paraElDocumento(lc.ofrecidoSinComprar);
  if (comprado.length === 0 && sinComprar.length === 0) return "";
  const reunion = lc.reuniones.map((r) => `«${r.titulo}» (${r.fecha})`).join(" y ");
  const lineas = [`=== LO QUE EL CLIENTE COMPRÓ (LÍMITE: este documento trabaja SOLO sobre esto) ===`, `Según la reunión de handoff Sales → Service ${reunion}, que manda sobre la propuesta, la exploración y las demás reuniones:`];
  if (comprado.length) lineas.push("Lo comprado:", ...comprado.map((i) => `- ${i.texto}`));
  if (sinComprar.length) lineas.push("Lo que se ofreció y NO se compró (fuera de este proyecto):", ...sinComprar.map((i) => `- ${i.texto}`));
  lineas.push(QUE_NO_HACER[lector]);
  return lineas.join("\n");
}

/**
 * El bloque de lo comprado DESPUÉS del de lo vendido del cronograma (los límites y los casos de la propuesta,
 * lib/timeline/lo-vendido.ts), que no cambia. `inicio` es lo que va antes cuando no hay bloque de lo vendido (el detalle
 * pega su bloque sin separador). Sin lo comprado, el de lo vendido queda igual, byte a byte.
 */
export function conLoComprado(bloqueDeLoVendido: string | null, loComprado: string, inicio = ""): string | null {
  if (!loComprado) return bloqueDeLoVendido;
  return bloqueDeLoVendido ? `${bloqueDeLoVendido}\n\n${loComprado}` : `${inicio}${loComprado}`;
}
