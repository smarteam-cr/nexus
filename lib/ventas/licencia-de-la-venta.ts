/**
 * lib/ventas/licencia-de-la-venta.ts — qué parte de cada venta ganada es licencia de HubSpot y quién la cobra (pedido de
 * Elías, 2026-12-14, sobre «Ventas sin servicio que las cobre»). PURO y SIN IMPORTS a propósito: lo usan la medida de
 * Cobranza y Finanzas (servidor) y la lista de Pendientes (pantalla); un import compartido entre esos dos lados tumbó el
 * build el 25 nov (docs/KNOWN-ERRORS.md, «Dependency tracking is disabled»).
 *
 * ── LAS TRES COSAS QUE PUEDE SER UNA VENTA ─────────────────────────────────────────────────────────────────────────
 *  · SERVICIO: lo cobra Smarteam con un servicio de Cobranza.
 *  · LICENCIA QUE REVENDEMOS: Smarteam factura la licencia (un contrato de licencias, `LicenciaRevendida`, o un servicio
 *    de licencias en Cobranza: kölbi, Fundauna). Se cobra: necesita su plan como el servicio.
 *  · LICENCIA QUE EL CLIENTE LE PAGA A HUBSPOT: Smarteam solo cobra la comisión, que entra por `ComisionPartner`. NO es
 *    una venta sin plan de cobro: su parte no cuenta como hueco (`directa`), y sigue contando como vendida.
 * Una venta mixta se parte por sus líneas: solo la parte de servicio (o de reventa) cuenta como sin plan.
 *
 * ── DE DÓNDE LO SACA NEXUS, EN ORDEN ───────────────────────────────────────────────────────────────────────────────
 *  1. Lo que decidió una persona (la decisión más nueva de la venta: «Es servicio», «La paga el cliente a HubSpot», «La
 *     revendemos»). Vale para la venta ENTERA, con líneas o sin ellas (revisión del 15 dic): así una persona puede corregir
 *     una línea que Nexus leyó mal («Professional Onboarding», que se le paga a HubSpot), y lo que decidió no cambia de
 *     alcance cuando llegan las líneas. Para una mixta bien leída no hace falta ningún clic.
 *  2. Las líneas de la venta en HubSpot (`LineaDeVenta`, tanda 3): un producto de HubSpot (Sales/Service/Marketing Hub,
 *     licencias, seats, upgrade) es licencia; lo demás, servicio. La parte de licencia es lo que suman esas líneas.
 *  3. El nombre de la venta y su pipeline, cuando no hay líneas. Solo una señal clara da licencia: la palabra (licencia,
 *     upgrade, seats, hubs nuevos) o un hub con su nivel («Sales Hub Pro», «MHP»). Un nombre que solo nombra un hub
 *     («BLUESAT - SERVICE HUB», «Mantenimiento Sales Hub») puede ser el trabajo sobre ese hub: queda POR_DECIDIR, con la
 *     propuesta. Uno que habla de trabajo (implementar, horas, mantenimiento, auditoría…) es servicio; «Renovación»,
 *     licencia y servicio juntos, o «HubSpot Shared Selling» sin decir qué, quedan POR_DECIDIR: Nexus no adivina y la
 *     venta sigue contando entera como sin plan hasta que alguien decida (o lleguen sus líneas).
 * Licencia de un cliente que revende → la revendemos; de uno que no → la paga el cliente a HubSpot, salvo que un servicio
 * de Cobranza ya cobre la venta (está amarrada, con líneas o sin ellas): entonces Smarteam la factura y la revendemos. Una
 * venta sin cliente en Nexus no se sabe de quién es: queda POR_DECIDIR hasta que tenga su ficha.
 * «La paga el cliente a HubSpot» en la venta de un cliente que revende, o de una sin cliente, la decide solo dirección
 * (`laDecideDireccion`, la ruta lo exige): saca la venta de las pendientes y su monto de «Ventas sin cobranza».
 * ⚠ La comisión de HubSpot (`detalleDePartner`) NO sirve para distinguirlas: casi todos los clientes salen ahí, kölbi
 * también (medido el 14 dic).
 */

export type DecisionDeLicencia = "SERVICIO" | "LICENCIA_DIRECTA" | "LICENCIA_REVENTA";
export const DECISIONES_DE_LICENCIA: readonly DecisionDeLicencia[] = ["SERVICIO", "LICENCIA_DIRECTA", "LICENCIA_REVENTA"];

/** El botón de cada decisión. */
export const TEXTO_DE_LA_DECISION: Readonly<Record<DecisionDeLicencia, string>> = {
  SERVICIO: "Es servicio",
  LICENCIA_DIRECTA: "La paga el cliente a HubSpot",
  LICENCIA_REVENTA: "La revendemos",
};

