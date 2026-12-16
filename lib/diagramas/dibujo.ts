/**
 * lib/diagramas/dibujo.ts — los diagramas de EJEMPLO de las plantillas «Proceso» e «Intención de negocio», dibujados con el
 * método (./metodo.ts) al pie de la letra (16 dic). PURO.
 *
 * ⛔ Nexus no dibuja los diagramas de las cuentas: los dibuja el Claude de cada persona, siguiendo el método. Esto arma solo
 * los ejemplos de las semillas (lib/plantillas/semillas/proceso.ts e intencion-de-negocio.ts), para que lo que Claude copia
 * de la plantilla sea exactamente lo que el método dice. Si una medida cambia aquí, cambia en el método (y su versión).
 */
import { TOPES, VERSION_DEL_METODO } from "./metodo";

const NAVY = "#051849";
const GRIS_FLECHA = "#8A93AC";
const ROJO = "#B42318";
const AZUL = "#0B58D3";
const AMBAR = "#9A5B00";
const LETRA = "'Plus Jakarta Sans',system-ui,'Segoe UI',sans-serif";

export const SISTEMAS: Record<string, { borde: string; fondo: string }> = {
  HubSpot: { borde: "#E0562F", fondo: "#FDEBE5" },
};
const PALETA = [
  { borde: "#127A6C", fondo: "#E3F3F0" },
  { borde: "#2F5FD0", fondo: "#E7EDFB" },
  { borde: "#9A5B00", fondo: "#FDF1DC" },
  { borde: "#6B3FA0", fondo: "#F1EAFB" },
];

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Parte un texto en renglones de hasta `max` caracteres, sin cortar palabras. */
export function renglones(texto: string, max: number): string[] {
  const out: string[] = [];
  let linea = "";
  for (const p of texto.split(/\s+/)) {
    if (!linea) linea = p;
    else if ((linea + " " + p).length <= max) linea += " " + p;
    else {
      out.push(linea);
      linea = p;
    }
  }
  if (linea) out.push(linea);
  return out;
}

function textoCentrado(x: number, y: number, lineas: string[], o: { tam?: number; peso?: number; color?: string; alto?: number } = {}): string {
  const tam = o.tam ?? 13;
  const alto = o.alto ?? 16;
  // El método: el primer renglón en y = centro − (renglones − 1)·8 + 4,5 (con 13 px y 16 entre renglones).
  const y0 = y - ((lineas.length - 1) * alto) / 2 + (tam === 13 ? 4.5 : tam * 0.35);
  return `<text x="${x}" y="${y0}" text-anchor="middle" font-size="${tam}" font-weight="${o.peso ?? 600}" fill="${o.color ?? NAVY}">${lineas
    .map((l, i) => `<tspan x="${x}" dy="${i === 0 ? 0 : alto}">${esc(l)}</tspan>`)
    .join("")}</text>`;
}

/* ─────────────────────────── Proceso: carriles ─────────────────────────── */

export type TipoDePaso = "inicio" | "fin" | "paso" | "decision" | "espera";

export interface Carril {
  id: string;
  nombre: string;
  /** Si es un sistema: su nombre en la paleta (HubSpot tiene el suyo). */
  sistema?: string;
}

export interface PasoDibujado {
  id: string;
  texto: string;
  tipo: TipoDePaso;
  carril: string;
  col: number;
  fila?: number;
  traba?: { n: number; texto: string };
  cambio?: { n: number; tipo: "Nuevo" | "Cambia" };
  supuesto?: boolean;
  fase2?: boolean;
}

export interface Flecha {
  de: string;
  a: string;
  rotulo?: string;
  punteada?: boolean;
  /** Por dónde sale: la derecha (por defecto), arriba o abajo. */
  salida?: "derecha" | "arriba" | "abajo";
  /** Un regreso que corre por el borde de abajo del carril de llegada. */
  regreso?: boolean;
  cambio?: { n: number; tipo: "Nuevo" | "Cambia" };
}

export interface DiagramaDeProceso {
  caso: "proceso-hoy" | "proceso-futuro";
  titulo: string;
  carriles: readonly Carril[];
  pasos: readonly PasoDibujado[];
  flechas: readonly Flecha[];
  /** Sufijo para los id del SVG (dos copias del mismo diagrama en un documento). */
  sufijo: string;
}

