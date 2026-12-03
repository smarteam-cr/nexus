/**
 * lib/landing/inversion-editor.ts — lo que el EDITOR de la Inversión deja elegir, y dónde (2026-12-02).
 *
 * Pedido de Elías (2 dic): «las licencias y la tabla de inversión deberían poder configurarse con todas las opciones
 * desde Nexus. Si es anual, etc. Para no recurrir a Claude, sino que desde la interfaz funcione excelente».
 *
 * Vive acá y no en el componente por el mismo motivo que `inversion.ts`: la suite unit solo mira `lib/**`, y la promesa
 * («todo lo que decide lo que se pinta se puede cambiar en la pantalla») se cumple o no con una lista que una prueba
 * puede recorrer. `INVENTARIO` es esa lista: cada campo que decide lo que ve el cliente, y con qué se cambia.
 *
 * ⚠ Nada de esto cambia CÓMO se lee una línea (eso es `inversion.ts`). Elegir una opción escribe el mismo campo que
 * antes escribían la siembra, el `<select>` nativo o un agente; lo publicado no se toca.
 */
import type { OpcionDeLista } from "@/lib/ui/opciones";
import { HUBSPOT_HUB_SLUGS, labelForTag, normalizeTag } from "@/lib/tags/catalog";
import { TASA_IVA_CR, type ModoIva } from "./iva";
import {
  conRecurrenciaPorDefecto,
  type Cadencia,
  type InversionData,
  type LineaInversion,
  type SinCosto,
} from "./inversion";

/** Cada cuánto se cobra la línea (`recurrencia`). */
export const OPCIONES_DE_CADENCIA: readonly (OpcionDeLista & { value: Cadencia })[] = [
  { value: "unica", label: "cobro único" },
  { value: "mensual", label: "mensual", hint: "Se cobra todos los meses" },
  { value: "anual", label: "anual", hint: "El monto ya es por año" },
];

/** Si la línea se cobra (`sinCosto`). `con-precio` borra la key: lo que no la trae se ve como siempre. */
export const CON_PRECIO = "con-precio";
export const OPCIONES_DE_COSTO: readonly OpcionDeLista[] = [
  { value: CON_PRECIO, label: "con precio" },
  { value: "bonificado" satisfies SinCosto, label: "bonificado", hint: "Suma cero y dice «Bonificado»" },
  { value: "sin-costo" satisfies SinCosto, label: "sin costo", hint: "Suma cero y dice «Sin costo»" },
];

/** El IVA de la sección (`iva`). «Sin IVA» borra la key. */
export const OPCIONES_DE_IVA: readonly (OpcionDeLista & { value: ModoIva })[] = [
  { value: "sin", label: "Sin IVA" },
  { value: "mas", label: `+ IVA (${TASA_IVA_CR}%)`, hint: "Los montos no lo traen" },
  { value: "incluido", label: `IVA incluido (${TASA_IVA_CR}%)`, hint: "Los montos ya lo traen" },
];

/** Las monedas frecuentes del negocio. Cualquier otra entra por «Otra moneda…». */
export const MONEDAS_FRECUENTES = ["USD", "CRC", "MXN", "COP", "PEN", "CLP", "GTQ", "DOP", "EUR"] as const;
export const SIN_MONEDA = "__sin";
export const OTRA_MONEDA = "__otra";

/** Las opciones de moneda: la declarada primero si no es frecuente (así nunca desaparece de la lista). */
export function opcionesDeMoneda(actual: string | null | undefined): OpcionDeLista[] {
  const a = (actual ?? "").trim().toUpperCase();
  const codigos = [...new Set([...(a ? [a] : []), ...MONEDAS_FRECUENTES])];
  return [
    { value: SIN_MONEDA, label: "— elegir —" },
    ...codigos.map((c) => ({ value: c, label: c })),
    { value: OTRA_MONEDA, label: "Otra moneda…", hint: "Escribe el código (ej. BRL)" },
  ];
}

/** Un código de moneda escrito a mano: 3 letras, en mayúscula. null = no se entiende (no se guarda). */
export function codigoDeMoneda(v: string): string | null {
  const c = v.trim().toUpperCase();
  return /^[A-Z]{3}$/.test(c) ? c : null;
}

/** El Hub que factura la línea (`hub`): decide el ícono y entra en «Sin línea propia» del asistente. */
export const SIN_HUB = "__sin";
export function opcionesDeHub(): OpcionDeLista[] {
  return [
    { value: SIN_HUB, label: "Sin Hub", hint: "Otro proveedor o línea libre: sin ícono" },
    ...HUBSPOT_HUB_SLUGS.map((s) => ({ value: s, label: labelForTag(s) })),
  ];
}
export function valorDeHub(l: LineaInversion | null | undefined): string {
  const h = (l?.hub ?? "").trim();
  return h ? normalizeTag(h) ?? h : SIN_HUB;
}

export type GrupoDeLaInversion = "lineas" | "licencias";

/**
 * ¿Esta línea se puede pasar al otro grupo? No la que cobra un caso de la preventa (`caso`): «Enviar a la propuesta» la
 * busca en servicios y, si no la encuentra, la vuelve a crear — el caso quedaría cobrado dos veces (revisión del 2 dic).
 */
export function sePuedeMover(l: LineaInversion | null | undefined): boolean {
  return !!l && !(l.caso ?? "").trim();
}

