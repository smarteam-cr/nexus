/**
 * lib/finanzas/decisiones-server.ts — las decisiones de dirección que se toman desde el punto de equilibrio (2026-10-05).
 * Server-only.
 *
 * La primera fue si lo que pagan los aliados cuenta para cubrir el piso; después, cómo cuentan las licencias y de dónde
 * salen lo facturado y lo cobrado (la fuente, 2026-12-13). Hasta esta fecha era la constante
 * `PARTNERSHIP_CUBRE_EL_PISO` de lib/finanzas/equilibrio.ts, esperando la respuesta de dirección. La constante sigue
 * siendo el valor POR DEFECTO —el que rige mientras nadie decidió— y DECISIONS la declara; la decisión tomada en la
 * página manda sobre ella y queda firmada (quién y cuándo).
 *
 * ⚠ Sin `import "server-only"`: lo importa lib/cobranza/queries.ts, que las pruebas cargan. Como queries.ts, es código de
 * servidor por lo que importa (Prisma), no por la marca.
 */
import { prisma } from "@/lib/db/prisma";
import { esquemaDesactualizado } from "@/lib/db/esquema";
import { MODOS_LICENCIAS, type ModoLicencias } from "./licencias";

export const CLAVE_ALIADOS = "aliados-cubren-piso";
/** Cómo cuentan las licencias revendidas (2026-10-17, lib/finanzas/licencias.ts): SOLO_SERVICIO o INGRESO_Y_COSTO. */
export const CLAVE_LICENCIAS = "licencias-en-equilibrio";
/**
 * De dónde salen lo facturado y lo cobrado (plan «Finanzas sin diferencias», paso 8, 2026-12-13): CUOTAS o FACTURAS. Sin
 * fila es CUOTAS: al desplegar, nada cambia hasta que Alex lo enciende, y lo apaga con el mismo clic, sin deploy.
 */
export const CLAVE_FUENTE = "fuente-del-facturado";
export const FUENTES_DEL_FACTURADO = ["CUOTAS", "FACTURAS"] as const;
export type FuenteDelFacturado = (typeof FUENTES_DEL_FACTURADO)[number];

export interface DecisionAliados {
  cuentan: boolean;
  decididoPor: string;
  /** ISO. */
  decididoEn: string;
}

/**
 * La decisión tomada, o null si todavía no se decidió.
 * ⚠ Si la tabla no existe (el SQL de 2026-10-05 sin aplicar), no tumba el reporte: lee como «sin decidir» y lo dice
 * en el log. El chequeo de esquema del deploy es el que lo frena antes.
 * ⛔ SOLO eso (tabla o columna que no existe, P2021/P2022 — `esquemaDesactualizado`). Hasta el 2026-10-05 se tragaba
 * cualquier error: con la base caída (P1001) el punto de equilibrio volvía a la regla por defecto en silencio, como si
 * dirección no hubiera decidido nada. Cualquier otro error se relanza.
 */
export async function leerDecisionAliados(): Promise<DecisionAliados | null> {
  try {
    const d = await prisma.decisionFinanzas.findUnique({
      where: { clave: CLAVE_ALIADOS },
      select: { valor: true, decididoPor: true, decididoEn: true },
    });
    return d ? { cuentan: d.valor === "SI", decididoPor: d.decididoPor, decididoEn: d.decididoEn.toISOString() } : null;
  } catch (e) {
    if (!esquemaDesactualizado(e)) throw e;
    // Aviso y no error: la página sigue bien con «sin decidir». Con `dev:prod` antes del SQL, un error pintaba la pantalla
    // roja de Next como si algo se hubiera roto.
    console.warn("[equilibrio] no se pudo leer la decisión sobre los aliados (¿falta el SQL de 2026-10-05?): se toma «sin decidir»");
    return null;
  }
}

export interface DecisionLicencias {
  modo: ModoLicencias;
  decididoPor: string;
  /** ISO. */
  decididoEn: string;
}

