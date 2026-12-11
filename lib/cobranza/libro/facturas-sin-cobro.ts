/**
 * lib/cobranza/libro/facturas-sin-cobro.ts — la conciliación de las facturas que no tienen su cobro en Nexus
 * (2026-12-11, pedido de Elías para revisar con Alex Arrieta). PURO: sin Prisma, sin red y sin reloj.
 *
 * Una factura de Odoo o de Mercury «tiene su cobro» cuando alguna cuota de Nexus anota su número. Las que no, se
 * clasifican en cuatro grupos, cada una con su porqué en palabras:
 *
 *  · A    — una cuota de Nexus es la suya y solo le falta el número: misma cuenta, moneda y monto (o la suma exacta de
 *           2 a 5 cuotas), a 62 días o menos. Es la única que calza y no calza con otra factura.
 *  · A_DUDA — hay una cuota que podría ser la suya, pero algo pide a una persona: dos o más que calzan, un choque (cobrada
 *           acá e impaga allá), la cuota cargada con el IVA, un número anotado que no existe, o la factura sin emparejar
 *           con la cuenta.
 *  · B    — el cliente tiene servicio en Nexus, pero ninguna cuota calza: falta crear el cobro (o la factura sobra, si la
 *           cuota de ese mes ya tiene otra factura).
 *  · C    — no hay servicio en Nexus: la empresa no tiene cuenta de cobro, o la tiene sin ningún servicio.
 *  · D    — no es venta: una factura en cero, a una sociedad de Smarteam (entre empresas) o a un aliado (HubSpot).
 *
 * ⛔ Esto solo DICE. Lo que se escribe (el número de las de A) lo hace scripts/conciliacion-facturas-2026.ts con
 * `--apply`, el guard y la firma de una persona. Nunca cambia un estado ni un monto.
 * ⚠ La regla es más ancha que la de «Lo pagado» (hechos.ts: monto exacto y 45 días) a propósito: acá una persona mira
 * cada fila antes de escribir, y lo que se escribe es solo el número.
 */
import { claveSuelta } from "@/lib/cobranza/empresas-parecidas";
import { centavos } from "@/lib/cobranza/montos";

/** Días entre la factura y la cuota (su fecha de emisión o, sin ella, la programada) para que calcen. */
export const DIAS_DE_CERCANIA = 62;
/** Diferencia que se acepta entre la cuota y la factura, en centavos: una unidad de la moneda (redondeos de Odoo). */
export const CENTAVOS_DE_TOLERANCIA = 100;
/** Una factura que cubre varias cuotas: cuántas como mucho, y cuántas de las más cercanas se miran. */
export const VARIAS_CUOTAS = { min: 2, max: 5, candidatas: 12 } as const;
/**
 * Días entre esta factura y la cuota que ya anota OTRA factura por el mismo monto para sospechar que sobra (además de
 * la cuota del mismo mes). Las facturas mensuales están a unos 30 días entre sí; una duplicada o reemplazada, a días.
 */
export const DIAS_DE_UNA_DUPLICADA = 10;

export type Grupo = "A" | "A_DUDA" | "B" | "C" | "D";

export interface FacturaParaConciliar {
  fuente: "ODOO" | "MERCURY";
  id: string;
  numero: string;
  /** `YYYY-MM-DD`. */
  fecha: string;
  moneda: string;
  /** Sin IVA, como todo Nexus (en Mercury, el monto de la factura: lo internacional va sin IVA). */
  neto: number;
  /** Con IVA. En Mercury, igual al neto. */
  total: number;
  pagada: boolean;
  impaga: boolean;
  /** El estado como lo dice la plataforma, en palabras. */
  estado: string;
  cliente: string;
  /** La cuenta con que la copia la emparejó. null = la factura no es de ninguna cuenta. */
  cuentaId: string | null;
  /** Sin `cuentaId`: la cuenta de Nexus de una empresa con el mismo nombre (para preguntar, nunca para unir solo). */
  cuentaPorNombre: string | null;
  /** Sin cuenta: una empresa de Nexus con ese nombre que no tiene cuenta de cobro. */
  empresaSinCuenta: string | null;
}

export interface CuotaParaConciliar {
  id: string;
  cuentaId: string;
  servicio: string;
  periodo: string;
  /** `YYYY-MM-DD`. */
  fechaProgramada: string;
  fechaEmision: string | null;
  monto: number;
  moneda: string;
  estado: string;
  numeroFactura: string | null;
}

export interface CuentaParaConciliar {
  nombre: string;
  /** Las descripciones de sus servicios (sin los de la papelera). */
  servicios: readonly string[];
}

