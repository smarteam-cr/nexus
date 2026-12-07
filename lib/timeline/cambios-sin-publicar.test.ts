/**
 * lib/timeline/cambios-sin-publicar.test.ts — ¿el cliente ve la versión al día del cronograma?
 *
 * La regla que reemplazó a `lastEditedByHuman > timelinePublishedAt` (7 dic 2026: un cliente recibió un cronograma
 * viejo y no aparecía «Publicar»). Lo que se prueba es la promesa: un cambio que el cliente vería, venga del camino que
 * venga (el estado de una tarea, el avance, una particularidad, la página, el arranque…), hace aparecer «Publicar»; lo
 * que no se ve (el orden de las claves de un JSONB, empates de orden, una fase sin tareas contra una con la lista
 * vacía) no.
 */
import { describe, expect, it } from "vitest";
import { proyectarCronogramaParaElCliente } from "@/lib/external/cronograma-para-el-cliente";
import {
  deHaceCuanto,
  estadoDeLaPublicacion,
  hayCambiosSinPublicar,
  lineaDeLaPublicacion,
  publicacionDelArbol,
  type ArbolDelCronograma,
} from "./cambios-sin-publicar";

const PUBLICADO = new Date("2026-11-20T15:00:00.000Z");

function arbol(): ArbolDelCronograma {
  return {
    anchorStartDate: new Date("2026-11-02T00:00:00.000Z"),
    detailConfirmedAt: new Date("2026-11-01T00:00:00.000Z"),
    paginaDelCliente: null,
    publishedSnapshot: null,
    phases: [
      {
        id: "f1", name: "Descubrimiento", order: 0, durationWeeks: 2, startWeek: null, sessionCount: 2, notes: null,
        activityType: "DISCOVERY",
        tasks: [
          { id: "t1", title: "Kickoff", weekIndex: 0, order: 0, semanas: null, status: "DONE", party: "SMARTEAM", type: "SESSION", needsValidation: false },
          { id: "t2", title: "Levantar procesos", weekIndex: 1, order: 1, semanas: null, status: "PENDING", party: "AMBOS", type: "TASK", needsValidation: false },
        ],
      },
      {
        id: "f2", name: "Configuración", order: 1, durationWeeks: 3, startWeek: null, sessionCount: null, notes: "Con el equipo de ventas",
        activityType: "BUILD",
        tasks: [
          { id: "t3", title: "Pipeline", weekIndex: 0, order: 0, semanas: 2, status: "PENDING", party: "SMARTEAM", type: "TASK", needsValidation: false },
        ],
      },
    ],
    particularidades: [
      {
        kind: "ATRASO", party: "CLIENTE", title: "Accesos tarde", detail: null, weeksImpact: 1, phaseId: "f1",
        occurredAt: new Date("2026-11-10T00:00:00.000Z"), estado: "ABIERTA", visibleExternal: true, needsValidation: false,
      },
    ],
  };
}

/** Publicar: congelar lo que se vería hoy (con el detalle confirmado), guardado como JSONB (fechas a texto). */
function publicar(a: ArbolDelCronograma): ArbolDelCronograma {
  const foto = proyectarCronogramaParaElCliente(
    {
      anchorStartDate: a.anchorStartDate,
      detailConfirmedAt: a.detailConfirmedAt,
      paginaDelCliente: a.paginaDelCliente,
      phases: a.phases,
      tareas: a.phases.flatMap((f) => f.tasks.map((t) => ({ ...t, phaseId: f.id }))),
      particularidades: a.particularidades,
    },
    { conDetalle: true },
  );
  return { ...a, publishedSnapshot: JSON.parse(JSON.stringify(foto)) };
}

const estado = (a: ArbolDelCronograma) => publicacionDelArbol(a, PUBLICADO).estado;
const tarea = (a: ArbolDelCronograma, id: string) => a.phases.flatMap((f) => f.tasks).find((t) => t.id === id)!;

describe("estado de la publicación", () => {
  it("recién publicado: al día", () => {
    expect(estado(publicar(arbol()))).toBe("al-dia");
  });

  it("nunca publicado: sin publicar (aunque haya foto de antes, el cliente no la ve)", () => {
    const a = publicar(arbol());
    expect(publicacionDelArbol(arbol(), null)).toMatchObject({ estado: "sin-publicar", conFotoAnterior: false });
    expect(publicacionDelArbol(a, null)).toMatchObject({ estado: "sin-publicar", conFotoAnterior: true });
  });

  it("publicado sin foto (antes del staging): al día, porque la página congela lo vivo en su primera lectura", () => {
    expect(estado(arbol())).toBe("al-dia");
  });

  it("publicado sin confirmar el detalle: compara contra lo que congelaría «Publicar», que confirma", () => {
    const a = publicar({ ...arbol(), detailConfirmedAt: null });
    expect(estado({ ...a, detailConfirmedAt: null })).toBe("al-dia");
  });
});

