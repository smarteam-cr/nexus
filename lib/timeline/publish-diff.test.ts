/**
 * lib/timeline/publish-diff.test.ts
 *
 * Tests de suggestPublishReason — diff determinista entre el snapshot publicado y el próximo.
 */
import { test, expect } from "vitest";
import { suggestPublishReason } from "./publish-diff";
import type { ExternalTimelineData } from "@/lib/external/timeline-view-types";

const phase = (id: string, tasks: Array<{ title: string; weekIndex: number }> = []) => ({
  id, name: id, order: 0, durationWeeks: 2, startWeek: null, sessionCount: null, notes: null,
  activityType: null, tasks,
});
const part = (title: string, occurredAt: string) => ({
  kind: "ATRASO", party: "CLIENTE", title, detail: null, weeksImpact: 1, phaseId: null, occurredAt,
});
const data = (over: Partial<ExternalTimelineData> = {}): ExternalTimelineData => ({
  exists: true, anchorStartDate: "2026-06-01T00:00:00.000Z", phases: [], particularidades: [], ...over,
});

test("prev null → sin sugerencia", () => {
  expect(suggestPublishReason(null, data())).toBe("");
});

test("sin cambios → sin sugerencia", () => {
  const d = data({ phases: [phase("A", [{ title: "T1", weekIndex: 0 }])] });
  expect(suggestPublishReason(d, d)).toBe("");
});

test("tarea agregada", () => {
  const prev = data({ phases: [phase("A", [{ title: "T1", weekIndex: 0 }])] });
  const next = data({ phases: [phase("A", [{ title: "T1", weekIndex: 0 }, { title: "T2", weekIndex: 1 }])] });
  expect(suggestPublishReason(prev, next)).toBe("Se agregó 1 tarea.");
});

test("2 tareas quitadas (plural)", () => {
  const prev = data({ phases: [phase("A", [{ title: "T1", weekIndex: 0 }, { title: "T2", weekIndex: 1 }, { title: "T3", weekIndex: 2 }])] });
  const next = data({ phases: [phase("A", [{ title: "T1", weekIndex: 0 }])] });
  expect(suggestPublishReason(prev, next)).toBe("Se quitaron 2 tareas.");
});

test("particularidad visibilizada", () => {
  const prev = data({ particularidades: [] });
  const next = data({ particularidades: [part("Se atrasó la base", "2026-07-01T00:00:00.000Z")] });
  expect(suggestPublishReason(prev, next)).toBe("Se hizo visible 1 particularidad.");
});

test("particularidad ocultada", () => {
  const prev = data({ particularidades: [part("Se atrasó la base", "2026-07-01T00:00:00.000Z")] });
  const next = data({ particularidades: [] });
  expect(suggestPublishReason(prev, next)).toBe("Se ocultó 1 particularidad.");
});

test("fase agregada + anchor movido → une los tres fragmentos", () => {
  /* Agregar una fase de 2 semanas Y mover el arranque 7 días corre el cierre 21 días: desde la
     Tanda J la publicación lo dice, en vez de dejar al cliente atando cabos. */
  const prev = data({ phases: [phase("A")], anchorStartDate: "2026-06-01T00:00:00.000Z" });
  const next = data({ phases: [phase("A"), phase("B")], anchorStartDate: "2026-06-08T00:00:00.000Z" });
  expect(suggestPublishReason(prev, next)).toBe(
    "Se agregó 1 fase, se movió la fecha de arranque y se corrió la fecha de cierre 21 días.",
  );
});

/**
 * ── EL AGUJERO QUE LA TANDA J CIERRA ────────────────────────────────────────
 * Alargar una fase no cambia ids de fase, ni claves de tarea, ni el arranque: pasaba por TODOS
 * los diffs de conjunto sin dejar rastro. El CSE abría el modal con la sugerencia vacía y el
 * cliente recibía el plan corrido sin explicación.
 */
test("alargar una fase mueve el cierre — antes de la Tanda J esto devolvía \"\"", () => {
  const prev = data({ phases: [{ ...phase("A"), durationWeeks: 2 }] });
  const next = data({ phases: [{ ...phase("A"), durationWeeks: 5 }] });
  expect(suggestPublishReason(prev, next)).toBe("Se corrió la fecha de cierre 21 días.");
});

test("acortar una fase se anuncia como adelanto, no como corrimiento", () => {
  const prev = data({ phases: [{ ...phase("A"), durationWeeks: 5 }] });
  const next = data({ phases: [{ ...phase("A"), durationWeeks: 2 }] });
  expect(suggestPublishReason(prev, next)).toBe("Se adelantó la fecha de cierre 21 días.");
});

test("el MISMO día de calendario en dos ISO distintos no genera ningún fragmento", () => {
  /* La comparación era por string del ISO completo, así que un re-guardado que normalizara el
     formato inventaba «se movió la fecha de arranque» sobre un plan idéntico. */
  const prev = data({ phases: [phase("A")], anchorStartDate: "2026-06-01" });
  const next = data({ phases: [phase("A")], anchorStartDate: "2026-06-01T00:00:00.000Z" });
  expect(suggestPublishReason(prev, next)).toBe("");
});