export interface NoVenta {
  /** Las sociedades de Smarteam: su nombre y las claves con que aparecen en una factura. */
  sociedades: ReadonlyArray<{ nombre: string; claves: readonly string[]; cedula: string | null }>;
  /** Aliados que facturamos como comisión (va a «Aliados», no a lo facturado). En minúscula. */
  aliados: readonly string[];
}

export interface EntradaDeConciliacion {
  facturas: readonly FacturaParaConciliar[];
  cuotas: readonly CuotaParaConciliar[];
  cuentas: ReadonlyMap<string, CuentaParaConciliar>;
  /** ¿Existe este número en Odoo o en Mercury (vivo)? Para saber si el que anota una cuota es de verdad. */
  existeElNumero: (numero: string) => boolean;
  noVenta: NoVenta;
}

export interface Clasificada {
  factura: FacturaParaConciliar;
  grupo: Grupo;
  porque: string;
  /** La cuenta con que se clasificó (la de la factura o, sin ella, la del nombre). */
  cuentaId: string | null;
  cuentaNombre: string | null;
  /** A: las cuotas que son suyas. A_DUDA: las de la primera opción. */
  cuotas: CuotaParaConciliar[];
  /** Cuántas combinaciones distintas calzan (A = 1). */
  opciones: number;
  /**
   * B: la cuota de ese mes ya anota otra factura por el mismo monto, a días de esta. Puede que esta factura sobre
   * (duplicada, reemplazada o emitida dos veces): no se cuenta como cobro que falta.
   */
  deMas?: true;
}

