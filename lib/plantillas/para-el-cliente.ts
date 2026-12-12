/**
 * lib/plantillas/para-el-cliente.ts — LO QUE LE LLEGA AL CLIENTE de un documento armado en Claude (12 dic, pedido de
 * Elías: los documentos listos para presentar). El chokepoint del lado del servidor: el enlace del cliente sirve SOLO lo que
 * devuelve `paraElCliente`, y «Mostrar esta versión al cliente» y «Compartir» se niegan con lo que dice.
 *
 * ── LAS REGLAS ───────────────────────────────────────────────────────────────
 *  · Lo interno se OCULTA, no se quita: el documento guardado lo conserva y el equipo lo ve en Nexus con el rótulo «Solo
 *    para el equipo» (`conElRotuloInterno`). Al cliente no le llega: el elemento marcado con `data-interno`
 *    (lib/artefactos/lo-interno.ts) se saca ENTERO del HTML antes de servirlo, con su texto. Esconderlo con CSS no
 *    alcanza: el texto viajaría igual.
 *  · El valor de la marca puede decir qué es («data-interno="Quién preparó y quién validó"»): es lo que lee el equipo en
 *    la lista de lo que se oculta.
 *  · La plantilla manda: una sección que en la plantilla es interna se saca aunque el documento haya perdido la marca
 *    (por su `data-seccion`). Y si la plantilla marca algo como interno y el documento no trae NINGUNA marca, no se sirve.
 *  · FALLA CERRADO: si una pieza marcada no se puede recortar con seguridad (la cierra otra etiqueta o el final del
 *    documento, y el navegador podría leer distinto dónde termina), o si después de recortar queda una marca, el documento
 *    no se sirve y se dice por qué.
 *  · Un hueco sin llenar (`[[ … ]]`) o un «Falta el dato» en lo que ve el cliente no se presenta: Nexus dice cuáles son.
 *    Los de una pieza interna no cuentan (no le llegan).
 *
 * Se lee con htmlparser2 en el modo del navegador (sin reconocer `<div/>` como cerrado, como el navegador), el mismo
 * lector que ya usa la revisión (./revisar-html.ts), que rechaza antes lo que el navegador y el lector leerían distinto.
 */
import { Parser } from "htmlparser2";
import { AVISO_DE_EJEMPLO, ESTILO_DE_LO_INTERNO, MARCA_INTERNA } from "@/lib/artefactos/lo-interno";
import { inicioDelDocumento } from "./aislado";
import { sinTildes } from "./estructura";

/** Lo que el navegador no muestra como texto. */
const SIN_TEXTO = new Set(["script", "style", "template", "noscript", "title"]);

/**
 * Etiquetas que el navegador lee distinto que este lector (texto crudo, obsoletas o que no son vacías en el navegador):
 * con una de ellas no se puede asegurar dónde termina una pieza, así que el documento no se sirve al cliente.
 */
const RARAS = new Set(["noembed", "noframes", "noscript", "plaintext", "xmp", "listing", "iframe", "command", "keygen", "basefont", "bgsound", "frame", "frameset", "isindex", "image", "menuitem"]);

/** Las etiquetas que el navegador cierra solas (las únicas que pueden terminar con su apertura fuera de un SVG). */
const VACIAS = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "param", "source", "track", "wbr"]);

/** Un elemento con la marca, visto en el HTML crudo (la última red: lo que el lector no vio como elemento). */
const MARCA_EN_CRUDO = new RegExp(`<[a-z][^>]*[\\s/]${MARCA_INTERNA}\\b`, "i");

const HUECO = /\[\[[^[\]]{0,300}\]\]/g;
const FALTA_EL_DATO = /falta el dato/;

interface Recorrido {
  /** Los tramos [desde, hasta) del HTML que son internos (solo los de afuera: uno dentro de otro no se repite). */
  tramos: Array<[number, number]>;
  /** Qué es cada pieza interna, para la lista del equipo. */
  piezas: string[];
  /** Por qué no se puede recortar, si no se puede. */
  problema: string | null;
  /** El texto visible fuera de lo interno (para buscar los huecos). */
  texto: string;
  /** Cuántos elementos llevan la marca (también los de adentro de otro). */
  marcas: number;
  /** Las marcas sin contar la franja «Ejemplo del formato», que Claude quita al armar. */
  marcasDeContenido: number;
}

const corto = (s: string, n = 70) => {
  const t = s.replace(/\s+/g, " ").trim();
  return t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t;
};

