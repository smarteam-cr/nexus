/**
 * lib/finanzas/licencias-formulario.ts — el formulario de un contrato con licencias revendidas, de ida y vuelta
 * (2026-10-19). Client-safe: lo usa el editor de components/finanzas/equilibrio/LicenciasRevendidas.tsx.
 *
 * Cada costo son tres datos (cuánto, en qué moneda, cada cuántos meses) y la regla de `problemasDeLicencia` los pide
 * juntos. Hasta el 2026-10-19 el formulario los pedía uno por uno: quien escribía solo «70.000» en «Lo que se le paga»
 * veía el botón Guardar apagado y no sabía por qué (prueba 33 del roadmap, Elías). Ahora la moneda y la frecuencia de un
 * costo nuevo se ven elegidas: la del contrato y cada mes, que es como se lee en la pantalla («HubSpot: US$70.000 al
 * mes»). Desde la tanda 2.1 (2026-12-14) un contrato tiene una fila por costo (HubSpot, Infobip, WhatsApp): una fila sin
 * monto no se guarda. Cada costo dice desde y hasta qué mes vale; Nexus propone como «desde» el primer mes del contrato
 * (su «Rige desde») y la persona lo corrige. Vacío = vale en todos los meses del contrato.
 */
import { parseMontoLocal } from "@/lib/cobranza/montos";
import type { CostoPropuesto, DatosDeLicencia, LicenciaDeContrato } from "./licencias";

export type MonedaDeContrato = "USD" | "CRC";

/** Un costo en el formulario, como texto. */
export interface CostoDelFormulario {
  proveedor: string;
  monto: string;
  /** "" = la misma moneda del contrato. */
  moneda: "" | MonedaDeContrato;
  /** Meses entre pago y pago, como texto ("1" = cada mes; "" = sin elegir). */
  cadaMeses: string;
  /** Los meses que da el proveedor para pagar cada factura, como texto ("" = no se sabe). */
  mesesDeCredito: string;
  /** Desde y hasta qué mes vale (`AAAA-MM`; "" = sin límite de ese lado). */
  desdeMes: string;
  hastaMes: string;
}

export interface FormularioDeLicencia {
  cuentaId: string;
  moneda: MonedaDeContrato;
  montoContrato: string;
  montoServicio: string;
  proveedor: string;
  costos: CostoDelFormulario[];
  desde: string;
  hasta: string;
  fuente: string;
  notas: string;
}

/** Cada cuánto se le paga al proveedor, en palabras. Un valor guardado que no está acá se agrega al elegirlo. */
export const FRECUENCIAS_DEL_COSTO: ReadonlyArray<{ meses: number; etiqueta: string }> = [
  { meses: 1, etiqueta: "Cada mes" },
  { meses: 3, etiqueta: "Cada 3 meses" },
  { meses: 6, etiqueta: "Cada 6 meses" },
  { meses: 12, etiqueta: "Cada año" },
];

/**
 * El crédito que Nexus propone por proveedor. Alex, 14 dic: el contrato de HubSpot con Smarteam da dos meses después de
 * cada factura. La persona lo ve en el campo y lo cambia antes de guardar.
 */
export const MESES_DE_CREDITO_SUGERIDOS: Readonly<Record<string, number>> = { hubspot: 2 };
const creditoSugerido = (proveedor: string) => {
  const m = MESES_DE_CREDITO_SUGERIDOS[proveedor.trim().toLowerCase()];
  return m === undefined ? "" : String(m);
};

/** El mes que Nexus propone como «desde» de un costo: el primero del contrato (su «Rige desde»). "" si no tiene. */
export const mesDelContrato = (desde: string): string => (/^\d{4}-\d{2}/.test(desde) ? desde.slice(0, 7) : "");

/**
 * Una fila de costo nueva: el proveedor del contrato, la moneda del contrato, cada mes, el crédito que se sabe y, como
 * «desde», el primer mes del contrato.
 */
export const costoNuevo = (proveedor = "HubSpot", desdeDelContrato = ""): CostoDelFormulario => ({
  proveedor,
  monto: "",
  moneda: "",
  cadaMeses: "1",
  mesesDeCredito: creditoSugerido(proveedor),
  desdeMes: mesDelContrato(desdeDelContrato),
  hastaMes: "",
});

/**
 * Cambiar el «Rige desde» del contrato: los costos que tenían el mes que Nexus había propuesto (el del «Rige desde»
 * anterior, o vacío si no había) se mueven con él; los que la persona cambió a otro mes se quedan.
 */
export function conDesdeDelContrato(f: FormularioDeLicencia, desde: string): FormularioDeLicencia {
  const antes = mesDelContrato(f.desde);
  const ahora = mesDelContrato(desde);
  return { ...f, desde, costos: f.costos.map((c) => (c.desdeMes === antes ? { ...c, desdeMes: ahora } : c)) };
}

