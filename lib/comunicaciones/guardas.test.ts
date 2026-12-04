/**
 * lib/comunicaciones/guardas.test.ts — quién toca las COMUNICACIONES de HubSpot (iniciativa B).
 *
 *   · Escribe la tabla SOLO la copia (`copia-server.ts`) y, del estado de sus compromisos, `compromisos-server.ts`.
 *   · La leen solo las piezas de lib/comunicaciones (la memoria y el chat entran por `lectura-server.ts`).
 *   · Nada de lo que ve el cliente (lib/external, app/external, los documentos) importa lib/comunicaciones.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

const RAIZ = join(__dirname, "..", "..");

function archivos(dir: string): string[] {
  const abs = join(RAIZ, dir);
  let nombres: string[] = [];
  try {
    nombres = readdirSync(abs);
  } catch {
    return [];
  }
  const out: string[] = [];
  for (const n of nombres) {
    const p = join(abs, n);
    const rel = relative(RAIZ, p).replace(/\\/g, "/");
    if (statSync(p).isDirectory()) out.push(...archivos(rel));
    else if (/\.(ts|tsx)$/.test(n) && !/\.test\.ts$/.test(n)) out.push(rel);
  }
  return out;
}

const TODO = [...archivos("lib"), ...archivos("app"), ...archivos("components"), ...archivos("scripts")];
const leer = (rel: string) => readFileSync(join(RAIZ, rel), "utf8");

describe("⛔ las comunicaciones de HubSpot", () => {
  it("solo lib/comunicaciones consulta o escribe la tabla", () => {
    const malos = TODO.filter((rel) => !rel.startsWith("lib/comunicaciones/") && /\b(?:prisma|tx|db)\.comunicacionDeHubspot\./.test(leer(rel)));
    expect(malos).toEqual([]);
  });

  it("la escriben solo la copia y la lectura de compromisos", () => {
    const escritura = /comunicacionDeHubspot\s*\.\s*(create|createMany|update|updateMany|upsert|delete|deleteMany)\b/;
    const escriben = TODO.filter((rel) => escritura.test(leer(rel))).sort();
    /* de-la-empresa-server.ts: solo para deshacer una empresa arriba de sus unidades (2026-11-26). */
    expect(escriben).toEqual(["lib/comunicaciones/compromisos-server.ts", "lib/comunicaciones/copia-server.ts", "lib/comunicaciones/de-la-empresa-server.ts"]);
  });

  it("nada de lo que ve el cliente importa lib/comunicaciones", () => {
    const deCara = TODO.filter((rel) => /^(lib\/external|app\/external|app\/api\/external|lib\/print|app\/print)\//.test(rel));
    const malos = deCara.filter((rel) => /from "@\/lib\/comunicaciones/.test(leer(rel)));
    expect(malos).toEqual([]);
  });

  it("de afuera, solo se entra por la puerta de lectura (o el job y el script)", () => {
    const permitidos = new Set([
      "lib/memoria/cargar.ts",
      "lib/nexus-chat/lecturas-server.ts",
      // El conector de Claude (fase 1, 2026-12-03): si una comunicación es de la cuenta pedida, por unaComunicacion (la puerta).
      "lib/conector-claude/cuenta-server.ts",
      "lib/jobs/defs.ts",
      "lib/jobs/requisitos.ts",
      "lib/para-ti/fuentes/compromisos.ts",
      "scripts/sync-comunicaciones-de-hubspot.ts",
      // Un seguimiento por reunión (2026-10-19): la fecha y el asunto de un correo, por unaComunicacion.
      "scripts/agrupar-seguimientos-propuestos.ts",
      // La pasada de validación (2026-10-19): cuántas hay y cuándo se copiaron, por estadoDeLasComunicaciones (solo lectura).
      "scripts/validar-datos.ts",
      // A quién le llega el aviso de las 48 horas (2026-10-20): la regla pura y los compromisos que avisan hoy (solo lectura).
      "scripts/a-quien-le-llegan-las-propuestas.ts",
      // Los leads de HubSpot (B3, 2026-10-25): la MISMA regla de dueño (`clienteDeLaComunicacion`, invariante 1), pura.
      "lib/leads/reglas.ts",
      // Ventas › Pipeline (2026-10-30): los plazos y las reglas puras del aviso de las 48 horas; no lee comunicaciones.
      "lib/ventas/pipeline.ts",
      "lib/tareas/compromisos-del-pipeline.ts",
      // La guía de la preventa (K7, 2026-10-26): las notas recientes de UNA empresa, por la puerta de lectura.
      "lib/exploraciones/agente.ts",
      // El borrador del contexto de la exploración (2026-11-06): las notas de UNA empresa, por la puerta de lectura.
      "lib/exploraciones/contexto-server.ts",
      // La empresa arriba de sus unidades (2026-11-26): cuántas esperan unidad y adónde irían, por de-la-empresa-server.ts.
      "lib/clients/unidades-server.ts",
      "lib/clients/crear-empresa-server.ts",
      "scripts/crear-empresa-de-unidades.ts",
      // El resumen del notetaker de HubSpot de UNA reunión de Zoom o Teams, del dueño de la reunión (2026-11-27).
      "lib/sessions/quien-estuvo-server.ts",
      // La medición de las reuniones fuera de Meet (2026-11-27, solo lectura).
      "scripts/medir-reuniones-fuera-de-meet.ts",
    ]);
    const malos = TODO.filter((rel) => !rel.startsWith("lib/comunicaciones/") && /["']@\/lib\/comunicaciones\//.test(leer(rel)) && !permitidos.has(rel));
    expect(malos).toEqual([]);
  });
});