/** La decisión sobre las licencias revendidas, o null si todavía no se decidió. Misma tolerancia que la de los aliados. */
export async function leerDecisionLicencias(): Promise<DecisionLicencias | null> {
  try {
    const d = await prisma.decisionFinanzas.findUnique({
      where: { clave: CLAVE_LICENCIAS },
      select: { valor: true, decididoPor: true, decididoEn: true },
    });
    if (!d || !(MODOS_LICENCIAS as readonly string[]).includes(d.valor)) return null;
    return { modo: d.valor as ModoLicencias, decididoPor: d.decididoPor, decididoEn: d.decididoEn.toISOString() };
  } catch (e) {
    if (!esquemaDesactualizado(e)) throw e;
    console.warn("[equilibrio] no se pudo leer la decisión sobre las licencias (¿falta el SQL de 2026-10-05?): se toma «sin decidir»");
    return null;
  }
}

export async function guardarDecisionLicencias(modo: ModoLicencias, actor: string, nota: string | null): Promise<void> {
  const datos = { valor: modo, decididoPor: actor, decididoEn: new Date(), nota: nota?.trim() || null };
  await prisma.decisionFinanzas.upsert({
    where: { clave: CLAVE_LICENCIAS },
    create: { clave: CLAVE_LICENCIAS, ...datos },
    update: datos,
  });
}

/** Guarda la decisión, con quién la tomó (sale del guard) y cuándo. Cambiarla después es volver a guardarla. */
export async function guardarDecisionAliados(cuentan: boolean, actor: string, nota: string | null): Promise<void> {
  const datos = { valor: cuentan ? "SI" : "NO", decididoPor: actor, decididoEn: new Date(), nota: nota?.trim() || null };
  await prisma.decisionFinanzas.upsert({
    where: { clave: CLAVE_ALIADOS },
    create: { clave: CLAVE_ALIADOS, ...datos },
    update: datos,
  });
}

export interface DecisionFuente {
  fuente: FuenteDelFacturado;
  /** null: nadie la cambió todavía (son las cuotas, como siempre). */
  decididoPor: string | null;
  /** ISO, o null. */
  decididoEn: string | null;
}

/**
 * La fuente de lo facturado. Sin fila, con un valor que no se conoce o sin la tabla, son las CUOTAS: lo seguro es lo de
 * siempre. Cualquier otro error se relanza (con la base caída no se cambia de fuente en silencio).
 */
export async function leerDecisionFuente(): Promise<DecisionFuente> {
  try {
    const d = await prisma.decisionFinanzas.findUnique({
      where: { clave: CLAVE_FUENTE },
      select: { valor: true, decididoPor: true, decididoEn: true },
    });
    if (!d) return { fuente: "CUOTAS", decididoPor: null, decididoEn: null };
    const fuente: FuenteDelFacturado = d.valor === "FACTURAS" ? "FACTURAS" : "CUOTAS";
    return { fuente, decididoPor: d.decididoPor, decididoEn: d.decididoEn.toISOString() };
  } catch (e) {
    if (!esquemaDesactualizado(e)) throw e;
    console.warn("[equilibrio] no se pudo leer la fuente de lo facturado: se toman las cuotas");
    return { fuente: "CUOTAS", decididoPor: null, decididoEn: null };
  }
}

/** Cambia la fuente, firmada. Volver atrás es guardar la otra. */
export async function guardarDecisionFuente(fuente: FuenteDelFacturado, actor: string, nota: string | null): Promise<void> {
  const datos = { valor: fuente, decididoPor: actor, decididoEn: new Date(), nota: nota?.trim() || null };
  await prisma.decisionFinanzas.upsert({
    where: { clave: CLAVE_FUENTE },
    create: { clave: CLAVE_FUENTE, ...datos },
    update: datos,
  });
  // DecisionFinanzas guarda la última y no su historia: el registro de quién la movió queda en el log del servidor.
  console.info(`[equilibrio] fuente de lo facturado → ${fuente} (${actor})`);
}