export const FORMULARIO_VACIO: FormularioDeLicencia = {
  cuentaId: "",
  moneda: "USD",
  montoContrato: "",
  montoServicio: "",
  proveedor: "HubSpot",
  costos: [costoNuevo()],
  desde: "",
  hasta: "",
  fuente: "",
  notas: "",
};

/**
 * «70.000», «161.700,50» o «161700.50», con la regla del importador (`parseMontoLocal`): un separador solo seguido de
 * exactamente 3 dígitos es de miles; con 1-2, decimal; con los dos, el último es el decimal. Vacío = null. Un texto
 * que no es un número da NaN, para que `problemasDeLicencia` lo marque y no se guarde un 0 en silencio.
 */
export function numeroDelCampo(s: string): number | null {
  const t = s.trim();
  if (t === "") return null;
  return parseMontoLocal(t) ?? Number.NaN;
}

/** La moneda en que se guarda un costo: la elegida o, si no, la del contrato. */
export const monedaDelCosto = (c: Pick<CostoDelFormulario, "moneda">, f: Pick<FormularioDeLicencia, "moneda">): MonedaDeContrato => c.moneda || f.moneda;

/**
 * Lo que se guarda. Una fila sin monto no se guarda (el contrato puede quedar sin costo); una con monto lleva su moneda y
 * su frecuencia, y si la frecuencia está sin elegir va NaN, para que `problemasDeLicencia` lo diga.
 */
export function datosDelFormulario(f: FormularioDeLicencia): DatosDeLicencia {
  return {
    cuentaId: f.cuentaId,
    moneda: f.moneda,
    montoContrato: numeroDelCampo(f.montoContrato) ?? 0,
    montoServicio: numeroDelCampo(f.montoServicio) ?? 0,
    proveedor: f.proveedor,
    costos: f.costos
      .filter((c) => c.monto.trim() !== "")
      .map((c) => ({
        proveedor: c.proveedor.trim(),
        monto: numeroDelCampo(c.monto) ?? Number.NaN,
        moneda: monedaDelCosto(c, f),
        cadaMeses: numeroDelCampo(c.cadaMeses) ?? Number.NaN,
        mesesDeCredito: numeroDelCampo(c.mesesDeCredito),
        desdeMes: c.desdeMes.trim() || null,
        hastaMes: c.hastaMes.trim() || null,
      })),
    desde: f.desde || null,
    hasta: f.hasta || null,
    fuente: f.fuente,
    notas: f.notas || null,
  };
}

/**
 * El formulario de un contrato guardado. Sin costos, una fila vacía para empezar. Un costo guardado sin «desde» muestra
 * el primer mes del contrato: vale lo mismo (el contrato no rige antes) y la persona ve desde cuándo cuenta.
 */
export function formularioDeContrato(l: LicenciaDeContrato): FormularioDeLicencia {
  const moneda: MonedaDeContrato = l.moneda === "CRC" ? "CRC" : "USD";
  return {
    cuentaId: l.cuentaId,
    moneda,
    montoContrato: String(l.montoContrato),
    montoServicio: String(l.montoServicio),
    proveedor: l.proveedor,
    costos: l.costos.length
      ? l.costos.map((c) => ({
          proveedor: c.proveedor,
          monto: String(c.monto),
          moneda: c.moneda === "CRC" || c.moneda === "USD" ? (c.moneda === moneda ? "" : c.moneda) : "",
          cadaMeses: String(c.cadaMeses),
          mesesDeCredito: c.mesesDeCredito === null || c.mesesDeCredito === undefined ? "" : String(c.mesesDeCredito),
          desdeMes: c.desdeMes ?? mesDelContrato(l.desde ?? ""),
          hastaMes: c.hastaMes ?? "",
        }))
      : [costoNuevo(l.proveedor, l.desde ?? "")],
    desde: l.desde ?? "",
    hasta: l.hasta ?? "",
    fuente: l.fuente,
    notas: l.notas ?? "",
  };
}

/** La fila que deja la propuesta de Nexus (sin frecuencia si Nexus no la sabe: la elige la persona). */
export function costoDeLaPropuesta(p: CostoPropuesto, f: Pick<FormularioDeLicencia, "moneda" | "desde">): CostoDelFormulario {
  const moneda = p.moneda === "CRC" || p.moneda === "USD" ? p.moneda : "USD";
  return {
    proveedor: p.proveedor,
    monto: String(p.monto),
    moneda: moneda === f.moneda ? "" : moneda,
    cadaMeses: p.cadaMeses === null ? "" : String(p.cadaMeses),
    mesesDeCredito: creditoSugerido(p.proveedor),
    desdeMes: mesDelContrato(f.desde),
    hastaMes: "",
  };
}
