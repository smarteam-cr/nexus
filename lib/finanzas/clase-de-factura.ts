/**
 * lib/finanzas/clase-de-factura.ts — la clase de cada factura (plan «Finanzas sin diferencias», paso 4, 2026-12-13). PURO.
 *
 * En la copia no hay líneas de producto: una factura no dice sola si es servicio, licencia o comisión, y leer el detalle
 * de Odoo no la clasifica (`lib/cobranza/detalle-de-factura.ts`). La clase sale de lo que Nexus ya sabe de la cuenta,
 * en este orden (el primero que aplica gana):
 *
 *  1. Lo que confirmó una persona (`ClaseConfirmada`, con los botones de «Facturas por confirmar»).
 *  2. En cero → no es venta.
 *  3. El cliente es una sociedad de Smarteam (los alias de `SociedadPropia`) → no es venta: entre sociedades.
 *  4. Su número está en una comisión de aliado (`ComisionPartner.facturaAliado`) → comisión. Cuenta una vez, como
 *     comisión: la factura y la comisión son la misma plata.
 *  5. El cliente se llama como un aliado y la factura no está en ninguna comisión → por confirmar («¿comisión?»).
 *  6. Sin cuenta en Nexus → por confirmar.
 *  7. La cuenta tiene un contrato de licencia vigente en el mes de la factura y en su moneda → servicio + licencia, con
 *     la proporción del contrato (`parteDeServicioDe`).
 *  8. Lo demás → servicio.
 *
 * Mientras nadie confirme, una factura por confirmar CUENTA COMO SERVICIO (`parteDeServicio` = 1) y se rotula: el total
 * del mes es verdad desde el primer día, y lo único pendiente es en qué línea va.
 *
 * Una nota de crédito se clasifica con las mismas reglas y resta en la línea de su clase.
 */
import { normalizarTexto, sociedadPorTexto, type SociedadPropiaDTO } from "@/lib/sociedades/sociedades";
import { parteDeServicioDe, rigeEn, type LicenciaDeContrato } from "./licencias";

/** La clase con que cuenta una factura. */
export type ClaseDeFactura = "SERVICIO" | "SERVICIO_Y_LICENCIA" | "LICENCIA" | "COMISION" | "NO_ES_VENTA" | "POR_CONFIRMAR";

/** Lo que una persona puede confirmar con un clic (los cuatro botones). */
export type ClaseConfirmable = "SERVICIO" | "LICENCIA" | "COMISION" | "NO_ES_VENTA";
export const CLASES_CONFIRMABLES: readonly ClaseConfirmable[] = ["SERVICIO", "LICENCIA", "COMISION", "NO_ES_VENTA"];

export const NOMBRE_DE_LA_CLASE: Record<ClaseDeFactura, string> = {
  SERVICIO: "Servicio",
  SERVICIO_Y_LICENCIA: "Servicio + licencia",
  LICENCIA: "Licencia",
  COMISION: "Comisión",
  NO_ES_VENTA: "No es venta",
  POR_CONFIRMAR: "Por confirmar",
};

/** Por qué no es venta: lo decidió Nexus (en cero, entre sociedades) o una persona. */
export type MotivoNoEsVenta = "EN_CERO" | "ENTRE_SOCIEDADES" | "CONFIRMADO";

/** Por qué Nexus no la clasificó solo. */
export type MotivoPorConfirmar = "SIN_CUENTA" | "A_UN_ALIADO";

export type FuenteDeFactura = "ODOO" | "MERCURY";

export interface FacturaParaClasificar {
  fuente: FuenteDeFactura;
  numero: string;
  /** `YYYY-MM` de la fecha de la factura: el mes en que rige la licencia. */
  periodo: string;
  moneda: string;
  /** Sin IVA, en la moneda de la factura. Solo se mira si es cero. */
  monto: number;
  cuentaId: string | null;
  /** El cliente como lo da la fuente («Smarteam Consultora LLC»). */
  nombreDelCliente: string;
}

export interface ClaseQueConfirmoUnaPersona {
  clase: ClaseConfirmable;
  por: string;
  /** ISO. */
  en: string;
}

