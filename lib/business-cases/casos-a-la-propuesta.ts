/**
 * lib/business-cases/casos-a-la-propuesta.ts — los casos aceptados en la preventa, como filas de «Casos de uso» y líneas de
 * la Inversión de la propuesta. PURO (sin base ni red): lo usan el «Generar», «Enviar a la propuesta», el editor y las
 * pruebas.
 *
 * Decisiones de Elías del 2026-12-02 (DECISIONS «La propuesta toma los casos aceptados…»):
 *   1. Los casos aceptados pasan a la propuesta en su orden. Si en la preventa cambian, el editor ofrece «Enviar a la
 *      propuesta»; nada se pisa solo. Cada fila guarda `casoId` y la `huella` de la FUENTE (lo que la preventa decía del
 *      caso al enviarlo): editar la fila a mano no cuenta como novedad.
 *   2. El precio de un caso vive en UNA línea de la Inversión (`caso`), con su mínimo (`minimo`, interno).
 *   3. Precio mínimo = horas × tarifa del segmento, en la moneda de la propuesta. Lo de la venta entera (kickoff, entrega…)
 *      va en una línea propia; lo «sobre lo mismo», en el primer caso que lo trae. La suma es `horasDeLaVenta`.
 */
import { MAX_QUE_HACEMOS, hastaCuatro, pasaElTope, precioMinimo, repartoDeLaVenta, type ActividadDelCaso, type ActividadLigera } from "@/lib/casos-de-uso/armado";
import { formatMonto, parseMonto } from "@/lib/landing/money";
import { contratoDe, gruposDeInversion, montoDeLinea as montoDeLaLinea, type InversionData, type LineaInversion } from "@/lib/landing/inversion";

// ── La fuente: lo que la preventa dice de cada caso (solo lo que puede leer la propuesta) ─────────────────────────────

export interface FuenteDelCaso {
  /** El id del caso en la preventa (`cat-…` o `ia-…`). */
  casoId: string;
  titulo: string;
  /** Para qué le sirve al cliente: la promesa del catálogo o la descripción del caso. */
  detalle: string;
  /** «Qué hacemos»: los nombres curados de sus actividades (nunca los que escribió el agente). */
  hacemos: string[];
  /** «Qué logras»: lo que obtiene según el catálogo. */
  logras: string[];
  /** Por qué se propuso (la razón que escribió la llamada de los casos, la que no lee lo interno). */
  razon: string;
  /** Por qué va después del anterior en el plan. */
  despuesDe: string;
  /** Con qué otros casos se conecta, ya en una frase cada uno. */
  conexiones: string[];
  /** Sus actividades, SOLO para contar horas (los nombres no salen de aquí hacia el cliente). */
  actividades: Pick<ActividadDelCaso, "actividadId" | "veces" | "partes" | "sobreQue">[];
}

/** La key de la sección «Casos de uso» (la misma que `USE_CASES_SECTION_KEY`, que vive junto a Prisma y no llega al editor). */
export const SECCION_DE_CASOS = "casos_de_uso";

/** La línea de la Inversión con lo de la venta entera (kickoff, base del portal, auditorías, entrega). */
export const CASO_COMPARTIDO = "__arranque";
export const CONCEPTO_COMPARTIDO = { es: "Arranque y entrega del proyecto", en: "Project kickoff and delivery" } as const;

// ── Las horas: cada caso con lo suyo, lo de la venta entera aparte ─────────────────────────────────────────────────────

export interface RepartoDeHoras {
  porCaso: Record<string, number>;
  /** Lo que se comparte en toda la venta: va una vez, en su propia línea. */
  compartidas: { horas: number; nombres: string[] };
}

/**
 * Reparte las horas de la venta entre los casos sin contar dos veces lo compartido. La regla vive en UN solo lugar,
 * `repartoDeLaVenta` (lib/casos-de-uso/armado.ts), la misma del total del paso «Casos de uso»: acá solo se ponen los
 * nombres de lo compartido.
 */
export function repartirLasHoras(
  casos: readonly Pick<FuenteDelCaso, "casoId" | "actividades">[],
  porId: ReadonlyMap<string, ActividadLigera>,
): RepartoDeHoras {
  const r = repartoDeLaVenta(casos.map((c) => ({ id: c.casoId, actividades: c.actividades })), porId);
  return { porCaso: r.porCaso, compartidas: { horas: r.compartidas.horas, nombres: r.compartidas.ids.map((id) => porId.get(id)?.nombre ?? id) } };
}

