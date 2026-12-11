/**
 * lib/plantillas/plantillas-server.ts — EL REGISTRO de las plantillas HTML del conector (piloto del 5 dic; DECISIONS
 * «Plantillas HTML del conector»). SERVIDOR. Leer es de todo interno; subir una versión nueva pide `plantillas.edit` (lo
 * comprueba la ruta).
 *
 * Una versión nueva entra solo si pasa la revisión de lo mínimo seguro (./revisar-html.ts) y trae al menos una sección
 * marcada (`data-seccion`): sin marcas no hay con qué comparar lo que suban las personas.
 */
import "server-only";
import { prisma } from "@/lib/db/prisma";
import { esquemaDesactualizado } from "@/lib/db/esquema";
import { leerEstructura, type EstructuraDelHtml } from "./estructura";
import { problemasDeLaPlantilla } from "./revisar-html";

export const SQL_DE_LAS_PLANTILLAS = "scripts/sql/2026-12-05-plantillas-html.sql";

export interface PlantillaEnLista {
  id: string;
  slug: string;
  nombre: string;
  paraQue: string;
  tipoArtefacto: string;
  vigente: { numero: number; en: Date; por: string } | null;
}

export interface VersionVigente {
  plantilla: { id: string; slug: string; nombre: string; paraQue: string; tipoArtefacto: string };
  version: { id: string; numero: number; html: string; instrucciones: string; nota: string | null; en: Date; por: string };
  estructura: EstructuraDelHtml;
}

/** Las plantillas activas con su versión vigente. null si falta el SQL. */
export async function listarPlantillasHtml(): Promise<PlantillaEnLista[] | null> {
  try {
    const filas = await prisma.plantillaHtml.findMany({
      where: { activa: true },
      orderBy: { nombre: "asc" },
      select: {
        id: true,
        slug: true,
        nombre: true,
        paraQue: true,
        tipoArtefacto: true,
        versiones: { orderBy: { numero: "desc" }, take: 1, select: { numero: true, createdAt: true, creadaPor: true } },
      },
    });
    return filas.map((p) => ({
      id: p.id,
      slug: p.slug,
      nombre: p.nombre,
      paraQue: p.paraQue,
      tipoArtefacto: p.tipoArtefacto,
      vigente: p.versiones[0] ? { numero: p.versiones[0].numero, en: p.versiones[0].createdAt, por: p.versiones[0].creadaPor } : null,
    }));
  } catch (e) {
    if (esquemaDesactualizado(e)) return null;
    throw e;
  }
}

/**
 * El HTML de la versión vigente de cada plantilla activa, por su id: para las previsualizaciones del listado (Conector de
 * Claude › Plantillas). Una sola lectura para todas, sin la estructura. null si falta el SQL.
 */
export async function htmlDeLasVigentes(): Promise<Map<string, string> | null> {
  try {
    const filas = await prisma.plantillaHtml.findMany({
      where: { activa: true },
      select: { id: true, versiones: { orderBy: { numero: "desc" }, take: 1, select: { html: true } } },
    });
    return new Map(filas.flatMap((p) => (p.versiones[0] ? [[p.id, p.versiones[0].html] as const] : [])));
  } catch (e) {
    if (esquemaDesactualizado(e)) return null;
    throw e;
  }
}

/** La versión vigente de una plantilla activa (por su slug o su id), con su estructura. null si no existe o falta el SQL. */
export async function versionVigente(slugOId: string): Promise<VersionVigente | null> {
  try {
    const p = await prisma.plantillaHtml.findFirst({
      where: { activa: true, OR: [{ slug: slugOId }, { id: slugOId }] },
      select: {
        id: true,
        slug: true,
        nombre: true,
        paraQue: true,
        tipoArtefacto: true,
        versiones: { orderBy: { numero: "desc" }, take: 1 },
      },
    });
    const v = p?.versiones[0];
    if (!p || !v) return null;
    return {
      plantilla: { id: p.id, slug: p.slug, nombre: p.nombre, paraQue: p.paraQue, tipoArtefacto: p.tipoArtefacto },
      version: { id: v.id, numero: v.numero, html: v.html, instrucciones: v.instrucciones, nota: v.nota, en: v.createdAt, por: v.creadaPor },
      estructura: leerEstructura(v.html),
    };
  } catch (e) {
    if (esquemaDesactualizado(e)) return null;
    throw e;
  }
}

