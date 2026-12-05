/** lib/plantillas/fechas.ts — «5 dic 2026», en Costa Rica (las pantallas de plantillas y documentos subidos). PURO. */
const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

export function fechaCorta(d: Date | string): string {
  const f = new Date(d);
  if (Number.isNaN(f.getTime())) return "";
  const [y, m, dia] = f.toLocaleDateString("en-CA", { timeZone: "America/Costa_Rica" }).split("-").map(Number);
  return `${dia} ${MESES[m - 1]} ${y}`;
}