// ── La moneda ─────────────────────────────────────────────────────────────────────────────────────────────────────────

/**
 * La moneda de la propuesta, con la MISMA regla con la que suma la tabla (`gruposDeInversion`): la que declara la
 * Inversión; si no declara, la que dicen sus líneas («₡1.500.000» es CRC); sin nada, USD (la tarifa del segmento está en
 * dólares). Una regla distinta acá marcaba «USD» una propuesta escrita en colones y le apagaba los totales (revisión).
 */
export function monedaDeLaPropuesta(inversion: InversionData | null | undefined): string {
  const declarada = (inversion?.moneda ?? "").trim().toUpperCase();
  if (declarada) return declarada;
  return inversion ? gruposDeInversion(inversion).moneda || "USD" : "USD";
}

/** «4,150» / «4150.5» → 4150 / 4150.5. null si no es UN número positivo. */
export function leerTipoDeCambio(t: string | null | undefined): number | null {
  const r = parseMonto(t ?? "", "");
  if (!r || r === "sucio" || r.min !== r.max || r.min <= 0) return null;
  return r.min;
}

/** Dólares en la moneda de la propuesta, redondeado a la unidad. null = falta el tipo de cambio. */
export function enLaMoneda(usd: number, moneda: string, tipoDeCambio: number | null): number | null {
  if (moneda === "USD") return Math.round(usd);
  if (!tipoDeCambio) return null;
  return Math.round(usd * tipoDeCambio);
}

/** Un monto como lo escribe Ventas en una línea: la cifra sola, con separador de miles («10,500,650»). */
export const cifraDeLinea = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 0 });

// ── La huella ─────────────────────────────────────────────────────────────────────────────────────────────────────────

function fnv1a(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, "0");
}

/** La huella de lo que la preventa dice de un caso, con sus horas: si cambia, el editor ofrece «Enviar a la propuesta». */
export function huellaDelCaso(f: Omit<FuenteDelCaso, "actividades">, horas: number): string {
  return fnv1a(JSON.stringify([f.casoId, f.titulo, f.detalle, f.hacemos, f.logras, f.razon, f.despuesDe, f.conexiones, Math.round(horas * 100)]));
}

// ── Las filas de la sección «Casos de uso» ────────────────────────────────────────────────────────────────────────────

/** Lo que el agente escribió para el cliente sobre un caso (porque-de-los-casos.ts). */
export interface TextosParaElCliente {
  porQue?: string;
  porQueAqui?: string;
  /** «Qué hacemos» en palabras del cliente: las actividades agrupadas en 4 viñetas como mucho. */
  hacemos?: string[];
}

/** Una fila de la sección (el mismo shape que `UseCaseItem` en components/landing/types.ts). */
export interface FilaDeCaso {
  title: string;
  detail: string;
  price: string;
  hacemos?: string[];
  logras?: string[];
  casoId?: string;
  huella?: string;
  porQue?: string;
  porQueAqui?: string;
}

/**
 * Las filas de los casos, en el orden de la preventa. `textos` ausente = el agente no corrió (el «Generar», o falló): las
 * filas quedan sin «Por qué» y el editor ofrece escribirlo. Con `textos` (aunque falte un caso), el agente ya lo intentó:
 * la fila queda con `porQue: ""` y el aviso no vuelve a pedirlo en bucle (revisión).
 */
