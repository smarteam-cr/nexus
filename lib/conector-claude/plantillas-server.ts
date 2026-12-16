/**
 * lib/conector-claude/plantillas-server.ts — las herramientas `plantillas` y `leer_plantilla` del conector de Claude
 * (2026-12-05). SERVER-ONLY. Ninguna lee datos de una cuenta.
 *
 * `plantillas`: los tipos de documento de «+ Nuevo artefacto» (./plantillas.ts, pura) y, aparte, las PLANTILLAS HTML de las
 * que Nexus es dueño (el piloto del 5 dic, lib/plantillas; DECISIONS «Plantillas HTML del conector»).
 * `leer_plantilla`: la versión vigente de una plantilla HTML, con sus instrucciones, en partes: el Claude de la persona la
 * llena con el contexto de la cuenta, la ajusta con libertad y la sube con `subir_documento`.
 */
import "server-only";
import { z } from "zod";
import { buscarPlantillas, dondeSeCrea, plantillaDelMotor, seCreaNuevaDesdeClaude, seccionesDeLaPlantilla, tiposConPlantillas } from "./plantillas";
import { definir, dia, partesQueTiene, unaParte } from "./base-server";
import { listarPlantillasHtml, versionVigente } from "@/lib/plantillas/plantillas-server";
import { sinTildes } from "@/lib/plantillas/estructura";
import { TIPO_DOCUMENTO_DE_CLAUDE } from "@/lib/artefactos/tipos";
import { conElKit } from "@/lib/plantillas/aislado";
import { COMO_USAR_EL_KIT } from "@/lib/plantillas/kit";
import { ANTES_DE_LLENARLA } from "./reuniones";

/**
 * Lo que Claude lee ANTES de llamar a leer_plantilla (en `plantillas` y en la descripción de leer_plantilla): sin una cuenta
 * nombrada, pregunta para qué la quiere la persona. Pedido de Elías del 9 dic: «tráeme el template» no dice si es para mirarla
 * o para un cliente.
 */
export const ANTES_DE_TRAERLA =
  "Si la persona no nombró una cuenta, antes de traerla pregúntale: «¿La quieres ver como ejemplo, o la llenamos para un cliente? ¿Para cuál?». Como ejemplo, muéstrala tal cual (con sus huecos [[ ]]); para un cliente, llénala con el contexto de esa cuenta. Si ya nombró la cuenta, no preguntes.";

/** Las plantillas HTML vigentes, como las ve el Claude que las va a usar. [] si falta el SQL. */
async function plantillasHtml() {
  const lista = (await listarPlantillasHtml()) ?? [];
  return lista
    .filter((p) => p.vigente)
    .map((p) => ({
      plantilla: p.slug,
      nombre: p.nombre,
      paraQue: p.paraQue,
      // El tipo de documento del motor del que es (el mismo `idDelTipo` de las plantillas del motor).
      idDelTipo: p.tipoArtefacto,
      version: p.vigente!.numero,
      // De cuándo es la versión que se va a usar (la regla de contexto del conector, 16 dic).
      versionDel: dia(p.vigente!.en),
      comoSeUsa: `${ANTES_DE_TRAERLA} Tráela con leer_plantilla (plantilla: "${p.slug}"). ${ANTES_DE_LLENARLA} Llénala y súbela a su proyecto con subir_documento.`,
    }));
}

/**
 * ¿El nombre pedido apunta a una plantilla HTML? Todas sus palabras (de 4 letras o más) están en su nombre o su slug. LA regla:
 * la usan `plantillas` y `leer_plantilla`, para que a la misma palabra («integraciones») nombren la misma plantilla.
 */
function pideLaHtml(nombre: string, p: { plantilla: string; nombre: string }): boolean {
  const donde = sinTildes(`${p.nombre} ${p.plantilla.replace(/-/g, " ")}`);
  const palabras = sinTildes(nombre).split(/[^a-z0-9ñ]+/).filter((w) => w.length >= 4 && !["plantilla", "template", "documento"].includes(w));
  return palabras.length > 0 && palabras.every((w) => donde.includes(w.replace(/es$|s$/, "")));
}

type PlantillaHtmlParaClaude = Awaited<ReturnType<typeof plantillasHtml>>[number];

/**
 * Las plantillas que solo se arman en Claude (las de «Documento armado en Claude», sin documento del motor: Proceso,
 * Intención de negocio) también se encuentran por su palabra principal dentro de lo pedido: «documentar un proceso» o
 * «mapear el proceso de cobro» traen la plantilla de proceso. Antes llevaban a la Planificación (16 dic). Las de un tipo
 * del motor no: ahí «planificación de marketing» tiene que seguir encontrando la plantilla del motor.
 */
