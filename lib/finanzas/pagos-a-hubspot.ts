/**
 * lib/finanzas/pagos-a-hubspot.ts — los pagos a HubSpot que Nexus ve, cada uno con su cliente (plan «Finanzas para
 * 2027», tanda 1.4, 2026-12-14). PURO: sin Prisma, sin red, sin reloj.
 *
 * Antes la tarjeta de licencias del Punto de equilibrio decía un total de Mercury («US$38.439 en 3 pagos») y no veía el
 * de kölbi: el pago de US$70.524 del 28 de octubre salió del BAC (en Mercury ese día falló). Ahora lista cada pago, de
 * Mercury y de la copia del banco de Odoo, con la cuenta de donde salió, la fecha y el cliente al que corresponde.
 *
 * Nexus propone el cliente solo con evidencia, en este orden:
 *  1. El nombre de la cuenta que pagó nombra a un cliente.
 *  2. Ese mismo día, o hasta 3 días antes, salió el mismo monto de otra cuenta cuyo nombre nombra a un cliente: la plata
 *     se juntó ahí para pagar (el 9 de marzo salieron US$16.920 de «Mercury Checking ••0982 (Licenciamiento de Ministerio
 *     de Economia SV Anual)» y ese día se pagaron US$16.920 a HubSpot desde ••6736).
 *  3. El monto es el costo cargado en un contrato de licencias (±2 %).
 * Sin evidencia, el pago queda «Sin asignar» y una persona elige el cliente o lo deja así. Un pago sin asignar no se le
 * suma a ningún cliente. Lo que decide una persona gana sobre la propuesta (PagoAHubspotAsignado, vale la más nueva).
 */
import { normalizarTexto } from "@/lib/sociedades/sociedades";
import { fmtMontoLibro } from "@/lib/cobranza/montos";

export type FuenteDelPago = "MERCURY" | "BANCO_ODOO";

export interface PagoVisto {
  fuente: FuenteDelPago;
  id: string;
  /** `YYYY-MM-DD`. */
  fechaISO: string;
  /** Lo que salió, en positivo. */
  monto: number;
  moneda: string;
  /** El nombre de la cuenta de banco (Mercury) o del diario (Odoo). */
  cuenta: string;
  /** La cuenta de Mercury, para no tomar el pago mismo como evidencia de la regla 2. null en Odoo. */
  cuentaMercuryId: string | null;
  /** Lo que dice el banco: contraparte o referencia. */
  detalle: string;
}

/** Una salida de otra cuenta, para la regla 2. */
export interface SalidaDeOtraCuenta {
  id: string;
  fechaISO: string;
  monto: number;
  cuenta: string;
  cuentaMercuryId: string | null;
}

export interface ClienteParaPagos {
  cuentaId: string;
  nombre: string;
}

export interface ContratoConCosto {
  cuentaId: string;
  costoMonto: number | null;
  costoMoneda: string | null;
}

/**
 * Los costos de un contrato que sirven para proponer de quién es un pago a HubSpot: solo los de HubSpot (tanda 2.1). Un
 * costo de WhatsApp u otro proveedor que vale lo mismo no dice nada de un pago a HubSpot.
 */
export function costosDeHubspot(
  contratos: ReadonlyArray<{ cuentaId: string; costos: ReadonlyArray<{ proveedor: string; monto: number; moneda: string }> }>,
): ContratoConCosto[] {
  return contratos.flatMap((k) =>
    k.costos.filter((c) => c.proveedor.trim().toLowerCase() === "hubspot").map((c) => ({ cuentaId: k.cuentaId, costoMonto: c.monto, costoMoneda: c.moneda })),
  );
}

export interface AsignacionDelPago {
  cuentaId: string | null;
  por: string;
  /** ISO. */
  en: string;
}

export interface PagoAHubspot extends PagoVisto {
  propuesta: { cuentaId: string; cliente: string; porque: string } | null;
  /** Lo que decidió una persona: con `cuentaId` null, «Sin asignar». */
  asignado: (AsignacionDelPago & { cliente: string | null }) | null;
  /** El cliente que vale hoy: el que eligió una persona; si nadie eligió, ninguno (la propuesta no suma). */
  cuentaId: string | null;
}

