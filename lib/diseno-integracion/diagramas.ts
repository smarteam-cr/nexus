/**
 * lib/diseno-integracion/diagramas.ts — LOS TRES DIAGRAMAS DEL DISEÑO DE LA INTEGRACIÓN, de la especificación a la
 * geometría (2026-12-04, etapa 1 de docs/diseno-de-integracion-plan.md). PURO: lo usan la pantalla, el enlace del cliente,
 * el PDF y las pruebas, y da siempre el mismo dibujo para la misma especificación.
 *
 * El agente nunca dibuja (DECISIONS «Motor de diagramas en las landings»): escribe una especificación de puro texto y este
 * módulo la vuelve cajas, flechas y rótulos con coordenadas. El SVG lo pinta `components/landing/diseno-integracion/
 * DiagramaSvg.tsx`, sin JS, así que sale igual en el PDF (el `DiagramStatic` de hoy pone las cajas en círculo cuando nadie
 * las movió; acá no hay posiciones guardadas que perder).
 *
 *   · LA HISTORIA de una compra: zonas por etapa (filas), cada paso con el color de su sistema, flechas entre pasos, lo
 *     roto en rojo punteado y lo a medias en ámbar, y la vuelta al inicio por fuera (como «Integración TAE»).
 *   · EL MODELO DE OBJETOS: el objeto central al medio y los demás alrededor, con la cardinalidad en cada punta.
 *   · LA SECUENCIA de una trama: una columna por sistema y los mensajes de arriba abajo, las respuestas punteadas.
 *
 * Las hojas de la especificación son texto a propósito: `coerceToSchema` coacciona todo lo demás a "".
 */

// ── La especificación (lo que escribe el agente o la persona) ─────────────────────────────────────────────────────

export interface PasoDeLaHistoria {
  /** El número del paso («1», «2»…): es como lo nombran las flechas. */
  n: string;
  /** La etapa (la fila): «La compra», «El negocio, en HubSpot». */
  zona: string;
  /** El sistema que lo hace (da el color): «POS», «HubSpot». La persona de ejemplo también puede ser un sistema. */
  sistema: string;
  titulo: string;
  detalle: string;
}

/** Una flecha entre dos pasos, por su número. */
export interface CaminoDeLaHistoria {
  de: string;
  a: string;
  /** Cómo está hoy: «roto», «a medias» o vacío (funciona, o se construye así). */
  estado: string;
  /** Lo que se dice sobre la flecha («la venta, para facturar»). */
  rotulo: string;
}

export interface EspecificacionDeLaHistoria {
  persona: string;
  pasos: PasoDeLaHistoria[];
  caminos: CaminoDeLaHistoria[];
}

export interface ObjetoDelModelo {
  nombre: string;
  /** «estándar» o «personalizado». */
  tipo: string;
  /** La propiedad que lo identifica: «dpi (única)». */
  llave: string;
  /** Otros campos, en una línea. */
  campos: string;
  /** El registro de la persona de ejemplo («Compra #48213»). */
  ejemplo: string;
  /** «sí» en el objeto central. */
  centro: string;
}

export interface AsociacionDelModelo {
  de: string;
  a: string;
  /** Cuántos del lado de `de`: «1», «N», «0..1». */
  cardinalidad_de: string;
  cardinalidad_a: string;
  verbo: string;
}

export interface EspecificacionDelModelo {
  objetos: ObjetoDelModelo[];
  asociaciones: AsociacionDelModelo[];
}

export interface MensajeDeLaSecuencia {
  de: string;
  a: string;
  texto: string;
  /** «sí» si es la respuesta a un mensaje (va punteada). */
  respuesta: string;
}

export interface EspecificacionDeLaSecuencia {
  participantes: string[];
  mensajes: MensajeDeLaSecuencia[];
}

// ── La geometría (lo que pinta el SVG) ────────────────────────────────────────────────────────────────────────────

export type Tono = "persona" | "hubspot" | "centro" | "sistema-1" | "sistema-2" | "sistema-3" | "sistema-4" | "sistema-5" | "neutro";
export type EstadoDelCamino = "ok" | "roto" | "a-medias" | "vuelta";

export interface Caja {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  tono: Tono;
  /** Las primeras `titulo` líneas (una si no se dice) van en negrita: es el título de la caja. */
  lineas: string[];
  /** Cuántas líneas ocupa el título (el de un paso de la historia puede ir en dos). */
  titulo?: number;
  numero?: string;
  punteada?: boolean;
  /** Las líneas que van en letra de código (las llaves y los campos del modelo). */
  codigo?: number[];
}

export interface Linea {
  /** Los puntos, en orden: un camino con codos rectos. */
  puntos: { x: number; y: number }[];
  estado: EstadoDelCamino;
  flecha: boolean;
  punteada: boolean;
}

export interface Rotulo {
  x: number;
  y: number;
  texto: string;
  /** Desde dónde se ancla el texto. */
  ancla: "start" | "middle" | "end";
  tipo: "zona" | "camino" | "cardinalidad" | "verbo" | "mensaje";
  estado?: EstadoDelCamino;
}

export interface Banda {
  x: number;
  y: number;
  w: number;
  h: number;
  /** Las de HubSpot se tiñen apenas. */
  hubspot: boolean;
}

export interface Geometria {
  ancho: number;
  alto: number;
  bandas: Banda[];
  lineas: Linea[];
  cajas: Caja[];
  rotulos: Rotulo[];
  /** Los sistemas y su tono, en el orden en que aparecen: la leyenda. */
  leyenda: { sistema: string; tono: Tono }[];
}

/** Un rectángulo: lo que ocupa una caja o un rótulo. */
export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** El ancho de un carácter de un rótulo (letra de 12 px; en negrita, un poco más). Medido holgado: mejor que sobre aire. */
export const anchoDeLetraDelRotulo = (r: Pick<Rotulo, "tipo" | "estado">) =>
  r.tipo === "zona" ? 7.2 : r.tipo === "cardinalidad" || (r.estado && r.estado !== "ok") ? 7.3 : 6.7;

/** Lo que ocupa un rótulo en el dibujo (aproximado por el largo del texto): con esto se mira que no pise una caja. */
export function cajaDelRotulo(r: Rotulo): Rect {
  const w = r.texto.length * anchoDeLetraDelRotulo(r);
  const x = r.ancla === "start" ? r.x : r.ancla === "end" ? r.x - w : r.x - w / 2;
  return { x, y: r.y - 11, w, h: 14 };
}

/** ¿Se tocan dos rectángulos? (con `margen` de aire alrededor del primero). */
export const seTocan = (a: Rect, b: Rect, margen = 0) =>
  a.x - margen < b.x + b.w && a.x + a.w + margen > b.x && a.y - margen < b.y + b.h && a.y + a.h + margen > b.y;

/** ¿Cae el rectángulo entero adentro del dibujo? */
export const adentroDelDibujo = (r: Rect, ancho: number, alto: number) => r.x >= 0 && r.y >= 0 && r.x + r.w <= ancho && r.y + r.h <= alto;

/**
 * El primer lugar de los candidatos donde el rótulo (uno o varios renglones) no pisa ninguna caja ni otro rótulo y queda
 * adentro del dibujo; corrido de lado si se sale por un borde. Si ninguno sirve, el primero (corrido adentro).
 */