test("una fase en PARALELO que cabe adentro del plan no mueve el cierre", () => {
  const prev = data({ phases: [{ ...phase("A"), durationWeeks: 6 }] });
  const next = data({
    phases: [{ ...phase("A"), durationWeeks: 6 }, { ...phase("B"), durationWeeks: 3, startWeek: 0 }],
  });
  // Se anuncia la fase nueva, pero NO un corrimiento que no ocurrió.
  expect(suggestPublishReason(prev, next)).toBe("Se agregó 1 fase.");
});

test("mezcla: tarea agregada + particularidad visible", () => {
  const prev = data({ phases: [phase("A", [{ title: "T1", weekIndex: 0 }])], particularidades: [] });
  const next = data({
    phases: [phase("A", [{ title: "T1", weekIndex: 0 }, { title: "T2", weekIndex: 1 }])],
    particularidades: [part("Solicitud X", "2026-07-01T00:00:00.000Z")],
  });
  expect(suggestPublishReason(prev, next)).toBe("Se agregó 1 tarea y se hizo visible 1 particularidad.");
});

/* 7 dic 2026: la línea de arriba del cronograma usa este texto para decir qué cambió desde lo publicado. Los cambios
   que no agregan ni quitan nada (el estado de una tarea, una desviación resuelta, la página) antes salían vacíos. */
test("estado de una tarea y una particularidad resuelta", () => {
  const t = (status: string) => ({ title: "T1", weekIndex: 0, status, party: "SMARTEAM" });
  const prev = data({ phases: [phase("A", [t("PENDING")])], particularidades: [{ ...part("Atraso", "2026-07-01T00:00:00.000Z"), estado: "ABIERTA" }] });
  const next = data({ phases: [phase("A", [t("DONE")])], particularidades: [{ ...part("Atraso", "2026-07-01T00:00:00.000Z"), estado: "CERRADA" }] });
  expect(suggestPublishReason(prev, next)).toBe("1 tarea cambió de estado y se actualizó 1 particularidad.");
});

test("una fase renombrada y el encabezado de la página", () => {
  const prev = data({ phases: [phase("A")] });
  const next = data({ phases: [{ ...phase("A"), name: "Diagnóstico" }], pagina: { titulo: "Plan" } });
  expect(suggestPublishReason(prev, next)).toBe("Se renombró 1 fase y cambió el encabezado de la página del cliente.");
});

test("responsable, duración y tipo de las tareas, en plural", () => {
  const t = (title: string, o: Record<string, unknown> = {}) => ({ title, weekIndex: 0, status: "PENDING", party: "SMARTEAM", ...o });
  const prev = data({ phases: [phase("A", [t("T1"), t("T2"), t("T3")])] });
  const next = data({ phases: [phase("A", [t("T1", { party: "CLIENTE" }), t("T2", { party: "AMBOS", semanas: 2 }), t("T3", { type: "SESSION" })])] });
  expect(suggestPublishReason(prev, next)).toBe(
    "Cambió el responsable de 2 tareas y cambió la duración o el tipo de 2 tareas.",
  );
});

test("las semanas de una fase sin mover el cierre (otra fase en paralelo marca el fin)", () => {
  const larga = { ...phase("B"), order: 1, startWeek: 0, durationWeeks: 6 }; // en paralelo desde la semana 0
  const prev = data({ phases: [phase("A"), larga] });
  const next = data({ phases: [{ ...phase("A"), startWeek: 1 }, larga] });
  expect(suggestPublishReason(prev, next)).toBe("Cambiaron las semanas de 1 fase.");
});

test("si la fase movió el cierre, se dice el cierre y no las semanas", () => {
  const prev = data({ phases: [phase("A")] });
  const next = data({ phases: [{ ...phase("A"), durationWeeks: 4 }] });
  const frase = suggestPublishReason(prev, next);
  expect(frase).not.toMatch(/semanas de 1 fase/);
  expect(frase).not.toBe("");
});

test("las notas y las sesiones de dos fases", () => {
  const prev = data({ phases: [phase("A"), phase("B")] });
  const next = data({
    phases: [{ ...phase("A"), notes: "Con ventas" }, { ...phase("B"), notes: "Con TI", sessionCount: 3 }],
  });
  expect(suggestPublishReason(prev, next)).toBe(
    "Cambiaron las notas de 2 fases y cambió el tipo o las sesiones de 1 fase.",
  );
});

test("dos particularidades actualizadas (otro impacto, otra fase)", () => {
  const a = part("Atraso", "2026-07-01T00:00:00.000Z");
  const b = part("Accesos", "2026-07-08T00:00:00.000Z");
  const prev = data({ phases: [phase("A")], particularidades: [a, b] });
  const next = data({ phases: [phase("A")], particularidades: [{ ...a, weeksImpact: 2 }, { ...b, phaseId: "A" }] });
  expect(suggestPublishReason(prev, next)).toBe("Se actualizaron 2 particularidades.");
});