/** Recorre el HTML y ubica lo interno: lo marcado y las secciones que la plantilla marca como internas. */
function recorrer(html: string, seccionesInternas: ReadonlySet<string>): Recorrido {
  const tramos: Array<[number, number]> = [];
  const piezas: string[] = [];
  let problema: string | null = null;
  let texto = "";
  let marcas = 0;
  let marcasDeContenido = 0;
  let foraneo = 0;
  /* La pila de elementos abiertos: si es interno, dónde empieza, dónde termina su etiqueta de apertura y qué es. */
  const pila: Array<{ nombre: string; interno: boolean; desde: number; finDeLaApertura: number; que: string; texto: string }> = [];
  let dentroDeInterno = 0;
  let sinTexto = 0;

  const parser: Parser = new Parser(
    {
      onopentag(name, a) {
        const marcado = MARCA_INTERNA in a;
        if (marcado) marcas++;
        if (marcado && (a[MARCA_INTERNA] ?? "").trim() !== AVISO_DE_EJEMPLO) marcasDeContenido++;
        if (RARAS.has(name)) problema ??= `El documento usa <${name}>, que el navegador lee distinto: no se puede asegurar qué ve el cliente.`;
        if (name === "svg" || name === "math") foraneo++;
        const porLaPlantilla = !!a["data-seccion"] && seccionesInternas.has(a["data-seccion"]);
        // Solo el de afuera abre un tramo: uno marcado dentro de otro ya se va con él.
        const interno = (marcado || porLaPlantilla) && dentroDeInterno === 0;
        const que = (a[MARCA_INTERNA] ?? "").trim() || (a["data-nombre"] ?? "").trim();
        pila.push({ nombre: name, interno, desde: parser.startIndex, finDeLaApertura: parser.endIndex, que, texto: "" });
        if (interno) dentroDeInterno = 1;
        if (SIN_TEXTO.has(name)) sinTexto++;
      },
      ontext(t) {
        if (sinTexto) return;
        if (dentroDeInterno) {
          const abierto = [...pila].reverse().find((e) => e.interno);
          if (abierto && abierto.texto.length < 200) abierto.texto += t;
        } else texto += t;
      },
      onclosetag(name, implicita) {
        const e = pila.pop();
        if (!e) return;
        if (SIN_TEXTO.has(name)) sinTexto = Math.max(0, sinTexto - 1);
        if (name === "svg" || name === "math") foraneo = Math.max(0, foraneo - 1);
        if (e.interno) {
          // Se cierra el de afuera: con él, todo lo marcado adentro.
          dentroDeInterno = 0;
          let hasta: number;
          if (!implicita) {
            // Cerrado con su etiqueta: termina en el «>» de esa etiqueta.
            const fin = html.indexOf(">", parser.endIndex);
            hasta = fin === -1 ? -1 : fin + 1;
          } else if (parser.endIndex === e.finDeLaApertura && (VACIAS.has(e.nombre) || foraneo > 0)) {
            // Una etiqueta vacía (`<br>`) o autocerrada en un SVG: termina con su apertura.
            hasta = e.finDeLaApertura + 1;
          } else hasta = -1;
          if (hasta === -1) {
            problema ??= `La pieza «${corto(e.que || e.texto || e.nombre)}» marcada como solo para el equipo no se cierra con su etiqueta (</${e.nombre}>): no se puede saber dónde termina.`;
          } else {
            tramos.push([e.desde, hasta]);
            piezas.push(corto(e.que || e.texto || `<${e.nombre}>`));
          }
        }
      },
    },
    { decodeEntities: true, lowerCaseTags: true, lowerCaseAttributeNames: true },
  );
  parser.write(html);
  parser.end();
  return { tramos, piezas, problema, texto, marcas, marcasDeContenido };
}

/** Las claves de las secciones que la plantilla marca como internas (por su `data-seccion`). */
function seccionesInternasDeLaPlantilla(plantillaHtml: string | null | undefined): Set<string> {
  const claves = new Set<string>();
  if (!plantillaHtml) return claves;
  const parser = new Parser(
    {
      onopentag(_n, a) {
        if (MARCA_INTERNA in a && a["data-seccion"]) claves.add(a["data-seccion"]);
      },
    },
    { lowerCaseTags: true, lowerCaseAttributeNames: true },
  );
  parser.write(plantillaHtml);
  parser.end();
  return claves;
}

/** ¿La plantilla marca algo como interno? */
function plantillaConMarcas(plantillaHtml: string | null | undefined): boolean {
  return !!plantillaHtml && recorrer(plantillaHtml, new Set()).marcasDeContenido > 0;
}

