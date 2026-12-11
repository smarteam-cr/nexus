/**
 * lib/conector-claude/estado-del-proyecto.test.ts — cómo dice `estado_del_proyecto` el avance, la salud, lo vendido y lo
 * de HubSpot (./estado-del-proyecto.ts). Puro: sin base.
 */
import { describe, expect, it } from "vitest";
import type { ProjectSummary } from "@/lib/portfolio/summary";
import { loVendidoDe } from "@/lib/timeline/lo-vendido";
import { HS_STATUS_LABEL } from "@/components/cs/dashboard/chart-theme";
import { ESTADO_EN_HUBSPOT, SALUD, avanceDelCronograma, deHubspot, loVendidoParaClaude, saludDelProyecto } from "./estado-del-proyecto";

describe("los rótulos son los de Nexus", () => {
  it("el estado en HubSpot dice lo mismo que el tablero de Éxito del cliente", () => {
    expect(ESTADO_EN_HUBSPOT).toEqual(Object.fromEntries(Object.entries(HS_STATUS_LABEL).map(([k, v]) => [k, v.toLowerCase()])));
  });
  it("la salud, la de Nexus en minúscula", () => {
    expect(SALUD.EN_FRICCION).toBe("en fricción");
  });
});

function resumen(cambios: Partial<ProjectSummary> = {}): ProjectSummary {
  return {
    progress: { phasesDone: 2, phasesTotal: 5, tasksDone: 10, tasksTotal: 30, pct: 33 },
    overduePhases: 1,
    overdueTasks: 4,
    worstDaysLate: 12,
    worstOverduePhase: { name: "Configuración", daysLate: 12 },
    stalled: false,
    daysSinceActivity: 3,
    weakBaseline: false,
    hasBaseline: true,
    scope: { measurable: true, addedPhases: 0, addedTasks: 0, weeksDelta: 0, attenuated: false, exceeded: false },
    closing: { projectedISO: "2027-02-10T00:00:00.000Z", promisedISO: "2027-01-27T00:00:00.000Z", driftDays: 14 },
    health: { derived: "EN_FRICCION", override: null, resolved: "EN_FRICCION", source: "derived" },
    scheduleAlarmsActive: true,
    stage: null,
    stageAlarms: [],
    riskCandidate: false,
    ...cambios,
  } as ProjectSummary;
}

describe("el avance del cronograma", () => {
  it("dice el avance, el atraso con la peor fase y el cierre contra la promesa", () => {
    expect(avanceDelCronograma(resumen())).toEqual({
      avance: "33% (2 de 5 fases y 10 de 30 tareas hechas)",
      atraso: { fasesAtrasadas: 1, tareasAtrasadas: 4, peorFase: "Configuración, 12 días tarde" },
      cierreProyectado: "2027-02-10",
      cierrePrometido: "2027-01-27",
      corrimientoDesdeLaPromesa: "+14 días",
    });
  });

  it("sin las alarmas de cronograma (etapa temprana), no dice atraso; sin línea base, lo dice", () => {
    const a = avanceDelCronograma(resumen({ scheduleAlarmsActive: false, hasBaseline: false, closing: { projectedISO: null, promisedISO: null, driftDays: null } }));
    expect(a).not.toHaveProperty("atraso");
    expect(a?.lineaBase).toContain("sin línea base");
  });

  it("sin fases ni tareas: null", () => {
    expect(avanceDelCronograma(resumen({ progress: { phasesDone: 0, phasesTotal: 0, tasksDone: 0, tasksTotal: 0, pct: 0 } }))).toBeNull();
  });

  it("el alcance que creció, solo si se puede medir", () => {
    const a = avanceDelCronograma(resumen({ scope: { measurable: true, addedPhases: 1, addedTasks: 6, weeksDelta: 2, attenuated: false, exceeded: true } }));
    expect(a?.alcance).toBe("creció: 1 fases y 6 tareas más, 2 semanas");
  });
});