/** Dónde va la venta en la lista. */
export type GrupoDeLaVenta = "SERVICIO" | "REVENTA" | "DIRECTA" | "POR_DECIDIR";

export interface LineaParaLicencia {
  nombre: string;
  descripcion: string | null;
  monto: number | null;
  cantidad: number | null;
  precio: number | null;
  moneda: string | null;
}

export interface DecisionSobreLaLicencia {
  ventaId: string;
  decision: DecisionDeLicencia;
  nota: string | null;
  por: string;
  /** ISO. */
  en: string;
}

export interface VentaParaLicencia {
  id: string;
  nombre: string;
  pipelineId: string;
  /** El cliente le compra licencias a Smarteam (contrato de licencias o un servicio de licencias en Cobranza). */
  revende: boolean;
  lineas: readonly LineaParaLicencia[];
  /**
   * El servicio de Cobranza que la cobra, si está amarrada (por una persona o por Nexus): Smarteam la factura, así que su
   * licencia no la paga el cliente a HubSpot. null o ausente = ninguno.
   */
  cobradaPor?: string | null;
  /** La venta no tiene cliente en Nexus: no se sabe si le compra licencias a Smarteam. */
  sinCliente?: boolean;
}

export interface LicenciaDeLaVenta {
  grupo: GrupoDeLaVenta;
  /** La parte de la venta (0 a 1) que es licencia que el cliente le paga a HubSpot: no se cobra y no es hueco. */
  directa: number;
  /** La parte (0 a 1) que es licencia que revendemos: se cobra, como el servicio. */
  reventa: number;
  fuente: "PERSONA" | "LINEAS" | "NOMBRE";
  /** Por qué, en palabras. */
  porque: string;
  /** Lo que propone Nexus cuando la venta queda POR_DECIDIR. null = no lo sabe. */
  propuesta: DecisionDeLicencia | null;
  /** La decisión de una persona que manda (la más nueva). */
  decision: { decision: DecisionDeLicencia; por: string; en: string; nota: string | null } | null;
  /**
   * «La paga el cliente a HubSpot» la decide solo dirección: el cliente le compra licencias a Smarteam, o la venta no
   * tiene cliente en Nexus y no se sabe (revisión del 15 dic).
   */
  laDecideDireccion: boolean;
}

/** El pipeline «HubSpot Shared Selling» (lib/ventas/pipelines.ts: la prueba fija que es el mismo). */
export const PIPELINE_SHARED_SELLING = "81ee3345-1b0f-42aa-9e78-580614546602";

const normal = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "");

/** Palabras que solo se dicen de una licencia. */
const LICENCIA_FUERTE = /\b(upgrade|licencias?|licenciamiento|seats?|asientos|hubs nuevos|nuevos hubs)\b/;
const PRODUCTO = String.raw`(sales|service|marketing|content|cms|operations|ops|commerce|data|mkt)`;
/**
 * Un hub con su nivel: «Sales Hub Pro», «Service Professional», «Marketing Hub Profesional», «Sales Ent», «MHP». Es la
 * licencia. El nivel en español solo con «Hub»: «Plan de Marketing Profesional» es un servicio (revisión del 15 dic).
 */
const HUB_CON_NIVEL = new RegExp(
  String.raw`\b${PRODUCTO}\s*(hub\s*)?(pro|professional|enterprise|ent|starter)\b|\b${PRODUCTO}\s*hub\s*(profesional|empresarial)\b|\bm[hs]p\b|\bshp\b|\bmhe\b`,
);
/** Un hub sin nivel: «Service Hub», «Hubs», «MKT+Sales+Service». Puede ser la licencia o el trabajo sobre ese hub. */
const HUB_SOLO = new RegExp(String.raw`\b${PRODUCTO}\s*hub\b|\bhubs?\b|\b(mkt|sales|service|marketing)\s*\+\s*(sales|service|marketing)\b`);
/**
 * Trabajo de Smarteam: un hub que se implementa es servicio (también en inglés: «MARKETING HUB | IMPLEMENTATION»), y lo que
 * se cobra por horas, mantenimiento, auditoría o acompañamiento (revisión del 15 dic).
 */
const SERVICIO =
  /implementaci|implementation|setup|training|\bsupport\b|integration|capacitaci|refresh|conexion|connect|integraci|soporte|desarrollo|\bweb\b|migraci|dashboards?|limpieza|sesion|add-?on|continuidad|potenciando|consultor|onboarding|configuraci|casos de uso|\bapi\b|docusign|\bsap\b|automatizaci|whatsapp|\bagents?\b|revops|reportes?\b|webmaster|mantenimiento|\bhoras?\b|retainer|auditori|acompanamiento|optimizaci|diagnostic|chatbot|\bbolsa\b/;