function ubicarRotulos(
  candidatos: readonly Rotulo[][],
  cajas: readonly Rect[],
  yaPuestos: readonly Rotulo[],
  ancho: number,
  alto: number,
): Rotulo[] {
  const corrido = (rs: readonly Rotulo[]): Rotulo[] => {
    const bb = rs.map(cajaDelRotulo);
    const izq = Math.min(...bb.map((b) => b.x));
    const der = Math.max(...bb.map((b) => b.x + b.w));
    const dx = izq < 4 ? 4 - izq : der > ancho - 4 ? ancho - 4 - der : 0;
    return dx ? rs.map((r) => ({ ...r, x: Math.round(r.x + dx) })) : [...rs];
  };
  const puestos = yaPuestos.map(cajaDelRotulo);
  const sirve = (rs: readonly Rotulo[]) =>
    rs.every((r) => {
      const b = cajaDelRotulo(r);
      return adentroDelDibujo(b, ancho, alto) && !cajas.some((c) => seTocan(b, c, 2)) && !puestos.some((p) => seTocan(b, p, 1));
    });
  for (const c of candidatos) {
    const rs = corrido(c);
    if (sirve(rs)) return rs;
  }
  return corrido(candidatos[0] ?? []);
}

const limpio = (s: string | null | undefined) => (s ?? "").replace(/\s+/g, " ").trim();
const clave = (s: string) => limpio(s).toLowerCase();
export const esHubspot = (sistema: string) => /hub\s*spot/i.test(sistema);
const esSi = (s: string) => /^(s[ií]|true|1|x)$/i.test(limpio(s));

/** Cuántos caracteres caben en una línea de un ancho dado (letra de 13 px: unos 7 px por carácter). */
export const caracteresPorLinea = (ancho: number, px = 7) => Math.max(8, Math.floor(ancho / px));

/** Parte un texto en líneas de hasta `max` caracteres, por palabras, con un tope de líneas (la última con «…»). */
export function partirConTope(texto: string, max: number, tope: number): string[] {
  const palabras = limpio(texto).split(" ").filter(Boolean);
  const lineas: string[] = [];
  let actual = "";
  for (const p of palabras) {
    const prueba = actual ? `${actual} ${p}` : p;
    if (prueba.length <= max) actual = prueba;
    else {
      if (actual) lineas.push(actual);
      actual = p.length > max ? `${p.slice(0, max - 1)}…` : p;
    }
  }
  if (actual) lineas.push(actual);
  if (lineas.length <= tope) return lineas;
  const corte = lineas.slice(0, tope);
  const ultima = corte[tope - 1];
  corte[tope - 1] = ultima.length >= max ? `${ultima.slice(0, max - 1)}…` : `${ultima}…`;
  return corte;
}

const TONOS_DE_SISTEMA: Tono[] = ["sistema-1", "sistema-2", "sistema-3", "sistema-4", "sistema-5"];

/**
 * El tono de cada sistema, en el orden en que aparece: HubSpot siempre el suyo, la persona de ejemplo el suyo, y los demás
 * reparten los cinco tonos (del sexto en adelante, neutro).
 */
export function tonosDeLosSistemas(sistemas: readonly string[], persona: string): Map<string, Tono> {
  const out = new Map<string, Tono>();
  let i = 0;
  for (const s of sistemas) {
    const k = clave(s);
    if (!k || out.has(k)) continue;
    if (esHubspot(s)) out.set(k, "hubspot");
    else if (persona && k === clave(persona)) out.set(k, "persona");
    else out.set(k, TONOS_DE_SISTEMA[i++] ?? "neutro");
  }
  return out;
}

/** Cómo lee el estado de un camino de la historia («Roto», «No funciona», «Parcial»…). La misma regla para el diagrama y para
 *  lo que cuenta el recorrido (lib/diseno-integracion/recorrido.ts): si no, uno lo pintaba roto y el otro no lo nombraba. */
export const estadoDe = (s: string): EstadoDelCamino => {
  const k = clave(s);
  if (k.startsWith("roto") || k === "no funciona") return "roto";
  if (k.startsWith("a medias") || k === "parcial" || k === "a-medias") return "a-medias";
  return "ok";
};

// ── La historia ───────────────────────────────────────────────────────────────────────────────────────────────────

export const MEDIDAS_DE_LA_HISTORIA = {
  /** El alto es el MÍNIMO: con un título de dos líneas, las cajas de ese renglón crecen juntas. */
  caja: { w: 220, h: 76 },
  /** Separación entre columnas (por ahí corren las flechas cortas, con su rótulo encima). */
  huecoX: 84,
  /** Alto de una zona y separación entre zonas. */
  zona: { alto: 172, hueco: 28 },
  /** Margen a la izquierda (deja la calle de la vuelta) y arriba (el rótulo de la zona). */
  margen: { izq: 64, der: 32, arriba: 24 },
  /** Dónde arranca la caja dentro de su zona. */
  cajaEnLaZona: 56,
  /** Lo que queda debajo de las cajas, dentro de la zona (por ahí salen las flechas que bajan y la vuelta). */
  bajoLasCajas: 40,
  /**
   * Cuántos pasos caben en un renglón de una zona: con más, la zona sigue en otro renglón. Tres columnas miden 924, y el
   * PDF tiene unos 934 de ancho útil: así el dibujo nunca se achica en el papel (con cinco columnas la letra bajaba a 8).
   */
  columnasPorRenglon: 3,
  /** Lo que baja cada renglón extra de una zona (la caja y el hueco por donde corren las flechas). */
  renglon: 136,
  /** El alto de una línea de texto en una caja (lo usa DiagramaSvg). */
  linea: 17,
} as const;

/** El alto que necesita una caja con `n` líneas (las centra DiagramaSvg, de a 17): nunca menos que el de la medida. */
export const altoDeLaCaja = (n: number, minimo: number = MEDIDAS_DE_LA_HISTORIA.caja.h) =>
  Math.max(minimo, (Math.max(1, n) - 1) * MEDIDAS_DE_LA_HISTORIA.linea + 13 + 30);

/** El número con que se nombra un paso (el escrito o, sin él, su posición): es como lo nombran las flechas. */
const numeroDelPaso = (p: PasoDeLaHistoria, i: number) => limpio(p.n) || String(i + 1);

/** Los números que se repiten entre los pasos que se dibujan (con título). Las flechas van al PRIMER paso con ese número. */
export function numerosRepetidos(pasos: readonly PasoDeLaHistoria[]): string[] {
  const vistos = new Set<string>();
  const repetidos = new Set<string>();
  pasos
    .filter((p) => limpio(p.titulo))
    .forEach((p, i) => {
      const n = numeroDelPaso(p, i);
      if (vistos.has(n)) repetidos.add(n);
      vistos.add(n);
    });
  return [...repetidos];
}

/** El número de un paso nuevo: el siguiente al MAYOR que ya existe (quitar el 2 de 1, 2 y 3 no hace nacer otro 3). */
export function numeroDelPasoNuevo(pasos: readonly Pick<PasoDeLaHistoria, "n">[]): string {
  const numeros = pasos.map((p) => Number.parseInt(limpio(p.n), 10)).filter((n) => Number.isFinite(n));
  return String(Math.max(pasos.length, ...numeros) + 1);
}