const dias = (a: string, b: string) => Math.round((Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / 86_400_000);
const calza = (a: number, b: number) => Math.abs(centavos(a) - centavos(b)) <= CENTAVOS_DE_TOLERANCIA;
/** Qué tan lejos está una cuota de una factura: la menor distancia entre la factura y la emisión o la programada. */
const distancia = (c: CuotaParaConciliar, fecha: string) =>
  Math.min(Math.abs(dias(c.fechaProgramada, fecha)), c.fechaEmision ? Math.abs(dias(c.fechaEmision, fecha)) : Infinity);
const soloDigitos = (s: string) => s.replace(/\D/g, "");
const plata = (n: number, moneda: string) => `${moneda} ${n.toLocaleString("es-CR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
/** Dos combinaciones de cuotas son la misma si sus cuotas son gemelas: mismo monto, mes y estado. */
const firma = (cs: readonly CuotaParaConciliar[]) =>
  cs
    .map((c) => `${centavos(c.monto)}|${c.periodo}|${c.estado}`)
    .sort()
    .join(",");

/** ¿No es venta? El porqué, o null si es de un cliente. */
export function porQueNoEsVenta(f: Pick<FacturaParaConciliar, "neto" | "cliente">, nv: NoVenta): string | null {
  if (centavos(f.neto) <= 0) return "Factura en cero: no mueve plata.";
  const nombre = f.cliente.toLowerCase();
  const aliado = nv.aliados.find((a) => nombre.includes(a));
  if (aliado) return `Es a un aliado (${f.cliente}): la comisión va a «Aliados», no a lo facturado a clientes.`;
  const clave = claveSuelta(f.cliente);
  const digitos = soloDigitos(f.cliente);
  /* La que mejor calza: «Smarteam Consultora LLC» empieza también con la clave corta de CR Smarteam («smarteam»). */
  let mejor: { nombre: string; largo: number } | null = null;
  for (const s of nv.sociedades) {
    const porCedula = !!s.cedula && soloDigitos(s.cedula).length >= 9 && digitos.includes(soloDigitos(s.cedula));
    const largo = Math.max(porCedula ? 1000 : 0, ...s.claves.filter((k) => k.length >= 6 && !!clave && clave.startsWith(k)).map((k) => k.length));
    if (largo > 0 && (!mejor || largo > mejor.largo)) mejor = { nombre: s.nombre, largo };
  }
  return mejor ? `Es entre empresas: la factura es a ${mejor.nombre}, una sociedad de Smarteam.` : null;
}

/** Las combinaciones de 2 a 5 cuotas cuya suma calza con la factura. */
function combinaciones(cands: readonly CuotaParaConciliar[], neto: number): CuotaParaConciliar[][] {
  const out: CuotaParaConciliar[][] = [];
  const meta = centavos(neto);
  const recorrer = (desde: number, elegidas: CuotaParaConciliar[], suma: number) => {
    if (elegidas.length >= VARIAS_CUOTAS.min && Math.abs(suma - meta) <= CENTAVOS_DE_TOLERANCIA) out.push([...elegidas]);
    if (elegidas.length === VARIAS_CUOTAS.max) return;
    for (let i = desde; i < cands.length; i++) {
      const s = suma + centavos(cands[i].monto);
      if (s - meta > CENTAVOS_DE_TOLERANCIA) continue;
      elegidas.push(cands[i]);
      recorrer(i + 1, elegidas, s);
      elegidas.pop();
    }
  };
  recorrer(0, [], 0);
  return out;
}

interface Opciones {
  /** Las combinaciones distintas (sin contar las gemelas), la más cercana primero. */
  combos: CuotaParaConciliar[][];
  conIva: boolean;
}

/** Las cuotas de la cuenta que podrían ser de esta factura: libres (sin número, o con uno que no existe) y cerca. */
function opcionesDe(f: FacturaParaConciliar, cuentaId: string, e: EntradaDeConciliacion): Opciones {
  const libres = e.cuotas
    .filter((c) => c.cuentaId === cuentaId && c.moneda === f.moneda && (!c.numeroFactura || !e.existeElNumero(c.numeroFactura)))
    .filter((c) => distancia(c, f.fecha) <= DIAS_DE_CERCANIA)
    .sort((a, b) => distancia(a, f.fecha) - distancia(b, f.fecha) || a.id.localeCompare(b.id));
  const unicas = (combos: CuotaParaConciliar[][]) => {
    const vistas = new Set<string>();
    return combos.filter((cs) => {
      const k = firma(cs);
      if (vistas.has(k)) return false;
      vistas.add(k);
      return true;
    });
  };
  const solas = libres.filter((c) => calza(c.monto, f.neto)).map((c) => [c]);
  if (solas.length) return { combos: unicas(solas), conIva: false };
  const varias = combinaciones(libres.slice(0, VARIAS_CUOTAS.candidatas), f.neto);
  if (varias.length) return { combos: unicas(varias), conIva: false };
  const conIva = f.total > f.neto ? libres.filter((c) => calza(c.monto, f.total)).map((c) => [c]) : [];
  return { combos: unicas(conIva), conIva: conIva.length > 0 };
}

/** Por qué una factura que tiene cuenta no tiene cuota: B (falta el cobro, o la factura sobra) o C (sin servicio). */
function sinCuota(f: FacturaParaConciliar, cuentaId: string, e: EntradaDeConciliacion): { grupo: "B" | "C"; porque: string; deMas?: true } {
  const cuenta = e.cuentas.get(cuentaId);
  if (!cuenta || cuenta.servicios.length === 0) {
    return { grupo: "C", porque: `${cuenta?.nombre ?? "La cuenta"} tiene cuenta de cobro, pero ningún servicio: falta el servicio.` };
  }
  /* Las cuotas de la cuenta por el mismo monto que ya anotan otra factura que existe. */
  const conOtra = e.cuotas
    .filter((c) => c.cuentaId === cuentaId && c.moneda === f.moneda && !!c.numeroFactura && e.existeElNumero(c.numeroFactura) && calza(c.monto, f.neto))
    .sort((a, b) => distancia(a, f.fecha) - distancia(b, f.fecha) || a.id.localeCompare(b.id));
  /* La del mismo mes de la factura primero (una cuota mensual con su factura), si no, la que está a días. */
  const cercana = conOtra.find((c) => c.periodo === f.fecha.slice(0, 7)) ?? conOtra.find((c) => distancia(c, f.fecha) <= DIAS_DE_UNA_DUPLICADA);
  if (cercana) {
    return {
      grupo: "B",
      deMas: true,
      porque: `¿De más? La cuota de ${cercana.periodo} por el mismo monto ya anota ${cercana.numeroFactura}: o esta factura sobra (duplicada o reemplazada), o la cuota anota la equivocada.`,
    };
  }
  const reales = cuenta.servicios.filter((s) => !/facturaci[oó]n importada/i.test(s));
  if (reales.length === 0) {
    return { grupo: "B", porque: "La cuenta solo tiene la «Facturación importada», que no genera cuotas nuevas: falta el servicio real o el cobro a mano." };
  }
  const ultima = [...conOtra].sort((a, b) => b.periodo.localeCompare(a.periodo))[0];
  if (ultima && ultima.periodo < f.fecha.slice(0, 7)) {
    return {
      grupo: "B",
      porque: `Las cuotas por este monto llegan hasta ${ultima.periodo} (${ultima.numeroFactura}) y para ${f.fecha.slice(0, 7)} no hay: falta la cuota (o alargar el servicio).`,
    };
  }
  const otraMoneda = e.cuotas.some((c) => c.cuentaId === cuentaId && c.moneda !== f.moneda && distancia(c, f.fecha) <= DIAS_DE_CERCANIA);
  return {
    grupo: "B",
    porque: `Tiene servicio (${reales.slice(0, 2).join(" · ")}${reales.length > 2 ? "…" : ""}), pero ninguna cuota calza${otraMoneda ? " (las cercanas están en otra moneda)" : ""}: falta crear el cobro.`,
  };
}

/** Clasifica cada factura sin cobro. El orden de la salida es el de la entrada. */
export function clasificarFacturasSinCobro(e: EntradaDeConciliacion): Clasificada[] {
  const previas = e.facturas.map((f) => {
    const noVenta = porQueNoEsVenta(f, e.noVenta);
    const cuentaId = f.cuentaId ?? f.cuentaPorNombre;
    const opciones = !noVenta && cuentaId ? opcionesDe(f, cuentaId, e) : { combos: [], conIva: false };
    return { f, noVenta, cuentaId, opciones };
  });
  /* Una cuota que calza con dos facturas no es de ninguna sin que lo diga una persona. */
  const facturasDeLaCuota = new Map<string, Set<string>>();
  for (const p of previas) {
    for (const cs of p.opciones.combos) for (const c of cs) facturasDeLaCuota.set(c.id, (facturasDeLaCuota.get(c.id) ?? new Set()).add(p.f.id));
  }
  return previas.map(({ f, noVenta, cuentaId, opciones }) => {
    const cuentaNombre = cuentaId ? e.cuentas.get(cuentaId)?.nombre ?? null : null;
    const base = { factura: f, cuentaId, cuentaNombre, cuotas: [] as CuotaParaConciliar[], opciones: 0 };
    if (noVenta) return { ...base, grupo: "D" as const, porque: noVenta };
    if (!cuentaId) {
      const porque = f.empresaSinCuenta
        ? `${f.empresaSinCuenta} existe en Nexus, pero no tiene cuenta de cobro: falta la cuenta y el servicio.`
        : "El cliente no existe en Nexus: falta la empresa, su cuenta de cobro y el servicio.";
      return { ...base, grupo: "C" as const, porque };
    }
    if (opciones.combos.length === 0) return { ...base, ...sinCuota(f, cuentaId, e) };
    const cuotas = opciones.combos[0];
    const conOpciones = { ...base, cuotas, opciones: opciones.combos.length };
    const cuales = cuotas.length === 1 ? `la cuota de ${cuotas[0].periodo}` : `las ${cuotas.length} cuotas de ${[...new Set(cuotas.map((c) => c.periodo))].join(", ")}`;
    const dudas: string[] = [];
    if (opciones.combos.length > 1) dudas.push(`calzan ${opciones.combos.length} combinaciones de cuotas distintas: elegir cuál es adivinar`);
    const compartidas = cuotas.filter((c) => (facturasDeLaCuota.get(c.id)?.size ?? 0) > 1);
    if (compartidas.length) dudas.push(`${compartidas.length === 1 ? "esa cuota calza" : "esas cuotas calzan"} también con otra factura de esta lista`);
    if (opciones.conIva) dudas.push(`la cuota se cargó con el IVA (${plata(cuotas[0].monto, f.moneda)} contra ${plata(f.neto, f.moneda)} sin IVA): corregir el monto`);
    if (f.impaga && cuotas.some((c) => c.estado === "COBRADO")) dudas.push(`choque: en Nexus está cobrada y allá la factura está ${f.estado}`);
    const fantasmas = cuotas.filter((c) => c.numeroFactura);
    if (fantasmas.length) dudas.push(`la cuota anota un número que no es de ninguna factura viva de Odoo ni de Mercury (${fantasmas.map((c) => c.numeroFactura).join(", ")}): hay que cambiarlo`);
    if (!f.cuentaId) dudas.push(`la factura no está emparejada con la cuenta de ${cuentaNombre ?? "Nexus"}: primero emparejar al cliente`);
    if (dudas.length) return { ...conOpciones, grupo: "A_DUDA" as const, porque: `Podría ser ${cuales}, pero ${dudas.join("; ")}.` };
    return { ...conOpciones, grupo: "A" as const, porque: `Es ${cuales} (mismo monto y fecha cercana): solo le falta el número.` };
  });
}

/** Lo que se escribiría en una cuota de A: el número y, si no la tenía, la fecha de la factura. */
export interface NumeroParaAnotar {
  cobroId: string;
  numeroFactura: string;
  /** Solo si la cuota no estaba facturada. */
  fechaEmision?: string;
}

/** Lo seguro: solo el grupo A. Una cuota nunca recibe dos números. */
export function loSeguro(clasificadas: readonly Clasificada[]): NumeroParaAnotar[] {
  const vistas = new Set<string>();
  const out: NumeroParaAnotar[] = [];
  for (const k of clasificadas) {
    if (k.grupo !== "A") continue;
    for (const c of k.cuotas) {
      if (c.numeroFactura || vistas.has(c.id)) continue;
      vistas.add(c.id);
      out.push({ cobroId: c.id, numeroFactura: k.factura.numero, ...(c.fechaEmision ? {} : { fechaEmision: k.factura.fecha }) });
    }
  }
  return out;
}