const RENOVACION = /\brenovaci/;

/** ¿Esta línea de HubSpot es una licencia? (un producto de HubSpot, y no el trabajo de implementarlo). */
export function esLineaDeLicencia(l: Pick<LineaParaLicencia, "nombre" | "descripcion">): boolean {
  // Una línea es un producto del catálogo: ahí un hub sin nivel también es la licencia.
  const t = normal(`${l.nombre} ${l.descripcion ?? ""}`);
  return (LICENCIA_FUERTE.test(t) || HUB_CON_NIVEL.test(t) || HUB_SOLO.test(t)) && !SERVICIO.test(t);
}

const round4 = (n: number) => Math.round(n * 10000) / 10000;
const montoDe = (l: LineaParaLicencia) => l.monto ?? (l.precio !== null && l.cantidad !== null ? l.precio * l.cantidad : null);
const monto = (n: number, moneda: string | null) =>
  `${moneda && moneda !== "USD" ? `${moneda} ` : "US$"}${Math.round(n).toLocaleString("es-CR")}`;

/** La parte de licencia según las líneas, o null si las líneas no traen montos. */
function segunLasLineas(lineas: readonly LineaParaLicencia[]): { parte: number; licencias: LineaParaLicencia[]; cuantas: number } | null {
  const conMonto = lineas.filter((l) => (montoDe(l) ?? 0) > 0);
  const total = conMonto.reduce((t, l) => t + montoDe(l)!, 0);
  if (!conMonto.length || total <= 0) return null;
  const licencias = conMonto.filter(esLineaDeLicencia);
  const deLicencia = licencias.reduce((t, l) => t + montoDe(l)!, 0);
  return { parte: round4(deLicencia / total), licencias, cuantas: conMonto.length };
}

const lineasEnPalabras = (ls: readonly LineaParaLicencia[]) =>
  ls
    .slice(0, 3)
    .map((l) => `«${l.nombre}» (${monto(montoDe(l)!, l.moneda)})`)
    .join(", ") + (ls.length > 3 ? ` y ${ls.length - 3} más` : "");

const grupoDe = (directa: number, reventa: number): GrupoDeLaVenta => (directa >= 1 ? "DIRECTA" : reventa > 0 ? "REVENTA" : "SERVICIO");

