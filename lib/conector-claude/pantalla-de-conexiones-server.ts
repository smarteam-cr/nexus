/**
 * lib/conector-claude/pantalla-de-conexiones-server.ts — lo que muestra «Mis conexiones» (Conector de Claude ›
 * /claude-connector/connections): las conexiones del Claude de cada persona con Nexus y sus últimas lecturas. SERVER-ONLY.
 * Era la página /integrations/claude-connections (fase 1 del conector, docs/plan-conector-claude.md › 2.2), que ahora
 * redirige aquí; la lógica es la misma.
 *
 * ⛔ Cada persona ve sus conexiones y sus lecturas; quien gestiona el equipo (`equipo.manage`, y SUPER_ADMIN) ve las de
 * todos (lo decide quien llama, con `veTodas`). De una lectura se muestra el nombre de la cuenta solo si Claude la LEYÓ
 * (resultado «ok»): una frenada por el tope o por «ocupado» se anota antes de mirar el acceso, y una que respondió
 * «No existe» puede ser de otra persona.
 */
import "server-only";
import { prisma } from "@/lib/db/prisma";
import { esquemaDesactualizado, modeloDisponible } from "@/lib/db/esquema";
import { conexionesVisibles } from "./conexiones-server";
import type { ConexionParaLaTabla, LecturaParaLaTabla } from "@/components/conector-claude/ConexionesConClaude";

const ULTIMAS_LECTURAS = 50;

export const SQL_DEL_CONECTOR = "scripts/sql/2026-12-03-conector-de-claude.sql";

/** null si la base todavía no tiene las tablas del conector. */
export async function datosDeLasConexiones(
  appUserId: string,
  veTodas: boolean,
): Promise<{ conexiones: ConexionParaLaTabla[]; lecturas: LecturaParaLaTabla[] } | null> {
  if (!modeloDisponible(prisma.conexionDeClaude) || !modeloDisponible(prisma.llamadaDelConector)) return null;
  try {
    const [conexiones, filas] = await Promise.all([
      conexionesVisibles({ appUserId, veTodas }),
      prisma.llamadaDelConector.findMany({
        where: veTodas ? {} : { appUserId },
        orderBy: { createdAt: "desc" },
        take: ULTIMAS_LECTURAS,
        select: { id: true, herramienta: true, cuentaPedida: true, resultado: true, caracteres: true, ms: true, createdAt: true, appUser: { select: { email: true, teamMember: { select: { name: true } } } } },
      }),
    ]);
    const leyo = (f: { cuentaPedida: string | null; resultado: string }) => !!f.cuentaPedida && f.resultado === "ok";
    const leidas = [...new Set(filas.filter(leyo).map((f) => f.cuentaPedida as string))];
    const nombres = new Map((leidas.length ? await prisma.client.findMany({ where: { id: { in: leidas } }, select: { id: true, name: true } }) : []).map((c) => [c.id, c.name]));
    return {
      conexiones: conexiones.map((c) => ({ ...c, creada: c.creada.toISOString(), ultimoUso: c.ultimoUso?.toISOString() ?? null, cortada: c.cortada?.toISOString() ?? null })),
      lecturas: filas.map((f) => ({
        id: f.id,
        persona: f.appUser.teamMember?.name ?? f.appUser.email,
        herramienta: f.herramienta,
        cuenta: leyo(f) ? (nombres.get(f.cuentaPedida as string) ?? null) : null,
        resultado: f.resultado,
        caracteres: f.caracteres,
        ms: f.ms,
        cuando: f.createdAt.toISOString(),
      })),
    };
  } catch (e) {
    if (esquemaDesactualizado(e)) return null;
    throw e;
  }
}