const ANCHO = 1088;
const ROTULO = 128;
const X0 = 140;
const COL = 156;
const CAJA_W = 132;
const CAJA_H = 64;
const CARRIL_H = 132;
const FILA_EXTRA = 90;
const ARRIBA = 8;

interface Caja {
  x: number;
  y: number;
  w: number;
  h: number;
  cx: number;
  cy: number;
  paso: PasoDibujado;
}

/** Lo que el método no permite en un diagrama de proceso (los topes y el largo de los textos). Vacío = bien. */
export function problemasDelProceso(d: Pick<DiagramaDeProceso, "carriles" | "pasos">): string[] {
  const out: string[] = [];
  const palabras = (t: string) => t.trim().split(/\s+/).length;
  if (d.carriles.length > TOPES.carriles) out.push(`${d.carriles.length} carriles (el tope es ${TOPES.carriles})`);
  if (d.pasos.length > TOPES.pasos) out.push(`${d.pasos.length} pasos (el tope es ${TOPES.pasos})`);
  for (const p of d.pasos) {
    if (p.col < 0 || p.col >= TOPES.columnas) out.push(`«${p.texto}» va en la columna ${p.col} (hay ${TOPES.columnas})`);
    if (palabras(p.texto) > 6 || p.texto.length > 40) out.push(`«${p.texto}» pasa de 6 palabras o 40 caracteres`);
    if (p.traba && (palabras(p.traba.texto) > 5 || p.traba.texto.length > 24)) out.push(`La traba «${p.traba.texto}» pasa de 5 palabras o 24 caracteres`);
    if (!d.carriles.some((c) => c.id === p.carril)) out.push(`«${p.texto}» va en un carril que no existe`);
  }
  for (const c of d.carriles) if (renglones(c.nombre, 14).length > 2) out.push(`El carril «${c.nombre}» no cabe en 2 renglones de 14`);
  if (d.pasos.filter((p) => p.traba).length > TOPES.trabas) out.push(`Más de ${TOPES.trabas} trabas`);
  if (d.pasos.filter((p) => p.cambio).length > TOPES.cambios) out.push(`Más de ${TOPES.cambios} cambios`);
  return out;
}

