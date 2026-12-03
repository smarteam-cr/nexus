/**
 * lib/business-cases/payback.ts — EN CUÁNTO TIEMPO EL CLIENTE RECUPERA LA INVERSIÓN con lo que deja de perder (2026-12-02,
 * Elías: «hazlo de una»). PURO y client-safe: lo usan el editor, el link del cliente y el PDF (sections-payback.tsx).
 *
 * ── LAS REGLAS (DECISIONS «El payback de la propuesta») ─────────────────────────────────────────────────────────────
 *  · Solo con la pérdida VALIDADA con el cliente, la misma que muestra la página del resultado de La escala
 *    (`perdidaDeLaEscala`, lib/exploraciones/perdida-de-la-escala.ts). Se guarda una FOTO en la data de la sección
 *    (`perdida`), así lo subido no cambia si después cambia la preventa; el editor avisa cuando la foto ya no es la de hoy.
 *    Sin foto, la sección está vacía y no se ve (`paybackVacio`).
 *  · Misma moneda que la Inversión. Si difieren, se avisa y NO se calcula: nunca se convierte. Si la pérdida no dice su
 *    moneda («$» o nada), Ventas la confirma con un clic (`monedaConfirmada`); sin eso, tampoco se calcula.
 *  · La cuenta: lo que se paga al empezar ÷ (la pérdida al mes − lo que se paga cada mes). Los montos van SIN IVA (la
 *    pérdida no lo lleva). Si lo que se paga cada mes alcanza la pérdida, no se recupera, y se dice.
 *  · Lo único que ve el cliente es lo de la Inversión del mismo documento (`ctx.propuesta.inversion`) y la foto: la
 *    cuenta de la pérdida, la meta y la cifra son las que el cliente validó.
 */
import { gruposDeInversion, type InversionData } from "@/lib/landing/inversion";
import { desgloseIva, modoIvaDe } from "@/lib/landing/iva";
import type { Rango } from "@/lib/landing/money";
import type { PerdidaDeLaEscala } from "@/lib/exploraciones/perdida-de-la-escala";

export const PAYBACK_SECTION_KEY = "payback";

/** La pérdida validada de HOY, como la da la preventa (`paraLaPropuesta().perdidaValidada`). */
export type PerdidaValidadaHoy = PerdidaDeLaEscala;

/** La foto de la pérdida validada, tal como queda en la data de la sección. Todo texto (la data del motor es texto). */
export interface PerdidaDelPayback {
  /** El monto al mes, como número escrito («15000»). */
  monto: string;
  /** La moneda como la dijo el cliente («US$», «₡»; vacío si no dijo). */
  moneda: string;
  /** «US$ 15.000». */
  cifra: string;
  /** «al mes por no llegar a «subir la conversión»». */
  rotulo: string;
  /** La cuenta que validó el cliente. */
  cuenta: string;
  meta: string;
  huella: string;
  validadaEn: string;
}

export interface PaybackData {
  intro?: string;
  nota?: string;
  perdida?: PerdidaDelPayback;
  /** Cuando la pérdida no dice su moneda: la que confirmó Ventas (solo puede ser la de la Inversión). */
  monedaConfirmada?: string;
}

const texto = (v: unknown) => (typeof v === "string" ? v.trim() : "");

/** La foto a guardar desde la pérdida validada de hoy. */
export function fotoDeLaPerdida(p: PerdidaDeLaEscala): PerdidaDelPayback {
  return {
    monto: String(p.montoAlMes),
    moneda: p.moneda ?? "",
    cifra: p.cifra,
    rotulo: p.rotulo,
    cuenta: p.cuenta,
    meta: p.meta,
    huella: p.huella,
    validadaEn: p.validadaEn,
  };
}

/** La foto guardada, si es una pérdida validada legible (tolera basura: la data viene de un Json). */
export function perdidaGuardada(data: unknown): (PerdidaDelPayback & { montoAlMes: number }) | null {
  const p = (data as PaybackData | null)?.perdida;
  if (!p || typeof p !== "object") return null;
  const montoAlMes = Number(texto(p.monto));
  if (!Number.isFinite(montoAlMes) || montoAlMes <= 0) return null;
  if (!texto(p.validadaEn) || Number.isNaN(Date.parse(texto(p.validadaEn))) || !texto(p.huella)) return null;
  return {
    monto: texto(p.monto), moneda: texto(p.moneda), cifra: texto(p.cifra), rotulo: texto(p.rotulo),
    cuenta: texto(p.cuenta), meta: texto(p.meta), huella: texto(p.huella), validadaEn: texto(p.validadaEn), montoAlMes,
  };
}