/**
 * La historia como geometría. Fila = zona (en el orden en que aparece), columna = el orden del paso dentro de su zona; una
 * zona con más de `columnasPorRenglon` pasos sigue en otro renglón, dentro de la misma franja. El título de un paso usa
 * hasta dos líneas antes de cortarse, y las cajas de un renglón crecen juntas si alguna lo necesita. Las flechas
 * (`caminos`): en el mismo renglón, recta; hacia un renglón de abajo, baja por el hueco y entra por arriba; hacia uno de
 * arriba (la vuelta), sale por abajo y corre por la calle de afuera, a la izquierda. El rótulo de una flecha nunca pisa una
 * caja ni se sale del dibujo: en una flecha corta va encima, partido en renglones que caben en el hueco. Los pasos sin
 * etapa van todos a UNA zona, «Sin etapa». Si dos pasos tienen el mismo número, las flechas van al primero (el editor lo
 * avisa, `numerosRepetidos`).
 */
export function geometriaDeLaHistoria(spec: EspecificacionDeLaHistoria): Geometria {
  const M = MEDIDAS_DE_LA_HISTORIA;
  const pasos = (spec.pasos ?? []).filter((p) => limpio(p.titulo));
  if (!pasos.length) return { ancho: 0, alto: 0, bandas: [], lineas: [], cajas: [], rotulos: [], leyenda: [] };
  const zonaDe = (p: PasoDeLaHistoria) => limpio(p.zona) || "Sin etapa";
  const zonas: string[] = [];
  for (const p of pasos) if (!zonas.some((z) => clave(z) === clave(zonaDe(p)))) zonas.push(zonaDe(p));
  const filaDe = (p: PasoDeLaHistoria) => Math.max(0, zonas.findIndex((z) => clave(z) === clave(zonaDe(p))));
  const enLaZona = new Map<PasoDeLaHistoria, number>();
  const usadas = zonas.map(() => 0);
  for (const p of pasos) {
    const f = filaDe(p);
    enLaZona.set(p, usadas[f]++);
  }
  const C = M.columnasPorRenglon;
  const columnas = Math.min(C, Math.max(...usadas));
  const renglones = usadas.map((u) => Math.max(1, Math.ceil(u / C)));
  const huecoEntreRenglones = M.renglon - M.caja.h;

  // El texto de cada caja: el título en hasta dos líneas, el detalle en hasta dos.
  const textoDe = new Map<PasoDeLaHistoria, { titulo: string[]; lineas: string[] }>();
  for (const p of pasos) {
    const titulo = partirConTope(p.titulo, caracteresPorLinea(M.caja.w - 40, 7.4), 2);
    textoDe.set(p, { titulo, lineas: [...titulo, ...partirConTope(p.detalle, caracteresPorLinea(M.caja.w - 24, 6.6), 2)] });
  }
  // El alto de cada renglón de cada zona: el de su caja más alta.
  const altos: number[][] = zonas.map((_, f) => Array.from({ length: renglones[f] }, () => M.caja.h));
  for (const p of pasos) {
    const f = filaDe(p);
    const k = Math.floor((enLaZona.get(p) ?? 0) / C);
    altos[f][k] = Math.max(altos[f][k], altoDeLaCaja(textoDe.get(p)!.lineas.length));
  }
  const altoDeLaZona = (f: number) => M.cajaEnLaZona + altos[f].reduce((a, h) => a + h, 0) + (renglones[f] - 1) * huecoEntreRenglones + M.bajoLasCajas;
  // Dónde arranca cada zona y cuál es su primer renglón (contando los de todas las zonas de arriba).
  const yZonas: number[] = [];
  const primerRenglon: number[] = [];
  let y = M.margen.arriba;
  let r = 0;
  zonas.forEach((_, f) => {
    yZonas.push(y);
    primerRenglon.push(r);
    y += altoDeLaZona(f) + M.zona.hueco;
    r += renglones[f];
  });
  const yDelRenglon = (f: number, k: number) => yZonas[f] + M.cajaEnLaZona + altos[f].slice(0, k).reduce((a, h) => a + h + huecoEntreRenglones, 0);
  const tonos = tonosDeLosSistemas(pasos.map((p) => p.sistema), spec.persona);
  const xDe = (c: number) => M.margen.izq + c * (M.caja.w + M.huecoX);
  const ancho = xDe(columnas) - M.huecoX + M.margen.der;
  const alto = y - M.zona.hueco + 8;

  const porNumero = new Map<string, Caja>();
  /** El renglón (de todo el dibujo) de cada caja, y si es el primero de su zona. */
  const renglonDe = new Map<string, { r: number; primero: boolean }>();
  const cajas: Caja[] = pasos.map((p, i) => {
    const f = filaDe(p);
    const j = enLaZona.get(p) ?? 0;
    const linea = Math.floor(j / C);
    const n = numeroDelPaso(p, i);
    const repetido = porNumero.has(n);
    const tono = tonos.get(clave(p.sistema)) ?? "neutro";
    const texto = textoDe.get(p)!;
    const caja: Caja = {
      // Un número repetido no repite el id (es la key del SVG) ni se lleva las flechas del primero.
      id: repetido ? `paso-${n}-${i + 1}` : `paso-${n}`,
      x: xDe(j % C),
      y: yDelRenglon(f, linea),
      w: M.caja.w,
      h: altos[f][linea],
      tono,
      numero: n,
      lineas: texto.lineas,
      titulo: texto.titulo.length,
    };
    if (!repetido) porNumero.set(n, caja);
    renglonDe.set(caja.id, { r: primerRenglon[f] + linea, primero: linea === 0 });
    return caja;
  });
  const bandas: Banda[] = zonas.map((z, f) => ({
    x: 16,
    y: yZonas[f],
    w: ancho - 32,
    h: altoDeLaZona(f),
    hubspot: pasos.filter((p) => filaDe(p) === f).every((p) => esHubspot(p.sistema)),
  }));
  const rotulos: Rotulo[] = zonas.map((z, f) => ({ x: ancho - 32, y: yZonas[f] + 22, texto: z.toUpperCase(), ancla: "end", tipo: "zona" }));

  const lineas: Linea[] = [];
  let calle = 0;
  const filaDeLaCaja = (c: Caja) => renglonDe.get(c.id)?.r ?? 0;
  const caminos = (spec.caminos ?? []).filter((c) => porNumero.has(limpio(c.de)) && porNumero.has(limpio(c.a)) && limpio(c.de) !== limpio(c.a));
  // Cuántas salen hacia abajo de cada caja: se reparten por su borde de abajo.
  const bajan = new Map<string, number>();
  for (const c of caminos) {
    const d = porNumero.get(limpio(c.de))!;
    if (filaDeLaCaja(porNumero.get(limpio(c.a))!) > filaDeLaCaja(d)) bajan.set(d.id, (bajan.get(d.id) ?? 0) + 1);
  }
  const yaBajaron = new Map<string, number>();
  /** Los rótulos de los caminos, con sus candidatos: se ubican al final, cuando ya están todas las cajas. */
  const porUbicar: Rotulo[][][] = [];
  for (const c of caminos) {
    const desde = porNumero.get(limpio(c.de))!;
    const hasta = porNumero.get(limpio(c.a))!;
    const estado = estadoDe(c.estado);
    const fDesde = filaDeLaCaja(desde);
    const fHasta = filaDeLaCaja(hasta);
    let puntos: { x: number; y: number }[];
    let estadoFinal: EstadoDelCamino = estado;
    /** El hueco entre dos cajas contiguas del mismo renglón (null si el camino no es eso). */
    let hueco: { x1: number; x2: number; y: number } | null = null;
    if (fHasta === fDesde) {
      const y = Math.min(desde.y + desde.h / 2, hasta.y + hasta.h / 2);
      const contiguas = Math.abs(hasta.x - desde.x) <= M.caja.w + M.huecoX;
      if (contiguas) {
        puntos = hasta.x > desde.x ? [{ x: desde.x + desde.w, y }, { x: hasta.x, y }] : [{ x: desde.x, y }, { x: hasta.x + hasta.w, y }];
        hueco = { x1: Math.min(puntos[0].x, puntos[1].x), x2: Math.max(puntos[0].x, puntos[1].x), y };
      } else {
        // Saltea una caja: pasa por debajo de la fila.
        const yBajo = Math.max(desde.y + desde.h, hasta.y + hasta.h) + 18;
        puntos = [
          { x: desde.x + desde.w / 2, y: desde.y + desde.h },
          { x: desde.x + desde.w / 2, y: yBajo },
          { x: hasta.x + hasta.w / 2, y: yBajo },
          { x: hasta.x + hasta.w / 2, y: hasta.y + hasta.h },
        ];
      }
    } else if (fHasta > fDesde) {
      // Baja: sale por abajo (repartiendo si hay varias), corre por el hueco de encima de la zona destino y entra por arriba.
      const total = bajan.get(desde.id) ?? 1;
      const j = yaBajaron.get(desde.id) ?? 0;
      yaBajaron.set(desde.id, j + 1);
      const salida = desde.x + (desde.w * (j + 1)) / (total + 1);
      const entrada = hasta.x + hasta.w / 2;
      /* Corre por el hueco ENTRE las zonas (no por la franja del nombre de la zona destino); hacia el segundo renglón de una
         zona, por el hueco entre sus dos renglones. */
      const yHueco = renglonDe.get(hasta.id)?.primero === false ? hasta.y - huecoEntreRenglones / 2 - 4 + j * 8 : hasta.y - M.cajaEnLaZona - M.zona.hueco / 2 - 4 + j * 8;
      puntos =
        Math.abs(salida - entrada) < 1
          ? [{ x: salida, y: desde.y + desde.h }, { x: entrada, y: hasta.y }]
          : [{ x: salida, y: desde.y + desde.h }, { x: salida, y: yHueco }, { x: entrada, y: yHueco }, { x: entrada, y: hasta.y }];
    } else {
      /* La vuelta: baja un poco, corre por la calle de la izquierda (afuera de todas las cajas), sube por encima de la zona
         destino y entra por arriba. Así no cruza ninguna caja de su fila ni de la fila destino. */
      const xCalle = 32 - calle * 8;
      calle++;
      const yBajo = desde.y + desde.h + 20;
      const yArriba = hasta.y - 22;
      const xEntrada = hasta.x + hasta.w / 2;
      puntos = [
        { x: desde.x + desde.w / 2, y: desde.y + desde.h },
        { x: desde.x + desde.w / 2, y: yBajo },
        { x: xCalle, y: yBajo },
        { x: xCalle, y: yArriba },
        { x: xEntrada, y: yArriba },
        { x: xEntrada, y: hasta.y },
      ];
      if (estado === "ok") estadoFinal = "vuelta";
    }
    lineas.push({ puntos, estado: estadoFinal, flecha: true, punteada: estadoFinal !== "ok" });
    const texto = limpio(c.rotulo) || (estado === "roto" ? "Roto: hoy no funciona" : estado === "a-medias" ? "Hoy, a medias" : "");
    if (!texto) continue;
    const base = { tipo: "camino" as const, estado: estadoFinal };
    const ancho1 = anchoDeLetraDelRotulo(base);
    if (hueco) {
      /* Una flecha corta entre dos cajas: el rótulo va encima de la flecha, partido en renglones que caben en el hueco (con
         más de tres, la mitad va debajo). Nunca se monta sobre las cajas. */
      const max = Math.max(6, Math.floor((hueco.x2 - hueco.x1 - 8) / ancho1));
      const cx = (hueco.x1 + hueco.x2) / 2;
      const masLarga = Math.max(...limpio(texto).split(" ").map((p) => p.length));
      if (masLarga > max) {
        /* Una palabra que no cabe en el hueco («actualización» en 84 px) no se corta con «…»: el rótulo sube ENCIMA de las
           dos cajas (o baja debajo de ellas), con el ancho que necesite, centrado en la flecha y sin pisar ninguna caja. */
        const lineas = partirConTope(texto, Math.max(masLarga, 16), 3);
        const arribaDeLasCajas = Math.min(desde.y, hasta.y) - 6;
        const abajoDeLasCajas = Math.max(desde.y + desde.h, hasta.y + hasta.h) + 16;
        porUbicar.push([
          lineas.map((t, k) => ({ ...base, x: cx, y: arribaDeLasCajas - (lineas.length - 1 - k) * 13, texto: t, ancla: "middle" as const })),
          lineas.map((t, k) => ({ ...base, x: cx, y: abajoDeLasCajas + k * 13, texto: t, ancla: "middle" as const })),
        ]);
        continue;
      }
      const partes = partirConTope(texto, max, 6);
      const arriba = partes.length <= 3 ? partes.length : Math.ceil(partes.length / 2);
      porUbicar.push([
        partes.map((t, k) => ({ ...base, x: cx, y: k < arriba ? hueco!.y - 8 - (arriba - 1 - k) * 13 : hueco!.y + 17 + (k - arriba) * 13, texto: t, ancla: "middle" as const })),
      ]);
      continue;
    }
    const [a, b] = tramoParaElRotulo(puntos);
    const horizontal = a.y === b.y;
    // En un renglón si cabe; si no, en dos.
    const enUno = [texto];
    const enDos = partirConTope(texto, Math.max(12, Math.ceil(texto.length / 2) + 4), 2);
    const encima = (p: { x: number; y: number }, q: { x: number; y: number }, ps: string[]) =>
      ps.map((t, k) => ({ ...base, x: (p.x + q.x) / 2, y: p.y - 8 - (ps.length - 1 - k) * 13, texto: t, ancla: "middle" as const }));
    const debajo = (p: { x: number; y: number }, q: { x: number; y: number }, ps: string[]) =>
      ps.map((t, k) => ({ ...base, x: (p.x + q.x) / 2, y: p.y + 16 + k * 13, texto: t, ancla: "middle" as const }));
    if (fHasta < fDesde && puntos.length === 6) {
      /* La vuelta: el rótulo va arriba, sobre el tramo que entra al primer paso (abajo corre pegada a la caja y al borde de
         la franja); si ahí no cabe, debajo del tramo de abajo. */
      const [p3, p4] = [puntos[3], puntos[4]];
      const [p1, p2] = [puntos[1], puntos[2]];
      // Primero pegado a la calle (empieza donde dobla la flecha), así no la cruza.
      const desdeLaCalle = (ps: string[]) => encima(p3, p4, ps).map((r) => ({ ...r, x: p3.x + 8, ancla: "start" as const }));
      porUbicar.push([desdeLaCalle(enUno), desdeLaCalle(enDos), encima(p3, p4, enUno), encima(p3, p4, enDos), debajo(p1, p2, enUno), debajo(p1, p2, enDos)]);
    } else if (horizontal) {
      porUbicar.push([encima(a, b, enUno), debajo(a, b, enUno), encima(a, b, enDos), debajo(a, b, enDos)]);
    } else {
      const m = (a.y + b.y) / 2 + 4;
      porUbicar.push([
        [{ ...base, x: a.x + 10, y: m, texto, ancla: "start" as const }],
        [{ ...base, x: a.x - 10, y: m, texto, ancla: "end" as const }],
        partirConTope(texto, Math.max(12, Math.ceil(texto.length / 2) + 4), 2).map((t, k) => ({ ...base, x: a.x + 10, y: m + k * 13, texto: t, ancla: "start" as const })),
      ]);
    }
  }
  const puestos: Rotulo[] = [];
  for (const candidatos of porUbicar) puestos.push(...ubicarRotulos(candidatos, cajas, [...rotulos, ...puestos], ancho, alto));
  rotulos.push(...puestos);

  const leyenda = [...tonos.entries()].map(([k, tono]) => ({ sistema: pasos.find((p) => clave(p.sistema) === k)?.sistema.trim() ?? k, tono }));
  return { ancho, alto, bandas, lineas, cajas, rotulos, leyenda };
}

