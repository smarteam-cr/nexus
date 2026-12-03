/**
 * lib/canvas/reglas-del-diagnostico.ts — LAS REGLAS DEL TEXTO del diagnóstico que se pueden comprobar sin IA (2026-12-03).
 * PURO: lo usa el runner (lib/canvas/diagnostico-generate.ts, por ./corregir-el-diagnostico.ts) y se prueba sin base.
 *
 * Elías, 3 dic, con el diagnóstico de Cúprica: la líder de Customer Success corrige a los CSE por cosas que genera Nexus.
 * El prompt ya las pedía y el modelo no siempre obedece; estas reglas las mira el código después de generar, y lo que no
 * las cumple se le devuelve al modelo una vez, solo esa sección (./corregir-el-diagnostico.ts):
 *   1. El DESAFÍO PRINCIPAL es una afirmación, no una pregunta («¿Cómo puede el equipo centralizar…?» no sirve).
 *   2. El desafío no trae la solución metida («Falta un CRM que centralice…» ya es la solución).
 *   3. El ENFOQUE DE LA SOLUCIÓN siempre está, y es una afirmación (kölbi y Wherex lo tenían como pregunta).
 *   4. Los OBJETIVOS son indicadores, no acciones («Generar un pipeline…» es una acción y va a Acciones coherentes).
 *   5. En la ESCALA DE RENDIMIENTO, toda dimensión por debajo de Funcional cita una acción que existe.
 *
 * Son reglas de FORMA, a propósito conservadoras: marcan lo que con seguridad está mal (un signo de pregunta, una
 * herramienta nombrada, un verbo de hacer al principio), no juzgan si el texto es bueno. Lo que no cazan lo sigue
 * pidiendo el prompt (components/landing/configs/diagnostico.defs.ts).
 */

export type ReglaDelTexto =
  | "desafio-pregunta"
  | "desafio-solucion"
  | "enfoque-vacio"
  | "enfoque-pregunta"
  | "objetivo-accion"
  | "rendimiento-sin-accion"
  | "rendimiento-accion-inexistente";

export interface FallaDelTexto {
  /** La key de la sección («desafio», «politica_rectora», «objetivos», «rendimiento»). */
  seccion: string;
  regla: ReglaDelTexto;
  /** El texto que falla, tal cual (vacío cuando falta). */
  texto: string;
  /** Qué está mal, en una frase: va al pedido de corrección y al aviso. */
  detalle: string;
}

import { estaDebajoDeFuncional, letrasDelRadar } from "./rendimiento-del-diagnostico";

type Datos = Record<string, unknown>;

const obj = (v: unknown): Datos => (v && typeof v === "object" && !Array.isArray(v) ? (v as Datos) : {});
const lista = (v: unknown): Datos[] => (Array.isArray(v) ? v.map(obj) : []);
const txt = (v: unknown): string => (typeof v === "string" ? v.trim() : "");