/**
 * Lo que ve quien no decide (no es dirección): cada pago y el total, como antes veía el total de Mercury; sin a qué
 * cliente es, sin quién lo eligió y sin la lista de clientes. Lo recorta el servidor, antes de llegar a la pantalla.
 */
export function soloLosPagos(d: PagosAHubspotDelAnio): PagosAHubspotDelAnio {
  return {
    ...d,
    pagos: d.pagos.map((p) => ({ ...p, propuesta: null, asignado: null, cuentaId: null })),
    porCliente: [],
    sinAsignar: 0,
    clientes: [],
  };
}

export interface PagosAHubspotDelAnio {
  pagos: PagoAHubspot[];
  total: number;
  /** Por cliente, con lo asignado por una persona; lo demás va en `sinAsignar`. */
  porCliente: Array<{ cuentaId: string; cliente: string; monto: number }>;
  sinAsignar: number;
  /** Los clientes que se pueden elegir para un pago. */
  clientes: ClienteParaPagos[];
}

/** Palabras que están en los nombres de las cuentas de banco y no dicen nada de un cliente. */
const GENERICAS = new Set([
  "mercury", "checking", "savings", "cuenta", "banco", "colones", "dolares", "anual", "mensual", "licenciamiento",
  "licencia", "licencias", "pago", "pagos", "costa", "rica", "jose", "san", "grupo", "sociedad", "anonima", "limitada",
]);
const palabras = (s: string) => normalizarTexto(s).split(" ").filter((p) => p.length >= 4 && !/^\d+$/.test(p) && !GENERICAS.has(p));

/**
 * El cliente que nombra un texto (el nombre de una cuenta de banco): el que tiene más palabras suyas en el texto, con al
 * menos dos (o la única que tenga, si es de 6 letras o más). Si dos empatan, ninguno.
 */
export function clienteQueNombra(texto: string, clientes: readonly ClienteParaPagos[]): ClienteParaPagos | null {
  const enElTexto = new Set(palabras(texto));
  if (!enElTexto.size) return null;
  let mejor: { c: ClienteParaPagos; n: number } | null = null;
  let empate = false;
  for (const c of clientes) {
    const suyas = [...new Set(palabras(c.nombre))];
    if (!suyas.length) continue;
    const n = suyas.filter((p) => enElTexto.has(p)).length;
    const alcanza = n >= 2 || (suyas.length === 1 && n === 1 && suyas[0]!.length >= 6);
    if (!alcanza) continue;
    if (!mejor || n > mejor.n) {
      mejor = { c, n };
      empate = false;
    } else if (n === mejor.n && c.cuentaId !== mejor.c.cuentaId) empate = true;
  }
  return mejor && !empate ? mejor.c : null;
}

const DIA = 86_400_000;
const diasAntes = (pago: string, otra: string) => (Date.parse(`${pago}T00:00:00Z`) - Date.parse(`${otra}T00:00:00Z`)) / DIA;
const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const fecha = (iso: string) => `${Number(iso.slice(8, 10))} ${MESES[Number(iso.slice(5, 7)) - 1]}`;
const usd = (n: number) => fmtMontoLibro(n, "USD");
/** Hasta cuántos días antes del pago se mira la salida de la otra cuenta (regla 2). */
export const DIAS_DE_LA_SALIDA = 3;

