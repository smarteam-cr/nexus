/**
 * components/cobranza/format.ts
 *
 * Helpers de formato compartidos de la UI de Cobranza (client-safe, sin
 * dependencias de servidor). Las fechas ISO "YYYY-MM-DD" se formatean a mano
 * (sin `new Date`) → determinístico entre SSR y browser, cero corrimiento de zona.
 */
import type { Semaforo } from "@/lib/cobranza/engine";

const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

const MESES_LARGOS = [
  "enero",
  "febrero",
  "marzo",
  "abril",
  "mayo",
  "junio",
  "julio",
  "agosto",
  // "septiembre" y no "setiembre": es lo que el historial de planilla ya muestra
  // y este helper nació de sacarle la copia local. Cambiarlo acá sería un cambio
  // de copy que nadie pidió, colado dentro de un refactor.
  "septiembre",
  "octubre",
  "noviembre",
  "diciembre",
];

/**
 * "2026-07" → "julio 2026". El encabezado de un grupo mensual.
 *
 * Vive acá y no en cada panel porque ya hay TRES pantallas que agrupan por mes
 * (historial de planilla, historial de comisiones, y lo que venga con el
 * gráfico): con una copia por panel, el día que alguien corrija "setiembre" lo
 * corrige en una sola y las otras dos siguen diciendo otra cosa.
 */
export function etiquetaMes(periodo: string): string {
  const m = Number(periodo.slice(5, 7));
  return `${MESES_LARGOS[m - 1] ?? periodo} ${periodo.slice(0, 4)}`;
}

/** "2026-07" → "jul". Para listar varios meses en una línea chica. */
export function etiquetaMesCorta(periodo: string): string {
  return MESES[Number(periodo.slice(5, 7)) - 1] ?? periodo;
}

/** "2026-07-15" → "15 jul 2026" ("—" si null). */
export function fmtFecha(iso: string | null | undefined): string {
  if (!iso) return "—";
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  if (!y || !m || !d) return iso;
  return `${d} ${MESES[m - 1]} ${y}`;
}

/**
 * "2026-09-15" → "15 sep", sin año ("—" si null).
 *
 * Para fechas que están a semanas de distancia y se leen en una línea con otros
 * dos datos (el ciclo de una tarjeta: corte, días que faltan y vencimiento): ahí
 * el año es siempre el mismo y solo alarga el renglón.
 */
export function fmtDiaMes(iso: string | null | undefined): string {
  if (!iso) return "—";
  const [, m, d] = iso.slice(0, 10).split("-").map(Number);
  if (!m || !d) return iso;
  return `${d} ${MESES[m - 1]}`;
}

/** Monto con símbolo por moneda (USD → $, resto → ₡) en formato es-CR. */
export function fmtMonto(monto: number | null | undefined, moneda: string | null | undefined): string {
  if (monto == null) return "—";
  const simbolo = moneda === "USD" ? "$" : "₡";
  return `${simbolo}${monto.toLocaleString("es-CR", { maximumFractionDigits: 2 })}`;
}

/** Placeholder de un monto oculto por el toggle "Mostrar datos" de Costos y gastos. */
export const MONTO_OCULTO = "•••••";

/**
 * `fmtMonto` con máscara opcional. Lo usa la sección Costos y gastos, donde los montos
 * son salarios y precios de herramientas: arrancan OCULTOS para que abrir la pantalla
 * frente a alguien (o compartir la ventana) no los exponga de una.
 *
 * OJO — esto es una máscara VISUAL, no una barrera de seguridad: los montos YA viajaron
 * al cliente cuando esta función corre. La barrera real sigue siendo `COSTOS_ROLES`
 * (SUPER_ADMIN) en las 3 capas de guards + los tests de `costos-privacy.test.ts`; el
 * toggle protege de la mirada por encima del hombro, nada más.
 */
export function fmtMontoVisible(
  monto: number | null | undefined,
  moneda: string | null | undefined,
  visible: boolean,
): string {
  return visible ? fmtMonto(monto, moneda) : MONTO_OCULTO;
}

/**
 * Colores del semáforo (tokens + colores de estado permitidos — patrón SEV_META).
 * Dos relojes (Tanda B, 2026-07): amarillo = "te toca facturar" (Reloj 1, en ventana
 * o atrasado — mismo color, sin inflar la paleta); azul = facturado y dentro del
 * crédito (nadie actúa); rojo = crédito corrido sin pago. Una promesa de pago no
 * cambia el color (2026-09-12): va como marca aparte, ver `marcaPromesa`.
 */
export const SEMAFORO_META: Record<Semaforo, { label: string; dot: string; chip: string }> = {
  verde: {
    label: "Cobrado",
    dot: "bg-emerald-500",
    chip: "text-emerald-600 bg-emerald-500/10 border-emerald-500/30",
  },
  amarillo: {
    label: "Por facturar",
    dot: "bg-amber-500",
    chip: "text-amber-600 bg-amber-500/10 border-amber-500/30",
  },
  azul: {
    label: "Facturado",
    dot: "bg-sky-500",
    chip: "text-sky-600 bg-sky-500/10 border-sky-500/30",
  },
  rojo: {
    label: "Vencido",
    dot: "bg-red-500",
    chip: "text-red-600 bg-red-500/10 border-red-500/30",
  },
  gris: {
    label: "Programado",
    dot: "bg-fg-muted",
    chip: "text-fg-muted bg-surface-muted border-line",
  },
};