export function filasDeLosCasos(
  fuentes: readonly Omit<FuenteDelCaso, "actividades">[],
  horas: Readonly<Record<string, number>>,
  textos?: Readonly<Record<string, TextosParaElCliente>>,
  anteriores: readonly FilaDeCaso[] = [],
  lang: "es" | "en" = "es",
): FilaDeCaso[] {
  const intentado = textos !== undefined;
  return fuentes.map((f) => {
    const t = textos?.[f.casoId] ?? {};
    const huella = huellaDelCaso(f, horas[f.casoId] ?? 0);
    // Si esta vez el agente no escribió para este caso, se conserva lo que ya tenía la fila, solo si es de la MISMA fuente:
    // un «Por qué» de antes de que el caso cambiara ya no dice lo mismo.
    const antes = anteriores.find((a) => a.casoId === f.casoId && a.huella === huella);
    // «Qué hacemos» va con 4 viñetas como mucho (`hastaCuatro`): las del agente si vinieron, las de la fila si ya cumplían.
    const cabe = (h: readonly string[] | undefined): h is string[] => !!h?.length && h.length <= MAX_QUE_HACEMOS;
    const hacemosAntes = cabe(antes?.hacemos) ? antes.hacemos : undefined;
    const hacemos = cabe(t.hacemos) ? t.hacemos : (hacemosAntes ?? hastaCuatro(f.hacemos, lang));
    const porQue = (t.porQue ?? antes?.porQue ?? "").trim();
    const porQueAqui = (t.porQueAqui ?? antes?.porQueAqui ?? "").trim();
    return {
      title: f.titulo,
      detail: f.detalle,
      price: "",
      casoId: f.casoId,
      huella,
      ...(hacemos.length ? { hacemos: [...hacemos] } : {}),
      ...(f.logras.length ? { logras: [...f.logras] } : {}),
      // "" = se intentó y no hay (o el vendedor lo borró): cuenta como escrito para el aviso.
      ...(porQue || intentado || antes?.porQue !== undefined ? { porQue } : {}),
      ...(porQueAqui || intentado || antes?.porQueAqui !== undefined ? { porQueAqui } : {}),
    };
  });
}

/**
 * Las filas de la sección después de enviar: las de la preventa en su orden y, al final, las que no vienen de la
 * preventa (el checklist, una escrita a mano). Las de un caso que ya no está aceptado se van.
 */
export function seccionConLosCasos(actuales: readonly FilaDeCaso[], nuevas: readonly FilaDeCaso[], titulosDeLaPreventa: readonly string[]): FilaDeCaso[] {
  const titulos = new Set(titulosDeLaPreventa.map(clave));
  // Una fila vieja sin `casoId` con el título de un caso de la preventa ES ese caso (la escribió el «Generar» de antes).
  const ajenas = actuales.filter((f) => !f.casoId && !titulos.has(clave(f.title)));
  return [...nuevas, ...ajenas];
}

const clave = (t: string | undefined) => (t ?? "").trim().toLowerCase().replace(/\s+/g, " ");

// ── Las líneas de la Inversión ────────────────────────────────────────────────────────────────────────────────────────

export interface PrecioDelCaso {
  casoId: string;
  concepto: string;
  /** El mínimo en la moneda de la propuesta; null = falta el tipo de cambio (o no tiene horas). */
  minimo: number | null;
  detalle?: string;
}

export interface ResultadoDeLasLineas {
  inversion: InversionData;
  /** Líneas que quedaron por debajo de su mínimo (el vendedor las había bajado). */
  bajoElMinimo: string[];
  /** Cuántas líneas tomaron el mínimo nuevo. */
  actualizadas: number;
}

/** ¿El monto de la línea es exactamente el mínimo que se le escribió? (entonces nadie lo cambió a mano). */
function montoEsElMinimo(l: LineaInversion, moneda: string): boolean {
  const m = parseMonto(l.monto ?? "", moneda);
  const min = parseMonto(l.minimo ?? "", moneda);
  return !!m && m !== "sucio" && !!min && min !== "sucio" && m.min === min.min && m.max === min.max;
}

/**
 * Las líneas de servicios con un caso cada una (y la del arranque), en el orden de `precios` y antes de las demás. Una
 * línea se reconoce por `caso`; una de antes, sin `caso`, por su concepto igual al título. El monto:
 *   - línea nueva o sin monto → el mínimo;
 *   - su monto era el mínimo anterior → el mínimo nuevo;
 *   - el vendedor lo cambió → se queda (y si quedó por debajo, se avisa).
 * Las líneas de un caso que ya no está se van; las que no son de ningún caso quedan donde están, después.
 */