/**
 * Pasa una línea de servicios a licencias o al revés (nunca la de un caso: `sePuedeMover`). La cadencia viaja ESCRITA: el default cambia por grupo
 * (servicios = cobro único, licencias = mensual), así que una implementación movida a licencias sin su `recurrencia`
 * se volvería mensual sola. Se escribe la que tenía en su grupo de origen.
 */
export function moverLinea<T extends InversionData>(data: T, desde: GrupoDeLaInversion, i: number): T {
  const hacia: GrupoDeLaInversion = desde === "lineas" ? "licencias" : "lineas";
  const origen = conRecurrenciaPorDefecto(desde, data[desde]);
  const linea = origen[i];
  if (!linea || !sePuedeMover(linea)) return data;
  return {
    ...data,
    [desde]: (data[desde] ?? []).filter((_, j) => j !== i),
    [hacia]: [...(data[hacia] ?? []), linea],
  };
}

/**
 * EL INVENTARIO: cada campo que decide lo que se pinta, y con qué se cambia en el editor. La prueba
 * (`inversion-editor.test.ts`) verifica que cada uno se escriba de verdad desde el componente.
 *  · `donde`: el archivo de components/landing que lo escribe.
 *  · `interno`: no llega al cliente (`sinLoInterno`), pero igual se edita.
 *  · `derivado`: no se escribe a mano porque sale de otra cosa (se dice de qué).
 */
export interface CampoDelInventario {
  campo: string;
  nivel: "linea" | "seccion";
  control: string;
  donde: "sections-website.tsx" | "inversion-costo.tsx";
  interno?: boolean;
  derivado?: string;
}

export const INVENTARIO: readonly CampoDelInventario[] = [
  // ── cada línea ──
  { campo: "concepto", nivel: "linea", control: "texto en la fila", donde: "sections-website.tsx" },
  { campo: "detalle", nivel: "linea", control: "texto en la fila", donde: "sections-website.tsx" },
  { campo: "monto", nivel: "linea", control: "importe a la derecha", donde: "sections-website.tsx" },
  { campo: "cantidad", nivel: "linea", control: "«1 ×»", donde: "sections-website.tsx" },
  { campo: "precioUnitario", nivel: "linea", control: "precio de lista", donde: "sections-website.tsx" },
  { campo: "precioAnual", nivel: "linea", control: "precio anual (mensual con contrato anual)", donde: "sections-website.tsx" },
  { campo: "descuento", nivel: "linea", control: "dcto (15% o $200)", donde: "sections-website.tsx" },
  { campo: "recurrencia", nivel: "linea", control: "selector de cadencia", donde: "sections-website.tsx" },
  { campo: "sinCosto", nivel: "linea", control: "selector con precio / bonificado / sin costo", donde: "sections-website.tsx" },
  { campo: "activa", nivel: "linea", control: "check de la fila", donde: "sections-website.tsx" },
  { campo: "hub", nivel: "linea", control: "selector del Hub (licencias)", donde: "sections-website.tsx" },
  { campo: "costoLista", nivel: "linea", control: "interno · lo que se le paga", donde: "inversion-costo.tsx", interno: true },
  { campo: "costoMoneda", nivel: "linea", control: "interno · moneda del costo", donde: "inversion-costo.tsx", interno: true },
  { campo: "costoCada", nivel: "linea", control: "interno · selector al mes / al año / una vez", donde: "inversion-costo.tsx", interno: true },
  { campo: "quienFactura", nivel: "linea", control: "interno · selector de quién la factura", donde: "inversion-costo.tsx", interno: true },
  // ── la sección ──
  { campo: "moneda", nivel: "seccion", control: "selector «Montos en» + otra moneda", donde: "sections-website.tsx" },
  { campo: "iva", nivel: "seccion", control: "selector del IVA", donde: "sections-website.tsx" },
  { campo: "contrato", nivel: "seccion", control: "Mensual / Anual", donde: "sections-website.tsx" },
  { campo: "tipoDeCambio", nivel: "seccion", control: "1 USD = …", donde: "sections-website.tsx", interno: true },
  { campo: "nota", nivel: "seccion", control: "nota al pie", donde: "sections-website.tsx" },
  { campo: "notaLicencias", nivel: "seccion", control: "nota de las licencias", donde: "sections-website.tsx" },
  { campo: "extras", nivel: "seccion", control: "tarjetas de opcionales", donde: "sections-website.tsx" },
];

/** Lo que NO se edita a mano, y por qué (para que nadie lo «arregle» poniéndole un control). */
export const NO_SE_EDITAN: Readonly<Record<string, string>> = {
  caso: "Identidad: la línea cobra un caso de la preventa; lo escribe «Enviar a la propuesta».",
  minimo: "Sale de horas × tarifa del caso; el editor lo muestra y avisa si el monto queda por debajo.",
  recurrentes: "Shape viejo: `adoptarRecurrentes` lo baja a licencias al primer guardado.",
  licenciasHubspot: "Shape viejo de HubSpot: `adoptarShapeNuevo` lo proyecta a líneas.",
  implementacion: "Shape viejo de HubSpot: `adoptarShapeNuevo` lo proyecta a líneas.",
  anchoRecurrente: "Era del card «Recurrente mensual», retirado el 2026-08-14: ya no se pinta.",
};
