/**
 * lib/finanzas/recurrente-vendido.ts — «Recurrente vendido sin facturar» de Finanzas › Pendientes (plan «Finanzas para
 * 2027», tanda 3.3, 2026-12-14). PURO: sin Prisma, sin red, sin reloj.
 *
 * Nexus copia las líneas de cada venta ganada de HubSpot (`LineaDeVenta`, lib/ventas/lineas-de-venta.ts) y muestra cada
 * smartflow o recurrente vendido que no se factura, con su monto y su venta. Una persona decide: «Facturar desde…» (crea
 * la suscripción, o el plan de los meses que se vendieron) o «No se factura», con la razón. Nexus no crea nada solo.
 *
 * ── QUÉ ES RECURRENTE ───────────────────────────────────────────────────────────
 * Una línea con frecuencia de cobro en HubSpot (`recurringbillingfrequency`), o una que por su nombre es un smartflow o
 * un hosting aunque se haya cargado de una sola vez (Spectrum: «SAAS - Conector…», 6 × US$100 = seis meses de US$100).
 * Las licencias no: las separa el contrato de licencias de la cuenta (tanda 2).
 *
 * ── CUÁNDO YA SE FACTURA ────────────────────────────────────────────────────────
 * Si la cuenta del cliente tiene un servicio no terminado que cobra lo mismo al mes (con 2 % de holgura y en la misma
 * moneda). El plazo de una línea que nunca se facturó no ha empezado a correr: por eso no se descarta por plazo, sino por
 * antigüedad (ventas de los últimos dos años).
 */
import { tipoPorTexto, type TipoFinanzas } from "./tipo-de-servicio";
import { sumarMeses } from "./suscripciones-propuestas";

/** Lo que ya dijo Alex el 14 dic, para mostrarlo en las filas del cliente. */
export const NOTAS_DE_LO_VENDIDO: ReadonlyArray<{ cliente: RegExp; nota: string }> = [
  { cliente: /grupo inve/i, nota: "Alex: «nunca vio que se le vendiera uno»." },
  { cliente: /construtecho/i, nota: "Alex: la línea es una capacitación chica, detenida por Customer Success hasta que pague; no es un smartflow." },
  { cliente: /distelsa/i, nota: "Pendiente de confirmar con Alejandro Salas." },
  { cliente: /grupo printer/i, nota: "Pendiente de confirmar con Alejandro Salas." },
  { cliente: /\brc inmobiliaria\b/i, nota: "Alex: no se factura porque el cliente sale (su contrato terminó el 31 dic)." },
  { cliente: /spectrum/i, nota: "Se vendió uno de US$100 por 6 meses." },
];

const MESES_POR_FRECUENCIA: Record<string, number> = {
  weekly: 0,
  biweekly: 0,
  monthly: 1,
  quarterly: 3,
  per_six_months: 6,
  annually: 12,
  per_two_years: 24,
  per_three_years: 36,
  per_four_years: 48,
  per_five_years: 60,
};

export interface LineaVendida {
  hubspotLineItemId: string;
  nombre: string;
  descripcion: string | null;
  cantidad: number | null;
  precio: number | null;
  monto: number | null;
  moneda: string | null;
  frecuencia: string | null;
  plazoMeses: number | null;
}

export interface LineaRecurrente {
  tipo: TipoFinanzas;
  montoMensual: number;
  /** Por cuántos meses se vendió. null = sin plazo (hasta que alguien lo termine). */
  plazoMeses: number | null;
}

const r2 = (n: number) => Math.round(n * 100) / 100;

