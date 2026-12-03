"use client";

/**
 * components/handoffs/AvisoDeLoComprado.tsx — el aviso de arriba del diagnóstico, la Planificación y el cronograma cuando el
 * handoff habla de algo que el cliente no compró (2026-12-03, caso Cúprica; lib/handoff/lo-comprado.ts).
 *
 * Lo comprado sale de la reunión de handoff Sales→Service. El aviso dice qué no coincide (lo que dice el handoff y lo que
 * dice la reunión, con su frase), qué se compró y cómo arreglarlo. NO frena: se puede generar igual.
 *
 * Abrir el documento no paga la IA: lee lo guardado (GET). Si lo guardado no está al día (cambió la reunión, el handoff o
 * las etiquetas), pide leerlo de nuevo (POST), que solo hace quien puede generar ese documento y nunca en «Ver como» (el
 * servidor lo corta). Sin reunión de handoff, o si nada coincide mal con una frase que lo respalde, no se pinta nada.
 *
 * UI interna: tokens y tuteo. Si la llamada falla o tarda, no se pinta nada (el aviso nunca frena).
 */
import { useEffect, useState } from "react";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { urlDeProyecto } from "@/lib/agents/run-url";
import { labelForTag } from "@/lib/tags/catalog";
import type { ItemConCita, LoComprado, NoCoincide } from "@/lib/handoff/lo-comprado";

type Documento = "diagnosis" | "planning" | "timeline";

interface Respuesta {
  loComprado: LoComprado | null;
  alDia: boolean;
  avisar: boolean;
  /** ¿El bloque de lo comprado limita a los generadores? Si no, el aviso no dice que se genera solo sobre lo comprado. */
  limita: boolean;
}

const esRespuesta = (j: unknown): j is Respuesta => !!j && typeof j === "object" && typeof (j as Respuesta).avisar === "boolean";

/** Lee lo comprado del proyecto: lo guardado y, si no está al día, lo pide de nuevo (puede tardar unos segundos). */
export function useLoComprado(projectId: string, documento: Documento): Respuesta | null {
  const [r, setR] = useState<Respuesta | null>(null);
  useEffect(() => {
    // Otro proyecto = otro aviso: quien lo monta le pone `key` con el proyecto.
    let vivo = true;
    const base = `/api/projects/${projectId}/lo-comprado`;
    fetch(base)
      .then((res) => (res.ok ? res.json() : null))
      .then(async (j: unknown) => {
        if (!vivo || !esRespuesta(j)) return;
        setR(j);
        if (j.alDia) return;
        // 403 (sin la celda o en «Ver como») o un fallo: queda lo guardado, que ya está pintado.
        const res = await fetch(base, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ documento }) });
        const nuevo: unknown = res.ok ? await res.json() : null;
        if (vivo && esRespuesta(nuevo)) setR(nuevo);
      })
      .catch(() => undefined);
    return () => {
      vivo = false;
    };
  }, [projectId, documento]);
  return r;
}

const QUE_DOCUMENTO: Record<Documento, string> = {
  diagnosis: "el diagnóstico",
  planning: "la Planificación",
  timeline: "el cronograma",
};

function Diferencias({ items }: { items: NoCoincide[] }) {
  return (
    <ul className="mt-2 flex flex-col gap-2 text-xs">
      {items.map((x, n) => (
        <li key={n}>
          <span className="block">
            <span className="font-semibold">El handoff dice:</span> {x.enElHandoff}
          </span>
          {x.enLaReunion && (
            <span className="block">
              <span className="font-semibold">En la reunión:</span> {x.enLaReunion}
            </span>
          )}
          {x.citaVerificada && x.cita && <span className="block opacity-80">«{x.cita}»</span>}
        </li>
      ))}
    </ul>
  );
}

function ListaCorta({ titulo, items }: { titulo: string; items: ItemConCita[] }) {
  if (items.length === 0) return null;
  return (
    <div className="mt-2 text-xs">
      <p className="font-semibold">{titulo}</p>
      <ul className="mt-1 flex list-disc flex-col gap-0.5 pl-4">
        {items.map((i, n) => (
          <li key={n}>{i.texto}</li>
        ))}
      </ul>
    </div>
  );
}