/** Qué parte de la venta es licencia, y de quién. `decisiones`: las de ESTA venta (vale la más nueva). */
export function licenciaDeLaVenta(v: VentaParaLicencia, decisiones: readonly DecisionSobreLaLicencia[] = []): LicenciaDeLaVenta {
  const lineas = segunLasLineas(v.lineas);
  const ultima = [...decisiones].sort((a, b) => a.en.localeCompare(b.en)).pop() ?? null;

  const laDecideDireccion = v.revende || !!v.sinCliente;
  if (ultima) {
    const d = { decision: ultima.decision, por: ultima.por, en: ultima.en, nota: ultima.nota };
    const quien = `Lo decidió ${ultima.por.split("@")[0]}${ultima.nota ? ` («${ultima.nota}»)` : ""}.`;
    // Vale para la venta entera, con líneas o sin ellas.
    const directa = ultima.decision === "LICENCIA_DIRECTA" ? 1 : 0;
    const reventa = ultima.decision === "LICENCIA_REVENTA" ? 1 : 0;
    return { grupo: grupoDe(directa, reventa), directa, reventa, fuente: "PERSONA", porque: quien, propuesta: null, decision: d, laDecideDireccion };
  }

  // Quién se queda con la licencia: el cliente que revende, o el servicio de Cobranza que ya cobra la venta.
  const laFactura = v.revende || !!v.cobradaPor;
  const deQuien = v.revende
    ? "el cliente le compra las licencias a Smarteam: las revendemos"
    : v.cobradaPor
      ? `la cobra «${v.cobradaPor}» en Cobranza: Smarteam la factura, la revendemos`
      : "el cliente no le compra licencias a Smarteam: la paga a HubSpot y Smarteam cobra la comisión";
  const sinCliente = !laFactura && !!v.sinCliente;
  const SIN_CLIENTE = "La venta todavía no tiene su cliente en Nexus: no se sabe si le compra las licencias a Smarteam o se las paga a HubSpot.";
  const porDecidir = (porque: string, propuesta: DecisionDeLicencia | null, fuente: LicenciaDeLaVenta["fuente"] = "NOMBRE"): LicenciaDeLaVenta => ({
    grupo: "POR_DECIDIR", directa: 0, reventa: 0, fuente, porque, propuesta, decision: null, laDecideDireccion,
  });

  if (lineas) {
    if (lineas.parte <= 0) {
      return {
        grupo: "SERVICIO", directa: 0, reventa: 0, fuente: "LINEAS",
        porque: lineas.cuantas === 1 ? "Su línea en HubSpot no es una licencia." : `Ninguna de sus ${lineas.cuantas} líneas en HubSpot es una licencia.`,
        propuesta: null, decision: null, laDecideDireccion,
      };
    }
    if (sinCliente) return porDecidir(`Según sus líneas en HubSpot, es licencia ${lineasEnPalabras(lineas.licencias)}. ${SIN_CLIENTE}`, null, "LINEAS");
    const directa = laFactura ? 0 : lineas.parte;
    const reventa = laFactura ? lineas.parte : 0;
    const resto = lineas.parte < 1 ? "; lo demás es servicio" : "";
    return {
      grupo: grupoDe(directa, reventa), directa, reventa, fuente: "LINEAS",
      porque: `Según sus líneas en HubSpot, es licencia ${lineasEnPalabras(lineas.licencias)}${resto}, y ${deQuien}.`,
      propuesta: null, decision: null, laDecideDireccion,
    };
  }

  const n = normal(v.nombre);
  const fuerte = LICENCIA_FUERTE.test(n);
  const conNivel = HUB_CON_NIVEL.test(n);
  const soloHub = HUB_SOLO.test(n);
  const servicio = SERVICIO.test(n);
  const compartida = v.pipelineId === PIPELINE_SHARED_SELLING;

  if (RENOVACION.test(n)) {
    return porDecidir("«Renovación» no dice si se renueva la licencia o el servicio, y la venta todavía no tiene sus líneas de HubSpot.", laFactura ? "LICENCIA_REVENTA" : null);
  }
  if (fuerte && servicio) {
    return porDecidir("El nombre habla de licencia y de servicio; sus líneas de HubSpot dirán cuánto es cada cosa, y todavía no llegan.", null);
  }
  if ((fuerte || conNivel || soloHub) && !servicio) {
    // Revendida o amarrada: se cobra igual que el servicio, así que cuenta entera (Spectrum «MKT + SALES», 14 dic).
    if (laFactura) {
      return {
        grupo: "REVENTA", directa: 0, reventa: 1, fuente: "NOMBRE",
        porque: `El nombre es el de una licencia de HubSpot y ${deQuien}. Sin sus líneas de HubSpot todavía: lo dice el nombre.`,
        propuesta: null, decision: null, laDecideDireccion,
      };
    }
    if (sinCliente) return porDecidir(SIN_CLIENTE, null);
    if (fuerte || conNivel) {
      return {
        grupo: "DIRECTA", directa: 1, reventa: 0, fuente: "NOMBRE",
        porque: `El nombre es el de una licencia de HubSpot y ${deQuien}. Sin sus líneas de HubSpot todavía: lo dice el nombre.`,
        propuesta: null, decision: null, laDecideDireccion,
      };
    }
    return porDecidir(
      "El nombre solo nombra un hub: puede ser la licencia o el trabajo sobre ese hub, y sus líneas de HubSpot todavía no llegan.",
      "LICENCIA_DIRECTA",
    );
  }
  if (compartida) {
    return porDecidir(
      "Llegó por «HubSpot Shared Selling» y el nombre no dice si se vendió la licencia o el servicio; sus líneas de HubSpot todavía no llegan.",
      servicio ? "SERVICIO" : null,
    );
  }
  return {
    grupo: "SERVICIO", directa: 0, reventa: 0, fuente: "NOMBRE",
    porque: conNivel || soloHub ? "Se implementa o se trabaja un producto de HubSpot: es servicio." : "El nombre no habla de licencias.",
    propuesta: null, decision: null, laDecideDireccion,
  };
}

/** Todas las ventas, con las decisiones de cada una. */
export function clasificarLicencias(ventas: readonly VentaParaLicencia[], decisiones: readonly DecisionSobreLaLicencia[]): Map<string, LicenciaDeLaVenta> {
  const porVenta = new Map<string, DecisionSobreLaLicencia[]>();
  for (const d of decisiones) porVenta.set(d.ventaId, [...(porVenta.get(d.ventaId) ?? []), d]);
  return new Map(ventas.map((v) => [v.id, licenciaDeLaVenta(v, porVenta.get(v.id) ?? [])]));
}

/** La venta repartida en dólares (o en la moneda de presentación): lo que es servicio, lo que revendemos y lo que paga el cliente. */
export function partesDeLaVenta(montoTotal: number, l: Pick<LicenciaDeLaVenta, "directa" | "reventa">): { servicio: number; reventa: number; directa: number } {
  const r2 = (x: number) => Math.round(x * 100) / 100;
  const directa = r2(montoTotal * l.directa);
  const reventa = r2(montoTotal * l.reventa);
  return { servicio: r2(montoTotal - directa - reventa), reventa, directa };
}
