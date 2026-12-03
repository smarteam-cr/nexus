/**
 * lib/planificacion/pipelines.ts — los pipelines de la Planificación separan los leads de los negocios (2026-12-03), y el
 * color de cada etapa.
 *
 * Pedido de Elías (3 dic): la Planificación generaba un solo pipeline que mezclaba la precalificación con el negocio
 * (Secure Title: «Prospecto identificado → Primer contacto realizado → Cotización enviada → …»). Lo correcto son dos:
 *
 *   · el de LEADS (objeto Lead), la precalificación, con las 5 etapas que HubSpot trae por defecto: Nuevo, Intentando
 *     contactar, Conectado, Calificado y Descalificado. Marcarlo Calificado crea el negocio.
 *   · el de NEGOCIOS (objeto Negocio), que empieza cuando ya hay una oportunidad real (una reunión agendada, un
 *     diagnóstico, una cotización).
 *
 * Se hace cumplir en el CÓDIGO al guardar lo que devuelve el agente (`pipelinesGenerados`), no solo en el prompt, igual que
 * las 7 etapas del ciclo de vida (`normalizarCicloDeVida`). Al leer no se aplica: lo de antes y lo que una persona escribió a
 * mano se siguen viendo como están. DECISIONS › «La Planificación separa los leads de los negocios».
 *
 * Puro: sin React ni Prisma.
 */

import {
  adoptarPipelines,
  conNombre,
  inferirTipoDePipeline,
  listaDeRequisitos,
  origenMasDebil,
  unicos,
  type EtapaDePipeline,
  type Pipeline,
  type PipelinesData,
} from "./secciones";

const txt = (v: unknown): string => (typeof v === "string" ? v : "");
const norma = (s: unknown) => txt(s).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();

/* ── Las 5 etapas del pipeline de leads de HubSpot ──────────────────────────── */

export type EtapaDeLeads = "nuevo" | "intentando" | "conectado" | "calificado" | "descalificado";

export const ETAPAS_DE_LEADS: ReadonlyArray<{ id: EtapaDeLeads; etapa: string; entraCuando: string; cierre: "" | "ganado" | "perdido" }> = [
  { id: "nuevo", etapa: "Nuevo", entraCuando: "Llegó el lead y nadie lo ha trabajado todavía.", cierre: "" },
  { id: "intentando", etapa: "Intentando contactar", entraCuando: "Alguien de Ventas lo intentó contactar y todavía no responde.", cierre: "" },
  { id: "conectado", etapa: "Conectado", entraCuando: "Hubo una conversación con el lead y se está viendo si califica.", cierre: "" },
  { id: "calificado", etapa: "Calificado", entraCuando: "Cumple lo necesario para abrir una oportunidad: al marcarlo, se crea el negocio.", cierre: "ganado" },
  { id: "descalificado", etapa: "Descalificado", entraCuando: "No cumple o no tiene interés: se cierra con su razón.", cierre: "perdido" },
];

/**
 * LA lista de lo que es precalificación, una sola para los dos usos (revisión del 3 dic: había tres listas y ya no
 * coincidían). A cuál de las 5 va un nombre lo dice la PRIMERA señal que calza, en este orden. `enNegocios` dice si la
 * señal alcanza para sacar la etapa de un pipeline de negocios (`esDePrecalificacion`): allá hace falta que hable del
 * lead, del prospecto o de contactarlo. «Pedido registrado»,
 * «Solicitud registrada», «Necesidad identificada», «Nuevo», una «Oportunidad …», «Calificado para comprar» (etapa de
 * negocios de HubSpot), «En evaluación» o un «Cierre perdido» son del negocio y se quedan; dentro de un pipeline de leads
 * sí dicen a cuál de las 5 corresponden.
 */
