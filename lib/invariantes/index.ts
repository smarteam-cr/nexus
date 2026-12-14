/**
 * lib/invariantes/index.ts — el registro de los invariantes SOLO-BASE (B-07, 2026-09-04).
 *
 * «Solo-base» = se contestan con una lectura de Postgres y nada más: sin HubSpot (INV2, INV13),
 * sin el sistema de archivos (INV6, INV12, INV17), sin el schema ni los enums del cliente (INV4,
 * INV7), sin el predicado de alcance en memoria (INV9), sin el registry de agentes (INV15) ni la
 * lectura de Meet (INV16). Esos siguen viviendo en `scripts/check-invariants.ts`, que corre a mano.
 *
 * Los de acá los corre el script (como consumidor: `lib/invariantes/invariantes.test.ts` vigila
 * que consuma TODOS), y desde B-08 un job diario que deja el resultado en el semáforo de
 * Integraciones. `/api/health` los resume en un booleano (B-09), que NO decide el `ok` del health:
 * un invariante en rojo no tumba el deploy.
 */
import type { PrismaClient } from "@prisma/client";
import type { Invariante, ResultadoDeInvariante } from "./contrato";
import { INV1, INV21, INV37 } from "./sesiones";
import { INV10, INV11, INV14, INV8, INV8c } from "./proyectos";
import { INV18, INV20, INV25, INV26, INV27, INV28, INV3, INV32, INV33, INV34, INV35, INV36, INV5 } from "./cobranza";
import { INV22 } from "./cronograma";
import { INV23, INV24, INV30, INV31 } from "./odoo";
import { INV38, INV39, INV40, INV41, INV42, INV43, INV63 } from "./tareas";
import { INV44, INV46 } from "./lecturas";
import { INV45 } from "./hechos";
import { INV47, INV52 } from "./reuniones";
import { INV49, INV53 } from "./google";
import { INV51, INV56 } from "./empresa";
import { INV57, INV62 } from "./analizador-venta";
import { INV50 } from "./partner";
import { INV54 } from "./hubspot";
import { INV55 } from "./smartloop";
import { INV58 } from "./tests-diagnostico";
import { INV59 } from "./escala";
import { INV60 } from "./banco-odoo";
import { INV61 } from "./exploraciones";
import { INV64 } from "./documentos-de-la-empresa";
import { INV65 } from "./artefactos";
import { INV66 } from "./pagos-de-facturas";
import { INV67 } from "./facturas";
export type { Invariante, ResultadoDeInvariante } from "./contrato";
export { INV1, INV3, INV5, INV8, INV8c, INV10, INV11, INV14, INV18, INV20, INV21, INV22, INV23, INV24, INV25, INV26, INV27, INV28, INV30, INV31, INV32, INV33, INV34, INV35, INV36, INV37, INV38, INV39, INV40, INV41, INV42, INV43, INV44, INV45, INV46, INV47 };
export { INV49, INV50, INV51, INV52, INV53, INV54, INV55, INV56, INV57, INV58, INV59, INV60, INV61, INV62, INV63, INV64, INV65, INV66, INV67 };

/** En el orden en que el gate los imprime. Sumar uno acá es lo que lo pone en el job y en /api/health. */
export const INVARIANTES_SOLO_BASE: readonly Invariante[] = [
  INV1, INV3, INV5, INV8, INV8c, INV10, INV11, INV14, INV18, INV20, INV21, INV22, INV23, INV24, INV25, INV26, INV27, INV28, INV30,
  INV31, INV32, INV33, INV34, INV35, INV36, INV37, INV38, INV39, INV40, INV41, INV42, INV43, INV44, INV45, INV46, INV47,
  INV49, INV50, INV51, INV52, INV53, INV54, INV55, INV56, INV57, INV58, INV59, INV60, INV61, INV62, INV63, INV64, INV65, INV66, INV67,
];

export type CorridaDeInvariantes = {
  ok: boolean;
  resultados: Array<{ id: string; nombre: string } & ResultadoDeInvariante>;
};

/**
 * Corre todos los solo-base en orden. A diferencia del script (donde una excepción tumba el gate
 * entero, y está bien: alguien lo está mirando), acá una excepción se registra como «no
 * verificable» y NO cuenta como cumplido: para un job, «no pude mirar» y «está bien» tienen que
 * ser cosas distintas.
 */
export async function correrInvariantesSoloBase(
  db: PrismaClient,
  ahora: Date = new Date(),
  invariantes: readonly Invariante[] = INVARIANTES_SOLO_BASE,
): Promise<CorridaDeInvariantes> {
  const resultados: CorridaDeInvariantes["resultados"] = [];
  for (const inv of invariantes) {
    try {
      const r = await inv.correr(db, ahora);
      resultados.push({ id: inv.id, nombre: inv.nombre, ...r });
    } catch (e) {
      const mensaje = e instanceof Error ? `${e.name}: ${e.message}` : String(e);
      resultados.push({ id: inv.id, nombre: inv.nombre, ok: false, lineas: [`⚠ INV${inv.id} no verificable: ${mensaje}`] });
    }
  }
  return { ok: resultados.every((r) => r.ok), resultados };
}
