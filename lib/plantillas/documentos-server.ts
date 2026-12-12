/**
 * lib/plantillas/documentos-server.ts — LOS DOCUMENTOS ARMADOS EN CLAUDE (pieza 2 del piloto de plantillas HTML, 5 dic;
 * DECISIONS «Plantillas HTML del conector»). SERVIDOR.
 *
 * El Claude de una persona llena una plantilla de Nexus y la sube con `subir_documento` (lib/conector-claude/
 * escrituras-server.ts). Cada subida es una VERSIÓN (`DocumentoHtml`) de un documento del proyecto: una copia del tipo
 * «Documento armado en Claude» (`TIPO_DOCUMENTO_DE_CLAUDE`), con su nombre, su estado, su enlace del cliente y archivar,
 * como cualquier otra. La primera subida crea el documento; las siguientes, con su id, le suman una versión.
 *
 * Al subir: la revisión de lo mínimo seguro (./revisar-html.ts) y la comparación con la versión vigente de la plantilla
 * (./comparar.ts), que se guarda con la versión. Para mostrarlo, el marco aislado (./aislado.ts) con los scripts de la
 * versión de la plantilla de la que partió.
 *
 * Quién puede: lo decide quien llama (el conector pide la celda de generar el documento de la plantilla; la pantalla, el
 * acceso al proyecto para leer).
 *
 * ⛔ Lo que sube Claude NO llega solo al cliente (como un bloque del motor en borrador): el enlace muestra la versión que
 * una PERSONA eligió (`alClienteEn`, la más reciente). Compartir el documento por primera vez elige la última; después,
 * cada versión nueva espera a que alguien la elija en Nexus («Mostrar esta versión al cliente»).
 * ⛔ Lo que es solo para el equipo (`data-interno`, 12 dic) no llega al cliente y un documento con huecos sin llenar no se
 * le presenta: el enlace sirve solo lo que devuelve ./para-el-cliente.ts (falla cerrado), y elegir una versión para el
 * cliente o compartirlo se niega con la lista de lo que falta (`NoSePuedePresentar`). El equipo lo ve con el rótulo
 * «Solo para el equipo».
 * ⛔ Al MOSTRAR se vuelve a pasar la revisión de lo mínimo seguro (./revisar-html.ts): una regla nueva alcanza también a lo
 * ya guardado, y un HTML que no la pasa no se pinta.
 * ⛔ «Armado con:» (2026-12-09): las reuniones que Claude dice haber usado quedan por versión (`ReunionDelDocumentoHtml`),
 * SOLO las de la cuenta del proyecto, por la regla única de pertenencia (`whereBelongsToClient`, invariante 1). Al
 * mostrarlas se vuelve a filtrar igual: una reunión que después pasó a otra cuenta deja de aparecer.
 */
import "server-only";
import { prisma } from "@/lib/db/prisma";
import { esquemaDesactualizado } from "@/lib/db/esquema";
import type { Prisma } from "@prisma/client";
import { TIPO_DOCUMENTO_DE_CLAUDE } from "@/lib/artefactos/tipos";
import { nombreGuardableDeUnaCopia, tituloLimpio } from "@/lib/artefactos/copias";
import { documentosDelTipo } from "@/lib/artefactos/copias-server";
import { leerEstructura } from "./estructura";
import { compararConLaPlantilla, VERSION_DE_LA_COMPARACION, type Comparacion } from "./comparar";
import { revisarHtml } from "./revisar-html";
import { htmlParaElMarco, scriptsDelHtml } from "./aislado";
import { conElRotuloInterno, paraElCliente } from "./para-el-cliente";
import { comoPasarAlKit } from "./kit";
import type { VersionVigente } from "./plantillas-server";
import { whereBelongsToClient } from "@/lib/sessions/project-sources";

export const SQL_DE_LOS_DOCUMENTOS = "scripts/sql/2026-12-05-documentos-html.sql";

/**
 * Por qué una versión no se le puede mostrar al cliente: quedan huecos sin llenar en lo que vería, o lo que es solo para
 * el equipo no se puede separar. Lo dice la pantalla tal cual.
 */
export class NoSePuedePresentar extends Error {
  constructor(
    readonly motivo: string,
    readonly huecos: string[],
  ) {
    super(huecos.length ? `${motivo} ${huecos.join(" · ")}` : motivo);
  }
}

/** Por qué una subida no entra: lo que la persona (o su Claude) tiene que arreglar. */
export class DocumentoRechazado extends Error {
  constructor(readonly problemas: string[]) {
    super(problemas.join(" "));
  }
}

