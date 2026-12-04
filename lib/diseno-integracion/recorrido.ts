/**
 * lib/diseno-integracion/recorrido.ts — cómo explica «Recorrer el diseño» las tres secciones de diagrama del Diseño de la
 * integración (Elías, 4 dic). PURO. El recorrido (lib/recorridos/del-documento.ts) los usa por `sectionType`; la portada,
 * la prosa y las tablas las explica él.
 *
 * Cuentan lo que el diagrama muestra, desde lo escrito hoy: en la historia, cuántos pasos, en cuántas etapas, con quién y
 * qué camino está roto; en el modelo, cuántos objetos, cuál es el centro y sus asociaciones; en las tramas, cuáles hay, en
 * qué estado y en cuáles nadie definió qué pasa si fallan.
 */
import { DI_HISTORIA_TYPE, DI_MODELO_TYPE, DI_TRAMAS_TYPE } from "@/components/landing/configs/diseno-integracion.defs";
import { corto, enumerarConMas, enumerarSinComillas, limpio, plural, primerasFrases, type Explicador } from "@/lib/recorridos/del-documento";
import { historiaDe, modeloDe, rotuloDelEstado, tonoDelEstado, tramaConContenido, tramasDe } from "./secciones";
import { estadoDe, type EstadoDelCamino } from "./diagramas";

const clave = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .trim();
const distintos = (xs: readonly string[]): string[] => {
  const vistos = new Set<string>();
  return xs.map(limpio).filter((x) => {
    const k = clave(x);
    if (!k || vistos.has(k)) return false;
    vistos.add(k);
    return true;
  });
};
const intro = (t: string) => {
  const f = primerasFrases(t, 1);
  return f ? (/[.!?…]$/.test(f) ? f : `${f}.`) : "";
};

export const explicarHistoria: Explicador = (data) => {
  const h = historiaDe(data);
  const pasos = h.pasos.filter((p) => p.titulo.trim());
  if (!pasos.length) return null;
  const etapas = distintos(pasos.map((p) => p.zona));
  const persona = limpio(h.persona);
  const sistemas = distintos(pasos.map((p) => p.sistema)).filter((s) => !persona || clave(s) !== clave(persona));
  const porN = new Map(pasos.map((p) => [p.n.trim(), p]));
  /* Un camino entre dos pasos: por sus sistemas si son distintos («del POS al negocio»), si no por sus títulos. */
  const tramo = (de: string, a: string): string | null => {
    const pd = porN.get(de.trim());
    const pa = porN.get(a.trim());
    if (!pd || !pa) return null;
    const sd = limpio(pd.sistema);
    const sa = limpio(pa.sistema);
    return sd && sa && clave(sd) !== clave(sa) ? `de ${sd} a ${sa}` : `de «${corto(pd.titulo, 40)}» a «${corto(pa.titulo, 40)}»`;
  };
  // Con la regla del diagrama (`estadoDe`): lo que se pinta roto o a medias es lo que se nombra.
  const conEstado = (estado: EstadoDelCamino) =>
    h.caminos
      .filter((c) => estadoDe(c.estado) === estado)
      .map((c) => tramo(c.de, c.a))
      .filter((x): x is string => !!x);
  const rotos = conEstado("roto");
  const aMedias = conEstado("a-medias");
  return [
    intro(h.intro),
    `${plural(pasos.length, "paso", "pasos")}${etapas.length ? ` en ${plural(etapas.length, "etapa", "etapas")}` : ""}${persona ? `, contados con ${persona}` : ""}.`,
    sistemas.length ? `Pasa por ${enumerarSinComillas(sistemas)}.` : "",
    rotos.length === 1 ? `El camino ${rotos[0]} está roto.` : rotos.length ? `Los caminos ${enumerarSinComillas(rotos)} están rotos.` : "",
    aMedias.length ? `Funciona a medias: ${enumerarSinComillas(aMedias)}.` : "",
  ]
    .filter(Boolean)
    .join(" ");
};

export const explicarModelo: Explicador = (data) => {
  const m = modeloDe(data);
  const objetos = m.objetos.filter((o) => o.nombre.trim());
  if (!objetos.length) return null;
  const centro = objetos.find((o) => /^s[ií]/i.test(o.centro.trim()));
  const personalizados = objetos.filter((o) => /personaliz/i.test(o.tipo)).map((o) => limpio(o.nombre));
  const sinLlave = objetos.filter((o) => !o.llave.trim() || /por validar/i.test(o.llave)).map((o) => limpio(o.nombre));
  const asociaciones = m.asociaciones.filter((a) => a.de.trim() && a.a.trim());
  const muestra = asociaciones.slice(0, 2).map((a) => {
    const card = a.cardinalidad_de.trim() && a.cardinalidad_a.trim() ? ` (${a.cardinalidad_de.trim()} a ${a.cardinalidad_a.trim()})` : "";
    return `${limpio(a.de)} → ${limpio(a.a)}${card}`;
  });
  return [
    intro(m.intro),
    `${plural(objetos.length, "objeto", "objetos")}${centro ? `; el centro es ${limpio(centro.nombre)}` : "; ninguno marcado como el centro"}.`,
    personalizados.length ? `${personalizados.length === 1 ? "Uno es personalizado" : `${personalizados.length} son personalizados`}: ${enumerarSinComillas(personalizados)}.` : "",
    asociaciones.length
      ? `${plural(asociaciones.length, "asociación", "asociaciones")}: ${enumerarConMas(muestra, asociaciones.length, false)}.`
      : "Sin asociaciones.",
    sinLlave.length ? `Sin llave confirmada: ${enumerarSinComillas(sinLlave)}.` : "",
  ]
    .filter(Boolean)
    .join(" ");
};

export const explicarTramas: Explicador = (data) => {
  const t = tramasDe(data);
  const tramas = t.tramas.filter(tramaConContenido);
  if (!tramas.length) return null;
  const muestra = tramas.slice(0, 3).map((x) => `${[x.id.trim(), corto(x.nombre, 50)].filter(Boolean).join(" ")} (${rotuloDelEstado(x.estado).toLowerCase()})`);
  const cuantas = (tono: ReturnType<typeof tonoDelEstado>) => tramas.filter((x) => tonoDelEstado(x.estado) === tono).length;
  const rotas = cuantas("roto");
  const porValidar = cuantas("por-validar");
  const sinFalla = tramas.filter((x) => !x.si_falla.trim() || /por definir/i.test(x.si_falla)).map((x) => x.id.trim() || corto(x.nombre, 30));
  return [
    intro(t.intro),
    `${plural(tramas.length, "trama", "tramas")}: ${enumerarConMas(muestra, tramas.length)}.`,
    rotas || porValidar ? `${[rotas ? plural(rotas, "rota", "rotas") : "", porValidar ? `${porValidar} por validar` : ""].filter(Boolean).join(" y ")}.` : "",
    sinFalla.length ? `Sin definir qué pasa si falla: ${enumerarSinComillas(sinFalla)}.` : "",
  ]
    .filter(Boolean)
    .join(" ");
};

/** Los explicadores del diseño de la integración, por `sectionType`. */
export const EXPLICADORES_DEL_DISENO: Readonly<Record<string, Explicador>> = {
  [DI_HISTORIA_TYPE]: explicarHistoria,
  [DI_MODELO_TYPE]: explicarModelo,
  [DI_TRAMAS_TYPE]: explicarTramas,
};
