/**
 * lib/conector-claude/estado-del-proyecto.ts — cómo se dice el estado de un proyecto en la herramienta
 * `estado_del_proyecto` (2026-12-11). PURO (la prueba es ./estado-del-proyecto.test.ts); la lectura está en
 * ./proyecto-server.ts.
 *
 * Todo sale de lo que Nexus ya calcula, sin una regla nueva: el avance, el atraso, el cierre y la salud, del resumen de
 * la cartera (`computeProjectSummary`, lib/portfolio/summary.ts); lo vendido, de `cargarLoVendido`
 * (lib/timeline/lo-vendido-server.ts); la etapa y el estado, del espejo de HubSpot. Aquí solo se dice en palabras y sin
 * campos vacíos, para que la respuesta pese poco.
 */
import type { ProjectSummary } from "@/lib/portfolio/summary";
import type { LoVendido } from "@/lib/timeline/lo-vendido";
import { horasDeLosCasos, hayLoVendido } from "@/lib/timeline/lo-vendido";
import { diaDeCostaRica } from "@/lib/notas/reglas";
import { NOMBRE_DE_LA_SALUD, estadoDeLaPropuesta, razonDelRiesgo, type Salud } from "@/lib/cs/propuestas-del-vigia";

/**
 * `hs_status` del objeto Proyectos de HubSpot, en palabras: los rótulos del tablero de Éxito del cliente
 * (`HS_STATUS_LABEL`, components/cs/dashboard/chart-theme.ts), en minúscula. Vive aquí porque lib no importa de
 * components; ./estado-del-proyecto.test.ts falla si los dos se separan.
 */
export const ESTADO_EN_HUBSPOT: Record<string, string> = {
  on_track: "a tiempo",
  delayed: "retrasado",
  blocked: "bloqueado",
  completed: "completado",
  on_hold: "en pausa",
  at_risk: "en riesgo",
};

/** La salud del proyecto (`ProjectHealth`), en palabras: el rótulo único de Nexus (`NOMBRE_DE_LA_SALUD`), en minúscula. */
export const SALUD: Record<string, string> = Object.fromEntries(Object.entries(NOMBRE_DE_LA_SALUD).map(([k, v]) => [k, v.toLowerCase()]));

const dia = (iso: string | null | undefined) => (iso ? iso.slice(0, 10) : null);

/** El avance y el atraso del cronograma, en pocas palabras. null sin cronograma. */
export function avanceDelCronograma(s: ProjectSummary): Record<string, unknown> | null {
  const p = s.progress;
  if (!p.phasesTotal && !p.tasksTotal) return null;
  const atraso =
    s.scheduleAlarmsActive && (s.overduePhases || s.overdueTasks)
      ? {
          fasesAtrasadas: s.overduePhases,
          tareasAtrasadas: s.overdueTasks,
          ...(s.worstOverduePhase ? { peorFase: `${s.worstOverduePhase.name}, ${s.worstOverduePhase.daysLate} días tarde` } : {}),
        }
      : null;
  const cierre = s.closing;
  return {
    avance: `${p.pct}% (${p.phasesDone} de ${p.phasesTotal} fases y ${p.tasksDone} de ${p.tasksTotal} tareas hechas)`,
    ...(atraso ? { atraso } : {}),
    ...(cierre.projectedISO ? { cierreProyectado: dia(cierre.projectedISO) } : {}),
    ...(cierre.promisedISO ? { cierrePrometido: dia(cierre.promisedISO) } : {}),
    ...(cierre.driftDays ? { corrimientoDesdeLaPromesa: `${cierre.driftDays > 0 ? "+" : ""}${cierre.driftDays} días` } : {}),
    ...(!s.hasBaseline ? { lineaBase: "sin línea base: el cronograma todavía no es una promesa al cliente" } : {}),
    ...(s.scope.measurable && s.scope.exceeded
      ? { alcance: `creció: ${s.scope.addedPhases} fases y ${s.scope.addedTasks} tareas más, ${s.scope.weeksDelta} semanas${s.scope.attenuated ? " (la línea base era débil: puede ser detalle y no trabajo nuevo)" : ""}` }
      : {}),
    ...(s.stalled ? { sinMovimiento: `${s.daysSinceActivity ?? "varios"} días sin avance anotado` } : {}),
    ...(s.stageAlarms.length ? { alarmas: s.stageAlarms.map((a) => `${a.label} (${a.days} días)`) } : {}),
  };
}