export interface DocumentoSubido {
  canvasId: string;
  nombre: string;
  numero: number;
  /** true si esta subida creó el documento. */
  nuevo: boolean;
  comparacion: Comparacion;
  scriptsQueNoCorren: number;
  /** Cómo pasar al kit de interacciones lo que hacían esos scripts (vacío si corren todos). */
  comoPasarAlKit: string[];
  /** Trae el kit marcado pero cambiado (./aislado.ts › kitCambiado): no corre, y a Claude se le pide copiarlo tal cual. */
  kitCambiado: boolean;
  /** Si el documento está marcado como terminado. */
  terminado: boolean;
  /** La versión que ve el cliente por el enlace (null si nunca se eligió una) y si el enlace está abierto. */
  alCliente: number | null;
  compartido: boolean;
  /** Los ids de las reuniones que quedaron en «Armado con:» (las pedidas que son de la cuenta del proyecto). */
  reuniones: string[];
}

/**
 * ⛔ De las reuniones pedidas, las que son de la cuenta del proyecto, por la regla única de pertenencia (invariante 1). Las
 * demás (de otra cuenta, o ids que no existen) no se guardan. [] si no pidió ninguna.
 */
async function reunionesDeLaCuentaDelProyecto(projectId: string, ids: readonly string[]): Promise<string[]> {
  const pedidas = [...new Set(ids)];
  if (!pedidas.length) return [];
  const p = await prisma.project.findUnique({ where: { id: projectId }, select: { clientId: true } });
  if (!p) return [];
  const filas = await prisma.firefliesSession.findMany({ where: { id: { in: pedidas }, ...whereBelongsToClient(p.clientId) }, select: { id: true } });
  const deLaCuenta = new Set(filas.map((f) => f.id));
  return pedidas.filter((id) => deLaCuenta.has(id));
}

/**
 * EL filtro de «un documento armado en Claude de ESE proyecto» (el conector, la ruta del editor y las pruebas usan este):
 * null si no es de ahí o no es de este tipo. Con `vivo`, tampoco si está archivado.
 */
export async function documentoDelProyecto(projectId: string, canvasId: string, o: { vivo?: boolean } = {}) {
  return prisma.projectCanvas.findFirst({
    where: {
      id: canvasId,
      projectId,
      slug: null,
      tipoArtefacto: TIPO_DOCUMENTO_DE_CLAUDE,
      businessCaseId: null,
      ...(o.vivo ? { disabledAt: null } : {}),
    },
    select: { id: true, name: true, titulo: true, terminadoEn: true },
  });
}

/** La versión que ve el cliente (la elegida más recientemente) y si el enlace está abierto. */
async function loQueVeElCliente(canvasId: string): Promise<{ alCliente: number | null; compartido: boolean }> {
  const [v, acceso] = await Promise.all([
    prisma.documentoHtml.findFirst({ where: { canvasId, alClienteEn: { not: null } }, orderBy: { alClienteEn: "desc" }, select: { numero: true } }),
    prisma.accesoAlDocumento.findUnique({ where: { canvasId }, select: { revokedAt: true } }),
  ]);
  return { alCliente: v?.numero ?? null, compartido: !!acceso && !acceso.revokedAt };
}

/** Un nombre que no repita el de otro documento armado en Claude del proyecto: «Diseño de la integración 2». */
function nombreLibre(base: string, usados: readonly string[]): string {
  const ya = new Set(usados.map((n) => n.trim().toLowerCase()));
  if (!ya.has(base.toLowerCase())) return base;
  for (let i = 2; i < 200; i++) if (!ya.has(`${base} ${i}`.toLowerCase())) return `${base} ${i}`;
  return `${base} ${Date.now()}`;
}

/**
 * Sube una versión. Sin `canvasId` crea el documento (en construcción, último del riel); con él, le suma la versión
 * siguiente. null si `canvasId` no es un documento armado en Claude vivo de ese proyecto. `reuniones`: los ids de las
 * reuniones con que se armó; quedan solo las de la cuenta del proyecto (`DocumentoSubido.reuniones` dice cuáles).
 */