const SENALES: ReadonlyArray<{ re: RegExp; etapa: EtapaDeLeads; enNegocios: boolean }> = [
  { re: /descalific|no calific/, etapa: "descalificado", enNegocios: true },
  // «Lead perdido» va antes que «lead»: si no, la razón de pérdida terminaba como criterio de Nuevo.
  { re: /no aplica|no interesad|sin interes|rechazad|descartad|perdid/, etapa: "descalificado", enNegocios: false },
  { re: /precalificacion|en calificacion|calificando/, etapa: "conectado", enNegocios: true },
  { re: /en evaluacion/, etapa: "conectado", enNegocios: false },
  { re: /oportunidad|para comprar/, etapa: "calificado", enNegocios: false },
  { re: /precalificad|^calificad|\blead calificad|prospecto calificad/, etapa: "calificado", enNegocios: true },
  { re: /calificad|convertid|aceptad|listo para/, etapa: "calificado", enNegocios: false },
  { re: /sin contactar|por contactar/, etapa: "nuevo", enNegocios: true },
  { re: /intentando|contactando|contactacion|en secuencia/, etapa: "intentando", enNegocios: true },
  { re: /sin respuesta/, etapa: "intentando", enNegocios: false },
  { re: /conectad|contactad|primer contacto|contacto (realizado|inicial|establecido|efectivo|hecho)/, etapa: "conectado", enNegocios: true },
  { re: /respondi|en conversacion|interesad/, etapa: "conectado", enNegocios: false },
  { re: /prospect|\blead\b/, etapa: "nuevo", enNegocios: true },
  { re: /^nuevo|registrad|identificad|entrante/, etapa: "nuevo", enNegocios: false },
];

const senalDe = (nombre: unknown) => {
  const t = norma(nombre);
  return t ? SENALES.find((x) => x.re.test(t)) : undefined;
};

/**
 * A cuál de las 5 etapas de leads corresponde un nombre, dentro de un pipeline de leads («Primer contacto realizado» →
 * Conectado). null si no es ninguna. El cierre manda cuando el nombre no dice nada: una etapa que cierra perdida es
 * Descalificado; una que cierra ganada, Calificado.
 */
export function etapaDeLeads(nombre: unknown, cierre?: unknown): EtapaDeLeads | null {
  const s = senalDe(nombre);
  if (s) return s.etapa;
  const c = norma(cierre);
  if (c === "perdido") return "descalificado";
  if (c === "ganado") return "calificado";
  return null;
}

/** Lo que nombra un paso del NEGOCIO aunque hable del prospecto («Reunión agendada con el prospecto», «Demo con el lead»). */
const DEL_NEGOCIO = /reunion|demo|propuesta|diagnostic|cotiza|oportunidad|para compra|negociaci|contrato|presentaci|visita|muestra/;

/**
 * Si una etapa de un pipeline de NEGOCIOS es en realidad de precalificación (se muda al de leads). Basta con que ALGUNA
 * señal fuerte calce («Prospecto interesado», «Lead en evaluación»: la primera señal es débil, pero dice «prospecto»), salvo
 * que el nombre hable de un paso del negocio (`DEL_NEGOCIO`). A cuál de las 5 va lo dice `etapaDeLeads` (la primera señal).
 */
export function esDePrecalificacion(nombre: unknown): boolean {
  const t = norma(nombre);
  if (!t || DEL_NEGOCIO.test(t)) return false;
  return SENALES.some((x) => x.enNegocios && x.re.test(t));
}

/** «Ganado» o «perdido», escrito como venga («Ganado», « perdida »), o "" si la etapa no cierra. */
export function cierreDe(v: unknown): "" | "ganado" | "perdido" {
  const t = norma(v);
  if (/^ganad/.test(t)) return "ganado";
  if (/^perdid/.test(t)) return "perdido";
  return "";
}

/** El tipo con su nombre de siempre cuando vino con otro («negocios», «deals» → ventas). Lo desconocido y «otro», como vino. */
function tipoCanonico(tipo: unknown): string | null {
  const t = norma(tipo);
  if (t === "leads" || t === "lead") return "leads";
  if (t === "ventas" || t === "negocios" || t === "negocio" || t === "deals") return "ventas";
  if (t === "servicio" || t === "tickets") return "servicio";
  return null;
}

/**
 * Leads, negocios (`ventas`), servicio u otro. Cuando el agente o una persona dijo «otro», no se adivina por el nombre
 * («Postventa» no es de negocios por contener «venta»): solo el objeto de HubSpot lo cambia. Sin tipo, como siempre, por
 * el objeto y el nombre.
 */