/** Dónde va el rótulo de un camino: en su tramo HORIZONTAL más largo (en uno vertical el texto se monta sobre las cajas). */
function tramoParaElRotulo(puntos: readonly { x: number; y: number }[]): [{ x: number; y: number }, { x: number; y: number }] {
  const horizontales: [{ x: number; y: number }, { x: number; y: number }][] = [];
  for (let i = 0; i + 1 < puntos.length; i++) if (puntos[i].y === puntos[i + 1].y) horizontales.push([puntos[i], puntos[i + 1]]);
  if (!horizontales.length) return tramoMasLargo(puntos);
  return horizontales.reduce((m, t) => (Math.abs(t[1].x - t[0].x) > Math.abs(m[1].x - m[0].x) ? t : m));
}

function tramoMasLargo(puntos: readonly { x: number; y: number }[]): [{ x: number; y: number }, { x: number; y: number }] {
  let mejor: [{ x: number; y: number }, { x: number; y: number }] = [puntos[0], puntos[puntos.length - 1]];
  let largo = -1;
  for (let i = 0; i + 1 < puntos.length; i++) {
    const l = Math.abs(puntos[i + 1].x - puntos[i].x) + Math.abs(puntos[i + 1].y - puntos[i].y);
    if (l > largo) {
      largo = l;
      mejor = [puntos[i], puntos[i + 1]];
    }
  }
  return mejor;
}