export async function subirDocumentoHtml(o: {
  projectId: string;
  plantilla: VersionVigente;
  html: string;
  nombre?: string | null;
  canvasId?: string | null;
  reuniones?: readonly string[];
  porEmail: string;
}): Promise<DocumentoSubido | null> {
  const revision = revisarHtml(o.html);
  if (!revision.ok) throw new DocumentoRechazado(revision.problemas);
  const comparacion = compararConLaPlantilla(o.plantilla.estructura, leerEstructura(o.html));
  const { scriptsQueNoCorren, textosQueNoCorren, kitCambiado } = htmlParaElMarco(o.html, { scriptsPermitidos: scriptsDelHtml(o.plantilla.version.html) });

  let doc: { id: string; nombre: string } | null = null;
  let terminado = false;
  if (o.canvasId) {
    const c = await documentoDelProyecto(o.projectId, o.canvasId, { vivo: true });
    if (!c) return null;
    doc = { id: c.id, nombre: c.titulo ?? c.name };
    terminado = !!c.terminadoEn;
  }
  const reuniones = await reunionesDeLaCuentaDelProyecto(o.projectId, o.reuniones ?? []);

  for (let intento = 0; intento < 3; intento++) {
    try {
      const subido = await prisma.$transaction(async (tx) => {
        let canvasId = doc?.id ?? null;
        let nombre = doc?.nombre ?? "";
        if (!canvasId) {
          const existentes = await documentosDelTipo(o.projectId, TIPO_DOCUMENTO_DE_CLAUDE);
          const titulo = nombreLibre(
            tituloLimpio(o.nombre ?? "") || o.plantilla.plantilla.nombre,
            existentes.map((e) => e.titulo ?? e.name),
          );
          const c = await tx.projectCanvas.create({
            data: {
              projectId: o.projectId,
              slug: null,
              tipoArtefacto: TIPO_DOCUMENTO_DE_CLAUDE,
              name: nombreGuardableDeUnaCopia(titulo),
              titulo,
              isDefault: false,
              order: existentes.reduce((m, e) => Math.max(m, e.order), -1) + 1,
              sections: [],
            },
            select: { id: true },
          });
          canvasId = c.id;
          nombre = titulo;
        }
        const ultima = await tx.documentoHtml.findFirst({ where: { canvasId }, orderBy: { numero: "desc" }, select: { numero: true } });
        const numero = (ultima?.numero ?? 0) + 1;
        await tx.documentoHtml.create({
          data: {
            canvasId,
            numero,
            plantillaVersionId: o.plantilla.version.id,
            html: o.html,
            bytes: revision.bytes,
            comparacion: comparacion as unknown as Prisma.InputJsonValue,
            subidoPor: o.porEmail,
            ...(reuniones.length ? { reuniones: { create: reuniones.map((sessionId) => ({ sessionId })) } } : {}),
          },
        });
        return { canvasId, nombre, numero, nuevo: !doc, comparacion, scriptsQueNoCorren, comoPasarAlKit: comoPasarAlKit(textosQueNoCorren), kitCambiado, terminado, reuniones };
      });
      return { ...subido, ...(await loQueVeElCliente(subido.canvasId)) };
    } catch (e) {
      // P2002: otra subida tomó el mismo número al mismo tiempo; se reintenta con el siguiente.
      if ((e as { code?: string }).code === "P2002" && intento < 2) continue;
      throw e;
    }
  }
  throw new Error("No se pudo numerar la versión.");
}

export interface VersionDelDocumento {
  numero: number;
  en: Date;
  por: string;
  bytes: number;
}

/** Una reunión de «Armado con:», para nombrarla y enlazarla en Nexus. */
export interface ReunionUsada {
  id: string;
  titulo: string;
  en: Date;
}

export interface DocumentoParaVer {
  numero: number;
  /** null si el HTML ya no pasa la revisión de lo mínimo seguro: no se pinta (`bloqueado` dice por qué). */
  srcDoc: string | null;
  bloqueado: string[];
  /** La versión que ve el cliente por el enlace (null si nunca se eligió) y si el enlace está abierto. */
  alCliente: number | null;
  compartido: boolean;
  scriptsQueNoCorren: number;
  /** De qué plantilla y versión partió (null si esa versión ya no está). */
  plantilla: { slug: string; nombre: string; version: number } | null;
  comparacion: Comparacion | null;
  versiones: VersionDelDocumento[];
  /** «Armado con:»: las reuniones con que se armó esta versión, de la más vieja a la más nueva ([] si no dijo ninguna). */
  reuniones: ReunionUsada[];
  /** Lo que vería el cliente de ESTA versión (./para-el-cliente.ts): qué se le oculta y si se le puede presentar. */
  paraElCliente: {
    /** Se le puede mostrar: no quedan huecos y lo interno se separa. */
    listo: boolean;
    /** Por qué no, en palabras (null si está listo). */
    motivo: string | null;
    huecos: string[];
    /** Qué se le oculta, pieza por pieza. */
    ocultas: string[];
    /** Cómo lo ve el cliente, para «Ver como el cliente» (null si no está listo). */
    srcDoc: string | null;
  };
}