/** Sin tildes y en minúscula, para comparar palabras. */
export function normalizar(s: string): string {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

/** ¿Es una pregunta? Un signo de pregunta en cualquier lado alcanza: el desafío y el enfoque se dicen afirmando. */
export function esPregunta(texto: string): boolean {
  return /[¿?]/.test(texto);
}

/**
 * Lo que delata la SOLUCIÓN metida en el desafío. Herramientas y funciones (CRM, HubSpot, automatizar, centralizar,
 * implementar, plataforma, herramienta) y la carencia armada como receta («Falta…», «Sin un…», «No tiene un…»,
 * «Necesita…»). «Canales que no están integrados» describe lo que pasa (el ejemplo de Elías): por eso no está «integr».
 */
const SOLUCION: ReadonlyArray<{ re: RegExp; nombre: string; soloEnLoQueSeLee?: boolean }> = [
  { re: /\bcrm\b/, nombre: "nombra el CRM" },
  { re: /\bhubspot\b/, nombre: "nombra HubSpot" },
  { re: /\bautomatiz\w*/, nombre: "habla de automatizar" },
  { re: /\bcentraliz(ar|e|en|ada|ado|acion)\b/, nombre: "habla de centralizar" },
  { re: /\bimplementa\w*/, nombre: "habla de implementar" },
  // «Falta un CRM», no «por falta de seguimiento» (que describe); «Necesitan un sistema», no «necesita dos días para…».
  // «Usa cinco herramientas» describe: la herramienta como solución la cazan «falta», «necesita» y «sin» (revisión, 3 dic).
  { re: /\bfalta(n)? (un|una|el|la|los|las)\b/, nombre: "lo dice como algo que falta" },
  { re: /\bnecesita(n)? (un|una|implementar|automatizar|centralizar|tener|contar|integrar)\b/, nombre: "lo dice como algo que se necesita" },
  { re: /\bno (tiene|tienen|cuenta con|cuentan con) (un|una)\b/, nombre: "lo dice como algo que no tiene" },
  // Solo en la frase y en los títulos: un detalle que empieza «Sin un lugar común, la gerencia no ve…» cuenta lo que cuesta.
  { re: /^sin (un |una )?\w+/, nombre: "empieza con «Sin…», como una carencia", soloEnLoQueSeLee: true },
  // «…sin etapas formales, sin alertas automáticas y sin una vista compartida del pipeline» (la primera corrida de
  // Cúprica en local, 3 dic): la lista de lo que no tiene es la solución dicha al revés.
  { re: /\bautomatic\w*/, nombre: "habla de lo automático" },
  {
    re: /\bsin (un |una |el |la |los |las )?(crm|sistema|herramienta|plataforma|alertas?|etapas?|pipeline|tablero|dashboard|reportes?|registro unico|vista compartida|fuente unica|proceso formal)\b/,
    nombre: "enumera lo que no tiene («sin etapas», «sin alertas»)",
  },
];

/**
 * Por qué el texto trae la solución adentro, o null si no la trae. `detalle`: la línea de lo que cuesta de una situación,
 * donde empezar con «Sin…» describe la consecuencia y no se marca.
 */
export function solucionMetida(texto: string, o: { detalle?: boolean } = {}): string | null {
  const t = normalizar(texto.trim());
  if (!t) return null;
  return SOLUCION.find((s) => !(o.detalle && s.soloEnLoQueSeLee) && s.re.test(t))?.nombre ?? null;
}

/**
 * Los verbos de HACER con que empieza una acción. Un objetivo que empieza así es una tarea, no un indicador («Generar
 * un pipeline…», «Implementar…»). Los verbos de cambio (reducir, aumentar, subir, bajar, acortar) y «Que el…» no están.
 */
const VERBOS_DE_HACER = new Set([
  "generar", "implementar", "configurar", "crear", "construir", "disenar", "migrar", "integrar", "automatizar",
  "capacitar", "definir", "establecer", "documentar", "desarrollar", "lanzar", "centralizar", "consolidar",
  "estandarizar", "conectar", "montar", "instalar", "activar", "habilitar", "entregar", "armar", "organizar",
  "unificar", "ordenar", "limpiar", "segmentar", "registrar", "usar", "utilizar", "adoptar", "incorporar",
  "estructurar", "dar", "contar", "tener", "disponer", "levantar", "mapear", "parametrizar", "desplegar", "programar",
  "agregar", "llevar", "poner", "hacer",
]);

/** El primer verbo del título de un objetivo, sin el rótulo que a veces le ponen («Indicador propuesto · …»). */
function primeraPalabra(titulo: string): string {
  const sinRotulo = titulo.includes("·") ? titulo.slice(titulo.lastIndexOf("·") + 1) : titulo;
  return normalizar(sinRotulo.trim()).split(/[^a-zñ]+/).filter(Boolean)[0] ?? "";
}

/** ¿El objetivo es una acción y no un indicador? */
export function objetivoEsAccion(titulo: string): boolean {
  return VERBOS_DE_HACER.has(primeraPalabra(titulo));
}

/** Los códigos AC que cita un texto («AC-02, AC-3» → ["AC-02", "AC-03"]). */
export function codigosDeAccion(texto: string): string[] {
  return [...texto.matchAll(/\bAC-?\s*(\d+)\b/gi)].map((m) => `AC-${m[1].padStart(2, "0")}`);
}

/** Los códigos de las acciones que existen en el documento, normalizados («AC-1» = «AC-01»). */
export function accionesQueExisten(acciones: unknown): Set<string> {
  return new Set(lista(obj(acciones).acciones).flatMap((a) => codigosDeAccion(txt(a.id))));
}

/**
 * Las reglas sobre las secciones del documento, por key. Solo mira las que vienen: una sección que no se generó (porque
 * la revisó una persona, o porque la plantilla no la tiene) no se juzga. `acciones` se usa para la escala aunque no
 * venga entre las revisadas: se pasa siempre que exista.
 */
export function revisarElTextoDelDiagnostico(secciones: Readonly<Record<string, unknown>>): FallaDelTexto[] {
  const fallas: FallaDelTexto[] = [];

  if ("desafio" in secciones) {
    const d = obj(secciones.desafio);
    const intro = txt(d.intro);
    if (intro && esPregunta(intro)) {
      fallas.push({ seccion: "desafio", regla: "desafio-pregunta", texto: intro, detalle: "La frase del desafío es una pregunta: tiene que ser una afirmación de lo que pasa hoy." });
    }
    const textos = [
      { t: intro, detalle: false },
      ...lista(d.items).flatMap((i) => [{ t: txt(i.title), detalle: false }, { t: txt(i.detail), detalle: true }]),
    ].filter((x) => x.t);
    for (const { t, detalle } of textos) {
      const porque = solucionMetida(t, { detalle });
      if (porque) fallas.push({ seccion: "desafio", regla: "desafio-solucion", texto: t, detalle: `Trae la solución adentro (${porque}): tiene que decir solo lo que pasa y lo que cuesta.` });
    }
  }

  if ("politica_rectora" in secciones) {
    const p = obj(secciones.politica_rectora);
    const intro = txt(p.intro);
    if (!intro) {
      fallas.push({ seccion: "politica_rectora", regla: "enfoque-vacio", texto: "", detalle: "Falta el enfoque de la solución: una o dos frases con el camino." });
    } else if (esPregunta(intro)) {
      fallas.push({ seccion: "politica_rectora", regla: "enfoque-pregunta", texto: intro, detalle: "El enfoque es una pregunta: tiene que afirmar por dónde vamos." });
    }
  }

  if ("objetivos" in secciones) {
    for (const o of lista(obj(secciones.objetivos).objetivos)) {
      const titulo = txt(o.titulo);
      if (titulo && objetivoEsAccion(titulo)) {
        fallas.push({ seccion: "objetivos", regla: "objetivo-accion", texto: `${txt(o.id)} ${titulo}`.trim(), detalle: "Es una acción, no un indicador: tiene que decir qué número o qué conducta cambia." });
      }
    }
  }

  if ("rendimiento" in secciones) {
    const existen = accionesQueExisten(secciones.acciones);
    // Débil = debajo de Funcional según la letra del radar (el nivel medido), no según el nombre que se muestra.
    const letras = letrasDelRadar(secciones.rendimiento);
    for (const dim of lista(obj(secciones.rendimiento).dimensiones)) {
      const nombre = `${txt(dim.clave)} ${txt(dim.nombre)}`.trim();
      const citadas = codigosDeAccion(txt(dim.acciones));
      const inexistentes = citadas.filter((c) => !existen.has(c));
      if (inexistentes.length) {
        fallas.push({ seccion: "rendimiento", regla: "rendimiento-accion-inexistente", texto: nombre, detalle: `Cita ${inexistentes.join(", ")}, que no está en Acciones coherentes.` });
      }
      if (estaDebajoDeFuncional(letras.get(txt(dim.clave))?.letra, txt(dim.nivel)) && citadas.length - inexistentes.length === 0) {
        fallas.push({ seccion: "rendimiento", regla: "rendimiento-sin-accion", texto: nombre, detalle: `Está en ${txt(dim.nivel)} y ninguna acción la lleva a Funcional.` });
      }
    }
  }

  return fallas;
}

/** Lo mínimo del documento que necesita quien corrige una sección: el hilo en una línea por código. */
export function hiloParaCorregir(secciones: Readonly<Record<string, unknown>>): string {
  const partes: string[] = [];
  const desafio = obj(secciones.desafio);
  if (txt(desafio.intro)) partes.push(`Desafío principal: ${txt(desafio.intro)}`);
  for (const s of lista(desafio.items)) if (txt(s.title)) partes.push(`- Situación: ${txt(s.title)}${txt(s.detail) ? ` — ${txt(s.detail)}` : ""}`);
  for (const c of lista(obj(secciones.problema).causas)) if (txt(c.titulo)) partes.push(`Causa ${txt(c.id)}: ${txt(c.titulo)}${txt(c.detalle) ? ` — ${txt(c.detalle)}` : ""}`);
  for (const o of lista(obj(secciones.objetivos).objetivos)) if (txt(o.titulo)) partes.push(`Objetivo ${txt(o.id)} (${txt(o.tipo) || "sin tipo"}): ${txt(o.titulo)}`);
  const enfoque = obj(secciones.politica_rectora);
  if (txt(enfoque.intro)) partes.push(`Enfoque de la solución: ${txt(enfoque.intro)}`);
  for (const a of lista(obj(secciones.acciones).acciones)) if (txt(a.accion)) partes.push(`Acción ${txt(a.id)}: ${txt(a.accion)}${txt(a.ataca) ? ` (ataca ${txt(a.ataca)})` : ""}`);
  for (const d of lista(obj(secciones.rendimiento).dimensiones)) {
    if (txt(d.nombre)) partes.push(`Escala · ${txt(d.clave)} ${txt(d.nombre)}: ${txt(d.nivel)}${txt(d.porque) ? ` — ${txt(d.porque)}` : ""}`);
  }
  return partes.join("\n");
}

/** Cómo se corrige cada regla: lo que se le pide al modelo, además de la lista de lo que falló. */
const COMO_SE_CORRIGE: Record<ReglaDelTexto, string> = {
  "desafio-pregunta":
    "Reescribe la `intro` como UNA afirmación de lo que pasa hoy en su operación (sin '¿' ni '?'), por ejemplo: 'El equipo gestiona las negociaciones en Excel, usa canales que no están integrados y da seguimiento según lo que recuerda cada ejecutivo'.",
  "desafio-solucion":
    "Quita la solución: no nombres herramientas ni funciones (CRM, HubSpot, automatizar, centralizar, implementar, plataforma) ni lo digas como carencia ('Falta…', 'Sin…', 'No tiene un…', 'Necesita…', 'sin etapas, sin alertas'). Di qué pasa y qué cuesta: 'La información comercial está repartida y nadie sabe en qué estado está cada negocio'.",
  "enfoque-vacio":
    "Escribe el enfoque: `intro` = una o dos frases afirmativas con el camino (dónde se apoya, qué se mide y qué se automatiza o cambia sobre esa base), y 3-4 principios en `items`. Sale del desafío, las causas y los objetivos de abajo.",
  "enfoque-pregunta": "Reescribe la `intro` como una o dos frases AFIRMATIVAS con el camino (sin '¿' ni '?').",
  "objetivo-accion":
    "Reescribe esos objetivos como INDICADORES: qué número o qué conducta cambia ('Reducir los días sin contacto en los negocios activos', 'Que el 100% de los negocios perdidos tengan registrada la razón de pérdida'), nunca una tarea ('Generar…', 'Implementar…'). No cambies `id`, `tipo` ni `resultado`; ajusta `medida` si hace falta. Los demás objetivos quedan igual.",
  "rendimiento-sin-accion":
    "En cada dimensión débil, pon en `acciones` el código de la acción (de la lista de abajo) que la lleva a Funcional. Devuelve TODAS las filas de `dimensiones` (son las de «Escala ·» de abajo), cada una con su `porque`: nunca la vacíes. No cambies `clave`, `area`, `nombre` ni `nivel`.",
  "rendimiento-accion-inexistente":
    "Cita solo acciones que existen en la lista de abajo. Devuelve TODAS las filas de `dimensiones`, cada una con su `porque`. No cambies `clave`, `area`, `nombre` ni `nivel`.",
};

/** El pedido de corrección de UNA sección: lo que falló, cómo se arregla y el hilo del documento para no inventar. */
export function pedidoDeCorreccion(fallas: readonly FallaDelTexto[], hilo: string): string {
  const reglas = [...new Set(fallas.map((f) => f.regla))];
  return [
    "Nexus revisó esta sección y no cumple las reglas del informe. Corrige SOLO lo que se lista; lo demás queda igual.",
    "",
    "Lo que no cumple:",
    ...fallas.map((f) => `- ${f.texto ? `«${f.texto}»: ` : ""}${f.detalle}`),
    "",
    "Cómo se corrige:",
    ...reglas.map((r) => `- ${COMO_SE_CORRIGE[r]}`),
    "",
    "El resto del informe, para que no inventes nada (usa solo esto y lo que ya dice la sección):",
    hilo || "(sin más contexto)",
  ].join("\n");
}
