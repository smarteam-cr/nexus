/**
 * lib/timeline/foto-publicada.ts — ¿lo que el cliente ve del cronograma tiene tareas? PURO.
 *
 * Total Finco (2 dic 2026): el cronograma se subió al cliente solo con sus fases y quedó sin ningún botón para generar
 * las tareas («Generar cronograma» pedía nunca publicado; «Regenerar todo», tareas de la IA). Lo que se cuida al
 * esconder «Generar» es lo que el CLIENTE ya ve: fechas y avance de tareas. Si la foto publicada no tiene ninguna
 * tarea, no hay nada que cuidar y «Generar» vuelve a salir.
 *
 * Se mira la FOTO (`ProjectTimeline.publishedSnapshot`), no las tareas en pantalla: si el CSE borra las tareas de un
 * cronograma que el cliente ve con tareas, el botón NO vuelve (revisión del 2 dic). La pantalla
 * (CronogramaCanvas, vía GET /timeline) y el chat (lib/asistente/contexto.ts) deciden con esta misma función.
 */

/** ¿La foto publicada no tiene ninguna tarea? Una foto que no se sabe leer cuenta como CON tareas (no se arriesga). */
export function fotoPublicadaSinTareas(snapshot: unknown): boolean {
  if (snapshot == null || typeof snapshot !== "object") return false;
  const fases = (snapshot as { phases?: unknown }).phases;
  if (!Array.isArray(fases)) return false;
  return fases.every((f) => {
    if (f == null || typeof f !== "object") return false;
    const tareas = (f as { tasks?: unknown }).tasks;
    return tareas == null || (Array.isArray(tareas) && tareas.length === 0);
  });
}

/**
 * ¿El cronograma está publicado con algo que cuidar? Publicado alguna vez Y con tareas en lo que ve el cliente. Sin
 * esto, «Generar cronograma» se ofrece aunque esté publicado.
 */
export function publicadoConTareas(snapshot: unknown): boolean {
  return snapshot != null && !fotoPublicadaSinTareas(snapshot);
}
