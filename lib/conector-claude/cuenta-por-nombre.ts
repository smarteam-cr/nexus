/**
 * lib/conector-claude/cuenta-por-nombre.ts — la cuenta por su NOMBRE, además de por su id (2026-12-11). PURO (la prueba es
 * ./cuenta-por-nombre.test.ts); se aplica en ./registro-server.ts a toda herramienta que pide `cuenta`.
 *
 * Por qué: medido en producción (5 al 11 dic), casi cada conversación abre con `buscar_cuenta` solo para sacar el id que
 * la persona ya dijo con su nombre («prepárame la reunión con Cemaco Ecuador»). Con esto Claude pasa el nombre y Nexus
 * lo resuelve; si calza con varias, responde cuáles para que Claude pregunte.
 *
 * ⛔ Las reglas:
 *  - El nombre se busca SOLO entre las cuentas que la persona ve (`cuentasQueVe`, la lista de `buscar_cuenta`). El
 *    nombre de una cuenta que no ve responde igual que uno que no existe.
 *  - Si lo pedido TIENE FORMA de id (sin espacios, largo, con números y letras), se trata como id y pasa tal cual a
 *    `laCuenta`, que responde «No existe.» a uno ajeno. La forma decide, nunca la base: así un id de una cuenta ajena y
 *    uno inventado responden lo mismo.
 *  - Con varias que calzan no se elige: se devuelven todas y Claude le pregunta a la persona. Nunca se adivina.
 *  - Se compara por PALABRAS: cada palabra pedida tiene que ser una palabra del nombre o su comienzo («cem» calza con
 *    «Cemaco»; «pali» no calza con «Municipalidad», ni «TEC AE» con «TEC · TAE»). Revisión del 11 dic: con «contiene»,
 *    un pedazo de nombre resolvía a otra cuenta visible sin preguntar.
 *  - ⛔ Para ESCRIBIR (`exacto`), solo el nombre completo resuelve: uno que calza a medias, aunque sea con una sola
 *    cuenta, vuelve como candidata para que la persona confirme. Claude pide la aprobación con el texto que mandó, no
 *    con la cuenta que Nexus elige: una nota no puede caer en otra cuenta que la que la persona aprobó.
 */

export interface CuentaConNombre {
  id: string;
  nombre: string;
}

export type CuentaPorNombre =
  | { tipo: "id" }
  | { tipo: "una"; cuenta: CuentaConNombre }
  | { tipo: "varias"; cuentas: CuentaConNombre[] }
  | { tipo: "ninguna" };

/** Cuántas candidatas se nombran cuando calzan varias. */
export const TOPE_DE_CANDIDATAS = 10;

/** ¿Tiene forma de id? Sin espacios, de 15 caracteres o más, con letras y números (un cuid, un id de fixture largo). */
export function pareceUnId(texto: string): boolean {
  const t = texto.trim();
  return /^[A-Za-z0-9_-]{15,}$/.test(t) && /\d/.test(t) && /[A-Za-z]/.test(t);
}

/** Sin tildes, sin mayúsculas y sin signos: «Cemaco · Costa Rica» y «cemaco costa rica» son lo mismo. */
export function normalizarNombre(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9ñ]+/g, " ")
    .trim();
}

/** ¿Cada palabra pedida es una palabra del nombre o su comienzo? («cemaco ec» calza con «Cemaco · Ecuador»). */
export function calzaPorPalabras(pedida: string, nombre: string): boolean {
  const palabras = normalizarNombre(pedida).split(" ").filter(Boolean);
  if (!palabras.length) return false;
  const delNombre = normalizarNombre(nombre).split(" ").filter(Boolean);
  return palabras.every((p) => delNombre.some((n) => n.startsWith(p)));
}

/**
 * ¿Sirve para BUSCAR (`buscar_cuenta`, el completado de los atajos)? Más suelto que resolver: el texto dentro del nombre
 * (como siempre) o cada palabra dentro de alguna, sin tildes ni signos: «Cemaco Ecuador» encuentra «Cemaco · Ecuador».
 */
export function calzaParaBuscar(texto: string, nombre: string): boolean {
  const palabras = normalizarNombre(texto).split(" ").filter(Boolean);
  if (!palabras.length) return true;
  const n = normalizarNombre(nombre);
  return palabras.every((p) => n.includes(p));
}

/**
 * La cuenta que la persona nombró, entre las que ve. El id exacto lo resuelve antes quien llama (`laCuenta`); acá:
 * con forma de id, «id»; el nombre igual (sin tildes ni signos), esa; si no, las que calzan por palabras
 * (`calzaPorPalabras`). Con `exacto` (las que escriben), una que calza a medias vuelve como candidata, nunca resuelta.
 */
export function cuentaPorNombre(pedida: string, queVe: readonly CuentaConNombre[], opciones: { exacto?: boolean } = {}): CuentaPorNombre {
  if (pareceUnId(pedida)) return { tipo: "id" };
  const buscada = normalizarNombre(pedida);
  if (!buscada) return { tipo: "ninguna" };
  const iguales = queVe.filter((c) => normalizarNombre(c.nombre) === buscada);
  if (iguales.length === 1) return { tipo: "una", cuenta: iguales[0] };
  if (iguales.length > 1) return { tipo: "varias", cuentas: iguales };
  const calzan = queVe.filter((c) => calzaPorPalabras(pedida, c.nombre));
  if (calzan.length === 1 && !opciones.exacto) return { tipo: "una", cuenta: calzan[0] };
  if (calzan.length >= 1) return { tipo: "varias", cuentas: calzan };
  return { tipo: "ninguna" };
}

/** Lo que se le responde a Claude cuando calzan varias (o, para escribir, una a medias): cuáles, con su id, y que pregunte. */
export function mensajeDeVarias(pedida: string, cuentas: readonly CuentaConNombre[]): string {
  if (cuentas.length === 1) {
    const c = cuentas[0];
    return `«${pedida}» no es el nombre exacto de ninguna cuenta tuya; se parece a «${c.nombre}» (id ${c.id}). Para guardar, Nexus necesita la cuenta exacta: confírmale a la persona que es esa y vuelve a llamar con su id.`;
  }
  const lista = cuentas
    .slice(0, TOPE_DE_CANDIDATAS)
    .map((c) => `«${c.nombre}» (id ${c.id})`)
    .join("; ");
  const mas = cuentas.length > TOPE_DE_CANDIDATAS ? ` y ${cuentas.length - TOPE_DE_CANDIDATAS} más (búscalas con buscar_cuenta)` : "";
  return `«${pedida}» calza con ${cuentas.length} cuentas: ${lista}${mas}. Pregúntale a la persona cuál y vuelve a llamar con su id.`;
}

/** Lo que se le responde cuando no calza ninguna: empieza por «No existe.», como una cuenta que no ve. */
export const mensajeDeNinguna = (pedida: string, noExiste: string) =>
  `${noExiste} No veo ninguna cuenta tuya que se llame «${pedida}». Búscala con buscar_cuenta (por una parte del nombre) y usa su id.`;