/** La comparación guardada, o rehecha si se guardó con otra forma de comparar (o no se guardó). */
function laComparacion(guardada: unknown, html: string, plantillaHtml: string | null): Comparacion | null {
  const g = guardada as Partial<Comparacion> | null;
  if (g && g.version === VERSION_DE_LA_COMPARACION && Array.isArray(g.diferencias) && Array.isArray(g.faltan)) return g as Comparacion;
  return plantillaHtml ? compararConLaPlantilla(leerEstructura(plantillaHtml), leerEstructura(html)) : null;
}

/**
 * Una versión del documento (la última si no se dice), lista para el marco aislado. Solo por el id del canvas: quien
 * llama ya comprobó que el documento es del proyecto y de la empresa que corresponde. null si no tiene versiones.
 */
export async function documentoParaVer(canvasId: string, numero?: number | null): Promise<DocumentoParaVer | null> {
  const versiones = await prisma.documentoHtml.findMany({
    where: { canvasId },
    orderBy: { numero: "desc" },
    select: { numero: true, createdAt: true, subidoPor: true, bytes: true },
  });
  if (!versiones.length) return null;
  const elegido = numero && versiones.some((v) => v.numero === numero) ? numero : versiones[0].numero;
  const v = await prisma.documentoHtml.findUnique({
    where: { canvasId_numero: { canvasId, numero: elegido } },
    select: {
      id: true,
      numero: true,
      html: true,
      comparacion: true,
      plantillaVersion: { select: { numero: true, html: true, plantilla: { select: { slug: true, nombre: true } } } },
      canvas: { select: { project: { select: { clientId: true } } } },
    },
  });
  if (!v) return null;
  const pv = v.plantillaVersion;
  const clientId = v.canvas.project?.clientId ?? null;
  // ⛔ Otra vez por la regla única: una reunión que ya no es de la cuenta del proyecto no se nombra acá.
  // Sin la tabla (falta scripts/sql/2026-12-09-reuniones-del-documento-html.sql) el documento se ve igual, sin «Armado con:».
  const usadas = clientId
    ? await prisma.reunionDelDocumentoHtml
        .findMany({
          where: { documentoHtmlId: v.id, session: whereBelongsToClient(clientId) },
          orderBy: { session: { date: "asc" } },
          select: { session: { select: { id: true, title: true, date: true } } },
        })
        .catch((e: unknown) => {
          if (esquemaDesactualizado(e)) return [];
          throw e;
        })
    : [];
  const scriptsPermitidos = pv ? scriptsDelHtml(pv.html) : [];
  // La vista del equipo lleva el rótulo «Solo para el equipo» sobre lo interno; la del cliente, nada de eso.
  const marco = htmlParaElMarco(conElRotuloInterno(v.html), { scriptsPermitidos });
  const revision = revisarHtml(v.html);
  const cliente = paraElCliente(v.html, { plantillaHtml: pv?.html ?? null });
  return {
    numero: v.numero,
    srcDoc: revision.ok ? marco.srcDoc : null,
    bloqueado: revision.problemas,
    ...(await loQueVeElCliente(canvasId)),
    scriptsQueNoCorren: marco.scriptsQueNoCorren,
    plantilla: pv ? { slug: pv.plantilla.slug, nombre: pv.plantilla.nombre, version: pv.numero } : null,
    comparacion: laComparacion(v.comparacion, v.html, pv?.html ?? null),
    versiones: versiones.map((x) => ({ numero: x.numero, en: x.createdAt, por: x.subidoPor, bytes: x.bytes })),
    reuniones: usadas.map((u) => ({ id: u.session.id, titulo: u.session.title, en: u.session.date })),
    paraElCliente: cliente.ok
      ? {
          listo: revision.ok,
          motivo: revision.ok ? null : "No pasa la revisión de lo mínimo seguro.",
          huecos: [],
          ocultas: cliente.piezas,
          srcDoc: revision.ok ? htmlParaElMarco(cliente.html, { scriptsPermitidos }).srcDoc : null,
        }
      : {
          listo: false,
          motivo: cliente.motivo,
          huecos: cliente.huecos,
          ocultas: cliente.piezas,
          // Con solo huecos, el equipo igual ve cómo le quedaría al cliente (con los huecos a la vista).
          srcDoc: revision.ok && cliente.html ? htmlParaElMarco(cliente.html, { scriptsPermitidos }).srcDoc : null,
        },
  };
}