/** Si la línea es un recurrente que debería facturarse, su tipo, su monto mensual y su plazo; si no, null. */
export function lineaRecurrente(l: LineaVendida): LineaRecurrente | null {
  const porTexto = tipoPorTexto(`${l.nombre} ${l.descripcion ?? ""}`);
  if (porTexto?.tipo === "LICENCIA" || porTexto?.tipo === "PROYECTO") return null;
  const frecuencia = (l.frecuencia ?? "").trim().toLowerCase();
  const cadaMeses = frecuencia ? MESES_POR_FRECUENCIA[frecuencia] : undefined;
  if (cadaMeses !== undefined && cadaMeses > 0) {
    // El monto de una línea recurrente es por período (precio × cantidad).
    const porPeriodo = l.monto ?? (l.precio !== null ? l.precio * (l.cantidad ?? 1) : null);
    if (porPeriodo === null || !(porPeriodo > 0)) return null;
    return { tipo: porTexto?.tipo ?? "IMPLEMENTACION_RECURRENTE", montoMensual: r2(porPeriodo / cadaMeses), plazoMeses: l.plazoMeses };
  }
  // Sin frecuencia: solo un smartflow o un hosting por el nombre, con la cantidad como meses (6 × US$100).
  if (porTexto?.tipo !== "SMARTFLOW" && porTexto?.tipo !== "HOSTING") return null;
  const precio = l.precio ?? (l.monto !== null && l.cantidad ? l.monto / l.cantidad : null);
  if (precio === null || !(precio > 0)) return null;
  const cantidad = l.cantidad && l.cantidad > 1 && Number.isInteger(l.cantidad) && l.cantidad <= 60 ? l.cantidad : null;
  return { tipo: porTexto.tipo, montoMensual: r2(precio), plazoMeses: l.plazoMeses ?? cantidad };
}

export interface VentaConLineas {
  id: string;
  nombre: string;
  /** AAAA-MM-DD. */
  fechaCierre: string;
  moneda: string;
  clientId: string | null;
  clienteNombre: string | null;
  /** La cuenta de cobro del cliente. null = no tiene (no se puede facturar desde Nexus). */
  cuentaId: string | null;
  lineas: readonly LineaVendida[];
}

export interface ServicioQueFactura {
  id: string;
  cuentaId: string;
  moneda: string;
  montoMensual: number;
  descripcion: string | null;
}

export interface DecisionSobreLaLinea {
  hubspotLineItemId: string;
  decision: "FACTURAR" | "NO_SE_FACTURA";
  desdePeriodo: string | null;
  /** El servicio que creó «Facturar desde…»: cubre su línea y ninguna otra. */
  servicioId?: string | null;
  razon: string | null;
  por: string;
  /** ISO. */
  en: string;
}

export interface RecurrenteVendido {
  hubspotLineItemId: string;
  ventaId: string;
  venta: string;
  fechaCierre: string;
  clienteNombre: string | null;
  linea: string;
  tipo: TipoFinanzas;
  montoMensual: number;
  moneda: string;
  plazoMeses: number | null;
  /** El primer mes que propone Nexus para «Facturar desde…»: el mes que sigue a la venta, nunca antes de este mes. */
  desdeSugerido: string;
  /** false = el cliente no tiene cuenta de cobro: hay que darla de alta en Cobranza antes de facturar. */
  conCuenta: boolean;
  notas: string[];
}

export interface RecurrenteDecidido {
  hubspotLineItemId: string;
  clienteNombre: string | null;
  linea: string;
  texto: string;
  por: string;
  en: string;
}

export interface ListaDeRecurrentesVendidos {
  pendientes: RecurrenteVendido[];
  decididos: RecurrenteDecidido[];
  /** Cuántas líneas recurrentes se encontraron que ya factura un servicio del cliente. */
  yaFacturadas: number;
  /** false = falta el SQL de la tanda 3 (o la sincronización no copió líneas todavía). */
  conSql: boolean;
  /** Cuántas líneas hay copiadas: 0 = la sincronización de ventas todavía no corrió con la tanda 3. */
  lineasCopiadas: number;
}

const mismo = (a: number, b: number) => Math.abs(a - b) <= Math.max(a, b) * 0.02;