/**
 * Vacía = no hay un payback que mostrar: sin pérdida validada guardada o, con la Inversión del documento a mano (`ctx`),
 * sin una cuenta que dé meses (otra moneda, moneda sin confirmar, montos por definir, no se recupera…). Vacía no se ve
 * (ni el cliente ni el PDF), aunque el ojo esté abierto: el título «En cuánto recuperas la inversión» sin meses promete
 * algo que no está. En el editor se ve igual, con el aviso de por qué.
 */
export function paybackVacio(data: unknown, ctx?: { propuesta?: { inversion?: InversionData | null } }): boolean {
  if (perdidaGuardada(data) === null) return true;
  if (!ctx) return false;
  return calcularPayback(data, ctx.propuesta?.inversion ?? null).tipo !== "ok";
}

/** ¿Qué pasa entre la foto y la pérdida validada de HOY? Lo usa el editor para ofrecer traerla o quitarla. */
export type EstadoDeLaFoto = "sin-foto-sin-perdida" | "para-traer" | "al-dia" | "cambio" | "ya-no-validada";
export function estadoDeLaFoto(data: unknown, hoy: PerdidaDeLaEscala | null | undefined): EstadoDeLaFoto {
  const foto = perdidaGuardada(data);
  if (!foto) return hoy ? "para-traer" : "sin-foto-sin-perdida";
  if (!hoy) return "ya-no-validada";
  return foto.huella === hoy.huella && Number(foto.monto) === hoy.montoAlMes ? "al-dia" : "cambio";
}

/** Del símbolo que usa la preventa al código de la Inversión. null = no se sabe («$» lo usan varios países). */
const CODIGO_POR_SIMBOLO: Readonly<Record<string, string>> = { "US$": "USD", "₡": "CRC", "€": "EUR", Q: "GTQ" };
export function codigoDeLaPerdida(simbolo: string | null | undefined): string | null {
  return CODIGO_POR_SIMBOLO[(simbolo ?? "").trim()] ?? null;
}

export type ResultadoDelPayback =
  | { tipo: "sin-perdida" }
  | { tipo: "sin-inversion" }
  /** Solo hay pagos que se repiten: no hay una inversión inicial que recuperar. */
  | { tipo: "sin-pago-inicial" }
  /** Hay líneas con un monto que no se puede sumar: la cuenta saldría más corta de lo real. */
  | { tipo: "montos-por-definir"; pendientes: number }
  | { tipo: "inversion-sin-moneda" }
  /** La pérdida dice otra moneda: no se convierte. */
  | { tipo: "moneda-distinta"; dePerdida: string; deInversion: string }
  /** La pérdida no dice su moneda: falta que Ventas confirme que es la de la Inversión. */
  | { tipo: "moneda-sin-confirmar"; deInversion: string }
  /** Lo que se paga cada mes alcanza o pasa la pérdida. */
  | { tipo: "no-se-recupera"; perdidaAlMes: number; alMes: Rango; moneda: string }
  | {
      tipo: "ok";
      meses: Rango;
      /** Lo que se paga al empezar (sin IVA). */
      inicial: Rango;
      /** Lo que se paga cada mes (sin IVA); null si nada se repite. */
      alMes: Rango | null;
      perdidaAlMes: number;
      moneda: string;
    };

const sinIva = (r: Rango | null, modo: ReturnType<typeof modoIvaDe>): Rango | null =>
  r && modo === "incluido" ? desgloseIva(r, modo)?.base ?? r : r;
const suma = (a: Rango | null, b: Rango | null): Rango | null =>
  a && b ? { min: a.min + b.min, max: a.max + b.max } : a ?? b;
const div = (r: Rango | null, n: number): Rango | null => (r ? { min: r.min / n, max: r.max / n } : null);