// ── El modelo de objetos ──────────────────────────────────────────────────────────────────────────────────────────

/** 1000 de ancho: en el PDF (unos 934 útiles) la letra de 12 queda en 11,2 y no en 10 como con los 1100 de antes. */
export const MEDIDAS_DEL_MODELO = { caja: { w: 232, h: 108 }, centro: { w: 252, h: 132 }, ancho: 1000, alto: 560 } as const;

/** Los lugares alrededor del centro, en el orden en que se prefieren (izquierda, derecha, abajo, arriba y las esquinas). */
const LUGARES = [
  { cx: 130, cy: 280 },
  { cx: 870, cy: 280 },
  { cx: 500, cy: 470 },
  { cx: 500, cy: 90 },
  { cx: 130, cy: 90 },
  { cx: 870, cy: 90 },
  { cx: 130, cy: 470 },
  { cx: 870, cy: 470 },
] as const;
const CENTRO_DEL_MODELO = { cx: 500, cy: 280 } as const;

/** ¿El tramo a→b pasa por ADENTRO del rectángulo (agrandado `margen`)? Recorte de Liang-Barsky. */
export function tramoCruzaRect(a: { x: number; y: number }, b: { x: number; y: number }, r: Rect, margen = 0): boolean {
  const x0 = r.x - margen;
  const x1 = r.x + r.w + margen;
  const y0 = r.y - margen;
  const y1 = r.y + r.h + margen;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  let t0 = 0;
  let t1 = 1;
  for (const [p, q] of [
    [-dx, a.x - x0],
    [dx, x1 - a.x],
    [-dy, a.y - y0],
    [dy, y1 - a.y],
  ] as const) {
    if (p === 0) {
      if (q <= 0) return false;
      continue;
    }
    const t = q / p;
    if (p < 0) {
      if (t > t1) return false;
      if (t > t0) t0 = t;
    } else {
      if (t < t0) return false;
      if (t < t1) t1 = t;
    }
  }
  return t1 - t0 > 1e-6;
}

/** ¿Se cruzan los tramos a-b y c-d en un punto que no es la punta de ninguno? */
function tramosSeCruzan(a: { x: number; y: number }, b: { x: number; y: number }, c: { x: number; y: number }, d: { x: number; y: number }): boolean {
  const o = (p: { x: number; y: number }, q: { x: number; y: number }, r: { x: number; y: number }) => Math.sign((q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x));
  return o(a, b, c) * o(a, b, d) < 0 && o(c, d, a) * o(c, d, b) < 0;
}

/**
 * Dónde va cada objeto (el índice de su lugar en `LUGARES`): el acomodo más barato, buscado entero con poda. Cuesta mucho
 * que una línea atraviese una caja, bastante que dos líneas se crucen, y un poco lo largo de cada línea (así un objeto
 * queda junto al objeto con el que se asocia: el Producto cerca de la Factura) y el lugar menos preferido. Todo lo
 * geométrico (las líneas entre dos lugares, qué caja atraviesa cada una y qué líneas se cruzan) se calcula una vez por
 * lugar, no por acomodo: así nueve objetos se acomodan en milisegundos.
 */
const acomodosRecientes = new Map<string, number[]>();
function acomodoDelModelo(objetos: readonly string[], asoc: readonly [string, string][], centro: string, medidas: { caja: { w: number; h: number }; centro: { w: number; h: number } }): number[] {
  /* En el editor el dibujo se recalcula con cada tecla, y escribir un campo o un ejemplo no cambia el acomodo: se guardan
     los últimos por sus nombres y sus asociaciones. */
  const clave = JSON.stringify([objetos, asoc, centro]);
  const visto = acomodosRecientes.get(clave);
  if (visto) return visto;
  const r = buscarAcomodo(objetos, asoc, centro, medidas);
  if (acomodosRecientes.size >= 40) acomodosRecientes.delete(acomodosRecientes.keys().next().value!);
  acomodosRecientes.set(clave, r);
  return r;
}

