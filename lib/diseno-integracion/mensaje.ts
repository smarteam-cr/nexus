/**
 * lib/diseno-integracion/mensaje.ts — lo PROPIO del mensaje con que se genera una copia del Diseño de la integración
 * (Elías, 4 dic). PURO: así se prueba sin la base. Lo arma lib/diseno-integracion/fuente-principal-server.ts y lo pega
 * lib/artefactos/mensaje.ts (`fuentePrincipal`), que pone la frontera delante.
 *
 * El orden es el peso (Elías: «lo que se habla en esa sesión es lo que se vendió; el demás contexto, para nutrir»):
 *   1. ⭐ LA REUNIÓN INTERNA DE HANDOFF, entera hasta un tope y sin montos: la fuente que manda. La de este proyecto; si no
 *      tiene, la de la empresa por su título (en Cemaco está ligada a otro proyecto), y el bloque lo dice. Si hay una lectura
 *      guardada de «lo comprado», se suma. Sin ninguna, no manda nadie nuevo: va un aviso y el orden de siempre.
 *   2. Lo demás que arma una copia (el handoff escrito, las reuniones elegidas, las notas, la memoria, los otros
 *      documentos): precisa y da detalle; nunca agrega alcance ni cambia el centro del diseño. Lo que el equipo agrega o
 *      corrige para una sección (el recuadro ámbar, los comentarios) es la excepción: es más reciente y gana.
 * Al regenerar una parte, va también EL DOCUMENTO COMO ESTÁ (`bloqueDelDocumentoComoEsta`), para que lo nuevo cuadre.
 */

/** La marca del bloque de la reunión de handoff. Las pruebas la buscan: es lo que dice que esa reunión manda. */
export const MARCA_DE_LA_FUENTE_PRINCIPAL = "⭐ FUENTE PRINCIPAL";

export interface ReunionDeHandoffLeida {
  titulo: string;
  /** `YYYY-MM-DD`. */
  fecha: string;
  /** El texto entero (notas + transcripción, con su tope), ya sin montos. */
  texto: string;
}

/**
 * SIN la reunión de handoff (lo normal en un cliente anterior a esa costumbre): un aviso, no una fuente que manda. Lo pega
 * lib/artefactos/mensaje.ts como nota, y el orden de siempre se queda (las reuniones elegidas son lo principal y el handoff
 * escrito es el límite de lo vendido).
 */
export function avisoSinLaReunionDeHandoff(): string {
  return [
    "=== SIN LA REUNIÓN DE HANDOFF ===",
    "No encontramos la reunión interna de handoff («Sales & Service Handoff») de esta empresa. Lo vendido sale del handoff escrito y de las demás fuentes de este mensaje. Lo que no esté respaldado por una fuente va en `__faltas` o con «⚠️ Por validar»; no inventes alcance.",
  ].join("\n");
}

export function bloqueDeLaFuentePrincipal(reuniones: readonly ReunionDeHandoffLeida[], o: { deLaEmpresa?: boolean } = {}): string {
  if (!reuniones.length) return avisoSinLaReunionDeHandoff();
  return [
    `=== ${MARCA_DE_LA_FUENTE_PRINCIPAL}: LA REUNIÓN INTERNA DE HANDOFF (manda sobre todo lo demás, salvo lo que el equipo agregue o corrija para una sección) ===`,
    "En esta reunión Ventas le contó a Customer Success qué compró el cliente y cómo lo imaginó. Lo que se dice ACÁ manda: qué se integra, qué sistema es dueño de cada dato, qué objeto de HubSpot es el centro, qué se asocia con qué y qué queda para después.",
    "Todo lo demás de este mensaje (el handoff escrito, las reuniones elegidas, las notas, la memoria y los otros documentos) solo PRECISA y da detalle técnico: nunca agrega alcance ni cambia el centro del diseño. La única excepción es lo que el equipo agregue o corrija para una sección (va rotulado así): es más reciente y gana.",
    "Si otra fuente contradice esta reunión, escribe lo que dice esta reunión y suma lo otro como «⚠️ Por validar: …», sin decir de qué reunión salió. Nunca lo resuelvas en silencio.",
    "Es una reunión de PUERTAS ADENTRO: nada de lo que se dijo ahí se le atribuye al cliente, y sus precios no pasan al documento.",
    ...(o.deLaEmpresa
      ? [
          "Esta reunión NO está ligada a este proyecto: la encontramos en la empresa por su título (puede ser de otra venta de la cuenta). Si lo que dice no calza con el handoff escrito de ESTE proyecto, escribe lo que respalden los dos y lo demás como «⚠️ Por validar», y dilo en `__faltas`.",
        ]
      : []),
    "",
    reuniones.map((r) => `### [PUERTAS ADENTRO] ${r.titulo} — ${r.fecha}\n${r.texto.trim()}`).join("\n\n---\n\n"),
  ].join("\n");
}