/** Una plantilla con TODAS sus versiones (sin el HTML), para su página. */
export async function plantillaConVersiones(slug: string) {
  try {
    return await prisma.plantillaHtml.findUnique({
      where: { slug },
      select: {
        id: true,
        slug: true,
        nombre: true,
        paraQue: true,
        tipoArtefacto: true,
        activa: true,
        versiones: {
          orderBy: { numero: "desc" },
          select: { id: true, numero: true, nota: true, creadaPor: true, createdAt: true, instrucciones: true },
        },
      },
    });
  } catch (e) {
    if (esquemaDesactualizado(e)) return null;
    throw e;
  }
}

/** Lo que dice por qué una versión no entra. */
export class VersionRechazada extends Error {
  constructor(readonly problemas: string[]) {
    super(problemas.join(" "));
  }
}

export { problemasDeLaPlantilla };

/**
 * Sube una versión nueva: la que usan todos desde ese momento. Si la plantilla no existe, la crea (la semilla). El número
 * es el siguiente, dentro de una transacción (dos que suben a la vez no chocan en silencio: la segunda reintenta).
 */
export async function subirVersionDePlantilla(o: {
  slug: string;
  nombre?: string;
  paraQue?: string;
  tipoArtefacto?: string;
  html: string;
  instrucciones: string;
  nota?: string | null;
  porEmail: string;
}): Promise<{ plantillaId: string; numero: number }> {
  const problemas = problemasDeLaPlantilla(o.html);
  if (!o.instrucciones.trim()) problemas.push("Faltan las instrucciones para el Claude que la llena.");
  if (problemas.length) throw new VersionRechazada(problemas);
  for (let intento = 0; intento < 3; intento++) {
    try {
      return await prisma.$transaction(async (tx) => {
        let p: { id: string; activa?: boolean } | null = await tx.plantillaHtml.findUnique({ where: { slug: o.slug }, select: { id: true, activa: true } });
        // Una retirada no la ofrecen la lista ni el conector: tampoco recibe versiones.
        if (p && p.activa === false) throw new VersionRechazada(["Esa plantilla está retirada: ni la lista de plantillas ni el conector la ofrecen."]);
        if (!p) {
          if (!o.nombre || !o.paraQue || !o.tipoArtefacto) throw new VersionRechazada(["Esa plantilla no existe."]);
          p = await tx.plantillaHtml.create({
            data: { slug: o.slug, nombre: o.nombre, paraQue: o.paraQue, tipoArtefacto: o.tipoArtefacto },
            select: { id: true },
          });
        }
        const ultima = await tx.versionDePlantilla.findFirst({ where: { plantillaId: p.id }, orderBy: { numero: "desc" }, select: { numero: true } });
        const numero = (ultima?.numero ?? 0) + 1;
        await tx.versionDePlantilla.create({
          data: { plantillaId: p.id, numero, html: o.html, instrucciones: o.instrucciones.trim(), nota: o.nota?.trim() || null, creadaPor: o.porEmail },
        });
        await tx.plantillaHtml.update({ where: { id: p.id }, data: { updatedAt: new Date() } });
        return { plantillaId: p.id, numero };
      });
    } catch (e) {
      // P2002: otra versión tomó el mismo número al mismo tiempo; se reintenta con el siguiente.
      if ((e as { code?: string }).code === "P2002" && intento < 2) continue;
      throw e;
    }
  }
  throw new Error("No se pudo numerar la versión.");
}