export function dibujarProceso(d: DiagramaDeProceso): { svg: string; leyenda: string[] } {
  const problemas = problemasDelProceso(d);
  if (problemas.length) throw new Error(`El diagrama «${d.titulo}» no sigue el método: ${problemas.join("; ")}`);
  // Colores de los sistemas en el orden de los carriles.
  let k = 0;
  const colorDe = new Map<string, { borde: string; fondo: string }>();
  for (const c of d.carriles) if (c.sistema) colorDe.set(c.id, SISTEMAS[c.sistema] ?? PALETA[k++ % PALETA.length]);

  // Alto de cada carril según sus filas.
  const filas = new Map<string, number>();
  for (const p of d.pasos) filas.set(p.carril, Math.max(filas.get(p.carril) ?? 1, (p.fila ?? 0) + 1));
  const top = new Map<string, number>();
  const alto = new Map<string, number>();
  let y = ARRIBA;
  for (const c of d.carriles) {
    const h = CARRIL_H + FILA_EXTRA * ((filas.get(c.id) ?? 1) - 1);
    top.set(c.id, y);
    alto.set(c.id, h);
    y += h;
  }
  const H = y + ARRIBA;

  const cajas = new Map<string, Caja>();
  for (const p of d.pasos) {
    const x = X0 + COL * p.col + 12;
    const yy = (top.get(p.carril) ?? 0) + 34 + FILA_EXTRA * (p.fila ?? 0);
    cajas.set(p.id, {
      x,
      y: yy,
      w: CAJA_W,
      h: CAJA_H,
      cx: x + CAJA_W / 2,
      cy: yy + CAJA_H / 2,
      paso: p,
    });
  }

  const s = d.sufijo;
  const partes: string[] = [];
  partes.push(
    `<defs><marker id="punta-${s}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 z" fill="${GRIS_FLECHA}"/></marker></defs>`,
  );

  // Carriles.
  d.carriles.forEach((c, i) => {
    const t = top.get(c.id)!;
    const h = alto.get(c.id)!;
    partes.push(`<rect x="0" y="${t}" width="${ANCHO}" height="${h}" fill="${i % 2 ? "#F7F9FC" : "#FFFFFF"}"/>`);
    partes.push(`<rect x="0" y="${t}" width="${ROTULO}" height="${h}" fill="#EEF1F6"/>`);
    const color = colorDe.get(c.id);
    if (color) partes.push(`<rect x="0" y="${t}" width="5" height="${h}" fill="${color.borde}"/>`);
    const lineas = renglones(c.nombre, 14);
    partes.push(
      `<text x="16" y="${t + h / 2 - ((lineas.length - 1) * 16) / 2 + 4.5}" font-size="13" font-weight="700" fill="${NAVY}">${lineas
        .map((l, j) => `<tspan x="16" dy="${j === 0 ? 0 : 16}">${esc(l)}</tspan>`)
        .join("")}</text>`,
    );
    if (!d.pasos.some((p) => p.carril === c.id)) {
      partes.push(`<text x="${X0 + 12}" y="${t + h / 2 + 4.5}" font-size="13" font-style="italic" fill="${GRIS_FLECHA}">No participa</text>`);
    }
    partes.push(`<line x1="0" y1="${t + h}" x2="${ANCHO}" y2="${t + h}" stroke="#D9E0EC" stroke-width="1"/>`);
  });
  partes.push(`<line x1="${ROTULO}" y1="${ARRIBA}" x2="${ROTULO}" y2="${H - ARRIBA}" stroke="#D9E0EC" stroke-width="1"/>`);

  // Flechas (debajo de las cajas).
  const rotulos: string[] = [];
  for (const f of d.flechas) {
    const a = cajas.get(f.de)!;
    const b = cajas.get(f.a)!;
    const dash = f.punteada || f.regreso ? ` stroke-dasharray="5 4"` : "";
    let path: string;
    let rx: number;
    let ry: number;
    let anclaje = "start";
    if (f.regreso) {
      // Sube del borde de arriba de la salida al borde de abajo del carril de llegada, corre a la izquierda y entra por abajo.
      const yRuta = top.get(b.paso.carril)! + alto.get(b.paso.carril)! - 14;
      path = `M ${a.cx} ${a.y} V ${yRuta} H ${b.cx} V ${b.y + b.h}`;
      rx = (a.cx + b.cx) / 2;
      ry = yRuta - 6;
      anclaje = "middle";
    } else if (f.salida === "arriba" || f.salida === "abajo") {
      const y1 = f.salida === "arriba" ? a.y : a.y + a.h;
      path = `M ${a.cx} ${y1} V ${b.cy} H ${b.x}`;
      rx = a.cx + 6;
      ry = f.salida === "arriba" ? a.y - 14 : a.y + a.h + 14;
    } else if (Math.abs(a.cy - b.cy) < 1) {
      path = `M ${a.x + a.w} ${a.cy} H ${b.x}`;
      rx = a.x + a.w + 6;
      ry = a.cy - 6;
    } else {
      const xm = a.x + a.w + 12;
      path = `M ${a.x + a.w} ${a.cy} H ${xm} V ${b.cy} H ${b.x}`;
      rx = a.x + a.w + 6;
      // Si la flecha sube enseguida, el rótulo va debajo de la línea: arriba lo taparía el tramo que sube.
      ry = b.cy < a.cy ? a.cy + 14 : a.cy - 6;
    }
    partes.push(`<path d="${path}" fill="none" stroke="${GRIS_FLECHA}" stroke-width="1.5"${dash} marker-end="url(#punta-${s})"/>`);
    if (f.rotulo) {
      const conCambio = f.cambio ? 14 : 0;
      rotulos.push(
        `<text x="${rx + (anclaje === "middle" ? conCambio / 2 : 0)}" y="${ry}" text-anchor="${anclaje}" font-size="11" font-weight="700" fill="#5F6A88">${esc(f.rotulo)}</text>`,
      );
      if (f.cambio) {
        const ancho = f.rotulo.length * 6.1;
        const cx = anclaje === "middle" ? rx - ancho / 2 - 6 : rx - 14;
        rotulos.push(marca(cx, ry - 4, f.cambio.n, AZUL));
      }
    }
  }
  partes.push(...rotulos);

  // Cajas.
  const usadas = new Set<string>();
  for (const c of cajas.values()) {
    const p = c.paso;
    const sistema = colorDe.get(p.carril);
    let borde = sistema?.borde ?? "#9AA8C4";
    let fondo = sistema?.fondo ?? "#FFFFFF";
    let colorTexto = NAVY;
    let dash = "";
    if (p.supuesto) {
      borde = AMBAR;
      dash = ` stroke-dasharray="5 4"`;
      usadas.add("supuesto");
    }
    if (p.fase2) {
      borde = GRIS_FLECHA;
      fondo = "#FFFFFF";
      dash = ` stroke-dasharray="5 4"`;
      usadas.add("fase2");
    }
    const lineas = renglones(p.texto, 16);
    if (p.tipo === "inicio" || p.tipo === "fin") {
      const fin = p.tipo === "fin";
      fondo = fin ? NAVY : "#FFFFFF";
      colorTexto = fin ? "#FFFFFF" : NAVY;
      partes.push(
        `<rect x="${c.x}" y="${c.y}" width="${c.w}" height="${c.h}" rx="32" fill="${fondo}" stroke="${p.supuesto ? AMBAR : NAVY}" stroke-width="2"${dash}/>`,
      );
      usadas.add(fin ? "fin" : "inicio");
    } else if (p.tipo === "decision") {
      const { x, y: yy, w, h } = c;
      partes.push(
        `<polygon points="${x + 14},${yy} ${x + w - 14},${yy} ${x + w},${yy + h / 2} ${x + w - 14},${yy + h} ${x + 14},${yy + h} ${x},${yy + h / 2}" fill="#FFF6D6" stroke="${p.supuesto ? AMBAR : "#C9A227"}" stroke-width="1.5"${dash}/>`,
      );
      usadas.add("decision");
    } else if (p.tipo === "espera") {
      partes.push(
        `<rect x="${c.x}" y="${c.y}" width="${c.w}" height="${c.h}" rx="10" fill="#F3F6FB" stroke="${GRIS_FLECHA}" stroke-width="1.5" stroke-dasharray="4 3"/>`,
      );
      usadas.add("espera");
    } else {
      partes.push(`<rect x="${c.x}" y="${c.y}" width="${c.w}" height="${c.h}" rx="10" fill="${fondo}" stroke="${borde}" stroke-width="1.5"${dash}/>`);
      if (!sistema) usadas.add("paso");
    }
    partes.push(textoCentrado(c.cx, c.cy, lineas, { color: colorTexto }));

    if (p.supuesto) partes.push(etiqueta(c.x, c.y - 20, "Supuesto", AMBAR, "#FDF1DC"));
    if (p.fase2) partes.push(etiqueta(c.x, c.y - 20, "Fase 2", "#5F6A88", "#EEF1F6"));
    if (p.cambio) {
      partes.push(etiqueta(c.x, c.y - 20, p.cambio.tipo, AZUL, "#E7EDFB"));
      partes.push(marca(c.x + c.w, c.y, p.cambio.n, AZUL));
      usadas.add("cambio");
    }
    if (p.traba) {
      partes.push(marca(c.x + c.w, c.y, p.traba.n, ROJO));
      partes.push(
        `<text x="${c.cx}" y="${c.y + c.h + 16}" text-anchor="middle" font-size="11.5" font-weight="700" fill="${ROJO}">${esc(p.traba.texto)}</text>`,
      );
      usadas.add("traba");
    }
  }
  if (d.flechas.some((f) => f.punteada || f.regreso)) usadas.add("punteada");

  const etiquetaAria = `${d.titulo}. ${d.pasos.map((p) => p.texto).join(", ")}.`;
  const svg = `<svg role="img" aria-label="${esc(etiquetaAria)}" viewBox="0 0 ${ANCHO} ${H}" width="100%" style="display:block;min-width:760px;font-family:${LETRA}" xmlns="http://www.w3.org/2000/svg">
${partes.join("\n")}
</svg>`;
  const sistemasUsados = d.carriles
    .filter((c) => colorDe.has(c.id) && d.pasos.some((p) => p.carril === c.id))
    .map((c) => ({ nombre: c.nombre, color: colorDe.get(c.id)! }));
  return { svg, leyenda: leyendaDe(usadas, sistemasUsados) };
}