describe("la salud", () => {
  it("la calculada, y la que propone el vigía aparte, sin confirmarla", () => {
    expect(saludDelProyecto(resumen({ riskCandidate: true }), "EN_RIESGO")).toEqual({
      salud: "en fricción (la calcula Nexus)",
      saludPropuesta: "en riesgo: 1 fase vencida: «Configuración» va 12 días tarde (la propone el vigía; falta que el CSE la confirme)",
    });
  });

  it("la propuesta no sale si la pantalla no la muestra: la salud ya se fijó a mano, o la señal ya no está", () => {
    const fijada = resumen({ riskCandidate: true, health: { derived: "EN_FRICCION", override: "SALUDABLE", resolved: "SALUDABLE", source: "override" } });
    expect(saludDelProyecto(fijada, "EN_RIESGO")).toEqual({ salud: "saludable (la fijó una persona)" });
    expect(saludDelProyecto(resumen({ riskCandidate: false }), "EN_RIESGO")).toEqual({ salud: "en fricción (la calcula Nexus)" });
  });

  it("la que fijó una persona se dice como tal", () => {
    const s = resumen({ health: { derived: "SALUDABLE", override: "PAUSADO", resolved: "PAUSADO", source: "override" } });
    expect(saludDelProyecto(s, null)).toEqual({ salud: "pausado (la fijó una persona)" });
  });
});

describe("lo vendido", () => {
  it("semanas, horas, fecha y las actividades de cada caso, con su origen y sin dinero", () => {
    // Con montos colados en cada nivel (como si alguien los sumara a lo vendido): no pueden salir.
    const lv = loVendidoDe({
      limites: { fechaLimite: null, duracionVendidaSemanas: 8, horasVendidas: 60, propuestos: null, conSemanaCero: true, monto: 98761 } as never,
      propuesta: { id: "p1", nombre: "Propuesta CRM", publicada: true, precio: 98762 } as never,
      casos: [{ titulo: "Embudo de ventas", precio: 98763, actividades: [{ nombre: "Configurar el pipeline", veces: 2, conElCliente: 4, internas: 6, valor: 98764 }] }] as never,
    });
    const r = loVendidoParaClaude(lv);
    expect(r).toMatchObject({
      semanas: "8 (sin la Semana 0), confirmado",
      horas: "60, confirmado",
      propuesta: "Propuesta CRM",
      casosDeUso: [{ caso: "Embudo de ventas", actividades: ["Configurar el pipeline ×2: 4 h con el cliente, 6 h internas"] }],
      horasDeLasActividades: "4 h con el cliente y 6 h internas",
    });
    expect(JSON.stringify(r)).not.toMatch(/\$|USD|monto|precio|9876/i);
  });

  it("sin nada vendido: null", () => {
    expect(loVendidoParaClaude(loVendidoDe({ limites: null, propuesta: null, casos: [] }))).toBeNull();
  });
});

describe("lo de HubSpot", () => {
  it("sin los campos vacíos, el estado en palabras y lo propuesto marcado como tal", () => {
    expect(
      deHubspot({
        hubspotPipelineName: "Customer Success CRM",
        hubspotPipelineStageLabel: "Configuración",
        hubspotEtapaDesde: new Date("2026-11-20T15:00:00Z"),
        hubspotStatus: "blocked",
        hubspotPriority: null,
        hubspotBlockReason: "Esperando al cliente",
        hubspotBlockDetail: "Faltan los accesos al ERP",
        hubspotAdoptionState: null,
        hubspotOwnerName: "Valentina",
        estadoPropuesto: "delayed",
        estadoPropuestoMotivo: null,
      }),
    ).toEqual({
      pipeline: "Customer Success CRM",
      etapa: "Configuración (desde 2026-11-20)",
      estado: "bloqueado",
      bloqueo: "Esperando al cliente: Faltan los accesos al ERP",
      encargado: "Valentina",
      estadoPropuesto: "retrasado (Nexus lo propone; nadie lo aceptó todavía)",
    });
  });
});