/**
 * El chip de la promesa de pago, según `marcaPromesa` (lib/cobranza/engine.ts). La promesa es
 * MARCA, no descuento (decisión de Alex, 2026-09-12): el chip dice qué pasa con la fecha y el
 * color del cobro lo sigue poniendo el semáforo. `sinFactura` = la fecha está anotada sobre un
 * cobro que todavía no se facturó, y ahí no cuenta.
 */
export const PROMESA_CHIP: Record<"vigente" | "incumplida" | "sinFactura", { title: string; chip: string }> = {
  vigente: {
    title: "Promesa vigente: la factura queda marcada con esta fecha. Si pasa sin depósito, sube a Promesa incumplida",
    chip: "text-sky-600 bg-sky-500/10 border-sky-500/30",
  },
  incumplida: {
    title: "Promesa incumplida: la fecha pasó sin depósito",
    chip: "text-red-600 bg-red-500/10 border-red-500/30",
  },
  sinFactura: {
    title: "Todavía sin factura: la fecha queda anotada y cuenta cuando se emita",
    chip: "text-fg-muted bg-surface-muted border-line",
  },
};

/** Monto mensualizado de un costo: ANUAL → monto/12 (round 2), MENSUAL → monto. */
export function mensualizado(monto: number, frecuencia: string): number {
  return frecuencia === "ANUAL" ? Math.round((monto / 12) * 100) / 100 : monto;
}

/** Movimientos de costos (fase 4.5): label + colores de estado (patrón SEMAFORO_META). */
export const MOVIMIENTO_TIPO_META: Record<string, { label: string; chip: string }> = {
  ALTA: { label: "Alta", chip: "text-emerald-600 bg-emerald-500/10 border-emerald-500/30" },
  BAJA: { label: "Baja", chip: "text-red-600 bg-red-500/10 border-red-500/30" },
  REACTIVACION: { label: "Reactivación", chip: "text-emerald-600 bg-emerald-500/10 border-emerald-500/30" },
  PAUSA: { label: "Pausa", chip: "text-amber-600 bg-amber-500/10 border-amber-500/30" },
  CAMBIO_MONTO: { label: "Cambio de monto", chip: "text-amber-600 bg-amber-500/10 border-amber-500/30" },
  ELIMINACION: { label: "Eliminación", chip: "text-fg-muted bg-surface-muted border-line" },
};

// Labels que lib/cobranza/schema.ts no trae (espejos chicos de la UI).
// ⚠ `OTRA` se muestra «QuickBooks» (2026-09-12): es la tercera plataforma real —Flywell, en otra
// sociedad— y con «Otra» nadie la elegía (0 de 51 cuentas), así que esas facturas quedaban
// marcadas ODOO por defecto, esperando un espejo que nunca las iba a ver. El valor del enum no
// cambia: renombrarlo pediría SQL y el código viejo sigue corriendo mientras se aplica.
export const VIA_COBRO_LABEL: Record<string, string> = {
  MERCURY: "Mercury",
  ODOO: "Odoo",
  OTRA: "QuickBooks",
};
export const TERMINOS_PAGO_LABEL: Record<string, string> = {
  ANTICIPADO: "Anticipado",
  VENCIDO: "Vencido",
};
/* Implementación vs recurrencia (2026-12-11, cambio 3 de Finanzas): las dos se distinguen a la vista. Los valores de la
   base no cambian (RECURRENTE / PROYECTO); solo cómo se dicen. */
export const MODALIDAD_LABEL: Record<string, string> = {
  RECURRENTE: "Recurrencia (cobro mensual)",
  PROYECTO: "Implementación (proyecto con fin)",
};
/** El chip corto de la cabecera del servicio. */
export const MODALIDAD_CORTA: Record<string, string> = {
  RECURRENTE: "Recurrencia",
  PROYECTO: "Implementación",
};
export const ESTADO_SERVICIO_LABEL: Record<string, string> = {
  ACTIVO: "Activo",
  FINALIZADO: "Finalizado",
  PAUSADO: "Pausado",
};
export const BITACORA_TIPO_LABEL: Record<string, string> = {
  LLAMADA: "Llamada",
  CORREO: "Correo",
  NOTA: "Nota",
  ACTUALIZACION_IA: "Sistema",
};

// Clases repetidas de formularios (mismo look que marketing/*Client).
export const INPUT_CLS =
  "w-full px-3 py-2 text-sm bg-surface border border-line rounded-lg text-fg placeholder:text-fg-muted focus:outline-none focus:border-brand";
export const SELECT_CLS =
  "w-full px-3 py-2 text-sm bg-surface border border-line rounded-lg text-fg focus:outline-none focus:border-brand";
export const FILTER_SELECT_CLS =
  "text-[11px] border border-line rounded-md px-2 py-1.5 bg-surface text-fg focus:outline-none focus:border-brand";
export const LABEL_CLS = "block text-[11px] font-medium text-fg-muted mb-1";