export function tipoDePipeline(p: Pick<Pipeline, "tipo" | "nombre" | "objeto">): string {
  const canonico = tipoCanonico(p.tipo);
  if (canonico) return canonico;
  const t = norma(p.tipo);
  const objeto = norma(p.objeto);
  if (/^lead/.test(objeto)) return "leads";
  if (/^(negocio|deal)/.test(objeto)) return "ventas";
  if (/^ticket/.test(objeto)) return "servicio";
  return t === "otro" ? "otro" : inferirTipoDePipeline(p.nombre, p.objeto);
}

/**
 * Un pipeline de leads → las 5 etapas de HubSpot, en su orden, más las que el cliente tenga de suyas.
 *  · Una etapa que es una de las 5 («Contactado» → Conectado) le da su criterio; si el nombre era otro, el criterio lo dice.
 *  · Una etapa propia que no es ninguna de las 5 («Caliente», «Reciclado») se queda: HubSpot deja sumar etapas al pipeline de
 *    leads. Va entre Conectado y Calificado, porque Calificado y Descalificado son las que lo cierran.
 *  · Una de las 5 que nadie escribió lleva la definición de HubSpot, como propuesta.
 *  · Calificado cierra ganada (y su definición dice que crea el negocio); Descalificado cierra perdida. En qué pipeline se
 *    crea el negocio lo dice el puente entre los dos (`puenteHaciaLosNegocios`), que se calcula al pintar: escrito en la
 *    etapa quedaba con el nombre viejo si alguien renombraba el pipeline de negocios.
 */
export function normalizarPipelineDeLeads(p: Pipeline, movidas: readonly EtapaDePipeline[] = []): Pipeline {
  type Base = { criterios: string[]; requisitos: string[]; automatizacion: string[]; origenes: string[]; tieneCriterio: boolean };
  const porEtapa = new Map<EtapaDeLeads, Base>(
    ETAPAS_DE_LEADS.map((e) => [e.id, { criterios: [], requisitos: [], automatizacion: [], origenes: [], tieneCriterio: false }]),
  );
  const propias: EtapaDePipeline[] = [];
  for (const e of [...(p.etapas ?? []), ...movidas]) {
    if (!e || typeof e !== "object") continue;
    const nombre = txt(e.etapa).trim();
    const criterio = txt(e.entraCuando).trim();
    if (!nombre && !criterio) continue;
    const id = etapaDeLeads(nombre, e.cierre);
    if (!id) {
      propias.push({ ...e, etapa: nombre, cierre: "" });
      continue;
    }
    const b = porEtapa.get(id)!;
    const de = ETAPAS_DE_LEADS.find((x) => x.id === id)!;
    const propio = norma(nombre) === norma(de.etapa) ? criterio : conNombre(nombre, criterio);
    if (propio) b.criterios.push(propio);
    if (criterio) b.tieneCriterio = true;
    b.requisitos.push(...listaDeRequisitos(e.requisitos));
    if (txt(e.automatizacion).trim()) b.automatizacion.push(txt(e.automatizacion).trim());
    b.origenes.push(txt(e.origen).trim());
  }
  const armar = (id: EtapaDeLeads): EtapaDePipeline => {
    const de = ETAPAS_DE_LEADS.find((x) => x.id === id)!;
    const b = porEtapa.get(id)!;
    const automatizacion = unicos(b.automatizacion).join(" · ");
    return {
      etapa: de.etapa,
      // Lo que nombra a la etapa sin decir cuándo entra («Contactado», sin más) se dice, y la definición de HubSpot lo completa.
      entraCuando: b.tieneCriterio ? unicos(b.criterios).join(" · ") : [...unicos(b.criterios), de.entraCuando].join(" · "),
      requisitos: unicos(b.requisitos).join(", "),
      cierre: de.cierre,
      ...(automatizacion ? { automatizacion } : {}),
      // La que no escribió nadie es la definición de HubSpot: una propuesta, que pesa junto con lo que se le sumó.
      origen: origenMasDebil([...b.origenes, ...(b.tieneCriterio ? [] : ["propuesta"])]),
    };
  };
  return {
    ...p,
    tipo: "leads",
    objeto: txt(p.objeto).trim() || "Lead · precalificación antes del negocio",
    etapas: [armar("nuevo"), armar("intentando"), armar("conectado"), ...propias, armar("calificado"), armar("descalificado")],
  };
}

