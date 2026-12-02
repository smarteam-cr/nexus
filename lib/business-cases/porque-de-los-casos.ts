/**
 * lib/business-cases/porque-de-los-casos.ts — el pedido al agente que escribe, PARA EL CLIENTE, el «Por qué para ti» y el
 * «Por qué en este paso» de cada caso de uso de la propuesta, y reescribe «Qué hacemos» en sus palabras. PURO: lo usan
 * el servidor (porque-de-los-casos-server.ts) y las pruebas.
 *
 * Decisión de Elías (2026-12-02, DECISIONS «La propuesta toma los casos aceptados…»): «una traducción para el cliente del
 * por qué y por qué va aquí del caso, escrita para la propuesta, sin jerga interna, en tuteo».
 *
 * ⛔ Lo que lee es solo lo que la propuesta ya podía leer (`FuenteDelCaso`): la razón del caso, su lugar en el plan y sus
 * conexiones (los escribe la llamada de los casos, la que NO lee lo interno), «Qué hacemos» y «Qué logras». Nunca lo de
 * quien vende (`paraVentas`, el valor de venta), notas ni reuniones. La lectura descarta toda oración con una cifra que no
 * está en lo que leyó o con dinero: el precio es de la Inversión y el impacto lo escribe el agente de la propuesta.
 */
import type Anthropic from "@anthropic-ai/sdk";
import { MAX_QUE_HACEMOS, numerosEn, recortarSinCortarFrases } from "@/lib/casos-de-uso/armado";
import type { FuenteDelCaso, TextosParaElCliente } from "./casos-a-la-propuesta";

export const MODELO_DEL_PORQUE = "claude-sonnet-4-6";
export const NOMBRE_DE_LA_HERRAMIENTA_DEL_PORQUE = "escribir_casos_para_el_cliente";
const MAX_POR_QUE = 340;
const MAX_POR_QUE_AQUI = 240;
const MAX_HACEMOS = 220;

export interface ContextoDelPorQue {
  empresa: string;
  /** "en" = la propuesta va en inglés. */
  lang: "es" | "en";
  casos: readonly Omit<FuenteDelCaso, "actividades">[];
}

/** Todo lo que leyó, para validar las cifras: un número que no está aquí no puede aparecer en lo que escribe. */
export function textoQueLeyoElPorQue(ctx: ContextoDelPorQue): string {
  return ctx.casos.map((c) => [c.titulo, c.detalle, c.razon, c.despuesDe, ...c.conexiones, ...c.hacemos, ...c.logras].join("\n")).join("\n");
}

function bloqueDelCaso(c: Omit<FuenteDelCaso, "actividades">, i: number, total: number): string {
  return [
    `### Caso ${i + 1} de ${total} — id: ${c.casoId}`,
    `Título: ${c.titulo}`,
    c.detalle && `Para qué le sirve: ${c.detalle}`,
    c.razon && `Por qué se propuso (nota de quien vende, NO se copia): ${c.razon}`,
    c.despuesDe && `Por qué va en este lugar del plan (nota de quien vende, NO se copia): ${c.despuesDe}`,
    c.conexiones.length ? `Con qué otros casos se conecta:\n${c.conexiones.map((x) => `- ${x}`).join("\n")}` : "",
    c.hacemos.length ? `Qué hacemos (${c.hacemos.length}, en este orden):\n${c.hacemos.map((h, j) => `${j + 1}. ${h}`).join("\n")}` : "Qué hacemos: (sin actividades)",
    c.logras.length ? `Qué logras:\n${c.logras.map((x) => `- ${x}`).join("\n")}` : "",
  ]
    .filter(Boolean)
    .join("\n");
}

