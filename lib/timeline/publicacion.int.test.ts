/**
 * lib/timeline/publicacion.int.test.ts — «¿el cliente ve la versión al día?» contra una base REAL (7 dic 2026).
 *
 * La prueba unit (`cambios-sin-publicar.test.ts`) arma la foto y lo de hoy con la misma función: no ve si la foto que
 * congela «Publicar» de verdad (el select de las filas, las fechas que vuelven del JSONB, confirmar el detalle) es la
 * que después se compara. Acá se publica como lo hace `publish-timeline` (la foto `comoAlPublicar` y el detalle
 * confirmado en el mismo paso) y se lee con `publicacionDelCronograma`, la que usan la barra del cronograma, la del
 * kickoff y el conector. Correr con la base local: `npx vitest run --project integration lib/timeline/publicacion.int.test.ts`.
 */
import { describe, expect, it } from "vitest";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { readClientTimeline } from "@/lib/external/timeline-view";
import { publicacionDelCronograma } from "./publicacion-server";

async function cronogramaConTareas() {
  const cliente = await prisma.client.create({ data: { name: "Cliente Publicación (test)" } });
  const proyecto = await prisma.project.create({ data: { clientId: cliente.id, name: "Proyecto Publicación (test)" } });
  // Sin el detalle confirmado: el caso del 7 dic (Secure Title, Areya, Plastimex).
  const tl = await prisma.projectTimeline.create({ data: { projectId: proyecto.id, anchorStartDate: new Date("2026-11-02T06:00:00Z") } });
  const fase = await prisma.timelinePhase.create({ data: { timelineId: tl.id, name: "Configuración", order: 0, durationWeeks: 2 } });
  const [t1] = await prisma.timelineTask.createManyAndReturn({
    data: [
      { phaseId: fase.id, title: "Pipeline", weekIndex: 0, order: 0 },
      { phaseId: fase.id, title: "Campos", weekIndex: 0, order: 0 }, // mismo `order`: el empate de producción
      { phaseId: fase.id, title: "Reportes", weekIndex: 1, order: 1 },
    ],
  });
  await prisma.particularidad.create({
    data: { timelineId: tl.id, kind: "ATRASO", party: "CLIENTE", title: "Accesos tarde", weeksImpact: 1, occurredAt: new Date("2026-11-10"), visibleExternal: true },
  });
  return { proyectoId: proyecto.id, tareaId: t1.id };
}

/** Lo que hace POST /publish-timeline: la foto con las tareas y el detalle confirmado en el mismo paso. */
async function publicarComoLaRuta(projectId: string) {
  const foto = await readClientTimeline(projectId, { comoAlPublicar: true });
  await prisma.projectTimeline.update({
    where: { projectId },
    data: { publishedSnapshot: foto as unknown as Prisma.InputJsonValue, detailConfirmedAt: new Date() },
  });
  await prisma.project.update({ where: { id: projectId }, data: { timelinePublishedAt: new Date() } });
  return foto;
}

describe("publicar y leer «¿el cliente ve la versión al día?»", () => {
  it("antes de publicar: sin publicar", async () => {
    const { proyectoId } = await cronogramaConTareas();
    expect((await publicacionDelCronograma(proyectoId))?.estado).toBe("sin-publicar");
  });

  it("recién publicado: al día, y la foto trae las tareas aunque el detalle no estuviera confirmado", async () => {
    const { proyectoId } = await cronogramaConTareas();
    const foto = await publicarComoLaRuta(proyectoId);
    expect(foto.phases[0].tasks?.map((t) => t.title).sort()).toEqual(["Campos", "Pipeline", "Reportes"]);
    expect((await publicacionDelCronograma(proyectoId))?.estado).toBe("al-dia");
  });

  it("⛔ el estado de una tarea (que no estampa `lastEditedByHuman`) deja la versión del cliente atrás", async () => {
    const { proyectoId, tareaId } = await cronogramaConTareas();
    await publicarComoLaRuta(proyectoId);
    await prisma.timelineTask.update({ where: { id: tareaId }, data: { status: "DONE" } });
    const p = await publicacionDelCronograma(proyectoId);
    expect(p?.estado).toBe("desactualizado");
    expect(p?.queCambio).toContain("1 tarea cambió de estado");
  });

  it("⛔ una foto sin tareas (publicada sin confirmar el detalle, el bug del 7 dic) se ve desactualizada", async () => {
    const { proyectoId } = await cronogramaConTareas();
    const sinTareas = await readClientTimeline(proyectoId); // sin el detalle confirmado: sin tareas
    await prisma.projectTimeline.update({ where: { projectId: proyectoId }, data: { publishedSnapshot: sinTareas as unknown as Prisma.InputJsonValue } });
    await prisma.project.update({ where: { id: proyectoId }, data: { timelinePublishedAt: new Date() } });
    const p = await publicacionDelCronograma(proyectoId);
    expect(p?.estado).toBe("desactualizado");
    expect(p?.queCambio).toMatch(/se agregaron 3 tareas/i);
  });

  it("resolver una particularidad visible también", async () => {
    const { proyectoId } = await cronogramaConTareas();
    await publicarComoLaRuta(proyectoId);
    await prisma.particularidad.updateMany({ where: { title: "Accesos tarde", timeline: { projectId: proyectoId } }, data: { estado: "CERRADA" } });
    expect((await publicacionDelCronograma(proyectoId))?.estado).toBe("desactualizado");
  });
});
