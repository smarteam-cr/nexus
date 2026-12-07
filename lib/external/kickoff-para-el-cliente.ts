/**
 * lib/external/kickoff-para-el-cliente.ts — lo que el cliente ve de la foto del kickoff. PURO.
 *
 * Una sola regla para dos lectores (7 dic 2026): la página del cliente (`getKickoffForToken`, lib/external/kickoff-view.ts)
 * y la barra del kickoff, que compara la foto publicada contra lo que congelaría «Subir» (lib/canvas/kickoff-foto.ts).
 * Antes la barra copiaba a mano el filtro de la página; una regla nueva en la página (como la de «Hoy / Con el sistema»)
 * no la habría visto.
 *
 *   · Lo oculto (`Project.hiddenKickoffKeys`: el id de una sección, «procesos» o el id de un proceso) no se ve.
 *   · La comparación «Hoy / Con el sistema» de la prosa se descarta si la sección propia tiene contenido, mirando TODAS
 *     las secciones (también las ocultas): ocultarla no hace que vuelva desde la prosa.
 *   · La asignación de horarios es un overlay VIVO (no viaja en la foto): la página la superpone con `horarios`.
 */
import { comparaSectionHasContent, stripProseCompara, COMPARA_KEY } from "@/components/canvas/kickoff-landing-adapter";
import { HORARIOS_KEY } from "@/lib/kickoff/horario-assignments";

interface SeccionDeLaFoto {
  id: string;
  key: string;
  label: string;
  titleOverride: string | null;
  eyebrowOverride: string | null;
  order: number;
  blocks: Array<{ id: string; blockType: string; content: string | null; data: unknown }>;
}

/**
 * Las secciones y los procesos que ve el cliente. `horarios` transforma la data de los bloques de la sección de horarios
 * (la página superpone la asignación viva; la comparación los deja como están, porque el overlay es el mismo a los dos
 * lados).
 */
export function kickoffParaElCliente<S extends SeccionDeLaFoto, P extends { id: string }>(
  foto: { sections: S[]; procesos: P[] },
  ocultas: ReadonlySet<string>,
  horarios: (data: unknown) => unknown = (d) => d,
) {
  const sinCompararEnLaProsa = comparaSectionHasContent(foto.sections);
  return {
    procesos: ocultas.has("procesos") ? [] : foto.procesos.filter((p) => !ocultas.has(p.id)),
    sections: foto.sections
      .filter((s) => !ocultas.has(s.id))
      .map((s) => ({
        id: s.id,
        key: s.key,
        label: s.label,
        titleOverride: s.titleOverride,
        eyebrowOverride: s.eyebrowOverride,
        order: s.order,
        blocks: s.blocks.map((b) => ({
          id: b.id,
          blockType: b.blockType,
          content: b.content,
          data:
            s.key === HORARIOS_KEY
              ? horarios(b.data)
              : sinCompararEnLaProsa && s.key !== COMPARA_KEY
                ? stripProseCompara(b.data)
                : b.data,
        })),
      })),
  };
}