/** El pipeline de leads que se arma cuando el de negocios traía la precalificación adentro y el agente no escribió uno. */
function pipelineDeLeadsNuevo(): Pipeline {
  return {
    tipo: "leads",
    nombre: "Pipeline de leads",
    objeto: "Lead · precalificación antes del negocio",
    nota: "Las etapas son las que HubSpot trae por defecto.",
    origen: "propuesta",
    etapas: [],
  };
}

const cierra = (e: EtapaDePipeline | undefined) => cierreDe(e?.cierre) !== "";

/**
 * Lo que devolvió el agente → los leads separados de los negocios. Se aplica al GENERAR el documento, nunca al leer.
 *  · Las etapas de precalificación con las que EMPIEZA un pipeline de negocios («Prospecto identificado», «Primer contacto
 *    realizado») se mudan al pipeline de leads, como criterio de la etapa de HubSpot que les corresponde. Solo las del
 *    principio: una etapa del medio, aunque se llame «Descalificado», es como el negocio se pierde y se queda.
 *  · Si no había pipeline de leads y algo se mudó, se arma uno con las 5 etapas de HubSpot (propuesta de Smarteam).
 *    Si nada se mudó y el agente no escribió uno, no se inventa: una venta directa sin vendedores en el CRM (retail) no
 *    tiene precalificación.
 *  · Todo pipeline de leads queda con las 5 etapas de HubSpot (`normalizarPipelineDeLeads`), y va primero.
 *  · Un pipeline de negocios al que después de la precalificación solo le quedan los cierres ERA el de leads: si no hay
 *    otro, se convierte (conserva su nombre, su nota y su origen); si lo hay, sus etapas van a ese.
 *  · El `tipo` que se guarda es el que venía con su nombre de siempre («deals» → ventas; un «otro» sigue «otro»), y el
 *    cierre de cada etapa se guarda como lo lee el editor («Ganado» → ganado).
 */
export function separarLeadsDeNegocios(nuevo: unknown): PipelinesData {
  const crudo = (nuevo && typeof nuevo === "object" ? nuevo : {}) as Record<string, unknown>;
  const d = adoptarPipelines(nuevo);

  const movidas: EtapaDePipeline[] = [];
  const leads: Pipeline[] = [];
  const resto: Pipeline[] = [];
  const eranDeLeads: Pipeline[] = [];
  for (const original of d.pipelines) {
    const p: Pipeline = {
      ...original,
      tipo: tipoCanonico(original.tipo) ?? original.tipo,
      etapas: original.etapas.map((e) => (e && typeof e === "object" && typeof e.cierre === "string" && e.cierre !== cierreDe(e.cierre) ? { ...e, cierre: cierreDe(e.cierre) } : e)),
    };
    const tipo = tipoDePipeline(p);
    if (tipo === "leads") {
      leads.push(p);
      continue;
    }
    let inicio = 0;
    if (tipo === "ventas") while (inicio < p.etapas.length && esDePrecalificacion(p.etapas[inicio]?.etapa)) inicio++;
    if (!inicio) {
      resto.push(p);
      continue;
    }
    const quedan = p.etapas.slice(inicio);
    // Si después de la precalificación solo quedan los cierres, no había negocio: todo es del pipeline de leads.
    if (quedan.every(cierra)) {
      eranDeLeads.push(p);
      movidas.push(...p.etapas);
      continue;
    }
    movidas.push(...p.etapas.slice(0, inicio));
    resto.push({ ...p, etapas: quedan });
  }

  if (!leads.length && eranDeLeads.length) {
    const p = eranDeLeads[0];
    leads.push({ ...p, tipo: "leads", objeto: /^lead/.test(norma(p.objeto)) ? p.objeto : "", etapas: [] });
  }
  if (!leads.length && movidas.length) leads.push(pipelineDeLeadsNuevo());
  const leadsNormalizados = leads.map((p, i) => normalizarPipelineDeLeads(p, i === 0 ? movidas : []));

  const { procesos: _procesos, ...sinLoViejo } = crudo;
  void _procesos;
  return { ...sinLoViejo, intro: d.intro, pipelines: [...leadsNormalizados, ...resto] };
}