/** La propuesta de Nexus para un pago, o null sin evidencia. */
export function proponerCliente(
  p: PagoVisto,
  e: { salidas: readonly SalidaDeOtraCuenta[]; clientes: readonly ClienteParaPagos[]; contratos: readonly ContratoConCosto[] },
): PagoAHubspot["propuesta"] {
  const deLaCuenta = clienteQueNombra(p.cuenta, e.clientes);
  if (deLaCuenta) return { cuentaId: deLaCuenta.cuentaId, cliente: deLaCuenta.nombre, porque: `La cuenta que pagó («${p.cuenta}») es de ${deLaCuenta.nombre}.` };
  const salidas = e.salidas.filter((s) => {
    const d = diasAntes(p.fechaISO, s.fechaISO);
    const otraCuenta = p.cuentaMercuryId ? s.cuentaMercuryId !== p.cuentaMercuryId : s.cuenta !== p.cuenta;
    return otraCuenta && s.id !== p.id && Math.abs(s.monto - p.monto) <= 1 && d >= 0 && d <= DIAS_DE_LA_SALIDA;
  });
  const conCliente = salidas.map((s) => ({ s, c: clienteQueNombra(s.cuenta, e.clientes) })).filter((x) => x.c);
  const distintos = new Set(conCliente.map((x) => x.c!.cuentaId));
  if (distintos.size === 1) {
    const { s, c } = conCliente[0]!;
    return {
      cuentaId: c!.cuentaId,
      cliente: c!.nombre,
      porque: `El ${fecha(s.fechaISO)} salieron ${usd(s.monto)} de «${s.cuenta}», que es de ${c!.nombre}: la plata se juntó ahí para pagar.`,
    };
  }
  if (p.moneda === "USD") {
    const calzan = e.contratos.filter((k) => k.costoMonto && k.costoMoneda === "USD" && Math.abs(p.monto - k.costoMonto) <= k.costoMonto * 0.02);
    const cuentas = new Set(calzan.map((k) => k.cuentaId));
    if (cuentas.size === 1) {
      const c = e.clientes.find((x) => x.cuentaId === calzan[0]!.cuentaId);
      if (c) return { cuentaId: c.cuentaId, cliente: c.nombre, porque: `Es el costo cargado en el contrato de licencias de ${c.nombre} (${usd(calzan[0]!.costoMonto!)}).` };
    }
  }
  return null;
}

/**
 * Un movimiento del banco de Odoo que es el mismo pago que uno de Mercury (el mismo monto, hasta 2 días de diferencia):
 * no se cuenta dos veces.
 */
export function esElMismoPago(odoo: Pick<PagoVisto, "fechaISO" | "monto">, mercury: Pick<PagoVisto, "fechaISO" | "monto">): boolean {
  return Math.abs(odoo.monto - mercury.monto) <= 1 && Math.abs(diasAntes(odoo.fechaISO, mercury.fechaISO)) <= 2;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

export function armarPagosAHubspot(e: {
  mercury: readonly PagoVisto[];
  odoo: readonly PagoVisto[];
  salidas: readonly SalidaDeOtraCuenta[];
  clientes: readonly ClienteParaPagos[];
  contratos: readonly ContratoConCosto[];
  /** La asignación más nueva de cada pago (por id del movimiento). */
  asignaciones: ReadonlyMap<string, AsignacionDelPago>;
}): PagosAHubspotDelAnio {
  const odoo = e.odoo.filter((o) => !e.mercury.some((m) => esElMismoPago(o, m)));
  const nombre = new Map(e.clientes.map((c) => [c.cuentaId, c.nombre]));
  const pagos: PagoAHubspot[] = [...e.mercury, ...odoo]
    .map((p) => {
      const a = e.asignaciones.get(p.id) ?? null;
      return {
        ...p,
        propuesta: proponerCliente(p, e),
        asignado: a ? { ...a, cliente: a.cuentaId ? (nombre.get(a.cuentaId) ?? null) : null } : null,
        cuentaId: a?.cuentaId ?? null,
      };
    })
    .sort((a, b) => a.fechaISO.localeCompare(b.fechaISO) || a.id.localeCompare(b.id));
  const porCliente = new Map<string, number>();
  let sinAsignar = 0;
  for (const p of pagos) {
    if (p.moneda !== "USD") continue;
    if (p.cuentaId) porCliente.set(p.cuentaId, round2((porCliente.get(p.cuentaId) ?? 0) + p.monto));
    else sinAsignar = round2(sinAsignar + p.monto);
  }
  return {
    pagos,
    total: round2(pagos.filter((p) => p.moneda === "USD").reduce((t, p) => t + p.monto, 0)),
    porCliente: [...porCliente].map(([cuentaId, monto]) => ({ cuentaId, cliente: nombre.get(cuentaId) ?? "Cliente borrado", monto })).sort((a, b) => b.monto - a.monto),
    sinAsignar,
    clientes: [...e.clientes].sort((a, b) => a.nombre.localeCompare(b.nombre)),
  };
}
