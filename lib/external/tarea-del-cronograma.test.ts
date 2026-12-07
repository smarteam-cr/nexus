/**
 * lib/external/tarea-del-cronograma.test.ts — una tarea «por validar» no le llega al cliente.
 *
 * ── LA FALLA QUE ATACA ───────────────────────────────────────────────────────
 * El cronograma externo escondía la marca «por validar» pero dejaba pasar la tarea, con su título
 * y su semana: el cliente veía como plan algo que el agente inventó y el CSE no revisó. El filtro
 * vive en `cruzaAlCliente`. Que se aplique sobre filas reales lo vigilan las pruebas de integración
 * del cronograma externo (`timeline-view.int.test.ts`) y de la ruta del servicio
 * (`lib/servicios/ruta-del-servicio.int.test.ts`); la Entrega, `fasesDeLaEntrega` en lib/delivery.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { cruzaAlCliente } from "./tarea-del-cronograma";

describe("cruzaAlCliente", () => {
  it("una tarea confirmada cruza", () => {
    expect(cruzaAlCliente({ status: "PENDING", needsValidation: false })).toBe(true);
    expect(cruzaAlCliente({ status: "DONE", needsValidation: false })).toBe(true);
  });

  it("una tarea por validar no cruza, en ningún estado", () => {
    expect(cruzaAlCliente({ status: "PENDING", needsValidation: true })).toBe(false);
    expect(cruzaAlCliente({ status: "IN_PROGRESS", needsValidation: true })).toBe(false);
  });

  it("una tarea suspendida no cruza", () => {
    expect(cruzaAlCliente({ status: "SUSPENDED", needsValidation: false })).toBe(false);
  });

  it("vigía para el CI: el cronograma externo y la ruta del servicio siguen usando la regla", () => {
    // Las pruebas de integración son la prueba de verdad, pero el CI todavía no las corre. Este escaneo sí corre en cada
    // push: es frágil a propósito (un comentario lo engaña), solo avisa si alguien borra el filtro.
    // Desde el 7 dic 2026 el filtro vive en la proyección pura que usan la foto y la línea «¿el cliente ve la versión
    // al día?» (cronograma-para-el-cliente.ts); timeline-view.ts lee las filas con su select.
    const vista = readFileSync(resolve(__dirname, "cronograma-para-el-cliente.ts"), "utf8");
    const lectura = readFileSync(resolve(__dirname, "timeline-view.ts"), "utf8");
    const ruta = readFileSync(resolve(__dirname, "../servicios/ruta-del-servicio-server.ts"), "utf8");
    expect(vista).toMatch(/^\s*if \(!cruzaAlCliente\(t\)\) continue;/m);
    expect(vista).toMatch(/SELECT_TAREA_PARA_EL_CLIENTE = \{[^}]*needsValidation: true,[^}]*\} as const;/);
    expect(lectura).toMatch(/select: SELECT_TAREA_PARA_EL_CLIENTE/);
    expect(ruta).toMatch(/^\s*const fasesQueCruzan = fases\.map\(\(f\) => \(\{ \.\.\.f, tasks: f\.tasks\.filter\(cruzaAlCliente\) \}\)\);/m);
  });

  it("vigía: publicar congela la foto con las tareas y confirma el detalle en la MISMA escritura (7 dic 2026)", () => {
    // El panel de Acceso confirmaba el detalle DESPUÉS de congelar y el kickoff no lo confirmaba: la foto salía sin
    // tareas (Secure Title, Areya, Plastimex). La prueba de verdad es lib/timeline/publicacion.int.test.ts.
    const publicar = readFileSync(
      resolve(__dirname, "../../app/api/projects/[projectId]/publish-timeline/route.ts"),
      "utf8",
    );
    expect(publicar).toMatch(/readClientTimeline\(projectId, \{ comoAlPublicar: confirmarAhora \}\)/);
    expect(publicar).toMatch(
      /publishedSnapshot: snapshot as unknown as Prisma\.InputJsonValue,\s*\.\.\.\(confirmarAhora \? \{ detailConfirmedAt: new Date\(\) \} : \{\}\),/,
    );
    expect(publicar).not.toMatch(/confirm-detail/);
  });
});