/**
 * Lo que une un pipeline de leads con el de negocios que le sigue, para pintarlo entre los dos: la etapa que lo cierra
 * ganado y en qué pipeline se crea el negocio. null si no aplica: un documento de antes con un pipeline de leads propio
 * (MQL → SQL → Oportunidad) sin una etapa que cierre ganada no recibe un «Calificado» que su pipeline no tiene.
 */
export function puenteHaciaLosNegocios(pipelines: readonly Pipeline[], i: number): { etapa: string; texto: string } | null {
  const p = pipelines[i];
  if (!p || tipoDePipeline(p) !== "leads") return null;
  // Los de negocios que vienen después, hasta el próximo de leads (uno de servicio en medio no corta el puente).
  const despues = pipelines.slice(i + 1);
  const hasta = despues.findIndex((x) => tipoDePipeline(x) === "leads");
  const siguen = (hasta === -1 ? despues : despues.slice(0, hasta)).filter((x) => tipoDePipeline(x) === "ventas");
  if (!siguen.length) return null;
  const etapa = txt((p.etapas ?? []).find((e) => cierreDe(e?.cierre) === "ganado")?.etapa).trim();
  if (!etapa) return null;
  const negocios = unicos(siguen.map((x) => txt(x.nombre).trim()));
  const donde = !negocios.length
    ? ""
    : negocios.length === 1
      ? ` en «${negocios[0]}»`
      : ` en el pipeline que corresponda: ${negocios.map((x) => `«${x}»`).join(" o ")}`;
  return { etapa, texto: `Al marcar un lead como «${etapa}», se crea el negocio${donde}.` };
}

/* ── El color de cada etapa ─────────────────────────────────────────────────── */

/*
 * Pedido de Elías (3 dic): las etapas se ven como una secuencia de bloques con colores, no solo como texto. El color dice
 * en qué punto del camino está la etapa: las abiertas van de un azul claro a uno fuerte (de la primera a la última), la que
 * cierra ganada (o Calificado) en verde y la que cierra perdida (o Descalificado) en rosa. Los valores salen de la marca
 * del motor (#0B58D3 es `--blue`); el contraste del texto con su fondo lo vigila la prueba (AA, 4,5:1).
 */
export type ClaveDeTono = "paso-1" | "paso-2" | "paso-3" | "paso-4" | "paso-5" | "ganado" | "perdido";

export const TONOS_DE_ETAPA: Readonly<Record<ClaveDeTono, { fondo: string; texto: string }>> = {
  "paso-1": { fondo: "#DCE8FC", texto: "#07429A" },
  "paso-2": { fondo: "#B5CDF7", texto: "#051849" },
  "paso-3": { fondo: "#7FA6EE", texto: "#051849" },
  "paso-4": { fondo: "#2F6FE0", texto: "#FFFFFF" },
  "paso-5": { fondo: "#0B58D3", texto: "#FFFFFF" },
  ganado: { fondo: "#15803D", texto: "#FFFFFF" },
  perdido: { fondo: "#FCE4E4", texto: "#9F1239" },
};

/** El tono de cada etapa, en orden. Las abiertas reparten los 5 pasos de punta a punta (con 3: el 1, el 3 y el 5). */
export function tonosDeEtapas(etapas: readonly Pick<EtapaDePipeline, "cierre">[]): ClaveDeTono[] {
  const abiertas = etapas.filter((e) => !cierreDe(e?.cierre)).length;
  let i = 0;
  return etapas.map((e) => {
    const c = cierreDe(e?.cierre);
    if (c) return c;
    const paso = abiertas <= 1 ? 3 : 1 + Math.round((i * 4) / (abiertas - 1));
    i++;
    return `paso-${paso}` as ClaveDeTono;
  });
}