/** Lo que se paga al empezar y lo que se paga cada mes, sin IVA, con la MISMA lectura que la Inversión. */
export function loQueSePaga(inv: InversionData | null | undefined): {
  inicial: Rango | null;
  alMes: Rango | null;
  moneda: string;
  /** Líneas con algo escrito que no se pudo sumar (las mismas del «+N por definir» de la Inversión). */
  pendientes: number;
} {
  const g = gruposDeInversion(inv);
  const modo = modoIvaDe(inv);
  const pendientes = g.pendientesTotales;
  if (!g.hayRecurrentes) {
    const total = g.granTotal ?? (g.gruposConMonto === 1 ? g.servicios.total ?? g.licencias.total : null);
    return { inicial: sinIva(total, modo), alMes: null, moneda: g.moneda, pendientes };
  }
  // Con contrato anual, `recurrente` ya es por año; las líneas anuales con contrato mensual van en `porAno`.
  const recurrenteAlMes = g.contrato === "anual" ? div(g.recurrente, 12) : g.recurrente;
  const alMes = suma(recurrenteAlMes, div(g.porAno, 12));
  return { inicial: sinIva(g.unico, modo), alMes: sinIva(alMes, modo), moneda: g.moneda, pendientes };
}

const redondear1 = (n: number) => Math.round(n * 10) / 10;

export function calcularPayback(data: unknown, inv: InversionData | null | undefined): ResultadoDelPayback {
  const p = perdidaGuardada(data);
  if (!p) return { tipo: "sin-perdida" };
  const { inicial, alMes, moneda, pendientes } = loQueSePaga(inv);
  if (pendientes > 0) return { tipo: "montos-por-definir", pendientes };
  if (!inicial) return alMes ? { tipo: "sin-pago-inicial" } : { tipo: "sin-inversion" };
  const deInversion = moneda.trim().toUpperCase();
  if (!deInversion) return { tipo: "inversion-sin-moneda" };
  const dePerdida = codigoDeLaPerdida(p.moneda);
  if (dePerdida && dePerdida !== deInversion) return { tipo: "moneda-distinta", dePerdida, deInversion };
  if (!dePerdida && texto((data as PaybackData).monedaConfirmada).toUpperCase() !== deInversion) {
    return { tipo: "moneda-sin-confirmar", deInversion };
  }
  /* La foto ya trae la cifra REDONDEADA (`perdidaDeLaEscala`), la misma que lee el cliente en «Lo que pierdes hoy». */
  const perdidaAlMes = p.montoAlMes;
  const neto = (m: number) => perdidaAlMes - m;
  if (alMes && neto(alMes.max) <= 0) return { tipo: "no-se-recupera", perdidaAlMes, alMes, moneda: deInversion };
  const meses: Rango = {
    min: redondear1(inicial.min / neto(alMes?.min ?? 0)),
    max: redondear1(inicial.max / neto(alMes?.max ?? 0)),
  };
  return { tipo: "ok", meses, inicial, alMes, perdidaAlMes, moneda: deInversion };
}

/** «2,1» · «2,1 a 3» — coma decimal, como el resto de la propuesta en español. */
export function textoDeMeses(r: Rango, lang: "es" | "en" = "es"): string {
  const uno = (n: number) => {
    const s = Number.isInteger(n) ? String(n) : n.toFixed(1);
    return lang === "es" ? s.replace(".", ",") : s;
  };
  return r.min === r.max ? uno(r.min) : `${uno(r.min)}${lang === "es" ? " a " : "–"}${uno(r.max)}`;
}

/** Más allá de esto no se dibuja la curva (sería una línea plana): quedan los meses escritos. */
export const HORIZONTE_MAXIMO = 120;

/**
 * Los puntos de la curva del dibujo (SVG estático, sin JS: va igual al PDF): lo recuperado menos lo pagado, mes a mes, con
 * el extremo conservador del rango (el que más tarda). Del mes 0 al horizonte, que deja ver el cruce con aire. null si el
 * cruce queda más allá de `HORIZONTE_MAXIMO`: el punto no se dibuja donde no está.
 */
export function curvaDelPayback(r: Extract<ResultadoDelPayback, { tipo: "ok" }>): {
  horizonte: number;
  puntos: { mes: number; saldo: number }[];
  cruce: number;
} | null {
  const cruce = r.meses.max;
  if (cruce > HORIZONTE_MAXIMO) return null;
  const horizonte = Math.min(HORIZONTE_MAXIMO, Math.max(6, Math.ceil(cruce * 1.6)));
  const neto = r.perdidaAlMes - (r.alMes?.max ?? 0);
  const puntos = Array.from({ length: horizonte + 1 }, (_, mes) => ({ mes, saldo: neto * mes - r.inicial.max }));
  return { horizonte, puntos, cruce };
}