describe("⛔ un cambio que el cliente vería hace aparecer «Publicar», venga del camino que venga", () => {
  /* Cada caso es un escritor real que NO estampaba `lastEditedByHuman`: con la regla de fechas, ninguno mostraba el
     botón y el cliente se quedaba con la versión vieja. */
  const casos: Array<[string, (a: ArbolDelCronograma) => void]> = [
    ["la casilla de estado de una tarea (Gantt, Tareas, el portal)", (a) => { tarea(a, "t2").status = "DONE"; }],
    ["«Re-chequear avance» suspende una tarea (deja de cruzar)", (a) => { tarea(a, "t3").status = "SUSPENDED"; }],
    ["una tarea nueva (plan general, convertir un hecho)", (a) => {
      a.phases[1].tasks.push({ id: "t4", title: "Reportes", weekIndex: 2, order: 1, semanas: null, status: "PENDING", party: "SMARTEAM", type: "TASK", needsValidation: false });
    }],
    ["una tarea que se movió de semana", (a) => { tarea(a, "t2").weekIndex = 0; }],
    ["el responsable de una tarea", (a) => { tarea(a, "t3").party = "CLIENTE"; }],
    ["una fase renombrada", (a) => { a.phases[0].name = "Diagnóstico"; }],
    ["una fase más larga", (a) => { a.phases[1].durationWeeks = 4; }],
    ["las notas de una fase", (a) => { a.phases[1].notes = null; }],
    ["la fecha de arranque (reanclar al kickoff)", (a) => { a.anchorStartDate = new Date("2026-11-09T00:00:00.000Z"); }],
    ["una particularidad resuelta", (a) => { a.particularidades[0].estado = "CERRADA"; }],
    ["una particularidad que se dejó de mostrar", (a) => { a.particularidades[0].visibleExternal = false; }],
    ["una particularidad nueva visible", (a) => {
      a.particularidades.push({ ...a.particularidades[0], title: "Cambio de alcance", occurredAt: new Date("2026-11-15T00:00:00.000Z") });
    }],
    ["la página del cliente (título)", (a) => { a.paginaDelCliente = { titulo: "Plan de implementación" }; }],
  ];

  for (const [nombre, cambiar] of casos) {
    it(nombre, () => {
      const a = publicar(arbol());
      cambiar(a);
      expect(estado(a)).toBe("desactualizado");
    });
  }

  it("el caso del 7 dic: una foto publicada sin el detalle confirmado (sin tareas) contra el cronograma con tareas", () => {
    /* Secure Title, Areya, Plastimex: el panel de Acceso confirmaba el detalle DESPUÉS de congelar la foto, y la foto
       salía sin tareas. Con la regla de fechas el botón no aparecía; ahora la barra dice que el cliente ve otra cosa. */
    const a = arbol();
    const foto = proyectarCronogramaParaElCliente(
      {
        anchorStartDate: a.anchorStartDate,
        detailConfirmedAt: null,
        paginaDelCliente: a.paginaDelCliente,
        phases: a.phases,
        tareas: a.phases.flatMap((f) => f.tasks.map((t) => ({ ...t, phaseId: f.id }))),
        particularidades: a.particularidades,
      },
      { conDetalle: false },
    );
    expect(foto.phases.every((f) => !f.tasks?.length)).toBe(true);
    const p = publicacionDelArbol({ ...a, publishedSnapshot: JSON.parse(JSON.stringify(foto)) }, PUBLICADO);
    expect(p.estado).toBe("desactualizado");
    expect(p.queCambio).toMatch(/se agregaron 3 tareas/i);
  });

  it("dice qué cambió en una línea", () => {
    const a = publicar(arbol());
    tarea(a, "t2").status = "DONE";
    a.phases[0].name = "Diagnóstico";
    const p = publicacionDelArbol(a, PUBLICADO);
    expect(p.queCambio).toContain("1 tarea cambió de estado");
    expect(p.queCambio).toContain("se renombró 1 fase");
  });
});