/** Lo que lleva el documento como está de cada sección, y en total, cuando se regenera una parte (es contexto, no se paga entero). */
export const TOPE_DE_CADA_SECCION_ACTUAL = 6_000;
export const TOPE_DEL_DOCUMENTO_ACTUAL = 40_000;

/** La data de una sección sin lo que es del equipo (`__falta`, `__porQueVacia`…) ni el dibujo de los diagramas. */
function sinLoInterno(data: unknown, prof = 0): unknown {
  if (Array.isArray(data)) return data.map((x) => sinLoInterno(x, prof + 1));
  if (!data || typeof data !== "object") return data;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(data as Record<string, unknown>)) {
    if (k.startsWith("__") || (prof === 0 && k === "diagram")) continue;
    out[k] = sinLoInterno(v, prof + 1);
  }
  return out;
}

/**
 * EL DOCUMENTO COMO ESTÁ (revisión del 4 dic): al regenerar UNA sección (o las comentadas), la IA recibe lo que dicen hoy
 * las DEMÁS, para que lo nuevo cuadre con ellas: la persona de ejemplo, sus números y los nombres de los sistemas son lo
 * único que el documento inventa, y sin esto salía «Luis» donde las demás decían «Ana». Sin lo interno (`__falta`,
 * `__porQueVacia`, los comentarios), con tope por sección y en total. "" si no hay nada escrito.
 */
export function bloqueDelDocumentoComoEsta(secciones: ReadonlyArray<{ label: string; data: unknown }>): string {
  const partes: string[] = [];
  let usado = 0;
  for (const s of secciones) {
    const limpia = sinLoInterno(s.data);
    if (!limpia || typeof limpia !== "object" || !Object.keys(limpia as object).length) continue;
    let json = JSON.stringify(limpia);
    if (json === "{}" || json === "[]") continue;
    if (json.length > TOPE_DE_CADA_SECCION_ACTUAL) json = `${json.slice(0, TOPE_DE_CADA_SECCION_ACTUAL)}… (sigue; se recortó por largo)`;
    const bloque = `--- «${s.label}» ---\n${json}`;
    if (usado + bloque.length > TOPE_DEL_DOCUMENTO_ACTUAL) break;
    partes.push(bloque);
    usado += bloque.length;
  }
  if (!partes.length) return "";
  return [
    "=== EL DOCUMENTO COMO ESTÁ (las demás secciones: NO las reescribas; lo nuevo tiene que cuadrar con esto) ===",
    "Usa la MISMA persona de ejemplo, con sus mismos datos y números, los mismos nombres de los sistemas, objetos y etapas, y los mismos volúmenes. Si una fuente contradice algo de acá, no lo cambies en silencio: dilo en `__faltas` de la sección que regeneras.",
    ...partes,
  ].join("\n");
}

/**
 * La regla de LO QUE FALTA (lib/landing/lo-que-falta.ts) para el modelo: va en el template del diseño, así la lee también
 * la regeneración de una sola sección.
 */
