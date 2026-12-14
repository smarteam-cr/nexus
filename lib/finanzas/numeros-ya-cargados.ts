/**
 * lib/finanzas/numeros-ya-cargados.ts — los números de factura que ya están cargados en otro lado (2026-12-13, «toda
 * factura cuenta una vez»): en una comisión de aliado (`facturaAliado` o escrito en su concepto) y en un ingreso variable
 * (su referencia o escrito en su concepto). Cada número va con dónde está, en palabras de la pantalla («la comisión de B
 * B Consultores de enero de 2026»): es el porqué de su fila en «Facturas por confirmar». Los usan la clase de cada
 * factura (clase-de-factura-server.ts) e INV67.
 *
 * Sin `server-only` y con la base como argumento, a propósito: INV67 corre con la base que le pasan (el gate, el job y la
 * base falsa de sus pruebas) y solo carga el lector de las facturas cuando hay algún número que mirar.
 */
import type { PrismaClient } from "@prisma/client";
import { normalizarNumero, numerosEnElTexto } from "./clase-de-factura";

export interface NumerosYaCargados {
  /** Número de factura (con `normalizarNumero`) → la comisión que lo nombra. */
  deComisiones: Map<string, string>;
  /** Número de factura → el ingreso variable que lo nombra. */
  deIngresosVariables: Map<string, string>;
}

const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const mesDe = (fecha: Date) => `${MESES[fecha.getUTCMonth()]} de ${fecha.getUTCFullYear()}`;

/** Dónde está cada número: el primero que lo nombra y, si hay más, cuántos («… (y en 1 más)»). */
function juntar(lugares: Map<string, string[]>): Map<string, string> {
  const out = new Map<string, string>();
  for (const [n, l] of lugares) out.set(n, l.length > 1 ? `${l[0]} (y en ${l.length - 1} más)` : l[0]);
  return out;
}

/** Los números de un campo de texto libre: los que trae adentro, o el campo entero si no trae ninguno con forma de número. */
const delCampo = (texto: string | null): string[] => {
  const adentro = numerosEnElTexto(texto);
  return adentro.length ? adentro : [normalizarNumero(texto)];
};

function anotar(lugares: Map<string, string[]>, numeros: string[], donde: string) {
  for (const n of new Set(numeros)) {
    if (!n) continue;
    const l = lugares.get(n) ?? [];
    l.push(donde);
    lugares.set(n, l);
  }
}

export async function numerosYaCargados(db: Pick<PrismaClient, "comisionPartner" | "ingresoVariable">): Promise<NumerosYaCargados> {
  const [comisiones, ingresos] = await Promise.all([
    db.comisionPartner.findMany({ select: { partner: true, fecha: true, facturaAliado: true, concepto: true }, orderBy: [{ fecha: "asc" }, { id: "asc" }] }),
    db.ingresoVariable.findMany({ select: { concepto: true, fecha: true, referenciaExterna: true }, orderBy: [{ fecha: "asc" }, { id: "asc" }] }),
  ]);
  const deComisiones = new Map<string, string[]>();
  for (const c of comisiones) {
    // `facturaAliado` es texto libre: entero («FAC/2026/0222») o con números adentro («Factura FAC/2026/0202 y 0203»).
    const numeros = [...delCampo(c.facturaAliado), ...numerosEnElTexto(c.concepto)];
    anotar(deComisiones, numeros, `la comisión de ${c.partner} de ${mesDe(c.fecha)}`);
  }
  const deIngresosVariables = new Map<string, string[]>();
  for (const v of ingresos) {
    const numeros = [...delCampo(v.referenciaExterna), ...numerosEnElTexto(v.concepto)];
    anotar(deIngresosVariables, numeros, `el ingreso variable «${v.concepto}» de ${mesDe(v.fecha)}`);
  }
  return { deComisiones: juntar(deComisiones), deIngresosVariables: juntar(deIngresosVariables) };
}
