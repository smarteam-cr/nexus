/**
 * lib/conector-claude/finanzas-acceso-server.ts — la guarda de las herramientas de Finanzas del conector (2026-12-15).
 * SERVER-ONLY. Las celdas y el porqué: ./finanzas-guardas.ts.
 *
 * ⛔ Toda herramienta de Finanzas se define con `definirDeFinanzas`: la guarda va DENTRO de su lectura, antes que nada,
 * así no hay forma de registrarla sin ella. La ruta (app/api/mcp/route.ts) además la esconde de la lista a quien no
 * la tiene (`veLaHerramienta`). La prueba ./finanzas-guarda.test.ts falla si una no pasa por acá.
 */
import "server-only";
import type { TeamMember } from "@prisma/client";
import type { z } from "zod";
import { can } from "@/lib/auth/permissions/engine";
import { puedePorPersona } from "@/lib/auth/salarios-por-persona";
import { definir, type Herramienta } from "./base-server";
import { frescuraDeFinanzas } from "./finanzas-frescura-server";
import { PREFIJO_DE_FINANZAS, negativaDeFinanzas, type GuardaDeFinanzas } from "./finanzas-guardas";
import { palabrasQueUsa } from "./finanzas-palabras";

/**
 * ¿Ve el monto de cada venta (trato) de HubSpot? El mismo permiso que pide el monto de un negocio en Nexus (ver Ventas:
 * `negocios_y_personas`, el módulo de Ventas). Cobranza o la Caja solas no alcanzan: el Punto de equilibrio da lo vendido
 * en total y por área, no trato por trato.
 */
export async function veLosMontosDeLasVentas(tm: TeamMember): Promise<boolean> {
  return can(tm, "ventas", "read");
}

/** Lo que dice el conector a quien no ve el monto de cada venta. */
export const NEGATIVA_DE_LAS_VENTAS =
  "No tienes acceso a esto en Nexus. Venta por venta, con su monto, pide el permiso de ver Ventas: el mismo que pide el monto de un negocio en Nexus. Si lo necesitas, pídeselo a un Super Admin en Equipo.";

/**
 * ¿Puede esta persona usar una herramienta con esta guarda? La MISMA regla que la pantalla de donde salen sus números:
 * Cobranza pide su celda; el punto de equilibrio, la caja y la planilla, la de su permiso por persona (que Super Admin
 * siempre tiene), sin pasar por la de Cobranza, igual que sus páginas.
 */
export async function puedeEnFinanzas(tm: TeamMember, g: GuardaDeFinanzas): Promise<boolean> {
  switch (g) {
    case "cobranza":
      return can(tm, "cobranza", "read");
    case "cobranzaEditar":
      return (await can(tm, "cobranza", "read")) && (await can(tm, "cobranza", "write"));
    case "caja":
      return puedePorPersona(tm.roleEnum, tm, { section: "tesoreria", action: "read" });
    case "cajaEditar":
      return puedePorPersona(tm.roleEnum, tm, { section: "tesoreria", action: "write" });
    case "planilla":
      return puedePorPersona(tm.roleEnum, tm, { section: "planilla", action: "read" });
    case "gastos":
      return can(tm, "gastos", "read");
  }
}

/** ¿La ve en Claude? Las que no son de Finanzas, siempre; las de Finanzas, con su guarda. */
export async function veLaHerramienta(tm: TeamMember, h: Pick<Herramienta<z.ZodType>, "guarda">): Promise<boolean> {
  return !h.guarda || puedeEnFinanzas(tm, h.guarda);
}

/**
 * Una herramienta de Finanzas: su nombre empieza por `finanzas_` y su lectura pasa primero por la guarda. Sin acceso,
 * la negativa y nada más (no lee la base). Con acceso, toda lectura suma `datosAl` (./finanzas-frescura-server.ts).
 */
export function definirDeFinanzas<S extends z.ZodType>(h: Herramienta<S> & { guarda: GuardaDeFinanzas }): Herramienta<S> {
  if (!h.nombre.startsWith(PREFIJO_DE_FINANZAS)) throw new Error(`Una herramienta de Finanzas se llama «${PREFIJO_DE_FINANZAS}…»: ${h.nombre}`);
  const leer = h.leer;
  return definir({
    ...h,
    async leer(ctx, e) {
      if (!(await puedeEnFinanzas(ctx.persona, h.guarda))) return { ok: false, texto: negativaDeFinanzas(h.guarda) };
      const r = await leer(ctx, e);
      // Toda lectura dice de qué fecha son sus datos y qué significa cada palabra de plata que usa (vendido no es facturado):
      // las escrituras responden lo que guardaron.
      if (r.ok && !h.escribe) {
        const palabras = palabrasQueUsa(r.datos);
        return {
          ...r,
          datos: { ...r.datos, datosAl: await frescuraDeFinanzas(ctx.ahora), ...(Object.keys(palabras).length ? { queSignificaCadaPalabra: palabras } : {}) },
        };
      }
      return r;
    },
  });
}