function marca(cx: number, cy: number, n: number, color: string): string {
  return `<g data-marca="${color === ROJO ? "traba" : "cambio"}"><circle cx="${cx}" cy="${cy}" r="11" fill="${color}" stroke="#FFFFFF" stroke-width="2"/><text x="${cx}" y="${cy + 4}" text-anchor="middle" font-size="12" font-weight="800" fill="#FFFFFF">${n}</text></g>`;
}

function etiqueta(x: number, y: number, texto: string, color: string, fondo: string): string {
  const w = texto.length * 6.4 + 14;
  return `<g><rect x="${x}" y="${y}" width="${w}" height="16" rx="8" fill="${fondo}"/><text x="${x + 7}" y="${y + 11.5}" font-size="10.5" font-weight="700" fill="${color}">${esc(texto)}</text></g>`;
}

const MUESTRA: Record<string, string> = {
  inicio: `<span><i style="border-color:${NAVY};border-radius:6px;background:#fff"></i>Empieza</span>`,
  fin: `<span><i style="border-color:${NAVY};border-radius:6px;background:${NAVY}"></i>Termina</span>`,
  paso: `<span><i style="border-color:#9AA8C4;background:#fff"></i>Lo hace una persona</span>`,
  decision: `<span><i style="border-color:#C9A227;background:#FFF6D6"></i>Una decisión</span>`,
  espera: `<span><i style="border-color:${GRIS_FLECHA};border-style:dashed;background:#F3F6FB"></i>Una espera</span>`,
  traba: `<span><i style="border-color:${ROJO};background:${ROJO};border-radius:50%"></i>Dónde se traba</span>`,
  cambio: `<span><i style="border-color:${AZUL};background:${AZUL};border-radius:50%"></i>Lo que cambia frente a hoy</span>`,
  supuesto: `<span><i style="border-color:${AMBAR};border-style:dashed;background:#fff"></i>Supuesto: falta confirmarlo</span>`,
  fase2: `<span><i style="border-color:${GRIS_FLECHA};border-style:dashed;background:#fff"></i>Fase 2</span>`,
  punteada: `<span><i style="width:18px;height:0;border:0;border-top:2px dashed ${GRIS_FLECHA};border-radius:0"></i>Aparte o de regreso</span>`,
};

