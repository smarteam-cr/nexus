/**
 * lib/conector-claude/finanzas-escrituras-server.ts — lo que el Claude de una persona puede GUARDAR en Finanzas
 * (2026-12-15). SERVER-ONLY.
 *
 * Dos herramientas, cada una por el MISMO escritor que usa Nexus:
 *  - `finanzas_marcar_incobrable`: marca (o deshace) una cuenta incobrable en Cobranza (lib/cobranza/incobrable-server.ts,
 *    el de PUT /api/cobranza/cuentas/[cuentaId]/incobrable). Solo con el nombre exacto de la cuenta o su id, y con el
 *    motivo.
 *  - `finanzas_registrar_extracto_bcr`: el extracto de un mes de una cuenta del BCR (lib/finanzas/caja/extracto-server.ts):
 *    los movimientos y el saldo final. Si no cuadra con el saldo inicial más los movimientos, no guarda nada.
 *
 * ⛔ Las reglas: `escribe: true` (Claude pide aprobación y el alcance `nexus.guardar`); la guarda de su pantalla
 * (`definirDeFinanzas`); cada una deja un `AgentRun` del conector (quién, qué, dónde). Ninguna le publica nada a un
 * cliente, ni escribe en Odoo, Mercury o HubSpot.
 */
import "server-only";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { esquemaDesactualizado } from "@/lib/db/esquema";
import { CobranzaError } from "@/lib/cobranza/mutations";
import { MOTIVO_MAXIMO, MOTIVO_MINIMO, marcarIncobrable } from "@/lib/cobranza/incobrable-server";
import { registrarExtracto } from "@/lib/finanzas/caja/extracto-server";
import { ErrorDeCaja } from "@/lib/finanzas/caja/mutaciones-server";
import { NOMBRE_DEL_TIPO, extractoSchema, movimientoDeExtractoSchema } from "@/lib/finanzas/caja/extracto";
import type { ContextoDeNexus } from "@/lib/operaciones/contexto-server";
import { AGENTE_DEL_CONECTOR } from "./escrituras-server";
import { definirDeFinanzas } from "./finanzas-acceso-server";
import { laCuentaDeCobro } from "./finanzas-server";
import { diarioDeLaCuenta, monto } from "./finanzas-lecturas";

/** El rastro de cada escritura, como las demás del conector. Nunca lanza: se anota DESPUÉS de guardar. */
async function anotar(ctx: ContextoDeNexus, q: { herramienta: string; clientId: string | null; detalle: Record<string, unknown> }) {
  await prisma.agentRun
    .create({
      data: {
        agentSlug: AGENTE_DEL_CONECTOR,
        status: "DONE",
        clientId: q.clientId,
        triggeredByEmail: ctx.persona.email,
        stepLabel: "Conector de Claude",
        sectionLabel: q.herramienta,
        output: JSON.stringify({ herramienta: q.herramienta, ...q.detalle }),
      },
    })
    .catch((e) => console.error(`[conector] no se pudo anotar la escritura ${q.herramienta}:`, e instanceof Error ? e.message : String(e)));
}

const FALTA_EL_SQL = "Esto todavía no está instalado en esta base de Nexus (falta su paso de la base). No se guardó nada.";

export const FINANZAS_MARCAR_INCOBRABLE = definirDeFinanzas({
  nombre: "finanzas_marcar_incobrable",
  titulo: "Marcar una cuenta incobrable",
  guarda: "cobranzaEditar",
  escribe: true,
  descripcion:
    "Marca una cuenta de Cobranza como incobrable, con el motivo (o, con incobrable: false, deshace la marca). Marcada, sale de lo por cobrar, de la cola, de la caja y de lo comprometido, y su monto va aparte, en «Incobrable», en el punto de equilibrio. Queda firmada a nombre de esta persona y se puede deshacer. Solo con el nombre exacto de la cuenta o su id: antes de llamarla, dile a la persona qué cuenta y por qué.",
  entrada: z.object({
    cliente: z.string().trim().min(1).max(120).describe("La cuenta: el nombre exacto del cliente («Kaizen Kapital») o el id de su cuenta de Cobranza."),
    incobrable: z.boolean().default(true).describe("true para marcarla (por defecto); false para deshacer la marca."),
    motivo: z.string().trim().max(MOTIVO_MAXIMO).optional().describe(`Por qué no se va a cobrar, con las palabras de la persona (al menos ${MOTIVO_MINIMO} letras para marcarla).`),
  }),
  async leer(ctx, e) {
    if (e.incobrable && (e.motivo?.length ?? 0) < MOTIVO_MINIMO) return { ok: false, texto: "Para marcarla incobrable hace falta el motivo: pregúntale a la persona por qué no se va a cobrar." };
    const c = await laCuentaDeCobro(e.cliente, { exacto: true });
    if ("ok" in c) return c;
    let r;
    try {
      r = await marcarIncobrable(c.id, { incobrable: e.incobrable, motivo: e.motivo }, ctx.persona.email);
    } catch (err) {
      if (err instanceof CobranzaError) return { ok: false, texto: `${err.message}. No se guardó nada.` };
      if (esquemaDesactualizado(err)) return { ok: false, texto: FALTA_EL_SQL };
      throw err;
    }
    if (r.cambio) await anotar(ctx, { herramienta: "finanzas_marcar_incobrable", clientId: c.clientId, detalle: { cuentaId: c.id, incobrable: e.incobrable, motivo: e.motivo ?? null } });
    return {
      ok: true,
      datos: {
        cliente: r.cliente,
        guardado: !r.cambio
          ? e.incobrable
            ? `${r.cliente} ya estaba marcada incobrable (la marcó ${r.incobrable?.por} el ${r.incobrable?.en.slice(0, 10)}). No se cambió nada.`
            : `${r.cliente} no estaba marcada incobrable. No se cambió nada.`
          : e.incobrable
            ? `${r.cliente} quedó marcada incobrable a tu nombre. Ya no cuenta en lo por cobrar ni en lo comprometido; su monto va aparte, en «Incobrable». Se deshace con incobrable: false o desde su cuenta en Cobranza.`
            : `${r.cliente} vuelve a cobrarse: sus cuotas vuelven a la cola y a lo por cobrar.`,
      },
    };
  },
});

