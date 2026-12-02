/**
 * lib/casos-de-uso/reglas-de-la-sugerencia.ts — lo que el código hace cumplir de los casos de uso que sugiere la
 * preventa, y el nombre que les pone el vendedor. PURO y client-safe (lo usan el agente que sugiere, el paso «Casos de
 * uso», la operación que aplica una versión nueva y sus pruebas).
 *
 * Reglas de Elías del 2026-12-02, después de revisar los sugeridos de Líneas Hospitalarias (DECISIONS › «El catálogo de
 * casos de uso», bloque del 2026-12-02):
 *   1. Un caso es un resultado que el cliente compra, con un equipo que lo usa: lo que es un paso de otro caso entra como
 *      actividad de ese caso (`esPasoDeOtroEnLaLista`, con `CasoDelCatalogo.esPasoDe`).
 *   2. Tope de 6 casos, sin obligación de llegar a 6 (`cupoDeCasos`).
 *   3. Nada de herramientas, apps del marketplace o conectores que no se nombraron (`herramientasNoHabladas`).
 *   4. Prohibido justificar un caso con el presupuesto o la aprobación de la propuesta misma (`justificaConLaPropuesta`).
 *   5. El demo de HubSpot pesa más que las otras reuniones (`esElDemoDeHubspot`).
 *   6. El vendedor puede renombrar un caso y ningún agente se lo pisa después (`renombrarCaso`, `conElNombreDelVendedor`).
 */
import type { CasoDelCatalogo } from "./catalogo";

/** Cuántos casos puede tener la lista del agente (elegidos y sugeridos juntos). Es un techo, no una meta. */
export const MAX_CASOS_DE_LA_PREVENTA = 6;

/** Cuántos casos nuevos caben en una tanda, con `ocupados` ya en la lista. */
export function cupoDeCasos(ocupados: number): number {
  return Math.max(0, MAX_CASOS_DE_LA_PREVENTA - Math.max(0, ocupados));
}

const comparable = (s: string): string =>
  s
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase();

/**
 * Las herramientas que el agente solo puede nombrar si alguien las nombró antes: apps del marketplace, conectores,
 * plugins y plataformas de integración. «Integrar el ERP Seven con HubSpot» con «una app del marketplace» salió así,
 * cuando en las reuniones se habló de una API. La API y el middleware no están: son la forma de describir una
 * integración de la que no se nombró herramienta.
 */
export const HERRAMIENTAS_QUE_HAY_QUE_NOMBRAR: readonly { nombre: string; patron: RegExp }[] = [
  { nombre: "marketplace", patron: /\bmarketplace\b/ },
  // «app» sola no: «la app de WhatsApp Business» es un canal que el cliente ya usa (revisión del 2026-12-02).
  { nombre: "app", patron: /\bapps? (del marketplace|de hubspot|nativas?)\b|\binstalar (la|una) app\b/ },
  { nombre: "aplicación de HubSpot o del marketplace", patron: /\baplicacion(es)? (de hubspot|del marketplace|nativa)/ },
  { nombre: "conector", patron: /\bconector(es)?\b/ },
  { nombre: "plugin", patron: /\bplug-?ins?\b/ },
  { nombre: "integración nativa", patron: /\bintegracion(es)? nativas?\b/ },
  { nombre: "Zapier", patron: /\bzapier\b/ },
  { nombre: "Make", patron: /\bmake\.com\b|\ben make\b|\bcon make\b/ },
  { nombre: "n8n", patron: /\bn8n\b/ },
  { nombre: "Workato", patron: /\bworkato\b/ },
  { nombre: "iPaaS", patron: /\bipaas\b/ },
  { nombre: "Data Hub", patron: /\bdata hub\b/ },
  { nombre: "Operations Hub", patron: /\boperations hub\b/ },
];

/** Las herramientas de la lista que nombra `texto` y no aparecen en lo que se sabe (lo que leyó el agente). */
export function herramientasNoHabladas(texto: string, loQueSeSabe: string): string[] {
  const t = comparable(texto);
  const sabido = comparable(loQueSeSabe);
  return HERRAMIENTAS_QUE_HAY_QUE_NOMBRAR.filter((h) => h.patron.test(t) && !h.patron.test(sabido)).map((h) => h.nombre);
}

/* El presupuesto, o ESTA propuesta o inversión (la que arman estos casos), junto con aprobarla o justificarla. Más
   estrecha a propósito (revisión del 2026-12-02): «no pueden justificar la inversión en pauta» o «cada propuesta
   comercial la aprueba el gerente» son necesidades reales del cliente, no razonamiento circular. */
const OBJETO_DE_LA_VENTA = String.raw`(presupuesto|esta propuesta|esta inversion|la propuesta de smarteam)`;
const APROBAR = String.raw`(aprueb\w*|aprob\w*|justific\w*)`;
const CIRCULAR = new RegExp(String.raw`\b${OBJETO_DE_LA_VENTA}\b[^.;]{0,60}\b${APROBAR}|\b${APROBAR}[^.;]{0,60}\b${OBJETO_DE_LA_VENTA}\b`);