function buscarAcomodo(objetos: readonly string[], asoc: readonly [string, string][], centro: string, medidas: { caja: { w: number; h: number }; centro: { w: number; h: number } }): number[] {
  const n = objetos.length;
  if (!n) return [];
  // Los lugares: 0..7 alrededor y el 8, el del centro.
  const L = LUGARES.length;
  const C = L;
  const rects: Rect[] = [...LUGARES.map((l) => ({ x: l.cx - medidas.caja.w / 2, y: l.cy - medidas.caja.h / 2, ...medidas.caja })), {
    x: CENTRO_DEL_MODELO.cx - medidas.centro.w / 2,
    y: CENTRO_DEL_MODELO.cy - medidas.centro.h / 2,
    ...medidas.centro,
  }];
  const comoCaja = (r: Rect): Caja => ({ id: "", ...r, tono: "neutro", lineas: [] });
  const T = L + 1;
  // La línea entre dos lugares, su largo, qué lugares atraviesa y con qué otras líneas se cruza.
  const tramo: { a: { x: number; y: number }; b: { x: number; y: number }; largo: number }[] = [];
  for (let i = 0; i < T; i++)
    for (let j = 0; j < T; j++) {
      const a = bordeHacia(comoCaja(rects[i]), comoCaja(rects[j]));
      const b = bordeHacia(comoCaja(rects[j]), comoCaja(rects[i]));
      tramo.push({ a, b, largo: Math.hypot(b.x - a.x, b.y - a.y) });
    }
  const id = (i: number, j: number) => i * T + j;
  const atraviesa: boolean[] = [];
  for (let t = 0; t < T * T; t++) for (let k = 0; k < T; k++) atraviesa.push(tramoCruzaRect(tramo[t].a, tramo[t].b, rects[k], 6));
  const cruzaCache = new Map<number, boolean>();
  const seCruzan = (t1: number, t2: number) => {
    const k = t1 < t2 ? t1 * T * T + t2 : t2 * T * T + t1;
    let v = cruzaCache.get(k);
    if (v === undefined) {
      v = tramosSeCruzan(tramo[t1].a, tramo[t1].b, tramo[t2].a, tramo[t2].b);
      cruzaCache.set(k, v);
    }
    return v;
  };

  // Las asociaciones por índice de objeto (-1 = el centro); sin las que nombran un objeto sin lugar ni las de uno consigo.
  const indice = (o: string) => (o === centro ? -1 : objetos.indexOf(o));
  const validas = asoc.map(([x, y]) => [indice(x), indice(y)] as const).filter(([x, y]) => x >= -1 && y >= -1 && x !== y && !(x === -1 && y === -1));
  // El orden en que se ubican: primero los que se unen con lo ya ubicado (el centro, después sus vecinos).
  const orden: number[] = [];
  const puesto = new Set<number>([-1]);
  while (orden.length < n) {
    const k = [...Array(n).keys()].find((i) => !puesto.has(i) && validas.some(([x, y]) => (x === i && puesto.has(y)) || (y === i && puesto.has(x)))) ?? [...Array(n).keys()].find((i) => !puesto.has(i))!;
    orden.push(k);
    puesto.add(k);
  }
  const lugar = new Array<number>(n).fill(-1);
  const lugarDe = (i: number) => (i === -1 ? C : lugar[i]);
  const usados: number[] = [C];
  const trazados: number[] = [];
  let mejor = Infinity;
  let mejorLugar = orden.map((_, i) => i);
  const buscar = (paso: number, acumulado: number) => {
    if (acumulado >= mejor) return;
    if (paso === n) {
      mejor = acumulado;
      mejorLugar = [...lugar];
      return;
    }
    const k = orden[paso];
    const nuevas = validas.filter(([x, y]) => (x === k && (y === -1 || lugar[y] >= 0)) || (y === k && (x === -1 || lugar[x] >= 0)));
    for (let l = 0; l < L; l++) {
      if (usados.includes(l)) continue;
      lugar[k] = l;
      let costo = l * 0.4;
      // La caja nueva, atravesada por una línea de antes.
      for (const t of trazados) if (atraviesa[t * T + l]) costo += 1000;
      const propias: number[] = [];
      for (const [x, y] of nuevas) {
        const t = id(lugarDe(x), lugarDe(y));
        // La línea nueva, atravesando otra caja ya puesta.
        for (const u of usados) if (u !== lugarDe(x) && u !== lugarDe(y) && atraviesa[t * T + u]) costo += 1000;
        for (const v of trazados) if (seCruzan(t, v)) costo += 80;
        costo += tramo[t].largo / 40;
        propias.push(t);
      }
      usados.push(l);
      trazados.push(...propias);
      buscar(paso + 1, acumulado + costo);
      trazados.length -= propias.length;
      usados.pop();
      lugar[k] = -1;
    }
  };
  if (n <= BUSQUEDA_ENTERA_HASTA) {
    buscar(0, 0);
    return mejorLugar;
  }
  /* Con más objetos, buscar entero tarda (8! acomodos): se arma uno de a un objeto, cada uno en su mejor lugar, y se mejora
     moviendo un objeto a un lugar libre o cambiando dos de lugar mientras alguno baje el costo. */
  /** El costo de un acomodo (los objetos sin lugar, -1, todavía no cuentan). */
  const costoTotal = (ls: readonly number[]): number => {
    let c = ls.reduce((a, l) => a + Math.max(0, l) * 0.4, 0);
    const de = (i: number) => (i === -1 ? C : ls[i]);
    const ts = validas.filter(([x, y]) => de(x) >= 0 && de(y) >= 0).map(([x, y]) => [id(de(x), de(y)), de(x), de(y)] as const);
    const ocupados = [C, ...ls.filter((l) => l >= 0)];
    ts.forEach(([t, lx, ly], i) => {
      for (const u of ocupados) if (u !== lx && u !== ly && atraviesa[t * T + u]) c += 1000;
      for (let j = i + 1; j < ts.length; j++) if (seCruzan(t, ts[j][0])) c += 80;
      c += tramo[t].largo / 40;
    });
    return c;
  };
  const actual = new Array<number>(n).fill(-1);
  for (const k of orden) {
    let mejorL = -1;
    let mejorC = Infinity;
    for (let l = 0; l < L; l++) {
      if (actual.includes(l)) continue;
      actual[k] = l;
      const c = costoTotal(actual);
      if (c < mejorC) {
        mejorC = c;
        mejorL = l;
      }
    }
    actual[k] = mejorL;
  }
  let costo = costoTotal(actual);
  for (let mejoro = true, vueltas = 0; mejoro && vueltas < 50; vueltas++) {
    mejoro = false;
    for (let i = 0; i < n; i++) {
      for (let l = 0; l < L; l++) {
        const j = actual.indexOf(l);
        if (j === i) continue;
        const prueba = [...actual];
        prueba[i] = l;
        if (j >= 0) prueba[j] = actual[i];
        const c = costoTotal(prueba);
        if (c < costo - 1e-9) {
          costo = c;
          actual.splice(0, n, ...prueba);
          mejoro = true;
        }
      }
    }
  }
  return actual;
}

