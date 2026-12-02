/**
 * lib/exploraciones/minutas-de-la-preventa.ts — las minutas de las reuniones más recientes DE LA PREVENTA. SERVIDOR.
 *
 * Salió de personalizar-caso.ts (décima vuelta, 2026-11-08) para que la usen también el agente que ordena los casos
 * (orden-de-los-casos.ts) y el de «Mejorar con IA» de las actividades (mejorar-actividades.ts), sin importar uno del otro.
 *
 * ⛔ Invariante 1: las reuniones salen de `reunionesDeLaExploracion`, que las toma del chokepoint de sesiones de su empresa.
 */
import "server-only";
import { prisma } from "@/lib/db/prisma";
import type { EstadoDeExploracion } from "./contenido";
import { diaConAnio } from "./fechas";
import { reunionesDeLaExploracion } from "./fuentes";
import { claveDeReunion } from "./guia";
import { leerLoLeido } from "./lo-leido";
import { reunionesConElDemoPrimero, ROTULO_DEL_DEMO } from "@/lib/casos-de-uso/reglas-de-la-sugerencia";
import type { FilaDeExploracion } from "./servidor";

/** Cuántas reuniones recientes lee y cuánto de cada minuta: alcanza para el contexto sin inflar el pedido. */
const REUNIONES_QUE_LEE = 6;
const LARGO_DE_UNA_MINUTA = 1500;
/** El demo va con más de su minuta: es lo que el cliente vio. */
const LARGO_DE_LA_MINUTA_DEL_DEMO = 3000;

/** Lo de la fila que hace falta para saber cuáles son las reuniones de la preventa. */
export type FilaParaLasReuniones = Pick<FilaDeExploracion, "id" | "clientId" | "projectId" | "createdAt" | "test">;

/**
 * Las minutas de las reuniones más recientes DE LA PREVENTA, con la misma regla con que la preventa decide cuáles son
 * suyas (`reunionesDeLaExploracion`, que las toma del chokepoint de sesiones: invariante 1): las de sus sesiones y, en un
 * prospecto, las que entraron solas. Sin las de puertas adentro, sin las que se sacaron ni las de antes que ya no son de
 * ninguna sesión (revisión del 2026-11-08: antes se tomaban las 6 últimas de la empresa, y en un cliente con Customer
 * Success activo entraban sus seguimientos semanales).
 */
export async function minutasRecientes(fila: FilaParaLasReuniones, estado: EstadoDeExploracion): Promise<string> {
  const fuera = new Set(estado.contenido.fuera);
  const todas = await reunionesDeLaExploracion({
    exploracionId: fila.id,
    clientId: fila.clientId,
    projectId: fila.projectId,
    creadaEn: fila.createdAt,
    propuesta: estado.propuesta,
    leido: leerLoLeido(fila.test),
    sesiones: estado.contenido.sesiones,
    fuera: estado.contenido.fuera,
    elegidas: estado.contenido.reunionesElegidas,
  }).catch(() => []);
  const candidatas = todas.filter((r) => r.origen === "meet" && !r.legado && !r.puertasAdentro && !fuera.has(claveDeReunion(r)));
  if (!candidatas.length) return "";
  /* Los participantes, para reconocer el demo de HubSpot (2026-12-02). Son reuniones que ya salieron del chokepoint:
     esto solo les lee una columna más. */
  const conParticipantes = await prisma.firefliesSession
    .findMany({ where: { id: { in: candidatas.map((r) => r.id) } }, select: { id: true, participants: true } })
    .catch(() => []);
  const participantes = new Map(conParticipantes.map((s) => [s.id, s.participants]));
  const reuniones = reunionesConElDemoPrimero(candidatas, participantes, REUNIONES_QUE_LEE);
  const minutas = await prisma.sessionMinute
    .findMany({ where: { sessionId: { in: reuniones.map((x) => x.reunion.id) } }, select: { sessionId: true, summary: true } })
    .catch(() => []);
  return reuniones
    .map((x) => ({ ...x, m: minutas.find((m) => m.sessionId === x.reunion.id)?.summary?.trim() }))
    .filter((x) => x.m)
    .map(
      (x) =>
        `- ${x.demo ? `${ROTULO_DEL_DEMO} ` : ""}${x.reunion.titulo} (${diaConAnio(x.reunion.fecha)}): ${x.m!.slice(0, x.demo ? LARGO_DE_LA_MINUTA_DEL_DEMO : LARGO_DE_UNA_MINUTA)}`,
    )
    .join("\n");
}