export function pedidoDelPorQue(ctx: ContextoDelPorQue): Anthropic.Messages.MessageCreateParamsNonStreaming {
  const en = ctx.lang === "en";
  const tool: Anthropic.Messages.Tool = {
    name: NOMBRE_DE_LA_HERRAMIENTA_DEL_PORQUE,
    description: "Los textos para el cliente de cada caso de uso de la propuesta. Llámala una sola vez, con todos los casos.",
    input_schema: {
      type: "object",
      properties: {
        casos: {
          type: "array",
          items: {
            type: "object",
            properties: {
              casoId: { type: "string", enum: ctx.casos.map((c) => c.casoId) },
              porQue: {
                type: "string",
                description: "«Por qué para ti»: una o dos frases, 45 palabras como mucho, que unan lo que vive hoy la empresa con lo que este caso resuelve.",
              },
              porQueAqui: {
                type: "string",
                description: "«Por qué en este paso»: una frase, 30 palabras como mucho: por qué va en este lugar del plan (qué necesita de lo anterior o qué deja listo para lo que sigue). En el primero, por qué se empieza por aquí.",
              },
              hacemos: {
                type: "array",
                items: { type: "string" },
                maxItems: MAX_QUE_HACEMOS,
                description: `«Qué hacemos» en ${MAX_QUE_HACEMOS} viñetas como mucho: las actividades agrupadas por etapa, en palabras del cliente.`,
              },
            },
            required: ["casoId", "porQue", "porQueAqui", "hacemos"],
          },
        },
      },
      required: ["casos"],
    },
  };
  const sistema = `Escribes, para el CLIENTE, la parte de una propuesta comercial de Smarteam (una consultora que implementa HubSpot) que explica cada caso de uso. El cliente es ${ctx.empresa}. Lo que escribes lo lee el cliente tal cual.

Para cada caso:
- «porQue» (Por qué para ti): una o dos frases, 45 palabras como mucho. Une lo que vive hoy la empresa con lo que este caso resuelve. Sale de la nota «Por qué se propuso», pero NO la copies: escríbela para el cliente, hablándole de TÚ.
- «porQueAqui» (Por qué en este paso): una frase, 30 palabras como mucho. Por qué este caso va en este lugar del plan: qué necesita de lo anterior o qué deja listo para lo que sigue (usa las conexiones). En el primero, por qué se empieza por aquí.
- «hacemos»: resume las actividades de «Qué hacemos» en ${MAX_QUE_HACEMOS} viñetas COMO MUCHO y NUNCA más viñetas que actividades (con 1 actividad, 1 viñeta; con 3, hasta 3), agrupadas por etapa y en el orden en que pasan: por ejemplo, entender y diseñar; implementar y conectar; reportes; capacitar y acompañar. Una frase por viñeta, 25 palabras como mucho, en palabras que entienda alguien que nunca usó HubSpot, en primera persona del plural («Mapeamos…», «Conectamos…»). Que entre todo lo de la lista y nada que no esté en ella: no partas una actividad en dos ni sumes trabajo.

Reglas:
- ${en ? "Write in English, addressing the client as «you»." : "En español, de TÚ (tuteo: «tu equipo», «puedes»), nunca de vos ni de usted."}
- Sin jerga interna de Smarteam: nada de «Context Home», «insumo», «consensuar», «sobre qué», «la casa», «capa», «caso de uso del catálogo», «quien vende». Di lo que es: por ejemplo, «Context Home» es la guía con tu cliente ideal, tus buyer personas y tu forma de vender, para que la IA de HubSpot escriba como tu marca.
- Sin precios, montos ni monedas: el precio está en la Inversión.
- Sin cifras que no estén escritas abajo. No inventes hechos de la empresa ni prometas resultados que no estén en «Qué logras».
- Sin nombres de personas: di «tu equipo comercial», «la dirección», «tu contact center».
- Frases cortas y concretas, sin superlativos («revolucionar», «potenciar al máximo»).`;
  const cuerpo = `Empresa: ${ctx.empresa}\n\n${ctx.casos.map((c, i) => bloqueDelCaso(c, i, ctx.casos.length)).join("\n\n")}`;
  return {
    model: MODELO_DEL_PORQUE,
    max_tokens: 6000,
    system: sistema,
    tools: [tool],
    tool_choice: { type: "tool", name: NOMBRE_DE_LA_HERRAMIENTA_DEL_PORQUE },
    messages: [{ role: "user", content: cuerpo }],
  };
}

/** Una oración con dinero: el precio es de la Inversión y el impacto del agente de la propuesta. */
const DINERO = /[$€£₡]|\b(USD|COP|CRC|MXN|PEN|CLP|GTQ|DOP|EUR|US\$|d[oó]lares?|pesos|colones|quetzales|soles)\b/i;

/** Las oraciones del texto, sin las que traen dinero o una cifra que no está en lo que leyó. */
export function sinCifrasAjenas(t: string, conocidos: ReadonlySet<string>): string {
  const oraciones = t.replace(/\s+/g, " ").trim().split(/(?<=[.!?])\s+/);
  return oraciones
    .filter((o) => !DINERO.test(o) && numerosEn(o).every((n) => conocidos.has(n)))
    .join(" ")
    .trim();
}

const esObjeto = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);

/**
 * Lo que devolvió el agente, validado: solo casos pedidos, textos recortados sin cortar frases, sin dinero ni cifras
 * ajenas. «Qué hacemos» solo si vuelve con 1 a 4 viñetas y ninguna vacía; si no, quedan los curados agrupados en 4.
 */
export function leerElPorQue(respuesta: Pick<Anthropic.Messages.Message, "content">, ctx: ContextoDelPorQue): Record<string, TextosParaElCliente> {
  const uso = respuesta.content.find((b) => b.type === "tool_use" && b.name === NOMBRE_DE_LA_HERRAMIENTA_DEL_PORQUE);
  const input = uso && uso.type === "tool_use" ? uso.input : null;
  const casos = esObjeto(input) && Array.isArray(input.casos) ? input.casos : [];
  const conocidos = new Set(numerosEn(textoQueLeyoElPorQue(ctx)));
  const porId = new Map(ctx.casos.map((c) => [c.casoId, c]));
  const out: Record<string, TextosParaElCliente> = {};
  for (const x of casos) {
    if (!esObjeto(x) || typeof x.casoId !== "string") continue;
    const fuente = porId.get(x.casoId);
    if (!fuente || out[x.casoId]) continue;
    const texto = (v: unknown, max: number) => (typeof v === "string" ? sinCifrasAjenas(recortarSinCortarFrases(v, max), conocidos) : "");
    const porQue = texto(x.porQue, MAX_POR_QUE);
    const porQueAqui = texto(x.porQueAqui, MAX_POR_QUE_AQUI);
    const crudo = Array.isArray(x.hacemos) ? x.hacemos : [];
    const hacemos = crudo.map((h) => texto(h, MAX_HACEMOS));
    // Ni más de 4 ni más viñetas que actividades: una viñeta de más es trabajo que nadie vendió.
    const tope = Math.min(MAX_QUE_HACEMOS, fuente.hacemos.length);
    const hacemosValen = tope > 0 && hacemos.length > 0 && hacemos.length <= tope && hacemos.every(Boolean);
    out[x.casoId] = {
      ...(porQue ? { porQue } : {}),
      ...(porQueAqui ? { porQueAqui } : {}),
      ...(hacemosValen ? { hacemos } : {}),
    };
  }
  return out;
}
