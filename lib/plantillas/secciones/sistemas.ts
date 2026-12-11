/**
 * lib/plantillas/secciones/sistemas.ts — los bloques de «2 · Los sistemas» del catálogo: la arquitectura de la solución
 * (HubSpot al centro, quién manda en cada dato, fuera de esta etapa) y las conexiones (11 dic). PURO.
 *
 * Las conexiones son un bloque aparte desde el 11 dic: el Diseño de la integración las cuenta en la vista para quien
 * integra, y «quién manda» en la vista para el negocio; dentro de un mismo documento una clave aparece una sola vez.
 */
import { BLOQUES } from "./catalogo";
import { rayas, subRotulo, tabla } from "./html";
import type { Cabeza, Seccion } from "./seccion";

/** Los colores de los sistemas, en el orden en que se nombran (HubSpot tiene el suyo). */
export const COLORES_DE_SISTEMA = [
  { borde: "#127A6C", fondo: "#E3F3F0" },
  { borde: "#2F5FD0", fondo: "#E7EDFB" },
  { borde: "#9A5B00", fondo: "#FDF1DC" },
  { borde: "#6B3FA0", fondo: "#F1EAFB" },
] as const;
const HUBSPOT = { borde: "#E0562F", fondo: "#FDEBE5" };
const FUERA = { borde: "#8A93AC", fondo: "#ffffff" };

export interface SistemaDelDiagrama {
  nombre: string;
  texto: string;
  /** Fuera de esta etapa: borde punteado y sin flecha. */
  fuera?: boolean;
  /** Lo que viaja hacia HubSpot y cuándo («solicitudes<br>al enviarse»); `roto` lo pinta como lo que hoy no funciona. */
  flecha?: { texto: string; roto?: boolean };
}

export interface FilaQuienManda {
  sistema: string;
  queHaceAqui: string;
  mandaEn: string;
  soloCopia: string;
  /** Cómo va hoy: un chip de avance. */
  hoy: string;
}

function flechaSvg(color: string, roto: boolean): string {
  const dash = roto ? ` stroke-dasharray="6 4"` : "";
  return `<svg aria-hidden="true" width="120" height="14" viewBox="0 0 120 14"><line x1="2" y1="7" x2="112" y2="7" stroke="${color}" stroke-width="2"${dash}></line><path d="M110 2 L118 7 L110 12" fill="none" stroke="${color}" stroke-width="2"></path></svg>`;
}

/**
 * Arquitectura de la solución. Sin `sistemas`, va sin el diagrama (cuando otra sección de la plantilla ya los dibuja):
 * entonces es la variante «sin-diagrama».
 */
