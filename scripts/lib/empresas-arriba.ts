/**
 * scripts/lib/empresas-arriba.ts — LAS EMPRESAS QUE PASAN A TENER SU FICHA ARRIBA DE SUS UNIDADES (2026-11-26).
 *
 * Lo lee scripts/crear-empresa-de-unidades.ts (`--empresa tec|cemaco|teamnet|faco`). Decisiones de Elías del 26 nov: DECISIONS
 * «La empresa arriba de sus unidades». Lo compartido por dos o más unidades sube a la empresa; lo de una sola, se queda.
 */
import type { EmpresaArriba } from "@/lib/clients/crear-empresa";

const TAE = "cmpc0dmsq001kxgijrw1y0bzd";
const AE = "cmrw92hc7005h07n14cdkxe6e";
const CR = "cmu0qg14g000107n3bwavv7i6";
const EC = "cmw9te90j00001kijroc16578";
const SUKASA = "cmwmi31wr071r08ngq7028ii2";
const TEAMNET = "cmoiswxin0000tcijn8zlam3d";
const STRATOSPHERE = "cmrf4x0ea00b27gijovbb0asx";
/** La ficha «Faco» (facocr.com): se queda con ese nombre como la unidad de lo del grupo. */
const FACO = "cmvsggc1u015o07rlu0r4u46r";
/** La ficha «Honda Costa Rica» de hoy (hondafaco.com): en el paso 1 pasa a «FACO · Honda». */
const HONDA_FACO = "cmpc0e6pi00c2xgijxhc4o92z";

export const EMPRESAS_ARRIBA: Readonly<Record<string, EmpresaArriba>> = {
  /** El TEC: los dominios del instituto y la empresa de HubSpot del ITCR, que hoy tiene TAE, suben. AE y TAE, iguales. */
  tec: {
    clave: "tec",
    nombre: "TEC",
    unidades: [TAE, AE],
    desde: TAE,
    dominiosCompartidos: ["tec.ac.cr", "itcr.ac.cr"],
    empresaDeHubspot: "59180429929",
  },

  /**
   * Cemaco: «Cemaco Internacional» de HubSpot es del grupo (Elías, 26 nov) y sube desde Costa Rica. `cemaco.co.cr` lo usa
   * solo Costa Rica: se queda. Sukasa es la TERCERA unidad (Elías, 27 nov: «una unidad de negocio de Cemaco
   * Internacional, está en Ecuador y en Costa Rica»): la ficha «Sukasa» (prospecto del 18 nov, con su empresa de HubSpot
   * 60198830904, su propuesta, sus contactos y su lead) entra tal cual y suelta sukasa.com, que es de Cemaco · Ecuador
   * desde el 9 nov (INV37: el dominio en dos fichas). Las reuniones «SUKASA…» siguen en Ecuador (Elías, 27 nov): el
   * dominio propio de una unidad es una palabra suya (categorize.ts › palabrasCompartidasDelGrupo). Pasa a llamarse
   * «Cemaco · Sukasa» para que las tres compartan la marca (ver `renombrar`).
   * ⛔ Lo usa el cliente (Marco le pasó un diagnóstico): el --apply espera el OK explícito de Elías.
   */
  cemaco: {
    clave: "cemaco",
    nombre: "Cemaco",
    unidades: [CR, EC, SUKASA],
    quitarDominios: { [SUKASA]: ["sukasa.com"] },
    renombrar: { [SUKASA]: "Cemaco · Sukasa" },
    nombresDeAntes: { [SUKASA]: "Sukasa" },
    sueltasAntes: [SUKASA],
    desde: CR,
    empresaDeHubspot: "59033632123",
    esperaOk: "Cemaco lo usa el cliente: Marco le acaba de pasar un diagnóstico. Elías da el OK antes de aplicar.",
  },

  /** El grupo Teamnet + Stratosphere: cada una con su dominio y su empresa de HubSpot. La empresa solo agrupa. */
  teamnet: {
    clave: "teamnet",
    nombre: "Grupo Teamnet",
    unidades: [TEAMNET, STRATOSPHERE],
    soloSinMoverReuniones: true,
  },

  /**
   * FACO (PROPUESTA del 1 dic, ⛔ SIN el OK de Elías; simulacro y preguntas en docs/faco-empresa-simulacro.md). PASO 2:
   * corre DESPUÉS del --apply de scripts/separar-en-unidades.ts --empresa faco (paso 1), que reparte las reuniones,
   * renombra «Honda Costa Rica» a «FACO · Honda» y crea «FACO · Leapmotor». La empresa se llama «Grupo FACO» para no
   * llamarse igual que la unidad «Faco» (Elías, 1 dic: lo del grupo se queda en «Faco», con ese nombre). facocr.com (el
   * correo de toda la gente) y la empresa de HubSpot suben desde «Faco». «FACO · Honda» se queda hondafaco.com (su sitio).
   * Hoy está escrito con las DOS fichas que existen, para que el plan se pueda simular. ⚠ Antes de su --apply: sumar a
   * `unidades` el id de «FACO · Leapmotor», que creó el paso 1, y quitar HONDA de `sueltasAntes`
   * (después del paso 1 cuelga de la ficha «Faco» de hoy). Si no, el plan falla cerrado: «hoy cuelga de otra ficha: no va en sueltasAntes».
   * HubSpot: 45945447173 (la de Faco) y 50330391639 (la de Honda) se fusionaron el 8 nov en 60822951236; la de Faco
   * responde con los datos de la que sigue. Pasarla a 60822951236 es aparte (R7b), no lo hace este script.
   */
  faco: {
    clave: "faco",
    nombre: "Grupo FACO",
    unidades: [FACO, HONDA_FACO, "cmx58mjde0000rcij3pa5gdn4" /* FACO · Leapmotor, creada por el paso 1 el 1 dic */],
    desde: FACO,
    dominiosCompartidos: ["facocr.com"],
    empresaDeHubspot: "45945447173",
    sueltasAntes: [],
    esperaOk: "FACO lo usa el equipo de CS a diario (SmartLoop e Integración Intelisis). Elías da el OK antes de aplicar.",
  },
};
