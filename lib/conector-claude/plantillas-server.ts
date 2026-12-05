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
import { buscarPlantillas, seccionesDeLaPlantilla, tiposConPlantillas } from "./plantillas";
import { definir, noExiste, partesQueTiene, unaParte } from "./base-server";
import { listarPlantillasHtml, versionVigente } from "@/lib/plantillas/plantillas-server";
import { sinTildes } from "@/lib/plantillas/estructura";
import { COMO_USAR_EL_KIT } from "@/lib/plantillas/kit";

/** Las plantillas HTML vigentes, como las ve el Claude que las va a usar. [] si falta el SQL. */
async function plantillasHtml() {
  const lista = (await listarPlantillasHtml()) ?? [];
  return lista
    .filter((p) => p.vigente)
    .map((p) => ({
      plantilla: p.slug,
      nombre: p.nombre,
      paraQue: p.paraQue,
      version: p.vigente!.numero,
      comoSeUsa: `Tráela con leer_plantilla (plantilla: "${p.slug}"), llénala con el contexto de la cuenta y súbela al proyecto con subir_documento.`,
    }));
}

/** ¿El nombre pedido apunta a una plantilla HTML? Todas sus palabras (de 4 letras o más) están en su nombre o su slug. */
function pideLaHtml(nombre: string, p: { plantilla: string; nombre: string }): boolean {
  const donde = sinTildes(`${p.nombre} ${p.plantilla.replace(/-/g, " ")}`);
  const palabras = sinTildes(nombre).split(/[^a-z0-9ñ]+/).filter((w) => w.length >= 4 && !["plantilla", "template", "documento"].includes(w));
  return palabras.length > 0 && palabras.every((w) => donde.includes(w.replace(/es$|s$/, "")));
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
    if (!e.nombre) return { ok: true, datos: { ...conHtml, tipos, nota: "Pide una con su nombre para ver sus secciones." } };
    const htmlPedidas = html.filter((p) => pideLaHtml(e.nombre!, p));
    if (htmlPedidas.length) {
      return { ok: true, datos: { buscado: e.nombre, plantillasHtml: htmlPedidas, nota: "Es una plantilla HTML de Nexus: tráela con leer_plantilla." } };
    }
    const halladas = buscarPlantillas(e.nombre).slice(0, PARECIDAS);
    if (!halladas.length) return { ok: true, datos: { buscado: e.nombre, plantillas: [], nota: "No hay una plantilla con ese nombre. Estas son las que hay.", ...conHtml, tipos } };
    const porTipo = new Map(tipos.map((t) => [t.tipo, t]));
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
    const comoSeCrea = plantillas[0].seGeneraDesdeClaude
      ? "Se genera desde Claude con generar_documento, pasando el nombre de la plantilla."
      : "Esta plantilla todavía no se genera desde Claude: se crea en Nexus, en el proyecto › «+ Nuevo artefacto».";
    return { ok: true, datos: { buscado: e.nombre, plantillas, comoSeCrea, nota: "Las secciones van solo en la más parecida: para ver las de otra, pídela por su nombre." } };
  },
});

export const LEER_PLANTILLA = definir({
  nombre: "leer_plantilla",
  titulo: "Traer una plantilla HTML de Nexus",
  descripcion:
    "La versión vigente de una plantilla HTML de Nexus (las que lista `plantillas` en plantillasHtml), para armar el documento aquí: el HTML (en partes de 20.000 caracteres; pide la siguiente con `parte`), las instrucciones para llenarla, sus secciones y los datos que no pueden faltar. Llénala con el contexto de la cuenta (memoria_de_la_cuenta, reuniones, leer_reunion), ajústala con libertad y súbela al proyecto con subir_documento. Lo que está entre [[ ]] es un hueco por llenar. Conserva los atributos data-seccion y data-obligatorio: con ellos Nexus reconoce las secciones al comparar. No lee datos de ninguna cuenta.",
  entrada: z.object({
    plantilla: z.string().trim().min(2).max(80).describe("La plantilla, como la da `plantillas` (por ejemplo «diseno-de-integracion»)."),
    parte: z.number().int().min(1).optional().describe("La parte del HTML (la primera si no se dice)."),
  }),
  async leer(_ctx, e) {
    const v = await versionVigente(e.plantilla);
    if (!v) return noExiste();
    const parte = unaParte(v.version.html, e.parte);
    if (!parte) return { ok: false, texto: `Esa parte no existe. ${partesQueTiene(unaParte(v.version.html, 1)!.de)}` };
    const primera = parte.parte === 1;
    return {
      ok: true,
      datos: {
        plantilla: v.plantilla.slug,
        nombre: v.plantilla.nombre,
        version: v.version.numero,
        ...(primera
          ? {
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