/**
 * El marco de la versión que una persona eligió para el cliente (la más reciente), para su enlace: sin quién la subió ni la
 * comparación, que son del equipo, y SIN lo interno (./para-el-cliente.ts). null si nunca se eligió una, si ya no pasa la
 * revisión o si lo interno no se puede separar (el enlace da 404: falla cerrado). Los huecos no la tumban: frenan elegirla y
 * compartirla, pero una versión que el cliente ya tenía se le sigue sirviendo (sin lo interno).
 */
export async function marcoParaElCliente(canvasId: string): Promise<string | null> {
  const v = await prisma.documentoHtml.findFirst({
    where: { canvasId, alClienteEn: { not: null } },
    orderBy: { alClienteEn: "desc" },
    select: { html: true, plantillaVersion: { select: { html: true } } },
  });
  if (!v || !revisarHtml(v.html).ok) return null;
  const cliente = paraElCliente(v.html, { plantillaHtml: v.plantillaVersion?.html ?? null });
  const html = cliente.html;
  if (!html) return null;
  return htmlParaElMarco(html, { scriptsPermitidos: v.plantillaVersion ? scriptsDelHtml(v.plantillaVersion.html) : [] }).srcDoc;
}

/** Si esa versión se le puede presentar al cliente; si no, lanza `NoSePuedePresentar`. false si la versión no existe. */
async function sePuedePresentar(canvasId: string, numero: number): Promise<boolean> {
  const v = await prisma.documentoHtml.findUnique({
    where: { canvasId_numero: { canvasId, numero } },
    select: { html: true, plantillaVersion: { select: { html: true } } },
  });
  if (!v) return false;
  const revision = revisarHtml(v.html);
  if (!revision.ok) throw new NoSePuedePresentar("Esta versión no pasa la revisión de lo mínimo seguro.", []);
  const cliente = paraElCliente(v.html, { plantillaHtml: v.plantillaVersion?.html ?? null });
  if (!cliente.ok) throw new NoSePuedePresentar(cliente.motivo, cliente.huecos);
  return true;
}

/**
 * Elige una versión para el cliente: desde ese momento el enlace muestra esa. false si la versión no existe; lanza
 * `NoSePuedePresentar` si le quedan huecos o lo interno no se separa (el cliente sigue viendo la que veía).
 */
export async function mostrarAlCliente(canvasId: string, numero: number, porEmail: string | null): Promise<boolean> {
  if (!(await sePuedePresentar(canvasId, numero))) return false;
  const r = await prisma.documentoHtml.updateMany({ where: { canvasId, numero }, data: { alClienteEn: new Date(), alClientePor: porEmail } });
  return r.count > 0;
}

/**
 * Al compartir el documento: si nunca se eligió una versión para el cliente, la última (compartir es la decisión de la
 * persona). Si ya hay una elegida, no la cambia: el enlace sigue mostrando esa. Lanza `NoSePuedePresentar` si la última
 * todavía tiene huecos: el enlace no se crea.
 */
export async function alCompartirElDocumento(canvasId: string, porEmail: string | null): Promise<void> {
  const ya = await prisma.documentoHtml.count({ where: { canvasId, alClienteEn: { not: null } } });
  if (ya) return;
  const ultima = await prisma.documentoHtml.findFirst({ where: { canvasId }, orderBy: { numero: "desc" }, select: { numero: true } });
  if (ultima) await mostrarAlCliente(canvasId, ultima.numero, porEmail);
}

/**
 * La última comparación de cada documento vivo de una plantilla (todas sus versiones): lo que lee la vista de lo
 * aprendido (pieza 3). Un documento archivado no cuenta.
 */
export async function comparacionesDeLaPlantilla(plantillaId: string): Promise<Array<{ canvasId: string; comparacion: Comparacion }>> {
  const filas = await prisma.documentoHtml.findMany({
    where: { plantillaVersion: { plantillaId }, canvas: { disabledAt: null } },
    orderBy: [{ canvasId: "asc" }, { numero: "desc" }],
    distinct: ["canvasId"],
    select: { canvasId: true, html: true, comparacion: true, plantillaVersion: { select: { html: true } } },
  });
  return filas.flatMap((f) => {
    const c = laComparacion(f.comparacion, f.html, f.plantillaVersion?.html ?? null);
    return c ? [{ canvasId: f.canvasId, comparacion: c }] : [];
  });
}