/**
 * La salud: la que fijó una persona o la que deriva Nexus, y si el vigía propone otra. La propuesta sale solo si la
 * pantalla de Propuestas del vigía también la muestra (`estadoDeLaPropuesta` = vigente: nadie fijó la salud y la señal
 * sigue), con el motivo armado con las señales de HOY (`razonDelRiesgo`), no el que el vigía guardó al proponer.
 */
export function saludDelProyecto(s: ProjectSummary, propuesta: Salud | null): Record<string, unknown> {
  const h = s.health;
  const vigente = estadoDeLaPropuesta({ propuesta, saludFijada: h.override as Salud | null, riskCandidate: s.riskCandidate }) === "vigente";
  return {
    salud: `${SALUD[h.resolved] ?? h.resolved.toLowerCase()}${h.source === "override" ? " (la fijó una persona)" : " (la calcula Nexus)"}`,
    ...(vigente && propuesta ? { saludPropuesta: `${SALUD[propuesta]}: ${razonDelRiesgo(s)} (la propone el vigía; falta que el CSE la confirme)` } : {}),
  };
}

/** Lo vendido, en palabras y sin dinero (solo semanas, horas, la fecha límite y las actividades de cada caso). */
export function loVendidoParaClaude(lv: LoVendido): Record<string, unknown> | null {
  if (!hayLoVendido(lv)) return null;
  const origen = (o: "confirmado" | "propuesto") => (o === "confirmado" ? "confirmado" : "propuesto por la IA del handoff, sin confirmar");
  const h = horasDeLosCasos(lv.casos);
  return {
    ...(lv.semanas ? { semanas: `${lv.semanas.valor}${lv.conSemanaCero ? " (sin la Semana 0)" : ""}, ${origen(lv.semanas.origen)}` } : {}),
    ...(lv.horas ? { horas: `${lv.horas.valor}, ${origen(lv.horas.origen)}` } : {}),
    ...(lv.fecha ? { fechaLimite: `${dia(lv.fecha.valor)}, ${origen(lv.fecha.origen)}` } : {}),
    ...(lv.propuesta ? { propuesta: `${lv.propuesta.nombre}${lv.propuesta.publicada ? "" : " (sin publicar)"}` } : {}),
    ...(lv.casos.length
      ? {
          casosDeUso: lv.casos.map((c) => ({
            caso: c.titulo,
            actividades: c.actividades.map((a) => `${a.nombre}${a.veces > 1 ? ` ×${a.veces}` : ""}: ${a.conElCliente} h con el cliente, ${a.internas} h internas`),
          })),
          horasDeLasActividades: `${h.conElCliente} h con el cliente y ${h.internas} h internas`,
        }
      : {}),
  };
}

/** La etapa y el estado del proyecto en HubSpot (el espejo que guarda Nexus), sin los campos vacíos. */
export function deHubspot(p: {
  hubspotPipelineName: string | null;
  hubspotPipelineStageLabel: string | null;
  hubspotEtapaDesde: Date | null;
  hubspotStatus: string | null;
  hubspotPriority: string | null;
  hubspotBlockReason: string | null;
  hubspotBlockDetail: string | null;
  hubspotAdoptionState: string | null;
  hubspotOwnerName: string | null;
  estadoPropuesto: string | null;
  estadoPropuestoMotivo: string | null;
}): Record<string, unknown> {
  return {
    ...(p.hubspotPipelineName ? { pipeline: p.hubspotPipelineName } : {}),
    ...(p.hubspotPipelineStageLabel ? { etapa: `${p.hubspotPipelineStageLabel}${p.hubspotEtapaDesde ? ` (desde ${diaDeCostaRica(p.hubspotEtapaDesde)})` : ""}` } : {}),
    ...(p.hubspotStatus ? { estado: ESTADO_EN_HUBSPOT[p.hubspotStatus] ?? p.hubspotStatus } : {}),
    ...(p.hubspotPriority ? { prioridad: p.hubspotPriority } : {}),
    ...(p.hubspotBlockReason ? { bloqueo: `${p.hubspotBlockReason}${p.hubspotBlockDetail ? `: ${p.hubspotBlockDetail.slice(0, 400)}` : ""}` } : {}),
    ...(p.hubspotAdoptionState ? { adopcion: p.hubspotAdoptionState } : {}),
    ...(p.hubspotOwnerName ? { encargado: p.hubspotOwnerName } : {}),
    ...(p.estadoPropuesto ? { estadoPropuesto: `${ESTADO_EN_HUBSPOT[p.estadoPropuesto] ?? p.estadoPropuesto}${p.estadoPropuestoMotivo ? `: ${p.estadoPropuestoMotivo.slice(0, 300)}` : ""} (Nexus lo propone; nadie lo aceptó todavía)` } : {}),
  };
}