export function AvisoDeLoComprado({ projectId, clientId, documento }: { projectId: string; clientId: string; documento: Documento }) {
  const r = useLoComprado(projectId, documento);
  const [abierto, setAbierto] = useState(true);
  /* Solo con una lectura AL DÍA (revisión del 3 dic): una vieja puede hablar de una diferencia que el CSE ya arregló, y
     quien no puede refrescarla (sin la celda, o en «Ver como») se quedaría viéndola. */
  if (!r?.avisar || !r.alDia || r.loComprado?.estado !== "leido") return null;
  const lc = r.loComprado;

  const reunion = lc.reuniones.map((x) => `«${x.titulo}» (${x.fecha})`).join(" y ");
  // Lo que tiene una frase de la reunión que lo respalda manda; lo demás se muestra aparte, para revisar.
  const respaldadas = lc.noCoincide.filter((x) => x.citaVerificada);
  const sinRespaldo = lc.noCoincide.filter((x) => !x.citaVerificada);
  const hubs = lc.hubsSinComprar.filter((h) => h.citaVerificada).map((h) => labelForTag(h.clave));
  const cuantas = respaldadas.length + (hubs.length ? 1 : 0);
  const titulo = respaldadas.length
    ? "El handoff habla de cosas que el cliente no compró"
    : hubs.length === 1
      ? "El proyecto tiene la etiqueta de un hub que el cliente no compró"
      : "El proyecto tiene etiquetas de hubs que el cliente no compró";
  const comprado = lc.comprado.filter((i) => i.citaVerificada);
  const sinComprar = lc.ofrecidoSinComprar.filter((i) => i.citaVerificada);

  return (
    <Alert
      variant="warning"
      title={titulo}
      action={
        <Button variant="link" size="xs" onClick={() => setAbierto((v) => !v)} aria-expanded={abierto}>
          {abierto ? "Ocultar el detalle" : cuantas === 1 ? "Ver lo que no coincide" : `Ver las ${cuantas} cosas que no coinciden`}
        </Button>
      }
    >
      <p className="text-xs">
        Según la reunión de handoff {reunion}.{" "}
        {r.limita
          ? `Al generar ${QUE_DOCUMENTO[documento]}, Nexus trabaja solo sobre lo que se compró; puedes generar igual.`
          : `Nexus no pudo respaldar lo comprado con frases de la reunión: revisa el handoff antes de generar ${QUE_DOCUMENTO[documento]}.`}
      </p>
      {abierto && (
        <>
          {respaldadas.length > 0 && <Diferencias items={respaldadas} />}
          {hubs.length > 0 && (
            <p className="mt-2 text-xs">
              <span className="font-semibold">Etiquetas del proyecto:</span> {hubs.join(" y ")}{" "}
              {hubs.length === 1 ? "está entre las etiquetas, pero la reunión no lo da por comprado" : "están entre las etiquetas, pero la reunión no los da por comprados"}.
              El diagnóstico y la Planificación ya no {hubs.length === 1 ? "lo toman" : "los toman"} como frente;{" "}
              {hubs.length === 1 ? "quítala" : "quítalas"} de las etiquetas del handoff, en el Resumen.
            </p>
          )}
          <ListaCorta titulo="Lo que se compró, según la reunión" items={comprado} />
          <ListaCorta titulo="Lo que se ofreció y no se compró" items={sinComprar} />
          {sinRespaldo.length > 0 && (
            <div className="mt-2 text-xs opacity-80">
              <p className="font-semibold">Diferencias que la IA no pudo respaldar con una frase de la reunión (revísalas tú):</p>
              <Diferencias items={sinRespaldo} />
            </div>
          )}
          <p className="mt-2 text-xs">
            Para que el handoff diga lo mismo, corrígelo a mano o rehazlo desde cero en el{" "}
            <a className="font-semibold underline underline-offset-2" href={urlDeProyecto(clientId, projectId)}>
              Resumen del proyecto
            </a>
            .
          </p>
        </>
      )}
    </Alert>
  );
}