export function armarRecurrentesVendidos(p: {
  ventas: readonly VentaConLineas[];
  servicios: readonly ServicioQueFactura[];
  decisiones: readonly DecisionSobreLaLinea[];
  hoyISO: string;
  conSql: boolean;
}): ListaDeRecurrentesVendidos {
  const mesHoy = p.hoyISO.slice(0, 7);
  const ultima = new Map<string, DecisionSobreLaLinea>();
  for (const d of [...p.decisiones].sort((a, b) => a.en.localeCompare(b.en))) ultima.set(d.hubspotLineItemId, d);
  /* Cada servicio cubre UNA línea: dos conectores de US$100 en la misma venta son dos servicios. El que creó «Facturar
     desde…» ya cubre la suya (decidida), así que no tapa otra. */
  const deUnaLinea = new Set(p.decisiones.map((d) => d.servicioId).filter((s): s is string => !!s));
  const porCuenta = new Map<string, ServicioQueFactura[]>();
  for (const s of p.servicios) if (!deUnaLinea.has(s.id)) porCuenta.set(s.cuentaId, [...(porCuenta.get(s.cuentaId) ?? []), s]);
  const usados = new Set<string>();

  const out: ListaDeRecurrentesVendidos = { pendientes: [], decididos: [], yaFacturadas: 0, conSql: p.conSql, lineasCopiadas: 0 };
  for (const v of p.ventas) {
    out.lineasCopiadas += v.lineas.length;
    for (const l of v.lineas) {
      const r = lineaRecurrente(l);
      if (!r) continue;
      const moneda = (l.moneda ?? v.moneda ?? "USD").trim().toUpperCase() || "USD";
      const mesDeLaVenta = v.fechaCierre.slice(0, 7);
      if (mesDeLaVenta < sumarMeses(mesHoy, -24)) continue;
      const d = ultima.get(l.hubspotLineItemId);
      if (d) {
        out.decididos.push({
          hubspotLineItemId: l.hubspotLineItemId,
          clienteNombre: v.clienteNombre,
          linea: l.nombre.trim(),
          texto: d.decision === "FACTURAR" ? `Se factura desde ${d.desdePeriodo}` : `No se factura: ${d.razon ?? ""}`,
          por: d.por,
          en: d.en,
        });
        continue;
      }
      const factura = v.cuentaId ? (porCuenta.get(v.cuentaId) ?? []).find((s) => !usados.has(s.id) && s.moneda === moneda && mismo(s.montoMensual, r.montoMensual)) : undefined;
      if (factura) {
        usados.add(factura.id);
        out.yaFacturadas++;
        continue;
      }
      const siguiente = sumarMeses(mesDeLaVenta, 1);
      out.pendientes.push({
        hubspotLineItemId: l.hubspotLineItemId,
        ventaId: v.id,
        venta: v.nombre,
        fechaCierre: v.fechaCierre,
        clienteNombre: v.clienteNombre,
        linea: l.nombre.trim(),
        tipo: r.tipo,
        montoMensual: r.montoMensual,
        moneda,
        plazoMeses: r.plazoMeses,
        desdeSugerido: siguiente > mesHoy ? siguiente : mesHoy,
        conCuenta: v.cuentaId !== null,
        notas: NOTAS_DE_LO_VENDIDO.filter((n) => n.cliente.test(v.clienteNombre ?? v.nombre)).map((n) => n.nota),
      });
    }
  }
  out.pendientes.sort((a, b) => (a.clienteNombre ?? "").localeCompare(b.clienteNombre ?? "", "es") || b.fechaCierre.localeCompare(a.fechaCierre));
  out.decididos.sort((a, b) => b.en.localeCompare(a.en));
  return out;
}

/** El tipo de cobranza del servicio que crea «Facturar desde…». */
export const TIPO_DE_COBRANZA: Record<TipoFinanzas, "CONECTOR" | "WEB" | "OTRO"> = {
  SMARTFLOW: "CONECTOR",
  HOSTING: "WEB",
  IMPLEMENTACION_RECURRENTE: "OTRO",
  PROYECTO: "OTRO",
  LICENCIA: "OTRO",
};

// El plazo vive en un módulo sin imports: también lo usa la copia de líneas, del lado del servidor.
export { plazoEnMeses } from "@/lib/ventas/plazo-de-la-linea";
