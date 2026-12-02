/**
 * lib/business-cases/tuteo.test.ts — ⛔ las propuestas comerciales hablan en tuteo, nunca en voseo.
 *
 * Correr: `npx vitest run lib/business-cases/tuteo.test.ts --project unit`.
 *
 * Pedido de Elías (2026-12-02): todo lo de las propuestas va en tuteo («déjanos», «tienes», «puedes»), nunca en voseo
 * («dejanos», «tenés», «podés», «sos», «vos»). Eso incluye lo que ve el cliente (los rótulos del motor de documentos,
 * la barra de aprobación) y los pedidos a los agentes que escriben las propuestas: un pedido en voseo invita al agente
 * a contestar en voseo, y lo que contesta va directo al prospecto.
 *
 * Mira los TEXTOS —cadenas, plantillas y JSX, con el AST de lib/ui/voseo.ts—: un comentario que cita el voseo no
 * cuenta. La edición que la pone en rojo: escribir «Revisá», «Sos un consultor», «escribí» o «Dejanos» en un texto de
 * estos archivos.
 *
 * ⚠ La lista es de archivos y no de carpetas: components/landing también sirve a documentos que no son propuestas
 * (kickoff, desarrollo, entrega…), que tienen su propio dueño. Un archivo nuevo de las propuestas se suma acá.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { formasDeVoseo, textosDelFuente } from "@/lib/ui/voseo";

const RAIZ = join(__dirname, "..", "..");
const leer = (rel: string) => readFileSync(join(RAIZ, rel), "utf8");

const DE_LAS_PROPUESTAS = [
  // Lo que ve el cliente (y el vendedor que la arma)
  "components/landing/i18n.ts",
  "components/landing/sections-website.tsx",
  "components/landing/sections-impacto.tsx",
  "components/landing/hero-parts.tsx",
  "components/landing/diagram-responsive.tsx",
  "components/landing/LandingView.tsx",
  // La Fase 2 y lo que ve quien abre el link (2026-12-02, revisión)
  "components/landing/sections-shared.tsx",
  "components/landing/sections-forma-de-pago.tsx",
  "components/external/PropuestaCaducada.tsx",
  "components/external/BusinessCaseLanding.tsx",
  // Las guías de cada sección y la presentación del agente
  "components/landing/configs/business-case.defs.ts",
  "components/landing/configs/website.defs.ts",
  "components/landing/configs/templates.defs.ts",
  "components/landing/configs/recurrente.defs.ts",
  "components/landing/configs/shared-sections.defs.ts",
  // Los pedidos a los agentes y los mensajes de las rutas
  "lib/business-cases/canvas-agent.ts",
  "lib/business-cases/agent.ts",
  "lib/business-cases/money-brief.ts",
  "lib/business-cases/diagnostico-de-generacion.ts",
  "lib/business-cases/schema.ts",
  "lib/business-cases/section-briefs.ts",
  "app/api/business-cases/[id]/generate/route.ts",
  "app/api/business-cases/[id]/transcript/url/route.ts",
];

/**
 * Las reglas de estilo de los prompts citan el voseo A PROPÓSITO, como ejemplo de lo prohibido: «PROHIBIDO el voseo:
 * NUNCA escribas "Transformá", "tenés"… ni "vos"». Esas líneas no se miran. Se excluyen por su marca y no relajando el
 * detector, y la última prueba cuenta cuántas son: una regla de estilo nueva que no cite voseo no tiene por qué entrar.
 */
const CITA_DE_LO_PROHIBIDO = /PROHIBIDO el voseo/;

/** Los textos de un archivo, partidos en líneas, sin las que citan lo prohibido. */
function lineasQueSeLeen(rel: string): { linea: number; texto: string }[] {
  const out: { linea: number; texto: string }[] = [];
  for (const { linea, texto } of textosDelFuente(leer(rel), rel)) {
    texto.split("\n").forEach((l, i) => {
      if (!CITA_DE_LO_PROHIBIDO.test(l)) out.push({ linea: linea + i, texto: l });
    });
  }
  return out;
}

describe("⛔ Las propuestas comerciales hablan en tuteo, nunca en voseo", () => {
  it("ni una forma de voseo en los textos que se leen", () => {
    const hallados: string[] = [];
    for (const rel of DE_LAS_PROPUESTAS) {
      for (const { linea, texto } of lineasQueSeLeen(rel)) {
        for (const w of formasDeVoseo(texto)) hallados.push(`${rel}:~${linea} «${w}»`);
      }
    }
    expect(hallados, "volvió el voseo (si una palabra es tuteo de verdad, súmala a su lista en lib/ui/voseo-formas.ts)").toEqual([]);
  });

  it("ni el imperativo con «nos» sin tilde, que el detector no caza («Dejanos tu correo», la barra de aprobación)", () => {
    const i18n = leer("components/landing/i18n.ts");
    expect(i18n).not.toMatch(/Dejanos/);
    expect(i18n).toContain("Déjanos tu correo");
    /* Y en todos: los imperativos de la familia que más se escapan. */
    const sinTilde = /(?<!\p{L})(?:Dejanos|Contanos|Escribinos|Decinos|Avisanos|Mandanos|Pasanos|Compartinos|Confirmanos|Mostranos)(?!\p{L})/iu;
    for (const rel of DE_LAS_PROPUESTAS) {
      for (const { linea, texto } of lineasQueSeLeen(rel)) {
        expect(sinTilde.test(texto), `${rel}:~${linea} «${texto.trim().slice(0, 80)}»`).toBe(false);
      }
    }
  });

  it("y mira donde tiene que mirar (si no, la guarda de arriba es decorativa)", () => {
    const textos = (rel: string) => lineasQueSeLeen(rel).map((t) => t.texto);
    expect(textos("lib/business-cases/canvas-agent.ts").some((t) => t.startsWith("Eres un consultor de Smarteam"))).toBe(true);
    expect(textos("lib/business-cases/schema.ts")).toContain("Indica qué cambiar");
    expect(textos("components/landing/i18n.ts")).toContain("Revisa el correo, no parece válido.");
    /* Las citas excluidas son SOLO las reglas de estilo: tres, y las tres hablan del tuteo. */
    const excluidas: string[] = [];
    for (const rel of DE_LAS_PROPUESTAS) {
      for (const { texto } of textosDelFuente(leer(rel), rel)) {
        for (const l of texto.split("\n")) if (CITA_DE_LO_PROHIBIDO.test(l)) excluidas.push(`${rel} ${l.trim()}`);
      }
    }
    expect(excluidas).toHaveLength(3);
    for (const e of excluidas) expect(e).toMatch(/TUTEO/);
  });
});