/** La leyenda en el orden del método; los sistemas, uno por carril con su nombre, después de «Lo hace una persona». */
function leyendaDe(
  usadas: Set<string>,
  sistemas: readonly {
    nombre: string;
    color: { borde: string; fondo: string };
  }[],
): string[] {
  const out: string[] = [];
  for (const k of ["inicio", "fin", "paso", "sistemas", "decision", "espera", "traba", "cambio", "supuesto", "fase2", "punteada"]) {
    if (k === "sistemas") {
      for (const s of sistemas) out.push(`<span><i style="border-color:${s.color.borde};background:${s.color.fondo}"></i>Lo hace ${esc(s.nombre)}</span>`);
    } else if (usadas.has(k)) out.push(MUESTRA[k]);
  }
  return out;
}

/** La figura entera: lo que Nexus lee (data-diagrama, data-metodo) más la leyenda. */
export function figura(caso: string, svg: string, leyenda: readonly string[], extra = ""): string {
  return `<figure data-diagrama="${caso}" data-metodo="${VERSION_DEL_METODO}"${extra} style="margin:0;display:flex;flex-direction:column;gap:10px">
<div style="overflow-x:auto;background:#ffffff;border:1px solid #D9E0EC;border-radius:12px">
${svg}
</div>
<figcaption class="leyenda-fila">${leyenda.join("")}</figcaption>
</figure>`;
}

/* ─────────────────────────── Intención: tres columnas ─────────────────────────── */

export interface Fuente {
  nombre: string;
  /** El sistema: dos tarjetas del mismo sistema llevan el mismo color. */
  sistema?: string;
  datos: readonly string[];
  /** Fase 2 o fuera de esta etapa: gris punteado. */
  fase2?: boolean;
  flecha: { texto: string; idaYVuelta?: boolean };
}
export interface Destino {
  equipo: string;
  ve: string;
}
export interface ObjetoDelCentro {
  nombre: string;
  detalle: string;
  sinConfirmar?: boolean;
}
export interface DiagramaDeIntencion {
  titulo: string;
  fuentes: readonly Fuente[];
  centro: {
    nombre: string;
    llave: string;
    regla: string;
    objetos: readonly ObjetoDelCentro[];
  };
  equipos: readonly Destino[];
  sufijo: string;
}

const COL_W = 280;
const XS = [16, 404, 792];