export const FINANZAS_REGISTRAR_EXTRACTO_BCR = definirDeFinanzas({
  nombre: "finanzas_registrar_extracto_bcr",
  titulo: "Registrar el extracto del BCR",
  guarda: "cajaEditar",
  escribe: true,
  descripcion:
    "Registra el extracto de un mes de una cuenta del BCR (colones o dólares): el saldo inicial, cada movimiento y el saldo final, que queda como el saldo de la cuenta el último día del mes. Marca cada movimiento: TRASLADO entre cuentas propias (de o hacia BAC, Mercury o una empresa de la casa), COBRO de un cliente, GASTO nuestro, INTERES o cargo del banco, u OTRO. Si el saldo final no es el inicial más los movimientos, no guarda nada y dice la diferencia. Si el mes ya estaba, pide reemplazar: true. Antes de llamarla, muéstrale a la persona los totales.",
  entrada: z.object({
    banco: z.string().trim().min(1).max(120).describe("La cuenta del BCR: «colones», «dólares» o su id."),
    periodo: extractoSchema.shape.periodo.describe("El mes del extracto, AAAA-MM."),
    saldoInicial: extractoSchema.shape.saldoInicial.describe("El saldo al empezar el mes, como lo dice el extracto."),
    saldoFinal: extractoSchema.shape.saldoFinal.describe("El saldo al terminar el mes."),
    movimientos: z.array(movimientoDeExtractoSchema).max(2000).describe("Los movimientos: fecha AAAA-MM-DD, descripción, referencia, monto con signo (entra +, sale −) y tipo."),
    reemplazar: z.boolean().optional().describe("true si el mes ya estaba registrado y la persona quiere reemplazarlo."),
  }),
  async leer(ctx, e) {
    const cuentas = await prisma.cuentaDeBanco.findMany({ where: { activa: true, origen: "MANUAL" }, select: { id: true, nombre: true, moneda: true } });
    const diarios = await prisma.movimientoBancoOdoo.groupBy({ by: ["diario", "moneda"] });
    // Las del BCR: las cargadas a mano cuyos movimientos Nexus no copia de Odoo (el BAC sí los copia).
    const delBcr = cuentas.filter((c) => !diarioDeLaCuenta(c, diarios));
    const pedida = e.banco.trim().toLowerCase();
    const moneda = /d[oó]lar|usd/.test(pedida) ? "USD" : /col[oó]n|crc/.test(pedida) ? "CRC" : null;
    const calzan = delBcr.filter((c) => c.id === e.banco.trim() || (moneda !== null && c.moneda === moneda));
    if (calzan.length !== 1) {
      return { ok: false, texto: `¿Qué cuenta del BCR? ${delBcr.map((c) => `«${c.nombre}» (${c.moneda === "CRC" ? "colones" : "dólares"}, id ${c.id})`).join("; ")}. Vuelve a llamar con su id. No se guardó nada.` };
    }
    const cuenta = calzan[0];
    let r;
    try {
      r = await registrarExtracto(
        { cuentaId: cuenta.id, periodo: e.periodo, saldoInicial: e.saldoInicial, saldoFinal: e.saldoFinal, movimientos: e.movimientos, reemplazar: e.reemplazar ?? false },
        ctx.persona.email,
        "claude",
      );
    } catch (err) {
      if (err instanceof ErrorDeCaja) return { ok: false, texto: err.message };
      if (esquemaDesactualizado(err)) return { ok: false, texto: FALTA_EL_SQL };
      throw err;
    }
    await anotar(ctx, { herramienta: "finanzas_registrar_extracto_bcr", clientId: null, detalle: { cuentaId: cuenta.id, periodo: e.periodo, movimientos: r.movimientos, saldoFinal: e.saldoFinal, reemplazo: r.reemplazo } });
    return {
      ok: true,
      datos: {
        guardado: `${r.reemplazo ? "Reemplazado" : "Registrado"} el extracto de ${r.periodo} de «${r.cuenta}»: ${r.movimientos} movimientos, saldo final ${monto(r.saldoFinal, r.moneda)} (queda como el saldo del ${r.saldoDelDia}).`,
        entradas: monto(r.entradas, r.moneda),
        salidas: monto(r.salidas, r.moneda),
        porTipo: r.porTipo.map((t) => ({ tipo: NOMBRE_DEL_TIPO[t.tipo], movimientos: t.movimientos, entradas: monto(t.entradas, r.moneda), salidas: monto(t.salidas, r.moneda) })),
        ...(r.avisos.length ? { avisos: r.avisos } : {}),
      },
    };
  },
});

export const ESCRITURAS_DE_FINANZAS = [FINANZAS_MARCAR_INCOBRABLE, FINANZAS_REGISTRAR_EXTRACTO_BCR] as const;