describe("lo que el cliente no ve no cuenta", () => {
  it("una particularidad que no se muestra, o por validar", () => {
    const a = publicar(arbol());
    a.particularidades.push({ ...a.particularidades[0], title: "Interna", visibleExternal: false });
    a.particularidades.push({ ...a.particularidades[0], title: "Propuesta", needsValidation: true });
    expect(estado(a)).toBe("al-dia");
  });

  it("una tarea por validar", () => {
    const a = publicar(arbol());
    a.phases[0].tasks.push({ id: "t9", title: "Sugerida", weekIndex: 1, order: 5, semanas: null, status: "PENDING", party: "SMARTEAM", type: "TASK", needsValidation: true });
    expect(estado(a)).toBe("al-dia");
  });

  it("el orden de las tareas dentro de la misma semana (empates de `order`: lo decide la base)", () => {
    const a = publicar(arbol());
    a.phases[1].tasks.push({ id: "t5", title: "Campos", weekIndex: 0, order: 0, semanas: null, status: "PENDING", party: "SMARTEAM", type: "TASK", needsValidation: false });
    const b = publicar(a);
    b.phases[1].tasks.reverse();
    expect(estado(b)).toBe("al-dia");
  });

  it("una foto sin la lista de tareas contra una fase sin tareas (se pintan igual)", () => {
    const sinTareas = arbol();
    sinTareas.phases[1].tasks = [];
    const a = publicar(sinTareas);
    const foto = a.publishedSnapshot as { phases: Array<Record<string, unknown>> };
    delete foto.phases[1].tasks;
    expect(estado(a)).toBe("al-dia");
  });

  it("la hora de la fecha de arranque y el orden de las claves del JSONB", () => {
    const a = publicar(arbol());
    const foto = a.publishedSnapshot as Record<string, unknown>;
    a.publishedSnapshot = Object.fromEntries(Object.entries({ ...foto, anchorStartDate: "2026-11-02T06:00:00.000Z" }).reverse());
    expect(estado(a)).toBe("al-dia");
  });

  it("Ctrl+Z de una fase borrada: vuelve con otro id y el cliente ve lo mismo", () => {
    /* El autoguardado recrea la fase (id nuevo) y su particularidad queda atada a la fase por posición, no por id. */
    const a = publicar(arbol());
    a.phases[0].id = "f1-de-nuevo";
    a.particularidades[0].phaseId = "f1-de-nuevo";
    expect(estado(a)).toBe("al-dia");
  });

  it("…pero una particularidad que pasa a otra fase sí cuenta", () => {
    const a = publicar(arbol());
    a.particularidades[0].phaseId = "f2";
    expect(estado(a)).toBe("desactualizado");
  });

  it("una foto vieja sin `estado` en sus particularidades se lee como abierta", () => {
    const a = publicar(arbol());
    const foto = a.publishedSnapshot as { particularidades: Array<Record<string, unknown>> };
    delete foto.particularidades[0].estado;
    expect(estado(a)).toBe("al-dia");
  });
});

describe("hayCambiosSinPublicar / estadoDeLaPublicacion", () => {
  it("sin foto: hay cambios si hay fases", () => {
    expect(hayCambiosSinPublicar(null, { exists: true, anchorStartDate: null, phases: [] })).toBe(false);
  });

  it("una foto con otra forma se normaliza: no revienta", () => {
    const p = estadoDeLaPublicacion({ publicadoEn: PUBLICADO, foto: { phases: "basura" }, hoy: proyectarCronogramaParaElCliente(null) });
    expect(p.estado).toBe("al-dia");
  });
});

describe("la línea de arriba del cronograma, en palabras simples", () => {
  const ahora = new Date(2026, 11, 7, 10, 0);

  it("hace cuánto, en días de calendario", () => {
    expect(deHaceCuanto(new Date(2026, 11, 7, 8, 0).toISOString(), ahora)).toBe("de hoy");
    expect(deHaceCuanto(new Date(2026, 11, 6, 23, 0).toISOString(), ahora)).toBe("de ayer");
    expect(deHaceCuanto(new Date(2026, 10, 20, 12, 0).toISOString(), ahora)).toBe("de hace 17 días");
  });

  it("al día, desactualizado y sin publicar", () => {
    expect(lineaDeLaPublicacion({ estado: "al-dia", publicadoEn: null, queCambio: "", conFotoAnterior: true }, ahora)).toEqual({
      mensaje: "El cliente ve la versión al día.",
      detalle: null,
      publicar: false,
    });
    expect(
      lineaDeLaPublicacion(
        { estado: "desactualizado", publicadoEn: new Date(2026, 11, 4, 9, 0).toISOString(), queCambio: "Se agregó 1 tarea.", conFotoAnterior: true },
        ahora,
      ),
    ).toEqual({ mensaje: "El cliente ve una versión de hace 3 días: hay cambios sin publicar.", detalle: "Se agregó 1 tarea.", publicar: true });
    expect(lineaDeLaPublicacion({ estado: "sin-publicar", publicadoEn: null, queCambio: "", conFotoAnterior: false }, ahora).mensaje).toBe(
      "Todavía no se publicó: el cliente no ve este cronograma.",
    );
    expect(lineaDeLaPublicacion({ estado: "sin-publicar", publicadoEn: null, queCambio: "", conFotoAnterior: true }, ahora).mensaje).toBe(
      "No está publicado: el cliente no ve este cronograma.",
    );
  });

  it("antes de hidratar, sin el «hace cuánto»", () => {
    const l = lineaDeLaPublicacion({ estado: "desactualizado", publicadoEn: PUBLICADO.toISOString(), queCambio: "", conFotoAnterior: true }, null);
    expect(l).toEqual({ mensaje: "El cliente ve una versión: hay cambios sin publicar.", detalle: null, publicar: true });
  });
});