export function lineasConLosCasos(inversion: InversionData | null | undefined, precios: readonly PrecioDelCaso[]): ResultadoDeLasLineas {
  const d: InversionData = { ...(inversion ?? {}) };
  const moneda = monedaDeLaPropuesta(d);
  const lineas = [...(d.lineas ?? [])];
  const usadas = new Set<number>();
  const bajoElMinimo: string[] = [];
  let actualizadas = 0;
  const deLosCasos: LineaInversion[] = [];
  for (const p of precios) {
    let i = lineas.findIndex((l, j) => !usadas.has(j) && l?.caso === p.casoId);
    if (i < 0) i = lineas.findIndex((l, j) => !usadas.has(j) && !l?.caso && clave(l?.concepto) === clave(p.concepto));
    const minimo = p.minimo === null ? "" : cifraDeLinea(p.minimo);
    if (i < 0) {
      deLosCasos.push({ concepto: p.concepto, monto: minimo, detalle: p.detalle ?? "", recurrencia: "unica", caso: p.casoId, minimo });
      if (minimo) actualizadas++;
      continue;
    }
    usadas.add(i);
    const l = lineas[i];
    /* Solo se toca el MONTO, y solo si nadie lo cambió: vacío, o igual al mínimo anterior. Una línea cotizada con cantidad
       × precio es del vendedor y se queda entera; el descuento, el precio anual y la cadencia se conservan siempre (antes
       se borraban: reenviar devolvía al cliente el precio sin el descuento — revisión). */
    const calculada = !!(l.precioUnitario ?? "").trim();
    const sinMonto = !(l.monto ?? "").trim() && !calculada;
    const tomaElMinimo = !!minimo && !calculada && (sinMonto || montoEsElMinimo(l, moneda));
    const nueva: LineaInversion = {
      ...l,
      concepto: p.concepto,
      ...(p.detalle !== undefined ? { detalle: p.detalle } : {}),
      caso: p.casoId,
      minimo,
      ...(tomaElMinimo ? { monto: minimo } : {}),
    };
    if (tomaElMinimo && minimo !== (l.monto ?? "").trim()) actualizadas++;
    const cobrado = montoDeLaLinea(nueva, moneda, contratoDe(d));
    if (cobrado.rango && debajoDelMinimo(nueva, moneda, cobrado.rango.min)) bajoElMinimo.push(p.concepto);
    deLosCasos.push(nueva);
  }
  const casos = new Set(precios.map((p) => p.casoId));
  const resto = lineas.filter((l, j) => !usadas.has(j) && !(l?.caso && !casos.has(l.caso)));
  // La moneda DEDUCIDA nunca se escribe como rótulo (DECISIONS «La inversión unificada»): solo la declarada, o USD si la
  // sección no tenía nada escrito (la tarifa del segmento está en dólares).
  const declarada = (d.moneda ?? "").trim();
  const monedaQueQueda = declarada || (sinNadaEscrito(inversion) ? "USD" : undefined);
  return { inversion: { ...d, ...(monedaQueQueda ? { moneda: monedaQueQueda } : {}), lineas: [...deLosCasos, ...resto] }, bajoElMinimo, actualizadas };
}

/** ¿La Inversión no tiene ningún monto escrito? (entonces su moneda puede nacer USD sin contradecir a nadie). */
function sinNadaEscrito(inversion: InversionData | null | undefined): boolean {
  const ls = [...(inversion?.lineas ?? []), ...(inversion?.licencias ?? [])];
  return !ls.some((l) => !!(l?.monto ?? "").trim() || !!(l?.precioUnitario ?? "").trim());
}

/**
 * La moneda en que se pueden escribir los mínimos: la DECLARADA; sin declarar, USD solo si la Inversión no tiene montos.
 * null = hay montos y nadie dijo en qué moneda («$ 10.500.000» puede ser COP): no se escribe un mínimo en dólares al
 * lado, y el editor pide elegir la moneda (revisión: la deducida no puede ser un rótulo).
 */
export function monedaParaLosMinimos(inversion: InversionData | null | undefined): string | null {
  const declarada = (inversion?.moneda ?? "").trim().toUpperCase();
  if (declarada) return declarada;
  return sinNadaEscrito(inversion) ? "USD" : null;
}

/**
 * ¿La línea quedó por debajo de su mínimo? Compara lo que se cobra (con descuento) contra el mínimo. Sin mínimo, o sin un
 * monto legible, no se puede decir: false.
 */
export function debajoDelMinimo(l: LineaInversion | null | undefined, moneda: string, cobrado?: number | null): boolean {
  if (!l || !(l.minimo ?? "").trim()) return false;
  const min = parseMonto(l.minimo, moneda);
  if (!min || min === "sucio") return false;
  let neto = cobrado ?? null;
  if (neto === null) {
    const m = parseMonto(l.monto ?? "", moneda);
    if (!m || m === "sucio") return false;
    neto = m.min;
  }
  return neto < min.min;
}

/** El mínimo de una línea, para decirlo en el editor («mínimo $10,500»). "" si no tiene. */
export function textoDelMinimo(l: LineaInversion | null | undefined, moneda: string): string {
  const min = parseMonto(l?.minimo ?? "", moneda);
  return min && min !== "sucio" ? formatMonto(min.min, moneda) : "";
}