export function dibujarIntencion(d: DiagramaDeIntencion): {
  svg: string;
  leyenda: string[];
} {
  const s = d.sufijo;
  const partes: string[] = [];
  const Y0 = 44;
  partes.push(
    `<defs><marker id="punta-${s}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 z" fill="${GRIS_FLECHA}"/></marker></defs>`,
  );
  ["De dónde sale", "Cómo se une", "Qué ve cada equipo"].forEach((t, i) => {
    partes.push(`<text x="${XS[i]}" y="24" font-size="11" font-weight="800" letter-spacing="1" fill="#5F6A88">${t.toUpperCase()}</text>`);
  });

  // Fuentes.
  const porSistema = new Map<string, { borde: string; fondo: string }>();
  let k = 0;
  let y = Y0;
  const fuentesY: {
    cy: number;
    f: Fuente;
    color: { borde: string; fondo: string };
  }[] = [];
  for (const f of d.fuentes) {
    const clave = f.sistema ?? f.nombre;
    if (!f.fase2 && !porSistema.has(clave)) porSistema.set(clave, PALETA[k++ % PALETA.length]);
    const color = f.fase2 ? { borde: GRIS_FLECHA, fondo: "#FFFFFF" } : porSistema.get(clave)!;
    const h = 40 + f.datos.length * 19 + 8;
    const dash = f.fase2 ? ` stroke-dasharray="5 4"` : "";
    partes.push(`<rect x="${XS[0]}" y="${y}" width="${COL_W}" height="${h}" rx="10" fill="${color.fondo}" stroke="${color.borde}" stroke-width="1.5"${dash}/>`);
    partes.push(`<text x="${XS[0] + 14}" y="${y + 24}" font-size="14" font-weight="800" fill="${NAVY}">${esc(f.nombre)}</text>`);
    if (f.fase2) partes.push(etiqueta(XS[0] + COL_W - 64, y + 12, "Fase 2", "#5F6A88", "#EEF1F6"));
    f.datos.forEach((dato, j) => {
      partes.push(`<text x="${XS[0] + 14}" y="${y + 46 + j * 19}" font-size="12.5" font-weight="500" fill="#3B4668">· ${esc(dato)}</text>`);
    });
    fuentesY.push({ cy: y + 26, f, color });
    y += h + 16;
  }
  const altoFuentes = y - 16;

  // Equipos.
  const EQ_H = 74;
  const equiposY: number[] = [];
  y = Y0;
  for (const e of d.equipos) {
    partes.push(`<rect x="${XS[2]}" y="${y}" width="${COL_W}" height="${EQ_H}" rx="10" fill="#FFFFFF" stroke="${NAVY}" stroke-width="1.5"/>`);
    partes.push(`<text x="${XS[2] + 14}" y="${y + 23}" font-size="13.5" font-weight="800" fill="${NAVY}">${esc(e.equipo)}</text>`);
    renglones(e.ve, 38)
      .slice(0, 2)
      .forEach((l, j) => {
        partes.push(`<text x="${XS[2] + 14}" y="${y + 43 + j * 17}" font-size="12.5" font-weight="500" fill="#3B4668">${esc(l)}</text>`);
      });
    equiposY.push(y + EQ_H / 2);
    y += EQ_H + 12;
  }
  const altoEquipos = y - 12;

  // Centro.
  const c = d.centro;
  const finObjetos = Y0 + 88 + renglones(c.regla, 40).length * 17 + 8 + 14 + c.objetos.length * 40 + 8;
  const centroH = Math.max(altoFuentes, altoEquipos, finObjetos) - Y0;
  const hub = SISTEMAS.HubSpot;
  partes.push(`<rect x="${XS[1]}" y="${Y0}" width="${COL_W}" height="${centroH}" rx="12" fill="${hub.fondo}" stroke="${hub.borde}" stroke-width="2"/>`);
  partes.push(`<text x="${XS[1] + 16}" y="${Y0 + 30}" font-size="20" font-weight="800" fill="${NAVY}">${esc(c.nombre)}</text>`);
  // La llave.
  const llaveW = c.llave.length * 6.6 + 22;
  partes.push(`<rect x="${XS[1] + 16}" y="${Y0 + 44}" width="${llaveW}" height="22" rx="11" fill="${NAVY}"/>`);
  partes.push(`<text x="${XS[1] + 27}" y="${Y0 + 59}" font-size="11.5" font-weight="700" fill="#FFD84A">${esc(c.llave)}</text>`);
  renglones(c.regla, 40).forEach((l, j) => {
    partes.push(`<text x="${XS[1] + 16}" y="${Y0 + 88 + j * 17}" font-size="12.5" font-weight="600" fill="${NAVY}">${esc(l)}</text>`);
  });
  let yo = Y0 + 88 + renglones(c.regla, 40).length * 17 + 8;
  partes.push(`<text x="${XS[1] + 16}" y="${yo + 4}" font-size="10.5" font-weight="800" letter-spacing="1" fill="#5F6A88">DÓNDE CAE CADA DATO</text>`);
  yo += 14;
  for (const o of c.objetos) {
    const dash = o.sinConfirmar ? ` stroke-dasharray="5 4"` : "";
    partes.push(
      `<rect x="${XS[1] + 12}" y="${yo}" width="${COL_W - 24}" height="34" rx="8" fill="#FFFFFF" stroke="${o.sinConfirmar ? AMBAR : "#F2B8A6"}" stroke-width="1.2"${dash}/>`,
    );
    partes.push(`<text x="${XS[1] + 22}" y="${yo + 14}" font-size="12" font-weight="800" fill="${NAVY}">${esc(o.nombre)}</text>`);
    partes.push(`<text x="${XS[1] + 22}" y="${yo + 28}" font-size="11" font-weight="500" fill="#3B4668">${esc(o.detalle)}</text>`);
    yo += 40;
  }

  // Flechas: de cada fuente al centro, y del centro a cada equipo.
  const usadas = new Set<string>(["sistema", "centro", "equipo"]);
  for (const { cy, f } of fuentesY) {
    const dash = f.fase2 ? ` stroke-dasharray="5 4"` : "";
    const inicio = f.flecha.idaYVuelta ? ` marker-start="url(#punta-${s})"` : "";
    partes.push(
      `<path d="M ${XS[0] + COL_W} ${cy} H ${XS[1]}" fill="none" stroke="${GRIS_FLECHA}" stroke-width="1.5"${dash}${inicio} marker-end="url(#punta-${s})"/>`,
    );
    renglones(f.flecha.texto, 15).forEach((l, j) => {
      partes.push(
        `<text x="${(XS[0] + COL_W + XS[1]) / 2}" y="${cy - 8 - (renglones(f.flecha.texto, 15).length - 1 - j) * 13}" text-anchor="middle" font-size="10.5" font-weight="700" fill="#5F6A88">${esc(l)}</text>`,
      );
    });
    if (f.fase2) usadas.add("fase2");
    if (f.flecha.idaYVuelta) usadas.add("idaYVuelta");
  }
  for (const cy of equiposY) {
    partes.push(`<path d="M ${XS[1] + COL_W} ${cy} H ${XS[2]}" fill="none" stroke="${GRIS_FLECHA}" stroke-width="1.5" marker-end="url(#punta-${s})"/>`);
  }
  if (c.objetos.some((o) => o.sinConfirmar)) usadas.add("sinConfirmar");

  const H = Y0 + centroH + 20;
  const aria = `${d.titulo}. De: ${d.fuentes.map((f) => f.nombre).join(", ")}. Se une en ${c.nombre} con ${c.llave}. Lo ven: ${d.equipos.map((e) => e.equipo).join(", ")}.`;
  const svg = `<svg role="img" aria-label="${esc(aria)}" viewBox="0 0 ${ANCHO} ${H}" width="100%" style="display:block;min-width:760px;font-family:${LETRA}" xmlns="http://www.w3.org/2000/svg">
${partes.join("\n")}
</svg>`;
  const leyenda = [
    `<span><i style="border-color:#127A6C;background:#E3F3F0"></i>De dónde sale (cada sistema con su color)</span>`,
    `<span><i style="border-color:${hub.borde};background:${hub.fondo}"></i>HubSpot: donde se une</span>`,
    `<span><i style="border-color:${NAVY};background:#fff"></i>Qué ve cada equipo</span>`,
    usadas.has("idaYVuelta") ? `<span><i style="width:18px;height:0;border:0;border-top:2px solid ${GRIS_FLECHA};border-radius:0"></i>Va y vuelve</span>` : "",
    usadas.has("fase2") ? `<span><i style="border-color:${GRIS_FLECHA};border-style:dashed;background:#fff"></i>Fase 2</span>` : "",
    usadas.has("sinConfirmar") ? `<span><i style="border-color:${AMBAR};border-style:dashed;background:#fff"></i>Sin confirmar</span>` : "",
  ].filter(Boolean);
  return { svg, leyenda };
}
