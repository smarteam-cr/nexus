/**
 * lib/landing/chip-de-estado.ts — el COLOR de un chip del aspecto editorial del motor de documentos (2026-12-04, el diseño
 * de la integración aprobado en Claude Design). PURO: lo usan la tabla del motor (`FormaDeTabla.chips`), la portada navy y
 * sus pruebas.
 *
 *   · `tonoDelEstado` — un chip de estado escrito por la IA o por una persona («Pendiente», «Roto: no existe», «Entregado»,
 *     «Solo el contacto»): rojo lo que hoy no funciona o falta, verde lo que ya está, ámbar todo lo demás (a medias, por
 *     construir, por validar). El texto manda: no hay enum, porque la celda es texto libre.
 *   · `tonosDeLosChipsDeSistemas` — el color de cada sistema en los chips de la portada: HubSpot siempre su naranja, «API de
 *     Smarteam» (lo nuestro, en medio) en blanco, y los demás, en orden, con la misma paleta que las cajas de los diagramas.
 */

export type TonoDeEstado = "rojo" | "ambar" | "verde";

const sinAcentos = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

const ROJO = /\b(roto|rota|no existe|no manda|no funciona|no llega|pendiente|falta|bloquea|no se aprueba|sin conexion|no hay)\b/;
const VERDE = /\b(listo|lista|entregad[oa]|hech[oa]|funciona|se aprueba|aprobad[oa]|confirmad[oa]|en vivo|ya existe|ok)\b/;

/** El tono de un chip de estado, por su texto. Vacío o «—» = ámbar (nadie lo dijo). */
export function tonoDelEstado(texto: string): TonoDeEstado {
  const t = sinAcentos(texto);
  // «No funciona» y «no existe» ganan a «funciona» y «existe»: el rojo se mira primero.
  if (ROJO.test(t)) return "rojo";
  if (VERDE.test(t)) return "verde";
  return "ambar";
}

export type TonoDeSistema = "hubspot" | "propio" | "s1" | "s2" | "s3" | "s4" | "s5";

const esHubspot = (s: string) => /hub\s*spot/i.test(s);
const esPropio = (s: string) => /smarteam/i.test(s);

/** El tono de cada chip de sistema, en el orden dado. Ver el encabezado. */
export function tonosDeLosChipsDeSistemas(chips: readonly string[]): TonoDeSistema[] {
  const ciclo: TonoDeSistema[] = ["s1", "s2", "s3", "s4", "s5"];
  let i = 0;
  return chips.map((c) => {
    if (esHubspot(c)) return "hubspot";
    if (esPropio(c)) return "propio";
    return ciclo[i++ % ciclo.length];
  });
}

/**
 * Separa la FECHA de los chips: el primero que cumple `patron` (regex sin barras, sin distinguir mayúsculas) sale del
 * renglón y devuelve su valor (lo que va después de «:», o el chip entero). Un patrón inválido no separa nada.
 */
export function separarLaFecha(chips: readonly string[], patron: string | undefined): { fecha: string | null; resto: string[] } {
  if (!patron) return { fecha: null, resto: [...chips] };
  let re: RegExp;
  try {
    re = new RegExp(patron, "i");
  } catch {
    return { fecha: null, resto: [...chips] };
  }
  const i = chips.findIndex((c) => re.test(c));
  if (i < 0) return { fecha: null, resto: [...chips] };
  const chip = chips[i];
  const dos = chip.indexOf(":");
  const fecha = (dos >= 0 ? chip.slice(dos + 1) : chip).trim();
  return { fecha: fecha || chip.trim(), resto: chips.filter((_, j) => j !== i) };
}

/** Parte una cita en lo citado y quién la dijo: «…» — Nombre, rol, mes. Sin raya, todo es cita. */
export function partirLaCita(texto: string): { cita: string; quien: string } {
  const t = texto.trim();
  const m = t.match(/^([\s\S]*?[»"”])\s*[—–-]\s*(.+)$/);
  if (m) return { cita: m[1].trim(), quien: m[2].trim() };
  const raya = t.lastIndexOf(" — ");
  if (raya > 0) return { cita: t.slice(0, raya).trim(), quien: t.slice(raya + 3).trim() };
  return { cita: t, quien: "" };
}
