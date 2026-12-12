/**
 * lib/plantillas/secciones/con-el-cliente.ts — los bloques de «3 · Con el cliente» del catálogo: lo que necesitamos de ti,
 * lo que falta decidir y la aprobación (11 dic). PURO.
 */
import { MARCA_INTERNA } from "@/lib/artefactos/lo-interno";
import { BLOQUES } from "./catalogo";
import { bloquea } from "./chips";
import { conObligatorio, nota, tabla, type Obligatorio } from "./html";
import type { Cabeza, Seccion } from "./seccion";

/* ── Lo que necesitamos de ti ──────────────────────────────────────────────── */

export interface Pedido {
  queHaceFalta: string;
  /** Las columnas de una base para importar (con * las obligatorias): se ven al abrir «Ver las columnas». */
  columnas?: readonly string[];
  quienLoEntrega: string;
  paraCuando: string;
  queFrena: string;
  /** Un chip de avance. */
  estado: string;
}

export function cargaDeDatos(d: { cabeza?: Partial<Cabeza>; pedidos: readonly Pedido[]; nota?: string }): Seccion {
  const B = BLOQUES.carga_de_datos;
  const conColumnas = d.pedidos.some((p) => p.columnas?.length);
  const filas = d.pedidos.map((p) => [
    p.columnas?.length
      ? `${p.queHaceFalta}<details><summary>Ver las columnas</summary><ul class="pastillas">${p.columnas.map((c) => `<li class="col">${c}</li>`).join("")}</ul></details>`
      : p.queHaceFalta,
    p.quienLoEntrega,
    p.paraCuando,
    p.queFrena,
    p.estado,
  ]);
  const pie =
    d.nota ??
    (conColumnas ? "* columna obligatoria. Antes de mandar una base: sin filas repetidas, fechas en DD/MM/AAAA y las opciones escritas igual que en las propiedades." : "");
  return {
    clave: B.clave,
    nombre: B.nombre,
    palabras: B.palabras,
    bloque: "carga_de_datos",
    variante: "base",
    cabeza: {
      rotulo: "Para poder avanzar",
      titulo: "Lo que necesitamos de ti",
      bajada: "Sin esto no se puede avanzar. Cada fila dice quién lo entrega y para cuándo.",
      ...d.cabeza,
    },
    cuerpo: [
      tabla(
        [
          { texto: "Qué hace falta", ancho: "34%" },
          { texto: "Quién lo entrega", ancho: "16%" },
          { texto: "Para cuándo", ancho: "14%" },
          { texto: "Qué frena si no llega", ancho: "22%" },
          { texto: "Estado", ancho: "14%" },
        ],
        filas,
      ),
      pie ? nota(pie) : "",
    ]
      .filter(Boolean)
      .join("\n"),
  };
}

/* ── Lo que falta decidir ──────────────────────────────────────────────────── */

export interface Decision {
  pregunta: string;
  /** Qué pasa con cada opción. */
  queSePasa: string;
  propuesta?: string;
  decide: string;
  paraCuando: string;
  bloquea: boolean;
}

export function decisiones(d: { cabeza?: Partial<Cabeza>; decisiones: readonly Decision[]; fechas?: readonly { fecha: string; quePasa: string }[] }): Seccion {
  const B = BLOQUES.decisiones;
  const tarjetas = d.decisiones
    .map(
      (x) => `<div class="tarjeta">
<b>${x.pregunta}</b>
<div class="texto">${x.queSePasa}</div>${x.propuesta ? `\n<div class="texto"><b style="color:#051849">Propuesta:</b> ${x.propuesta}</div>` : ""}
<div class="pie"><span><b>Decide:</b> ${x.decide}</span><span>· Para ${x.paraCuando}</span>${bloquea(x.bloquea)}</div>
</div>`,
    )
    .join("\n");
  const fechas = d.fechas?.length
    ? tabla([{ texto: "Fecha", ancho: "18%" }, "Qué pasa"], d.fechas.map((f) => [f.fecha, f.quePasa]))
    : "";
  return {
    clave: B.clave,
    nombre: B.nombre,
    palabras: B.palabras,
    bloque: "decisiones",
    variante: "base",
    cabeza: {
      rotulo: "Lo que falta decidir",
      titulo: "Lo que falta decidir",
      bajada: "No son técnicas: las decide el negocio. Mientras no se decidan, se construye lo demás.",
      ...d.cabeza,
    },
    cuerpo: [`<div class="tarjetas">\n${tarjetas}\n</div>`, fechas].filter(Boolean).join("\n"),
  };
}