// ── Qué cambió en la preventa desde que se envió ──────────────────────────────────────────────────────────────────────

export interface NovedadesDeLosCasos {
  nuevos: string[];
  cambiados: string[];
  quitados: string[];
  /** Los casos están en otro orden en la preventa. */
  orden: boolean;
  /** Casos ya enviados sin su «Por qué» para el cliente (el «Generar» los escribe sin él). */
  sinPorQue: number;
  /** Casos enviados con más de 4 viñetas en «Qué hacemos» (antes del tope del 2026-12-02): el reenvío los junta. */
  largos?: number;
}

export const hayNovedades = (n: NovedadesDeLosCasos) =>
  n.nuevos.length + n.cambiados.length + n.quitados.length + n.sinPorQue + (n.largos ?? 0) > 0 || n.orden;

/**
 * Lo que la preventa tiene distinto de lo que se envió a la propuesta. Una fila sin `casoId` con el título de un caso de
 * la preventa cuenta como ese caso, pero sin huella: está por actualizar.
 */
export function novedadesDeLosCasos(
  preventa: readonly { casoId: string; titulo: string; huella: string }[],
  filas: readonly FilaDeCaso[],
): NovedadesDeLosCasos {
  const porId = new Map(filas.filter((f) => f.casoId).map((f) => [f.casoId!, f]));
  const porTitulo = new Map(filas.filter((f) => !f.casoId).map((f) => [clave(f.title), f]));
  const nuevos: string[] = [];
  const cambiados: string[] = [];
  const enLaPropuesta: string[] = [];
  let sinPorQue = 0;
  let largos = 0;
  for (const c of preventa) {
    const f = porId.get(c.casoId) ?? porTitulo.get(clave(c.titulo));
    if (!f) {
      nuevos.push(c.titulo);
      continue;
    }
    enLaPropuesta.push(c.casoId);
    if (pasaElTope(f.hacemos)) largos++;
    if (f.huella !== c.huella) cambiados.push(c.titulo);
    // Solo lo que nunca se escribió (el «Generar»): "" es que ya se intentó o el vendedor lo borró a propósito.
    else if (f.porQue === undefined) sinPorQue++;
  }
  const ids = new Set(preventa.map((c) => c.casoId));
  const quitados = filas.filter((f) => f.casoId && !ids.has(f.casoId)).map((f) => f.title);
  // El orden: el de los casos que están en los dos lados.
  const ordenEnLaPropuesta = filas
    .map((f) => f.casoId ?? preventa.find((c) => !porId.has(c.casoId) && clave(c.titulo) === clave(f.title))?.casoId)
    .filter((id): id is string => !!id && enLaPropuesta.includes(id));
  const orden = ordenEnLaPropuesta.join("|") !== enLaPropuesta.join("|");
  return { nuevos, cambiados, quitados, orden, sinPorQue, largos };
}

/** Lo que dice el aviso del editor, en una línea. */
export function textoDeLasNovedades(n: NovedadesDeLosCasos): string {
  const partes: string[] = [];
  const casos = (k: number) => (k === 1 ? "1 caso" : `${k} casos`);
  if (n.nuevos.length) partes.push(`${casos(n.nuevos.length)} ${n.nuevos.length === 1 ? "aceptado que no está" : "aceptados que no están"} en la propuesta`);
  if (n.cambiados.length) partes.push(`${casos(n.cambiados.length)} ${n.cambiados.length === 1 ? "cambió" : "cambiaron"} en la preventa`);
  if (n.quitados.length) partes.push(`${casos(n.quitados.length)} ya no ${n.quitados.length === 1 ? "está aceptado" : "están aceptados"}`);
  if (n.orden && !n.nuevos.length && !n.quitados.length) partes.push("los casos van en otro orden");
  if (n.sinPorQue) partes.push(`${casos(n.sinPorQue)} sin su «Por qué» para el cliente`);
  if (n.largos) partes.push(`${casos(n.largos)} con más de 4 actividades en «Qué hacemos»`);
  return partes.join(" · ");
}

// ── Los precios de los casos, con la tarifa y la moneda ───────────────────────────────────────────────────────────────

/**
 * Los precios mínimos de los casos (y de la línea del arranque, si hay horas compartidas), en la moneda de la propuesta.
 * El arranque va PRIMERO (Elías, 2026-12-02): es el trabajo común con el que empieza el proyecto, no un caso más.
 * `lineasConLosCasos` respeta este orden, así que en la Inversión también queda arriba.
 * Un mínimo es null cuando falta el tipo de cambio o el caso no tiene horas (uno propio sin actividades): la línea nace
 * sin monto y el vendedor lo escribe.
 */