export interface ContextoDeLasClases {
  sociedades: ReadonlyArray<Pick<SociedadPropiaDTO, "id" | "alias">>;
  /** Los números de las facturas de las comisiones de aliado, con `normalizarNumero`. */
  facturasDeComisiones: ReadonlySet<string>;
  /** Los aliados (`PartnerComercial`), con su nombre para mostrar. */
  aliados: ReadonlyArray<{ nombre: string }>;
  licencias: ReadonlyArray<Pick<LicenciaDeContrato, "cuentaId" | "moneda" | "desde" | "hasta" | "montoContrato" | "montoServicio">>;
}

export interface Clasificacion {
  clase: ClaseDeFactura;
  /** La parte que es servicio de Smarteam (0 a 1). Por confirmar = 1: cuenta como servicio mientras nadie confirme. */
  parteDeServicio: number;
  /** Por qué tiene esa clase, en palabras de la pantalla. */
  porque: string;
  motivoNoEsVenta: MotivoNoEsVenta | null;
  motivoPorConfirmar: MotivoPorConfirmar | null;
  /** Lo que propone Nexus para una por confirmar: el botón que va primero. */
  propuesta: ClaseConfirmable | null;
  confirmada: ClaseQueConfirmoUnaPersona | null;
}

/** El número de una factura para compararlo: sin espacios y en mayúscula («fac/2026/0222 » = «FAC/2026/0222»). */
export function normalizarNumero(numero: string | null | undefined): string {
  return (numero ?? "").replace(/\s+/g, "").toUpperCase();
}

/** El aliado que nombra el cliente de la factura, palabra por palabra («HubSpot, Inc.» nombra a «HubSpot»). */
export function aliadoQueNombra(nombreDelCliente: string, aliados: ReadonlyArray<{ nombre: string }>): string | null {
  const texto = ` ${normalizarTexto(nombreDelCliente)} `;
  let mejor: { nombre: string; largo: number } | null = null;
  for (const a of aliados) {
    const clave = normalizarTexto(a.nombre);
    // Un nombre de tres letras o menos aparece en cualquier razón social: no alcanza para preguntar.
    if (clave.length < 4 || !texto.includes(` ${clave} `)) continue;
    if (!mejor || clave.length > mejor.largo) mejor = { nombre: a.nombre, largo: clave.length };
  }
  return mejor?.nombre ?? null;
}

const base = { motivoNoEsVenta: null, motivoPorConfirmar: null, propuesta: null, confirmada: null } as const;

function deLaPersona(c: ClaseQueConfirmoUnaPersona): Clasificacion {
  const parte = c.clase === "SERVICIO" ? 1 : 0;
  return {
    ...base,
    clase: c.clase,
    parteDeServicio: parte,
    porque: `Lo confirmó ${c.por}.`,
    motivoNoEsVenta: c.clase === "NO_ES_VENTA" ? "CONFIRMADO" : null,
    confirmada: c,
  };
}