/* ── Aprobación ────────────────────────────────────────────────────────────── */

export interface PasoDeAprobacion {
  /** «Lo preparó», «Lo aprueba», «Construye». */
  quien: string;
  nombre: string;
  estado: "hecho" | "pendiente" | "despues";
  /** La fecha o el momento («Al aprobarse»). */
  cuando: string;
  nota?: string;
  /** El paso del cliente (o de quien valida) es un dato obligatorio. */
  obligatorio?: Obligatorio;
  /**
   * Lo aprueba el CLIENTE: va en «Para avanzar necesitamos tu visto bueno», lo único de la aprobación que el cliente ve. Los
   * demás pasos (quién preparó, quién validó por dentro, quién construye) son la escalera del equipo (12 dic).
   */
  delCliente?: boolean;
}

const MARCA = { hecho: "✓", pendiente: "●", despues: "○" } as const;

const pintarPaso = (p: PasoDeAprobacion) =>
  conObligatorio(
    p.obligatorio,
    `<div class="paso"><span class="quien">${p.quien}</span><b>${p.nombre}</b><span class="${p.estado}">${MARCA[p.estado]} ${p.cuando}</span>${p.nota ? `<small>${p.nota}</small>` : ""}</div>`,
  );

/** Lo que dice la escalera del equipo, para la lista de lo que se oculta. */
const ESCALERA_POR_DENTRO = "Quién preparó y quién validó por dentro";

/**
 * La aprobación: la escalera del equipo (quién preparó, quién validó por dentro y quién construye, con `notaInterna` arriba)
 * va marcada como interna; al cliente le queda un solo bloque, «Para avanzar necesitamos tu visto bueno», con los pasos que
 * son suyos. Sin un paso del cliente, la sección entera es del equipo.
 */
export function aprobacion(d: {
  cabeza?: Partial<Cabeza>;
  pasos: readonly PasoDeAprobacion[];
  notaInterna?: string;
  /** La frase del bloque del cliente; por defecto, «Para avanzar necesitamos tu visto bueno». */
  pide?: string;
}): Seccion {
  const B = BLOQUES.cierre;
  const delCliente = d.pasos.filter((p) => p.delCliente);
  const porDentro = d.pasos.filter((p) => !p.delCliente);
  const nota = d.notaInterna ? `<p class="por-dentro">${d.notaInterna}</p>\n` : "";
  const escalera = porDentro.length
    ? `<div ${MARCA_INTERNA}="${ESCALERA_POR_DENTRO}">\n${nota}<div class="escalera">\n${porDentro.map(pintarPaso).join("\n")}\n</div>\n</div>`
    : "";
  const vistoBueno = delCliente.length
    ? `<div class="visto-bueno">\n<p class="pide">${d.pide ?? "Para avanzar necesitamos tu visto bueno"}</p>\n<div class="escalera">\n${delCliente.map(pintarPaso).join("\n")}\n</div>\n</div>`
    : "";
  return {
    clave: B.clave,
    nombre: B.nombre,
    palabras: B.palabras,
    bloque: "cierre",
    variante: "base",
    navy: true,
    cabeza: { rotulo: "Aprobación", titulo: "Listo para construir", ...d.cabeza },
    cuerpo: [escalera, vistoBueno].filter(Boolean).join("\n"),
    ...(delCliente.length ? {} : { interno: "La aprobación por dentro" }),
  };
}
