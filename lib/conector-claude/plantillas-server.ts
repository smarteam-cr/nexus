/**
 * lib/conector-claude/plantillas-server.ts — la herramienta `plantillas` del conector de Claude (2026-12-05). SERVER-ONLY
 * solo porque comparte la forma de las demás herramientas: no lee la base ni datos de ninguna cuenta. La lógica es
 * ./plantillas.ts (pura, la misma fuente que «+ Nuevo artefacto»).
 */
import "server-only";
import { z } from "zod";
import { buscarPlantillas, seccionesDeLaPlantilla, tiposConPlantillas } from "./plantillas";
import { definir } from "./base-server";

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
    if (!e.nombre) return { ok: true, datos: { tipos, nota: "Pide una con su nombre para ver sus secciones." } };
    const halladas = buscarPlantillas(e.nombre).slice(0, PARECIDAS);
    if (!halladas.length) return { ok: true, datos: { buscado: e.nombre, plantillas: [], nota: "No hay una plantilla con ese nombre. Estas son las que hay.", tipos } };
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