export function arquitectura(d: {
  cabeza?: Partial<Cabeza>;
  hubspot?: string;
  sistemas?: readonly SistemaDelDiagrama[];
  quienManda: readonly FilaQuienManda[];
  quienMandaBajada?: string;
  fuera?: string;
  aFuturo?: string;
}): Seccion {
  const B = BLOQUES.arquitectura_solucion;
  const con = !!d.sistemas?.length;
  let diagrama = "";
  if (d.sistemas?.length) {
    let i = 0;
    const colores = d.sistemas.map((s) => (s.fuera ? FUERA : COLORES_DE_SISTEMA[i++ % COLORES_DE_SISTEMA.length]));
    const leyenda = [
      `<span><i style="border-color:${HUBSPOT.borde};background:${HUBSPOT.fondo}"></i>HubSpot</span>`,
      ...d.sistemas.map((s, k) =>
        s.fuera ? "" : `<span><i style="border-color:${colores[k].borde};background:${colores[k].fondo}"></i>${s.nombre}</span>`,
      ),
      d.sistemas.some((s) => s.fuera) ? `<span><i style="border-color:${FUERA.borde};border-style:dashed;background:#ffffff"></i>Fuera de esta etapa</span>` : "",
      d.sistemas.some((s) => s.flecha?.roto) ? `<span><i style="width:18px;height:0;border:0;border-top:2px dashed #B42318;border-radius:0"></i>Roto hoy</span>` : "",
    ].join("");
    const cajas = d.sistemas
      .map((s, k) =>
        s.fuera
          ? `<div class="sis" style="border-style:dashed;border-color:${FUERA.borde};color:#5F6A88"><b>${s.nombre}</b><span>${s.texto}</span></div>`
          : `<div class="sis" style="border-color:${colores[k].borde};background:${colores[k].fondo}"><b>${s.nombre}</b><span>${s.texto}</span></div>`,
      )
      .join("\n");
    const flechas = d.sistemas
      .map((s, k) =>
        s.flecha
          ? `${flechaSvg(s.fuera ? FUERA.borde : colores[k].borde, !!s.flecha.roto)}<span${s.flecha.roto ? ` style="color:#B42318"` : ""}>${s.flecha.texto}</span>`
          : "",
      )
      .join("\n");
    diagrama = `<div class="leyenda-fila">${leyenda}</div>
<div class="diagrama">
<div class="izq">
${cajas}
</div>
<div class="flechas">
${flechas}
</div>
<div class="centro"><b>HubSpot</b><span>${d.hubspot ?? ""}</span></div>
</div>`;
  }
  const quien = tabla(
    [
      { texto: "Sistema", ancho: "20%" },
      { texto: "Qué hace aquí", ancho: "28%" },
      { texto: "Manda en", ancho: "20%" },
      { texto: "Solo copia", ancho: "18%" },
      { texto: "Hoy", ancho: "14%" },
    ],
    d.quienManda.map((f) => [f.sistema, f.queHaceAqui, f.mandaEn, f.soloCopia, f.hoy]),
  );
  const bajadaQuien = d.quienMandaBajada ?? "Cuando dos sistemas tienen el mismo dato, uno manda y el otro copia. Así nadie corrige una factura en HubSpot.";
  const finales = [
    d.fuera ? { titulo: "Fuera de esta etapa", texto: d.fuera } : null,
    d.aFuturo ? { titulo: "A futuro", texto: d.aFuturo } : null,
  ].filter((x): x is { titulo: string; texto: string } => !!x);
  const cuerpo = [
    diagrama,
    con ? subRotulo("Quién manda en cada dato") : "",
    con ? `<p class="bajada">${bajadaQuien}</p>` : "",
    quien,
    finales.length ? rayas(finales) : "",
  ]
    .filter(Boolean)
    .join("\n");
  return {
    clave: B.clave,
    nombre: B.nombre,
    palabras: B.palabras,
    bloque: "arquitectura_solucion",
    variante: con ? "con-diagrama" : "sin-diagrama",
    cabeza: {
      rotulo: "Sistemas y conexiones",
      titulo: con ? "Arquitectura de la solución" : "Quién manda en cada dato",
      bajada: con ? "HubSpot es el centro: todo lo que pide o compra una persona llega a su ficha." : bajadaQuien,
      ...d.cabeza,
    },
    cuerpo,
  };
}

export interface Conexion {
  /** «T1 · Pedido en línea». */
  nombre: string;
  /** Cómo se conecta: «conector de Shopify», «API de Smarteam», «nativa». */
  como: string;
  queViaja: string;
  direccion: string;
  cuando: string;
  /** La llave que evita duplicados, o un chip si falta definirla. */
  comoNoSeDuplica: string;
  /** Un chip de avance. */
  estado: string;
}

export function conexiones(d: { cabeza?: Partial<Cabeza>; conexiones: readonly Conexion[] }): Seccion {
  const B = BLOQUES.conexiones;
  return {
    clave: B.clave,
    nombre: B.nombre,
    palabras: B.palabras,
    bloque: "conexiones",
    variante: "base",
    cabeza: { rotulo: "Los mensajes entre los sistemas", titulo: "Las conexiones", ...d.cabeza },
    cuerpo: tabla(
      [
        { texto: "Conexión", ancho: "19%" },
        { texto: "Qué viaja", ancho: "21%" },
        { texto: "Dirección", ancho: "15%" },
        { texto: "Cuándo", ancho: "14%" },
        { texto: "Cómo no se duplica", ancho: "17%" },
        { texto: "Estado", ancho: "14%" },
      ],
      d.conexiones.map((c) => [`${c.nombre}<span class="sub">${c.como}</span>`, c.queViaja, c.direccion, c.cuando, c.comoNoSeDuplica, c.estado]),
    ),
  };
}