/** La clase de una factura. Ver el orden en la cabecera. */
export function clasificarFactura(
  f: FacturaParaClasificar,
  ctx: ContextoDeLasClases,
  confirmada: ClaseQueConfirmoUnaPersona | null = null,
): Clasificacion {
  if (confirmada) return deLaPersona(confirmada);
  if (Math.round(f.monto * 100) === 0) {
    return { ...base, clase: "NO_ES_VENTA", parteDeServicio: 0, porque: "Está en cero.", motivoNoEsVenta: "EN_CERO" };
  }
  if (sociedadPorTexto([f.nombreDelCliente], ctx.sociedades)) {
    return {
      ...base,
      clase: "NO_ES_VENTA",
      parteDeServicio: 0,
      porque: "Es a una empresa de Smarteam: es entre sociedades.",
      motivoNoEsVenta: "ENTRE_SOCIEDADES",
    };
  }
  if (ctx.facturasDeComisiones.has(normalizarNumero(f.numero))) {
    return { ...base, clase: "COMISION", parteDeServicio: 0, porque: "Es la factura de una comisión de aliado: cuenta una vez, como comisión." };
  }
  const aliado = aliadoQueNombra(f.nombreDelCliente, ctx.aliados);
  if (aliado) {
    return {
      ...base,
      clase: "POR_CONFIRMAR",
      parteDeServicio: 1,
      porque: `Es a ${aliado}, un aliado, y no está en ninguna comisión: ¿es una comisión?`,
      motivoPorConfirmar: "A_UN_ALIADO",
      propuesta: "COMISION",
    };
  }
  if (!f.cuentaId) {
    return {
      ...base,
      clase: "POR_CONFIRMAR",
      parteDeServicio: 1,
      porque: `«${f.nombreDelCliente}» no tiene cuenta en Nexus.`,
      motivoPorConfirmar: "SIN_CUENTA",
      propuesta: "SERVICIO",
    };
  }
  const licencia = ctx.licencias.find((l) => l.cuentaId === f.cuentaId && l.moneda === f.moneda && rigeEn(l, f.periodo));
  if (licencia) {
    const parte = parteDeServicioDe(licencia);
    return {
      ...base,
      clase: "SERVICIO_Y_LICENCIA",
      parteDeServicio: parte,
      porque: `La cuenta tiene un contrato de licencia en ${f.moneda}: ${Math.round(parte * 1000) / 10} % es servicio.`,
    };
  }
  return { ...base, clase: "SERVICIO", parteDeServicio: 1, porque: "La cuenta no tiene contrato de licencia." };
}

/**
 * Desde qué año lista Pendientes las facturas por confirmar. El año que se cierra sigue en la lista de enero a marzo:
 * el 4 de enero, las de diciembre que nadie confirmó todavía se pueden confirmar para cerrar el año (la revisión del
 * 13 dic: sin esto, el 1 de enero desaparecían y quedaban como servicio para siempre).
 */
export function desdeQueAnioLaLista(hoyISO: string): number {
  const anio = Number(hoyISO.slice(0, 4));
  return Number(hoyISO.slice(5, 7)) <= 3 ? anio - 1 : anio;
}

/** Una fila de «Facturas por confirmar» (Finanzas › Pendientes). */
export interface FacturaPorConfirmar {
  fuente: FuenteDeFactura;
  id: string;
  numero: string;
  cliente: string;
  esNota: boolean;
  fechaISO: string;
  moneda: string;
  /** Sin IVA, con signo, en la moneda de la factura. */
  neto: number;
  /** Lo que decidió Nexus antes de que una persona confirme (también en las ya confirmadas). */
  porque: string;
  motivo: MotivoPorConfirmar | null;
  propuesta: ClaseConfirmable | null;
  /** La clase que confirmó una persona (en las ya confirmadas). */
  confirmada: ClaseQueConfirmoUnaPersona | null;
}

/** Las cuatro líneas de lo facturado. Lo por confirmar va en servicio (y se cuenta aparte en `porConfirmar`). */
export interface LineasDeVenta {
  servicio: number;
  licencias: number;
  comisiones: number;
  noEsVenta: number;
}

export const LINEAS_EN_CERO: LineasDeVenta = { servicio: 0, licencias: 0, comisiones: 0, noEsVenta: 0 };

/** Cómo se reparte un monto de una factura entre las líneas, según su clase. */
export function repartirEnLineas(c: Pick<Clasificacion, "clase" | "parteDeServicio">, monto: number): LineasDeVenta {
  switch (c.clase) {
    case "NO_ES_VENTA":
      return { ...LINEAS_EN_CERO, noEsVenta: monto };
    case "COMISION":
      return { ...LINEAS_EN_CERO, comisiones: monto };
    case "LICENCIA":
      return { ...LINEAS_EN_CERO, licencias: monto };
    case "SERVICIO_Y_LICENCIA": {
      const servicio = Math.round(monto * c.parteDeServicio * 100) / 100;
      return { ...LINEAS_EN_CERO, servicio, licencias: Math.round((monto - servicio) * 100) / 100 };
    }
    default:
      return { ...LINEAS_EN_CERO, servicio: monto };
  }
}