function laNombraLoPedido(nombre: string, p: PlantillaHtmlParaClaude): boolean {
  if (p.idDelTipo !== TIPO_DOCUMENTO_DE_CLAUDE) return false;
  const cabeza = sinTildes(p.nombre).split(/[^a-z0-9ñ]+/).find((w) => w.length >= 4);
  const pedido = sinTildes(nombre);
  return [cabeza, ...(TAMBIEN_SE_PIDE_ASI[p.plantilla] ?? [])].some((w) => !!w && pedido.includes(w));
}

/**
 * Cómo se pide de verdad una plantilla de Claude que su nombre no dice (16 dic): «arma el Customer 360 de CEMACO» traía el
 * Diagnóstico de rendimiento, y la intención de negocio de Elías es justo esa. Solo palabras que no se confunden con un
 * documento del motor: una de ellas aquí le gana a la búsqueda del motor.
 */
const TAMBIEN_SE_PIDE_ASI: Record<string, readonly string[]> = {
  "intencion-de-negocio": ["360", "vista unica", "vision unica"],
};

/** Cómo se trae una plantilla HTML, dicho igual en `plantillas` y en `leer_plantilla`. */
const traela = (p: PlantillaHtmlParaClaude) => `tráela con leer_plantilla (plantilla: "${p.plantilla}")`;

/** Al subir, Claude ya tiene el HTML armado: no se le manda a traer la plantilla otra vez, sino a reenviar con el slug. */
const reenvialo = (p: PlantillaHtmlParaClaude) => `vuelve a llamar subir_documento con el mismo HTML y plantilla: "${p.plantilla}"`;

const mayuscula = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/**
 * Lo que se responde cuando lo pedido no es el slug de una plantilla HTML vigente (`leer_plantilla`, y `subir_documento`
 * con la cuenta y el proyecto ya comprobados). Nunca «No existe.»: esa es la respuesta de una cuenta ajena o que no está, y
 * aquí no se lee ninguna (2026-12-09: Claude pidió el `idDeLaPlantilla` del motor, «diseno-integracion», y la conversación
 * murió ahí). Dice qué es lo pedido, dónde se crea, y siempre qué plantillas HTML hay.
 */
export async function guiaSinPlantilla(pedida: string, para: "leer" | "subir" = "leer"): Promise<string> {
  const html = await plantillasHtml();
  // Al mandar a leer una HTML, el recordatorio de preguntar para qué (Claude está por traerla).
  const usala = para === "subir" ? reenvialo : (p: PlantillaHtmlParaClaude) => `${traela(p)}. ${ANTES_DE_TRAERLA.replace(/\.$/, "")}`;
  const lista = (ps: PlantillaHtmlParaClaude[]) => ps.map((p) => `"${p.plantilla}" («${p.nombre}»)`).join(", ");
  const lasQueHay = html.length ? `Las plantillas HTML que hay: ${lista(html)}.` : "Todavía no hay ninguna plantilla HTML.";
  // Cuando se nombra una, las demás también (si hay más de una, Claude se entera de todas).
  const yLasOtras = (p: PlantillaHtmlParaClaude) => {
    const otras = html.filter((x) => x.plantilla !== p.plantilla);
    return otras.length ? ` Las otras plantillas HTML: ${lista(otras)}.` : "";
  };
  // 1. Una HTML nombrada de otra forma (sin tildes, otros guiones, sin el «de», el id del motor que se le parece): la misma
  //    regla con que `plantillas` la encuentra por su nombre.
  const parecida = html.find((p) => pideLaHtml(pedida, p));
  if (parecida) return `No hay una plantilla HTML «${pedida}»: la que se parece es «${parecida.nombre}», ${usala(parecida)}.${yLasOtras(parecida)}`;
  // 2. Una plantilla o un tipo del motor de Nexus, por su id o su nombre (la misma búsqueda que generar_documento).
  const delMotor = plantillaDelMotor(pedida);
  if (delMotor) {
    const { tipo, plantilla } = delMotor;
    const cual = plantilla ? `«${pedida}» es la plantilla «${plantilla.nombre}» de ${tipo.nombre} en el motor de Nexus` : `«${pedida}» es el tipo de documento ${tipo.nombre} del motor de Nexus`;
    const suHtml = html.find((p) => p.idDelTipo === tipo.tipo);
    if (suHtml) {
      const enElMotor = para === "leer" ? ` Con el motor, ${dondeSeCrea(tipo.tipo, plantilla?.id ?? null)}.` : "";
      return `${cual}, no una plantilla HTML. La plantilla HTML de ese tipo es «${suHtml.nombre}»: ${usala(suHtml)}.${enElMotor}${yLasOtras(suHtml)}`;
    }
    // Al subir no se ofrece el motor: generar_documento es otra corrida, de la IA de Nexus, y el HTML ya está armado.
    if (para === "subir") return `${cual}, no una plantilla HTML: subir_documento solo sube lo armado con una de ellas. ${lasQueHay}`;
    return `${cual}, no una plantilla HTML, y su tipo no tiene una para armarlo aquí. Con el motor, ${dondeSeCrea(tipo.tipo, plantilla?.id ?? null)}. ${lasQueHay}`;
  }
  if (para === "subir") return `No hay una plantilla HTML «${pedida}». ${lasQueHay}`;
  return `No hay una plantilla HTML «${pedida}». ${lasQueHay} Los demás documentos se crean con el motor de Nexus: la herramienta plantillas dice cuáles hay y cómo se crea cada uno.`;
}