export const REGLA_DE_LO_QUE_FALTA =
  "LO QUE FALTA: cuando las fuentes no alcanzan para una sección (o para una parte de ella), NO lo inventes ni lo rellenes con algo genérico. Escribe lo que sí está respaldado y agrega al JSON la key extra \"__faltas\": un objeto { key de sección: una o dos frases } que diga, concreto, QUÉ dato falta y A QUIÉN preguntárselo (p.ej. \"Falta saber qué sistema manda en las facturas: pregúntaselo a TI de Cemaco.\"; \"Nadie dijo cuántas ventas por día pasan por el POS: pídeselo a operaciones.\"). Una entrada por cada sección a la que le falte algo, también las que quedan vacías; ninguna para las que están completas. La lee solo el equipo, nunca el cliente: en las secciones no escribas «falta», escribe lo que hay.";

/**
 * El pedido de regenerar UNA sección (el botón del recuadro ámbar): qué sección, lo que la versión anterior dijo que
 * faltaba, y lo que agregó la persona, que cuenta como fuente.
 */
export function pedidoDeUnaSeccion(o: { label: string; falta: string | null; contexto: string | null; documento?: string }): string {
  const lineas = [
    `=== REGENERAS SOLO LA SECCIÓN «${o.label}» ===`,
    "Reescríbela entera con todas las fuentes de este mensaje. Las demás secciones no cambian: que lo de esta cuadre con ellas (la persona de ejemplo, sus números y los nombres de los sistemas, tal como están en «EL DOCUMENTO COMO ESTÁ»).",
  ];
  if (o.falta?.trim()) lineas.push(`Lo que la versión anterior dijo que faltaba: ${o.falta.trim()}`);
  if (o.contexto?.trim()) {
    lineas.push(
      "",
      "=== LO QUE AGREGÓ EL EQUIPO PARA ESTA SECCIÓN (es una fuente: úsala; si contradice la reunión de handoff, gana lo del equipo, que es más reciente) ===",
      o.contexto.trim(),
    );
  }
  if (o.documento?.trim()) lineas.push("", o.documento.trim());
  return `${lineas.join("\n")}\n\n`;
}

/**
 * El pedido de «Regenerar con mis comentarios» (el recorrido, 4 dic): SOLO las secciones comentadas, cada una con lo que
 * dijo el equipo al revisarla (lib/recorridos/comentarios.ts). Un comentario corrige («esto está mal», «falta el ERP»):
 * pesa más que la reunión de handoff, que es más vieja, pero no autoriza a inventar lo que nadie dijo.
 */
export function pedidoDeLasSecciones(secciones: readonly { label: string; falta: string | null; comentarios: string }[], documento = ""): string {
  const lineas = [
    `=== REGENERAS SOLO ${secciones.length === 1 ? "LA SECCIÓN" : "ESTAS SECCIONES"}: ${secciones.map((s) => `«${s.label}»`).join(", ")} ===`,
    `Reescribe ${secciones.length === 1 ? "esa sección entera" : "cada una entera"} con todas las fuentes de este mensaje y lo que pidió el equipo al revisarla. Las demás secciones no cambian: que lo de estas cuadre con ellas (la persona de ejemplo, sus números y los nombres de los sistemas).`,
    "Lo que pidió el equipo son correcciones y faltantes: cúmplelos. Si contradicen la reunión de handoff, gana lo del equipo, que es más reciente. Si piden algo que ninguna fuente respalda, no lo inventes: dilo en `__faltas` de esa sección.",
  ];
  for (const s of secciones) {
    lineas.push("", `--- «${s.label}» ---`);
    if (s.falta?.trim()) lineas.push(`Lo que la versión anterior dijo que faltaba: ${s.falta.trim()}`);
    if (s.comentarios.trim()) lineas.push("Lo que pidió el equipo al revisarla:", s.comentarios.trim());
  }
  if (documento.trim()) lineas.push("", documento.trim());
  return `${lineas.join("\n")}\n\n`;
}