/** Hasta cuántos objetos alrededor del centro se busca el acomodo entero (8·7·6·5·4 acomodos, unos milisegundos). */
const BUSQUEDA_ENTERA_HASTA = 5;

/**
 * El modelo como geometría: el objeto central (el marcado «sí», o el que más asociaciones tiene) al medio; los demás en
 * los lugares de alrededor, acomodados para que ninguna línea atraviese una caja, se crucen lo menos posible y cada objeto
 * quede junto al que se asocia (`acomodoDelModelo`). Las líneas van del borde de una caja al de la otra, apuntando al
 * centro de cada una; la cardinalidad va cerca de cada punta y el verbo cerca del medio, siempre donde no pise una caja ni
 * otro rótulo. Más de 9 objetos: los que no caben se listan abajo, sin línea (un modelo así hay que partirlo).
 */
export function geometriaDelModelo(spec: EspecificacionDelModelo): Geometria & { sinLugar: string[] } {
  const M = MEDIDAS_DEL_MODELO;
  const objetos = (spec.objetos ?? []).filter((o) => limpio(o.nombre));
  const vacia = { ancho: 0, alto: 0, bandas: [], lineas: [], cajas: [], rotulos: [], leyenda: [], sinLugar: [] };
  if (!objetos.length) return vacia;
  const asoc = (spec.asociaciones ?? []).filter((a) => limpio(a.de) && limpio(a.a));
  const grado = (o: ObjetoDelModelo) => asoc.filter((a) => clave(a.de) === clave(o.nombre) || clave(a.a) === clave(o.nombre)).length;
  const centro = objetos.find((o) => esSi(o.centro)) ?? [...objetos].sort((a, b) => grado(b) - grado(a))[0];
  const conElCentro = (o: ObjetoDelModelo) =>
    asoc.some((a) => (clave(a.de) === clave(o.nombre) && clave(a.a) === clave(centro.nombre)) || (clave(a.a) === clave(o.nombre) && clave(a.de) === clave(centro.nombre)));
  const resto = objetos.filter((o) => o !== centro).sort((a, b) => Number(conElCentro(b)) - Number(conElCentro(a)));
  const ubicados = resto.slice(0, LUGARES.length);
  const sinLugar = resto.slice(LUGARES.length).map((o) => limpio(o.nombre));
  const lugares = acomodoDelModelo(
    ubicados.map((o) => clave(o.nombre)),
    asoc.map((a) => [clave(a.de), clave(a.a)] as [string, string]),
    clave(centro.nombre),
    M,
  );

  /* El título (en negrita, más ancho) usa hasta dos líneas antes de cortarse: un nombre o un tipo largo («Producto / Línea
     de factura · estándar», «⚠️ Por definir (…)») se salía de la caja. Con dos líneas de título el detalle sigue cabiendo
     (seis líneas de 17 en 108). */
  const tituloDe = (o: ObjetoDelModelo, ancho: number) => {
    const max = caracteresPorLinea(ancho - 24, 7.6);
    const nombre = limpio(o.nombre);
    const tipo = limpio(o.tipo);
    const junto = tipo ? `${nombre} · ${tipo}` : nombre;
    if (junto.length <= max) return [junto];
    // Si no cabe en una, el nombre arriba y el tipo abajo (nunca un «·» colgando al final de la línea).
    return tipo ? [...partirConTope(nombre, max, 1), ...partirConTope(tipo, max, 1)] : partirConTope(nombre, max, 2);
  };
  const caja = (o: ObjetoDelModelo, cx: number, cy: number, esCentro: boolean): Caja => {
    const { w, h } = esCentro ? M.centro : M.caja;
    const max = caracteresPorLinea(w - 28, 6.8);
    const titulo = tituloDe(o, w);
    const llave = limpio(o.llave) ? partirConTope(`llave: ${o.llave}`, max, 1) : [];
    const campos = limpio(o.campos) ? partirConTope(o.campos, max, 2) : [];
    const ejemplo = limpio(o.ejemplo) ? partirConTope(o.ejemplo, max, 1) : [];
    // Las llaves y los campos van en letra de código.
    const codigo = [...llave, ...campos].map((_, k) => titulo.length + k);
    return {
      id: `objeto-${clave(o.nombre).replace(/[^a-z0-9]+/g, "-")}`,
      x: cx - w / 2,
      y: cy - h / 2,
      w,
      h,
      tono: esCentro ? "centro" : "neutro",
      lineas: [...titulo, ...llave, ...campos, ...ejemplo],
      titulo: titulo.length,
      punteada: /personaliz/i.test(o.tipo),
      codigo,
    };
  };
  const cajaDelCentro = caja(centro, CENTRO_DEL_MODELO.cx, CENTRO_DEL_MODELO.cy, true);
  const cajas = [cajaDelCentro, ...ubicados.map((o, i) => caja(o, LUGARES[lugares[i]].cx, LUGARES[lugares[i]].cy, false))];
  const cajaDe = new Map<string, Caja>([[clave(centro.nombre), cajaDelCentro], ...ubicados.map((o, i) => [clave(o.nombre), cajas[i + 1]] as [string, Caja])]);

  const lineas: Linea[] = [];
  const rotulos: Rotulo[] = [];
  const poner = (candidatos: Rotulo[][]) => rotulos.push(...ubicarRotulos(candidatos, cajas, rotulos, M.ancho, M.alto));
  for (const a of asoc) {
    const c1 = cajaDe.get(clave(a.de));
    const c2 = cajaDe.get(clave(a.a));
    if (!c1 || !c2 || c1 === c2) continue;
    const p1 = bordeHacia(c1, c2);
    const p2 = bordeHacia(c2, c1);
    lineas.push({ puntos: [p1, p2], estado: "ok", flecha: false, punteada: false });
    const largo = Math.hypot(p2.x - p1.x, p2.y - p1.y) || 1;
    const ux = (p2.x - p1.x) / largo;
    const uy = (p2.y - p1.y) / largo;
    const vertical = Math.abs(uy) > 0.7;
    // La normal hacia arriba (o hacia la derecha en una vertical).
    const nx = vertical ? 1 : uy > 0 ? uy : -uy;
    const ny = vertical ? 0 : uy > 0 ? -ux : ux;
    /* La cardinalidad, cerca de su punta y a un costado de la línea: a 16 px, y si ahí pisa algo, más adentro de la línea
       o del otro lado. */
    const cardinalidad = (p: { x: number; y: number }, sentido: 1 | -1, texto: string) => {
      const candidatos: Rotulo[][] = [];
      for (const d of [16, 28, 40, 52, 64])
        for (const lado of [1, -1]) {
          const x = p.x + sentido * ux * d + lado * nx * 10;
          const y = p.y + sentido * uy * d + lado * ny * 10 + (vertical ? 4 : lado > 0 ? 0 : 10);
          candidatos.push([{ x: Math.round(x), y: Math.round(y), texto, ancla: vertical ? (lado > 0 ? "start" : "end") : "middle", tipo: "cardinalidad" }]);
        }
      poner(candidatos);
    };
    if (limpio(a.cardinalidad_de)) cardinalidad(p1, 1, limpio(a.cardinalidad_de));
    if (limpio(a.cardinalidad_a)) cardinalidad(p2, -1, limpio(a.cardinalidad_a));
    if (limpio(a.verbo)) {
      // El verbo, cerca del medio (debajo o a la derecha; si pisa algo, del otro lado o corrido por la línea), en hasta dos
      // renglones en una línea corta.
      const renglones = partirConTope(a.verbo, vertical ? 26 : Math.max(10, Math.floor((largo - 24) / 6.7)), 2);
      const candidatos: Rotulo[][] = [];
      for (const t of [0.5, 0.4, 0.6, 0.3, 0.7]) {
        const m = { x: p1.x + (p2.x - p1.x) * t, y: p1.y + (p2.y - p1.y) * t };
        for (const lado of [1, -1]) {
          candidatos.push(
            renglones.map((texto, k) =>
              vertical
                ? { x: Math.round(m.x + lado * 10), y: Math.round(m.y + 4 + k * 14), texto, ancla: lado > 0 ? ("start" as const) : ("end" as const), tipo: "verbo" as const }
                : { x: Math.round(m.x), y: Math.round(lado > 0 ? m.y + 18 + k * 14 : m.y - 8 - (renglones.length - 1 - k) * 14), texto, ancla: "middle" as const, tipo: "verbo" as const },
            ),
          );
        }
      }
      poner(candidatos);
    }
  }
  return { ancho: M.ancho, alto: M.alto, bandas: [], lineas, cajas, rotulos, leyenda: [], sinLugar };
}