/**
 * Un tipo con documento del MOTOR y plantilla HTML del mismo nombre (kickoff, diagnóstico, planificación, entrega desde el 11
 * dic): son dos cosas distintas y Claude tiene que ofrecer las dos (pedido de North Star, 11 dic: al sembrar las HTML, pedir
 * «kickoff» devolvía solo la HTML y el del motor, que es el que se publica al cliente, desaparecía).
 */
export function cualDeLasDos(tipo: string, motor: string, html: string, comoSeCreaElDelMotor: string): string {
  // Con la misma regla que la lista («quienLoVe»): el Diagnóstico de rendimiento (exploration) es interno; el kickoff, no.
  const alCliente = tiposConPlantillas().find((t) => t.tipo === tipo)?.quienLoVe === "Lo ve el cliente";
  return (
    `Este documento se hace de dos formas, y no son lo mismo. (1) El del motor de Nexus («${motor}»): lo escribe la IA de Nexus con lo que Nexus sabe del proyecto; ${comoSeCreaElDelMotor}. ${alCliente ? "Es el documento de siempre del proyecto, el que se publica al cliente desde Nexus." : "Es el documento de siempre del proyecto, y es interno: el cliente no lo ve."} ` +
    `(2) La plantilla HTML («${html}»): la armas tú aquí, en Claude, y se sube con subir_documento como un documento aparte («Documento armado en Claude»), que no reemplaza al del motor; al cliente le llega solo si una persona lo comparte en Nexus. ` +
    `Si la persona no dijo cuál quiere, pregúntale antes de empezar: «¿Lo hace el motor de Nexus${alCliente ? " (el que se publica al cliente)" : ""} o lo armo aquí con la plantilla HTML?».`
  );
}

/** Cuántas plantillas parecidas se devuelven; solo la más parecida lleva sus secciones (cada una pesa miles de caracteres). */
const PARECIDAS = 4;