/** Los huecos que quedan en un texto visible: `[[ … ]]` y «Falta el dato». */
function huecosDelTexto(texto: string): string[] {
  const t = texto.replace(/\s+/g, " ");
  const vistos = new Set<string>();
  for (const m of t.match(HUECO) ?? []) vistos.add(corto(m, 90));
  const sinLosHuecos = t.replace(HUECO, " ");
  if (sinLosHuecos.includes("[[")) vistos.add("[[ … (un hueco sin cerrar)");
  if (FALTA_EL_DATO.test(sinTildes(sinLosHuecos))) vistos.add("«Falta el dato»");
  return [...vistos].slice(0, 30);
}

export interface LoInterno {
  /** Qué se oculta al cliente, pieza por pieza (lo que lee el equipo). */
  piezas: string[];
  /** Los huecos sin llenar en lo que vería el cliente. */
  huecos: string[];
  /** Por qué no se puede servir al cliente aunque se llenen los huecos (las marcas no se pueden leer), o null. */
  problema: string | null;
}

/**
 * `ok: false` con `html`: lo interno se separó bien y solo faltan datos (huecos). Ese HTML no se presenta ni se comparte de
 * nuevo, pero una versión que ya estaba elegida para el cliente se le sigue sirviendo (sin lo interno): no se le quita un
 * documento que ya tenía. Sin `html`, lo interno no se pudo separar y no se sirve nada.
 */
export type ParaElCliente =
  | { ok: true; html: string; piezas: string[] }
  | { ok: false; motivo: string; huecos: string[]; piezas: string[]; html?: string };

/** El HTML de cada pieza que se oculta al cliente, tal cual (para comprobar que ninguna llega). */
export function recortesInternos(html: string, o: { plantillaHtml?: string | null } = {}): string[] {
  return recorrer(html, seccionesInternasDeLaPlantilla(o.plantillaHtml)).tramos.map(([a, b]) => html.slice(a, b));
}

/** Lo que el documento oculta al cliente y lo que le falta para presentarse. No cambia nada. */
export function loInternoDelHtml(html: string, o: { plantillaHtml?: string | null } = {}): LoInterno {
  const r = paraElCliente(html, o);
  if (r.ok) return { piezas: r.piezas, huecos: [], problema: null };
  return { piezas: r.piezas, huecos: r.huecos, problema: r.huecos.length ? null : r.motivo };
}

/**
 * El HTML que puede ver el cliente: sin lo interno, y solo si no quedan huecos. Es lo ÚNICO que sirve el enlace del
 * cliente (./documentos-server.ts › marcoParaElCliente). Falla cerrado: ante la duda, `ok: false`.
 */
export function paraElCliente(html: string, o: { plantillaHtml?: string | null } = {}): ParaElCliente {
  const internas = seccionesInternasDeLaPlantilla(o.plantillaHtml);
  const r = recorrer(html, internas);
  if (r.problema) return { ok: false, motivo: r.problema, huecos: [], piezas: r.piezas };
  if (r.marcasDeContenido === 0 && plantillaConMarcas(o.plantillaHtml)) {
    return {
      ok: false,
      motivo:
        "El documento perdió las marcas de lo que es solo para el equipo (data-interno) que trae su plantilla: pídele a Claude que lo vuelva a subir con esas marcas.",
      huecos: [],
      piezas: [],
    };
  }
  let limpio = "";
  let desde = 0;
  for (const [a, b] of r.tramos) {
    limpio += html.slice(desde, a);
    desde = b;
  }
  limpio += html.slice(desde);
  // ⛔ La verificación: lo que queda no puede traer ni una marca ni una sección interna de la plantilla.
  const despues = recorrer(limpio, internas);
  if (despues.marcas > 0 || despues.tramos.length > 0 || despues.problema || MARCA_EN_CRUDO.test(limpio)) {
    return { ok: false, motivo: "No se pudo separar lo que es solo para el equipo: el documento no se muestra al cliente.", huecos: [], piezas: r.piezas };
  }
  const huecos = huecosDelTexto(despues.texto);
  if (huecos.length) {
    return {
      ok: false,
      motivo:
        huecos.length === 1
          ? "Queda un dato sin llenar en lo que ve el cliente: llénalo antes de mostrarlo."
          : `Quedan ${huecos.length} datos sin llenar en lo que ve el cliente: llénalos antes de mostrarlo.`,
      huecos,
      piezas: r.piezas,
      html: limpio,
    };
  }
  return { ok: true, html: limpio, piezas: r.piezas };
}

/** El HTML para la vista del EQUIPO: igual, con el rótulo sobre lo interno. Nunca para el cliente. */
export function conElRotuloInterno(html: string): string {
  const i = inicioDelDocumento(html);
  return `${html.slice(0, i)}<style data-rotulo-interno>${ESTILO_DE_LO_INTERNO}</style>${html.slice(i)}`;
}