export function preciosDeLosCasos(
  fuentes: readonly Pick<FuenteDelCaso, "casoId" | "titulo">[],
  reparto: RepartoDeHoras,
  o: { usdPorHora: number; moneda: string; tipoDeCambio: number | null; lang?: "es" | "en" },
): PrecioDelCaso[] {
  const minimo = (horas: number) => (horas > 0 ? enLaMoneda(precioMinimo(horas, { usdPorHora: o.usdPorHora }), o.moneda, o.tipoDeCambio) : null);
  const precios: PrecioDelCaso[] = fuentes.map((f) => ({ casoId: f.casoId, concepto: f.titulo, minimo: minimo(reparto.porCaso[f.casoId] ?? 0) }));
  if (reparto.compartidas.horas > 0) {
    precios.unshift({
      casoId: CASO_COMPARTIDO,
      concepto: CONCEPTO_COMPARTIDO[o.lang ?? "es"],
      minimo: minimo(reparto.compartidas.horas),
      detalle: reparto.compartidas.nombres.join(" · "),
    });
  }
  return precios;
}

// ── «Enviar a la propuesta», entero ───────────────────────────────────────────────────────────────────────────────────

/** Lo que devuelve el servidor: la preventa y lo que escribió el agente. La mezcla la hace el editor (`enviarALaPropuesta`). */
export interface LoQueTraeLaPreventa {
  fuentes: Omit<FuenteDelCaso, "actividades">[];
  reparto: RepartoDeHoras;
  usdPorHora: number;
  lang: "es" | "en";
  /** Lo que escribió el agente; ausente si falló (las filas quedan para volver a pedirlo). */
  textos?: Record<string, TextosParaElCliente>;
}

export interface ResumenDelEnvio {
  casos: number;
  conPorQue: number;
  bajoElMinimo: string[];
  actualizadas: number;
  /** Otra moneda sin tipo de cambio: los mínimos no se convierten y las líneas nuevas nacen sin monto. */
  faltaTipoDeCambio: boolean;
  /** La Inversión tiene montos y no dice su moneda: los mínimos no se escriben hasta elegirla. */
  faltaMoneda: boolean;
  moneda: string;
}

/**
 * Las dos secciones con los casos de la preventa, a partir de lo que el editor tiene AHORA. Corre en el editor al llegar
 * la respuesta (y no en el servidor al apretar el botón): lo que el vendedor escribió durante los segundos del agente —un
 * monto, la moneda, el tipo de cambio— entra en la cuenta en vez de perderse (revisión).
 */
export function enviarALaPropuesta(
  t: LoQueTraeLaPreventa,
  casos: { items?: FilaDeCaso[] } | null | undefined,
  inversion: InversionData | null | undefined,
): { casos: { items: FilaDeCaso[] }; inversion: InversionData; resumen: ResumenDelEnvio } {
  const actuales = casos?.items ?? [];
  const elegida = monedaParaLosMinimos(inversion);
  const moneda = elegida ?? monedaDeLaPropuesta(inversion);
  // Sin moneda elegida, ningún mínimo: `enLaMoneda` con otra moneda y sin tipo de cambio da null.
  const tipoDeCambio = !elegida || moneda === "USD" ? null : leerTipoDeCambio(inversion?.tipoDeCambio);
  const filas = filasDeLosCasos(t.fuentes, t.reparto.porCaso, t.textos, actuales, t.lang);
  const items = seccionConLosCasos(actuales, filas, t.fuentes.map((f) => f.titulo));
  const precios = preciosDeLosCasos(t.fuentes, t.reparto, { usdPorHora: t.usdPorHora, moneda: elegida ?? "", tipoDeCambio, lang: t.lang });
  const lineas = lineasConLosCasos(inversion, precios);
  return {
    casos: { ...(casos ?? {}), items },
    inversion: lineas.inversion,
    resumen: {
      casos: filas.length,
      conPorQue: filas.filter((f) => (f.porQue ?? "").trim()).length,
      bajoElMinimo: lineas.bajoElMinimo,
      actualizadas: lineas.actualizadas,
      faltaTipoDeCambio: !!elegida && moneda !== "USD" && !tipoDeCambio,
      faltaMoneda: !elegida,
      moneda,
    },
  };
}