/** El punto del borde de `de` en la recta hacia el centro de `hacia`. */
export function bordeHacia(de: Caja, hacia: Caja): { x: number; y: number } {
  const cx = de.x + de.w / 2;
  const cy = de.y + de.h / 2;
  const dx = hacia.x + hacia.w / 2 - cx;
  const dy = hacia.y + hacia.h / 2 - cy;
  if (dx === 0 && dy === 0) return { x: cx, y: cy };
  const tx = dx === 0 ? Infinity : de.w / 2 / Math.abs(dx);
  const ty = dy === 0 ? Infinity : de.h / 2 / Math.abs(dy);
  const t = Math.min(tx, ty);
  return { x: Math.round(cx + dx * t), y: Math.round(cy + dy * t) };
}

// ── La secuencia de una trama ─────────────────────────────────────────────────────────────────────────────────────

export const MEDIDAS_DE_LA_SECUENCIA = {
  participante: { w: 200, h: 44 },
  separacion: 340,
  paso: 44,
  margen: 80,
  arriba: 24,
  /**
   * El ancho más grande: con más sistemas, las columnas se juntan (y las cajas se angostan) en vez de crecer. El PDF tiene
   * unos 934 de ancho útil; con 340 por sistema, cinco medían 1720 y la letra bajaba a 6,5 en el papel.
   */
  anchoMaximo: 920,
  /** La separación más chica: por debajo, el dibujo crece y en pantalla se desplaza de lado en su lienzo. */
  separacionMinima: 120,
} as const;

/**
 * La secuencia como geometría: una columna por participante (en el orden dado, y los que solo aparecen en un mensaje al
 * final), su línea de vida punteada, y un mensaje por fila con su número. La respuesta va punteada. Un mensaje a sí mismo
 * se dibuja como un rótulo junto a su línea de vida.
 */
export function geometriaDeLaSecuencia(spec: EspecificacionDeLaSecuencia): Geometria {
  const M = MEDIDAS_DE_LA_SECUENCIA;
  const mensajes = (spec.mensajes ?? []).filter((m) => limpio(m.texto) || (limpio(m.de) && limpio(m.a)));
  const participantes: string[] = [];
  const sumar = (p: string) => {
    if (limpio(p) && !participantes.some((x) => clave(x) === clave(p))) participantes.push(limpio(p));
  };
  for (const p of spec.participantes ?? []) sumar(p);
  for (const m of mensajes) {
    sumar(m.de);
    sumar(m.a);
  }
  if (!participantes.length) return { ancho: 0, alto: 0, bandas: [], lineas: [], cajas: [], rotulos: [], leyenda: [] };
  const tonos = tonosDeLosSistemas(participantes, "");
  const n = participantes.length;
  // Con más de tres sistemas, el margen se achica y las columnas se juntan para no pasar del ancho máximo.
  const margen = n > 3 ? 40 : M.margen;
  let w: number = M.participante.w;
  let separacion: number = M.separacion;
  if (n > 1 && 2 * margen + w + (n - 1) * separacion > M.anchoMaximo) {
    separacion = Math.floor((M.anchoMaximo - 2 * margen - w) / (n - 1));
    if (separacion < w + 24) {
      separacion = Math.max(M.separacionMinima, Math.floor((M.anchoMaximo - 2 * margen + 24) / n));
      w = separacion - 24;
    }
  }
  const cx = (i: number) => margen + w / 2 + i * separacion;
  const indice = (p: string) => participantes.findIndex((x) => clave(x) === clave(p));
  const ancho = cx(n - 1) + w / 2 + margen;
  const yPrimero = M.arriba + M.participante.h + 44;
  const alto = yPrimero + Math.max(0, mensajes.length - 1) * M.paso + 32;
  const cajas: Caja[] = participantes.map((p, i) => ({
    id: `participante-${i}`,
    x: cx(i) - w / 2,
    y: M.arriba,
    w,
    h: M.participante.h,
    tono: tonos.get(clave(p)) ?? "neutro",
    lineas: partirConTope(p, caracteresPorLinea(w - 16, 7.4), 1),
  }));
  const lineas: Linea[] = participantes.map((_, i) => ({
    puntos: [
      { x: cx(i), y: M.arriba + M.participante.h },
      { x: cx(i), y: alto - 12 },
    ],
    estado: "ok",
    flecha: false,
    punteada: true,
  }));
  const rotulos: Rotulo[] = [];
  mensajes.forEach((m, k) => {
    const y = yPrimero + k * M.paso;
    const a = indice(m.de);
    const b = indice(m.a);
    const texto = `${k + 1} · ${limpio(m.texto)}`;
    if (a < 0 || b < 0 || a === b) {
      rotulos.push({ x: cx(Math.max(a, b, 0)) + 10, y: y + 4, texto, ancla: "start", tipo: "mensaje" });
      return;
    }
    const respuesta = esSi(m.respuesta);
    lineas.push({ puntos: [{ x: cx(a), y }, { x: cx(b), y }], estado: respuesta ? "vuelta" : "ok", flecha: true, punteada: respuesta });
    // Hasta dos renglones sobre la flecha (con las columnas juntas, uno no alcanza).
    const renglones = partirConTope(texto, caracteresPorLinea(Math.abs(cx(b) - cx(a)) - 16, 6.6), 2);
    renglones.forEach((t, i) => rotulos.push({ x: (cx(a) + cx(b)) / 2, y: y - 9 - (renglones.length - 1 - i) * 13, texto: t, ancla: "middle", tipo: "mensaje" }));
  });
  const leyenda = [...tonos.entries()].map(([k, tono]) => ({ sistema: participantes.find((p) => clave(p) === k) ?? k, tono }));
  return { ancho, alto, bandas: [], lineas, cajas, rotulos, leyenda };
}
