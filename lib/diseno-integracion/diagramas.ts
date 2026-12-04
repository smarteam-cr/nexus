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
  /** La primera línea va en negrita. */
  lineas: string[];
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
  caja: { w: 220, h: 76 },
  /** Separación entre columnas. */
  huecoX: 72,
  /** Alto de una zona y separación entre zonas. */
  zona: { alto: 172, hueco: 28 },
  /** Margen a la izquierda (deja la calle de la vuelta) y arriba (el rótulo de la zona). */
  margen: { izq: 64, der: 32, arriba: 24 },
  /** Dónde arranca la caja dentro de su zona. */
  cajaEnLaZona: 56,
  /**
   * Cuántos pasos caben en un renglón de una zona: con más, la zona sigue en otro renglón. Tres columnas miden 900, y el
   * PDF tiene unos 934 de ancho útil: así el dibujo nunca se achica en el papel (con cinco columnas la letra bajaba a 8).
   */
  columnasPorRenglon: 3,
  /** Lo que baja cada renglón extra de una zona (la caja y el hueco por donde corren las flechas). */
  renglon: 136,
} as const;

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
 * zona con más de `columnasPorRenglon` pasos sigue en otro renglón, dentro de la misma franja. Las flechas (`caminos`): en
 * el mismo renglón, recta; hacia un renglón de abajo, baja por el hueco y entra por arriba; hacia uno de arriba (la vuelta),
 * sale por abajo y corre por la calle de afuera, a la izquierda. Los pasos sin etapa van todos a UNA zona, «Sin etapa». Si
 * dos pasos tienen el mismo número, las flechas van al primero (el editor lo avisa, `numerosRepetidos`).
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
  const altoDeLaZona = (f: number) => M.zona.alto + (renglones[f] - 1) * M.renglon;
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
    const caja: Caja = {
      // Un número repetido no repite el id (es la key del SVG) ni se lleva las flechas del primero.
      id: repetido ? `paso-${n}-${i + 1}` : `paso-${n}`,
      x: xDe(j % C),
      y: yZonas[f] + M.cajaEnLaZona + linea * M.renglon,
      w: M.caja.w,
      h: M.caja.h,
      tono,
      numero: n,
      lineas: [...partirConTope(p.titulo, caracteresPorLinea(M.caja.w - 40, 7.4), 1), ...partirConTope(p.detalle, caracteresPorLinea(M.caja.w - 24, 6.6), 2)],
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
  for (const c of caminos) {
    const desde = porNumero.get(limpio(c.de))!;
    const hasta = porNumero.get(limpio(c.a))!;
    const estado = estadoDe(c.estado);
    const fDesde = filaDeLaCaja(desde);
    const fHasta = filaDeLaCaja(hasta);
    let puntos: { x: number; y: number }[];
    let estadoFinal: EstadoDelCamino = estado;
    if (fHasta === fDesde) {
      const y = desde.y + desde.h / 2;
      const contiguas = Math.abs(hasta.x - desde.x) <= M.caja.w + M.huecoX;
      if (contiguas) puntos = hasta.x > desde.x ? [{ x: desde.x + desde.w, y }, { x: hasta.x, y }] : [{ x: desde.x, y }, { x: hasta.x + hasta.w, y }];
      else {
        // Saltea una caja: pasa por debajo de la fila.
        const yBajo = desde.y + desde.h + 18;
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
      const yHueco = renglonDe.get(hasta.id)?.primero === false ? hasta.y - (M.renglon - M.caja.h) / 2 - 4 + j * 8 : hasta.y - M.cajaEnLaZona - M.zona.hueco / 2 - 4 + j * 8;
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
    const rotulo = limpio(c.rotulo) || (estado === "roto" ? "Roto: hoy no funciona" : estado === "a-medias" ? "Hoy, a medias" : "");
    if (rotulo) {
      const [a, b] = tramoParaElRotulo(puntos);
      const horizontal = a.y === b.y;
      rotulos.push({
        x: horizontal ? (a.x + b.x) / 2 : a.x + 10,
        y: horizontal ? a.y - 8 : (a.y + b.y) / 2 + 4,
        texto: rotulo,
        ancla: horizontal ? "middle" : "start",
        tipo: "camino",
        estado: estadoFinal,
      });
    }
  }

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

/** Los lugares alrededor del centro, en el orden en que se llenan (izquierda, derecha, abajo, arriba y las esquinas). */
const LUGARES = [
  { cx: 130, cy: 280 },
  { cx: 870, cy: 280 },
  { cx: 500, cy: 470 },
  { cx: 130, cy: 90 },
  { cx: 870, cy: 90 },
  { cx: 130, cy: 470 },
  { cx: 870, cy: 470 },
  { cx: 500, cy: 90 },
] as const;

/**
 * El modelo como geometría: el objeto central (el marcado «sí», o el que más asociaciones tiene) al medio; los demás en
 * los lugares de alrededor, primero los que se asocian con el centro. Las líneas van del borde de una caja al de la otra,
 * apuntando al centro de cada una; la cardinalidad va cerca de cada punta y el verbo en el medio. Más de 9 objetos: los
 * que no caben se listan abajo, sin línea (un modelo así hay que partirlo).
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

  const lineasDe = (o: ObjetoDelModelo, ancho: number) => {
    const max = caracteresPorLinea(ancho - 28, 6.8);
    return [
      `${limpio(o.nombre)}${limpio(o.tipo) ? ` · ${limpio(o.tipo)}` : ""}`,
      ...(limpio(o.llave) ? partirConTope(`llave: ${o.llave}`, max, 1) : []),
      ...(limpio(o.campos) ? partirConTope(o.campos, max, 2) : []),
      ...(limpio(o.ejemplo) ? partirConTope(o.ejemplo, max, 1) : []),
    ];
  };
  const caja = (o: ObjetoDelModelo, cx: number, cy: number, esCentro: boolean): Caja => {
    const { w, h } = esCentro ? M.centro : M.caja;
    const lineas = lineasDe(o, w);
    const codigo: number[] = [];
    let i = 1;
    if (limpio(o.llave)) codigo.push(i++);
    if (limpio(o.campos)) {
      const n = partirConTope(o.campos, caracteresPorLinea(w - 28, 6.8), 2).length;
      for (let k = 0; k < n; k++) codigo.push(i++);
    }
    return {
      id: `objeto-${clave(o.nombre).replace(/[^a-z0-9]+/g, "-")}`,
      x: cx - w / 2,
      y: cy - h / 2,
      w,
      h,
      tono: esCentro ? "centro" : "neutro",
      lineas,
      punteada: /personaliz/i.test(o.tipo),
      codigo,
    };
  };
  const cajaDelCentro = caja(centro, M.ancho / 2, 280, true);
  const cajas = [cajaDelCentro, ...ubicados.map((o, i) => caja(o, LUGARES[i].cx, LUGARES[i].cy, false))];
  const cajaDe = new Map<string, Caja>([[clave(centro.nombre), cajaDelCentro], ...ubicados.map((o, i) => [clave(o.nombre), cajas[i + 1]] as [string, Caja])]);

  const lineas: Linea[] = [];
  const rotulos: Rotulo[] = [];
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
    /* La cardinalidad, a 16 px de la punta, corrida 10 px a un costado de la línea (afuera de las dos cajas: la punta está
       en el borde). Arriba de una línea horizontal; a la derecha de una vertical. */
    const vertical = Math.abs(uy) > 0.7;
    // La normal hacia arriba (o hacia la derecha en una vertical).
    const nx = vertical ? 1 : uy > 0 ? uy : -uy;
    const ny = vertical ? 0 : uy > 0 ? -ux : ux;
    const adentro = (x: number, y: number) => cajas.some((c) => x > c.x - 2 && x < c.x + c.w + 2 && y - 5 > c.y - 2 && y - 5 < c.y + c.h + 2);
    const junto = (p: { x: number; y: number }, sentido: 1 | -1) => {
      let r = { x: p.x, y: p.y };
      for (let d = 16; d <= 64; d += 12) {
        r = { x: p.x + sentido * ux * d + nx * 10, y: p.y + sentido * uy * d + ny * 10 + (vertical ? 4 : 0) };
        if (!adentro(r.x, r.y)) break;
      }
      return { x: Math.round(r.x), y: Math.round(r.y) };
    };
    if (limpio(a.cardinalidad_de)) {
      const r = junto(p1, 1);
      rotulos.push({ x: r.x, y: r.y, texto: limpio(a.cardinalidad_de), ancla: vertical ? "start" : "middle", tipo: "cardinalidad" });
    }
    if (limpio(a.cardinalidad_a)) {
      const r = junto(p2, -1);
      rotulos.push({ x: r.x, y: r.y, texto: limpio(a.cardinalidad_a), ancla: vertical ? "start" : "middle", tipo: "cardinalidad" });
    }
    if (limpio(a.verbo)) {
      // El verbo, debajo del medio; en una línea corta se parte en dos renglones para no montarse en las cajas.
      const renglones = partirConTope(a.verbo, vertical ? 26 : Math.max(10, Math.floor((largo - 24) / 6.4)), 2);
      const m = { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 };
      renglones.forEach((t, k) =>
        rotulos.push({ x: vertical ? m.x + 10 : m.x, y: (vertical ? m.y + 4 : m.y + 18) + k * 14, texto: t, ancla: vertical ? "start" : "middle", tipo: "verbo" }),
      );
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