/**
 * ¿El texto justifica el caso con el presupuesto, o con esta propuesta o inversión, que alguien tiene que aprobar? Es
 * razonamiento circular: ese presupuesto lo arman justamente estos casos («Medir cuánto cuesta cada venta por canal»
 * porque «la junta aprueba el presupuesto»).
 */
export function justificaConLaPropuesta(texto: string): boolean {
  return CIRCULAR.test(comparable(texto));
}

/**
 * ¿Es el demo de HubSpot? Una reunión con alguien de `@hubspot.com` entre los participantes, o con «demo» y «HubSpot»
 * en el título (una reunión pegada a mano trae solo el título; «Demo del portal de Smarteam» no es). Lo que el cliente
 * vio en el demo pesa más que las otras reuniones.
 */
export function esElDemoDeHubspot(r: { titulo: string; participantes?: readonly string[] | null }): boolean {
  if ((r.participantes ?? []).some((p) => /@hubspot\.com\b/i.test(p))) return true;
  const t = comparable(r.titulo);
  return /\bdemos?\b|\bdemostracion/.test(t) && /\bhubspot\b/.test(t);
}

/** El rótulo con que el demo de HubSpot abre las minutas: los pedidos lo nombran para darle más peso. */
export const ROTULO_DEL_DEMO = "[DEMO DE HUBSPOT: lo que el cliente vio; pesa más que las otras reuniones]";

/**
 * Las reuniones que se leen, con el demo de HubSpot primero (2026-12-02, reglas-de-la-sugerencia.ts): el más reciente
 * aunque no esté entre las más recientes, y después las más recientes. Las lee minutas-de-la-preventa.ts.
 */
export function reunionesConElDemoPrimero<R extends { id: string; fecha: string; titulo: string }>(
  reuniones: readonly R[],
  participantes: ReadonlyMap<string, readonly string[]>,
  cuantas = 6,
): { reunion: R; demo: boolean }[] {
  const recientes = [...reuniones].sort((a, b) => b.fecha.localeCompare(a.fecha));
  const demo = recientes.find((r) => esElDemoDeHubspot({ titulo: r.titulo, participantes: participantes.get(r.id) }));
  const resto = recientes.filter((r) => r !== demo).slice(0, demo ? cuantas - 1 : cuantas);
  return [...(demo ? [{ reunion: demo, demo: true }] : []), ...resto.map((reunion) => ({ reunion, demo: false }))];
}

/**
 * ¿Este caso del catálogo es un paso de otro que ya está en la lista (por su id del catálogo o su id en la preventa,
 * `cat-…`)? Entonces va como actividad de ese caso, no como caso aparte.
 */
export function esPasoDeOtroEnLaLista(caso: Pick<CasoDelCatalogo, "esPasoDe">, enLaLista: ReadonlySet<string>): boolean {
  return (caso.esPasoDe ?? []).some((id) => enLaLista.has(id) || enLaLista.has(`cat-${id}`));
}

/** El nombre que le puso el vendedor: el título de antes de renombrarlo la primera vez (el del agente) y cuándo. */
export interface CasoRenombrado {
  antes: string;
  /** ISO. */
  en: string;
}

/** El largo máximo de un título puesto a mano (el mismo que acepta el esquema del caso). */
export const MAX_LARGO_DEL_NOMBRE = 200;

interface ConTitulo {
  titulo: string;
  tituloDelCatalogo?: string;
  renombrado?: CasoRenombrado;
}

/**
 * El caso con el nombre nuevo, o null si no cambia (vacío o igual). Guarda el título de antes de la PRIMERA vez que se
 * renombró: el agente lo sigue viendo como el mismo caso. En uno del catálogo, el del catálogo queda al lado
 * (`tituloDelCatalogo`), como cuando el agente lo adapta: la propuesta del cliente usa el título solo si lo tiene.
 */
export function renombrarCaso<T extends ConTitulo>(caso: T, nuevo: string, en: string, tituloDelCatalogo?: string): T | null {
  const titulo = nuevo.replace(/\s+/g, " ").trim().slice(0, MAX_LARGO_DEL_NOMBRE);
  if (!titulo || titulo === caso.titulo) return null;
  const delCatalogo = caso.tituloDelCatalogo ?? tituloDelCatalogo;
  const { tituloDelCatalogo: _antes, ...resto } = caso;
  void _antes;
  return {
    ...resto,
    titulo,
    ...(delCatalogo && delCatalogo !== titulo ? { tituloDelCatalogo: delCatalogo } : {}),
    renombrado: { antes: caso.renombrado?.antes ?? caso.titulo, en },
  } as T;
}

/**
 * La versión nueva de un caso (la personalización o «Regenerar», que el agente armó con el título de cuando se pidió)
 * con el nombre que le puso el vendedor, si lo renombró: ningún agente se lo pisa.
 */
export function conElNombreDelVendedor<T extends ConTitulo>(actual: ConTitulo | undefined, entrante: T): T {
  if (!actual?.renombrado) return entrante;
  const { tituloDelCatalogo: _delEntrante, ...resto } = entrante;
  void _delEntrante;
  return {
    ...resto,
    titulo: actual.titulo,
    renombrado: actual.renombrado,
    ...(actual.tituloDelCatalogo ? { tituloDelCatalogo: actual.tituloDelCatalogo } : {}),
  } as T;
}