export const PLANTILLAS = definir({
  nombre: "plantillas",
  titulo: "Las plantillas de documentos",
  descripcion:
    "Los tipos de documento que se pueden crear en un proyecto de Nexus (los de «+ Nuevo artefacto»: diagnóstico, kickoff, planificación, requerimiento técnico, diseño de la integración, plan de adopción, hoja de ruta, entrega…) con sus plantillas. Sin nombre, la lista. Con un nombre (puede ser aproximado: «diagnóstico de integraciones», «template de kickoff»), las plantillas que más se parecen; la más parecida, con sus secciones en orden: el rótulo, para qué sirve y lo que se le pide a la IA. De cada una dice cuál recomienda Nexus para su tipo y si se puede generar desde Claude con generar_documento (si no, se crea en Nexus › «+ Nuevo artefacto»). No lee datos de ninguna cuenta.",
  entrada: z.object({
    nombre: z.string().trim().min(2).max(120).optional().describe("El tipo o la plantilla que se busca, como lo dijo la persona."),
  }),
  async leer(_ctx, e) {
    const tipos = tiposConPlantillas();
    const html = await plantillasHtml();
    // Las HTML van aparte y primero cuando se piden: con ellas el documento lo arma el Claude de la persona.
    const conHtml = html.length ? { plantillasHtml: html } : {};
    const conLasDos = new Set(html.map((p) => p.idDelTipo).filter((t) => tipos.some((x) => x.tipo === t && x.plantillas.length)));
    if (!e.nombre) {
      const dos = conLasDos.size
        ? ` Los tipos ${tipos.filter((t) => conLasDos.has(t.tipo)).map((t) => `«${t.nombre}»`).join(", ")} tienen las dos formas, que no son lo mismo: el documento del motor de Nexus y una plantilla HTML para armarlo aquí. Pide la que quiera la persona por su nombre para ver la diferencia; si no dice cuál, pregúntale.`
        : "";
      return { ok: true, datos: { ...conHtml, tipos, nota: `Pide una con su nombre para ver sus secciones.${dos}` } };
    }
    const htmlPedidas = html.filter((p) => pideLaHtml(e.nombre!, p) || laNombraLoPedido(e.nombre!, p));
    if (htmlPedidas.length) {
      // ⛔ El del motor del mismo tipo va también: pedir «kickoff» no puede esconder el documento que se publica al cliente.
      const delMotor = htmlPedidas.flatMap((h) => {
        const t = tipos.find((x) => x.tipo === h.idDelTipo);
        // El documento de siempre (el que genera generar_documento) primero: en «Entrega» la primera es el Informe de avance.
        const p = t?.plantillas.find((x) => x.seGeneraDesdeClaude && !seCreaNuevaDesdeClaude(t.tipo, x.id)) ?? t?.plantillas.find((x) => x.recomendada) ?? t?.plantillas[0];
        return t && p
          ? [{ html: h.nombre, motor: { tipo: t.nombre, idDelTipo: t.tipo, plantilla: p.nombre, idDeLaPlantilla: p.id, paraQue: p.paraQue, seGeneraDesdeClaude: p.seGeneraDesdeClaude, comoSeCrea: dondeSeCrea(t.tipo, p.id) } }]
          : [];
      });
      const nota = `Es una plantilla HTML de Nexus: tráela con leer_plantilla. ${ANTES_DE_TRAERLA} ${ANTES_DE_LLENARLA}`;
      if (!delMotor.length) return { ok: true, datos: { buscado: e.nombre, plantillasHtml: htmlPedidas, nota } };
      return {
        ok: true,
        datos: {
          buscado: e.nombre,
          cualDeLasDos: delMotor.map((d) => cualDeLasDos(d.motor.idDelTipo, d.motor.tipo, d.html, d.motor.comoSeCrea)).join(" "),
          plantillasHtml: htmlPedidas,
          documentosDelMotor: delMotor.map((d) => d.motor),
          nota: `Con la plantilla HTML: tráela con leer_plantilla. ${ANTES_DE_TRAERLA} ${ANTES_DE_LLENARLA} Con el motor: como dice comoSeCrea en documentosDelMotor; su idDeLaPlantilla no sirve en leer_plantilla.`,
        },
      };
    }
    const halladas = buscarPlantillas(e.nombre).slice(0, PARECIDAS);
    if (!halladas.length) return { ok: true, datos: { buscado: e.nombre, plantillas: [], nota: "No hay una plantilla con ese nombre. Estas son las que hay.", ...conHtml, tipos } };
    const porTipo = new Map(tipos.map((t) => [t.tipo, t]));
    // La HTML del tipo de la más parecida («diagnóstico de integraciones» es el Diseño de la integración): sin ella, Claude
    // pedía a leer_plantilla el id del motor (2026-12-09).
    const htmlDelTipo = html.filter((p) => p.idDelTipo === halladas[0].tipo);
    const plantillas = halladas.map((h, i) => {
      const t = porTipo.get(h.tipo)!;
      const p = t.plantillas.find((x) => x.id === h.plantilla)!;
      return {
        ...(i === 0 ? { masParecida: true } : {}),
        tipo: t.nombre,
        idDelTipo: t.tipo,
        plantilla: p.nombre,
        idDeLaPlantilla: p.id,
        paraQue: p.paraQue,
        // La recomendada por Nexus para ese tipo (no la más parecida a lo buscado).
        recomendadaPorNexus: p.recomendada,
        quienLoVe: t.quienLoVe,
        seGeneraDesdeClaude: p.seGeneraDesdeClaude,
        ...(i === 0 ? { secciones: seccionesDeLaPlantilla(t.tipo, p.id) } : {}),
      };
    });
    // Dónde se crea, con la misma regla que leer_plantilla y generar_documento (`dondeSeCrea`).
    const enNexus = `${mayuscula(dondeSeCrea(halladas[0].tipo, halladas[0].plantilla))}.`;
    // Con una HTML, lo del motor va como la otra forma, nombrada como tal: «esta plantilla no se genera desde Claude» pegado
    // a la HTML se leía como que el documento no se arma aquí (revisión del 9 dic).
    const comoSeCrea = htmlDelTipo.length
      ? `${cualDeLasDos(halladas[0].tipo, plantillas[0].plantilla, htmlDelTipo[0].nombre, dondeSeCrea(halladas[0].tipo, halladas[0].plantilla))} Con la plantilla HTML: ${traela(htmlDelTipo[0])}. ${ANTES_DE_TRAERLA} ${ANTES_DE_LLENARLA} La lista «plantillas» es la del motor de Nexus, y su idDeLaPlantilla no sirve en leer_plantilla.`
      : enNexus;
    const nota = "Las secciones van solo en la más parecida: para ver las de otra, pídela por su nombre.";
    return { ok: true, datos: { buscado: e.nombre, ...(htmlDelTipo.length ? { plantillasHtml: htmlDelTipo } : {}), plantillas, comoSeCrea, nota } };
  },
});

export const LEER_PLANTILLA = definir({
  nombre: "leer_plantilla",
  titulo: "Traer una plantilla HTML de Nexus",
  descripcion:
    "La versión vigente de una plantilla HTML de Nexus (las que lista `plantillas` en plantillasHtml; el idDeLaPlantilla de las plantillas del motor no sirve aquí), para armar el documento aquí: el HTML (en partes de 20.000 caracteres; pide la siguiente con `parte`; trae al final el script del kit de Nexus, que va tal cual), las instrucciones para llenarla, sus secciones y los datos que no pueden faltar. " +
    ANTES_DE_TRAERLA +
    " " +
    ANTES_DE_LLENARLA +
    " Para un cliente, llénala con el contexto de la cuenta (memoria_de_la_cuenta, las reuniones elegidas con leer_reunion), ajústala con libertad y súbela al proyecto con subir_documento, con las reuniones que usaste. Lo que está entre [[ ]] es un hueco por llenar. Conserva los atributos data-seccion y data-obligatorio: con ellos Nexus reconoce las secciones al comparar. No lee datos de ninguna cuenta.",
  entrada: z.object({
    plantilla: z.string().trim().min(2).max(80).describe("La plantilla, como la da `plantillas` (por ejemplo «diseno-de-integracion»)."),
    parte: z.number().int().min(1).optional().describe("La parte del HTML (la primera si no se dice)."),
  }),
  async leer(_ctx, e) {
    const v = await versionVigente(e.plantilla);
    // Lo pedido no es una HTML: la guía va como respuesta correcta (no como error), para que Claude la siga y Conexiones con
    // Claude no la cuente como una falla de Nexus.
    if (!v) return { ok: true, datos: { encontrada: false, buscada: e.plantilla, queHacer: await guiaSinPlantilla(e.plantilla) } };
    // Con el kit escrito adentro: en la vista previa de Claude no hay quien lo inyecte, y sin él las pestañas no andan.
    const html = conElKit(v.version.html);
    const parte = unaParte(html, e.parte);
    if (!parte) return { ok: false, texto: `Esa parte no existe. ${partesQueTiene(unaParte(html, 1)!.de)}` };
    const primera = parte.parte === 1;
    return {
      ok: true,
      datos: {
        plantilla: v.plantilla.slug,
        nombre: v.plantilla.nombre,
        version: v.version.numero,
        versionDel: dia(v.version.en),
        ...(primera
          ? {
              // Antes de las instrucciones de la plantilla: qué reuniones usar lo decide la persona (Elías, 10 dic).
              antesDeLlenarla: ANTES_DE_LLENARLA,
              instrucciones: v.version.instrucciones,
              secciones: v.estructura.secciones.filter((s) => s.clave).map((s) => ({ seccion: s.clave, nombre: s.nombre ?? s.titulo, vista: s.nivel === 1 })),
              datosQueNoPuedenFaltar: v.estructura.obligatorios.map((o) => ({ dato: o.clave, nombre: o.nombre })),
              interacciones: COMO_USAR_EL_KIT,
            }
          : {}),
        parte: parte.parte,
        de: parte.de,
        html: parte.texto,
        ...(parte.parte < parte.de ? { siguiente: `Pide la parte ${parte.parte + 1} con la misma plantilla y junta las partes en orden, sin cambiar nada en las uniones.` } : {}),
      },
    };
  },
});
