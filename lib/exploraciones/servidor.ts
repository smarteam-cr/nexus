/**
 * lib/exploraciones/servidor.ts — leer, listar y cambiar exploraciones de venta. SERVIDOR.
 *
 * ⚠ DOS escritores sobre la misma fila: el vendedor (lo confirmado, y usar o descartar lo propuesto)
 * y el agente (que suma propuestas). Los dos escriben dentro de una transacción que primero BLOQUEA
 * la fila (`FOR UPDATE`) y la vuelve a leer: si no, una corrida que leyó antes de un «Descartar»
 * podía volver a escribir lo descartado. Además, lo confirmado lleva su versión: si dos personas
 * cambian lo mismo a la vez, la segunda recibe un 409 en vez de pisar a la primera.
 */
import type { FotoDeLaEscala } from "./foto-de-la-escala";
import type { PreguntasDelDemo } from "@/lib/analizador-venta/para-la-guia";
import "server-only";
import type { Prisma } from "@prisma/client";
import type { ResultadoDelChequeo } from "@/lib/escala/chequeo";
import { leerEscalaVigente } from "@/lib/escala/documento/vigente";
import type { Cierre, Despues, Escala } from "@/lib/escala/documento/tipos";
import { esquemaDesactualizado, modeloDisponible } from "@/lib/db/esquema";
import { prisma } from "@/lib/db/prisma";
import { cuantasParaRevisar, listaParaProponer, queSigue, type PuntoDeCalidad } from "./calidad";
import { aplicarOperaciones, cambioLoConfirmado, operacionesDeLaPantalla, type EstadoDeExploracion, type ItemPropuesto, type Operacion, type Validez } from "./contenido";
import { leerContenido, leerPropuesta, VALIDADOR_ESTRICTO } from "./esquemas";
import { escalaParaElLienzo, idsDeLaEscala, type EscalaDelLienzo } from "./escala-del-lienzo";
import type { DocumentoDeLaLista } from "./documentos";
import { proximaReunion, type ReunionDeLaExploracion } from "./guia";
import { hoyEnCostaRica } from "./fechas";
import type { ReunionSinLeer } from "./lectura";
import { chequeoConfirmado } from "./mapa";
import { conLoPropuesto, loPropuestoQueEntra } from "./lo-propuesto-en-el-diagnostico";
import { leerLoLeido, type LoLeidoDeHubspot } from "./lo-leido";
import { bloqueParaLaPropuesta, casosElegidosParaLaPropuesta, fuentesDeLosCasos, posicionDesdeElChequeo } from "./para-la-propuesta";
import { actividadesDelElegidoServidor, queHacemosDelCaso } from "@/lib/casos-de-uso/armado-server";
import type { PosicionEnLaEscala } from "@/lib/escala/posicion";
import { perdidaDeLaEscala, type PerdidaDeLaEscala } from "./perdida-de-la-escala";
import type { ViaDelCongelado } from "@/lib/handoff/congelado";
import { DE_LA_PREVENTA, marcoDe, type ClaveDeMarco } from "./marco";

export const SQL_DE_EXPLORACIONES = "scripts/sql/2026-10-01-exploracion-de-venta.sql";

const SELECT_FILA = {
  id: true,
  clientId: true,
  projectId: true,
  marco: true,
  edicion: true,
  perfilCierre: true,
  perfilDespues: true,
  areas: true,
  contenido: true,
  propuesta: true,
  test: true,
  responsableEmail: true,
  creadaPor: true,
  version: true,
  archivadaEn: true,
  createdAt: true,
  updatedAt: true,
  client: {
    select: {
      id: true,
      name: true,
      hubspotCompanyId: true,
      industry: true,
      kind: true,
      // Lo que lee la lectura de preparación (N6), de los datos de la empresa.
      aQuienVende: true,
      perfilDespues: true,
      trafico: true,
      baseConsentimiento: true,
    },
  },
} satisfies Prisma.ExploracionDeVentaSelect;

export type FilaDeExploracion = Prisma.ExploracionDeVentaGetPayload<{ select: typeof SELECT_FILA }>;

const CIERRES = new Set<string>(["con equipo", "transaccional", "mixta"]);
const DESPUES = new Set<string>(["única", "recompra", "continua"]);

export function estadoDesdeFila(fila: Pick<FilaDeExploracion, "contenido" | "propuesta" | "areas" | "edicion" | "perfilCierre" | "perfilDespues" | "responsableEmail" | "archivadaEn">): EstadoDeExploracion {
  return {
    contenido: leerContenido(fila.contenido),
    propuesta: leerPropuesta(fila.propuesta),
    areas: fila.areas,
    edicion: fila.edicion,
    perfilCierre: fila.perfilCierre && CIERRES.has(fila.perfilCierre) ? (fila.perfilCierre as Cierre) : null,
    perfilDespues: fila.perfilDespues && DESPUES.has(fila.perfilDespues) ? (fila.perfilDespues as Despues) : null,
    responsableEmail: fila.responsableEmail,
    archivada: fila.archivadaEn !== null,
  };
}

// ── La escala ────────────────────────────────────────────────────────────────

export type EscalaParaExplorar =
  | { estado: "ok"; general: Escala; aviso: string | null }
  | { estado: "sin-publicar" }
  | { estado: "sin-tablas" };

export async function escalaParaExplorar(): Promise<EscalaParaExplorar> {
  const v = await leerEscalaVigente();
  if (v.estado !== "ok") return v;
  return { estado: "ok", general: v.escala, aviso: v.aviso };
}

export function escalaDeLaExploracion(general: Escala, estado: EstadoDeExploracion): EscalaDelLienzo {
  return escalaParaElLienzo(general, estado.edicion, { cierre: estado.perfilCierre, despues: estado.perfilDespues });
}

/**
 * El diagnóstico con lo propuesto (9 dic, ./lo-propuesto-en-el-diagnostico.ts): el estado con lo que propuso Nexus como si
 * se hubiera usado, con la validación estricta del servidor (la misma que usa publicar), y la lista de esas propuestas. Lo
 * leen la página interna, el Resumen, la descripción de cada área y «Publicar»; la página pública no.
 */
export function diagnosticoConLoPropuesto(
  general: Escala,
  estado: EstadoDeExploracion,
  /** `soloDe`: solo lo propuesto de estas partes (al publicar, las de los equipos que ve el cliente). */
  o: { soloDe?: ReadonlySet<string> } = {},
): { estado: EstadoDeExploracion; propuestas: ItemPropuesto[] } {
  const lienzo = escalaDeLaExploracion(general, estado);
  const validez = validezPara(general, lienzo);
  const todas = loPropuestoQueEntra(estado, lienzo.areas, validez);
  const elegidas = o.soloDe ? todas.filter((it) => it.destino.tipo === "nivel" && o.soloDe!.has(it.destino.dimensionId)) : todas;
  const r = conLoPropuesto(estado, elegidas, validez, VALIDADOR_ESTRICTO);
  return { estado: r.estado, propuestas: r.usadas };
}

/** El chequeo de lo confirmado con evidencia (mapa.ts › `chequeoConfirmado`). */
export function chequeoDe(escala: EscalaDelLienzo, estado: EstadoDeExploracion): ResultadoDelChequeo {
  return chequeoConfirmado(escala, estado);
}

export function validezPara(general: Escala, escala: EscalaDelLienzo): Validez {
  const ids = idsDeLaEscala(escala);
  return {
    dimensiones: ids.dimensiones,
    criterios: ids.criterios,
    areas: new Set(general.areas.map((a) => a.id)),
    ediciones: new Set(general.ediciones.map((e) => e.slug)),
    perfilesHabituales: Object.fromEntries(general.ediciones.map((e) => [e.slug, e.perfilHabitual])),
    escalaVersion: general.version,
  };
}

// ── Leer y listar ─────────────────────────────────────────────────────────────

export type LecturaDeExploracion =
  | { estado: "ok"; fila: FilaDeExploracion }
  | { estado: "no-existe" }
  /** Falta correr el SQL (o reiniciar con el cliente de Prisma nuevo). */
  | { estado: "sin-tablas" };

export async function leerExploracion(id: string): Promise<LecturaDeExploracion> {
  if (!modeloDisponible(prisma.exploracionDeVenta)) return { estado: "sin-tablas" };
  try {
    const fila = await prisma.exploracionDeVenta.findUnique({ where: { id }, select: SELECT_FILA });
    return fila ? { estado: "ok", fila } : { estado: "no-existe" };
  } catch (e) {
    if (esquemaDesactualizado(e)) return { estado: "sin-tablas" };
    throw e;
  }
}

export interface FilaDeLaLista {
  id: string;
  /** Para cambiar quién la lleva desde el listado sin abrirla (el PATCH pide la versión). */
  version: number;
  empresa: string;
  clientId: string;
  hubspotCompanyId: string | null;
  edicion: string | null;
  areas: string[];
  queSigue: string;
  cumplidos: number;
  total: number;
  /** Los puntos de «lista para proponer», en orden: la barra pinta cuáles faltan, no solo cuántos. */
  puntos: { id: PuntoDeCalidad["id"]; titulo: string; cumplido: boolean }[];
  responsableEmail: string | null;
  /** El nombre de quien la lleva, si es del equipo (para las iniciales de la lista). */
  responsableNombre: string | null;
  /** Lo que el agente sugirió y espera que alguien lo use o lo descarte. */
  sugeridas: number;
  /** La fecha de la próxima reunión: la próxima sesión planeada o, si no hay, la agenda de HubSpot. La lee «Para ti». */
  proximaReunion: string | null;
  /** La sesión de esa próxima reunión, si es una sesión planeada: «Abrir la guía» de «Para ti» abre esa sesión. */
  proximaSesionId: string | null;
  creadaEn: string;
  actualizadaEn: string;
}

export type ListaDeExploraciones = { estado: "ok"; filas: FilaDeLaLista[] } | { estado: "sin-tablas" };

export async function listarExploraciones(general: Escala | null): Promise<ListaDeExploraciones> {
  if (!modeloDisponible(prisma.exploracionDeVenta)) return { estado: "sin-tablas" };
  let filas: FilaDeExploracion[];
  try {
    filas = await prisma.exploracionDeVenta.findMany({
      where: { archivadaEn: null, ...DE_LA_PREVENTA },
      orderBy: { updatedAt: "desc" },
      take: 200,
      select: SELECT_FILA,
    });
  } catch (e) {
    if (esquemaDesactualizado(e)) return { estado: "sin-tablas" };
    throw e;
  }
  const correos = [...new Set(filas.map((f) => f.responsableEmail).filter((c): c is string => !!c))];
  const equipo = correos.length
    ? await prisma.teamMember.findMany({ where: { email: { in: correos } }, select: { email: true, name: true } })
    : [];
  const nombreDe = new Map(equipo.map((m) => [m.email.toLowerCase(), m.name]));
  const hoy = hoyEnCostaRica();
  return {
    estado: "ok",
    filas: filas.map((f) => {
      const estado = estadoDesdeFila(f);
      const escala = general ? escalaDeLaExploracion(general, estado) : null;
      let puntos: PuntoDeCalidad[] = [];
      let sigue = "Falta publicar la escala en Nexus.";
      if (escala) {
        const chequeo = chequeoDe(escala, estado);
        puntos = listaParaProponer(estado, chequeo);
        sigue = queSigue(estado, chequeo);
      }
      return {
        id: f.id,
        version: f.version,
        empresa: f.client.name,
        clientId: f.clientId,
        hubspotCompanyId: f.client.hubspotCompanyId,
        edicion: escala?.edicion?.nombre ?? null,
        areas: estado.areas.map((id) => escala?.areas.find((a) => a.id === id)?.nombre ?? id),
        queSigue: sigue,
        cumplidos: puntos.filter((p) => p.cumplido).length,
        total: puntos.length,
        puntos: puntos.map((p) => ({ id: p.id, titulo: p.titulo, cumplido: p.cumplido })),
        responsableEmail: f.responsableEmail,
        responsableNombre: f.responsableEmail ? (nombreDe.get(f.responsableEmail.toLowerCase()) ?? null) : null,
        sugeridas: cuantasParaRevisar(estado),
        // Cuenta sesiones, no lecturas del agente (etapa A).
        ...(({ fecha, sesionId }) => ({ proximaReunion: fecha, proximaSesionId: sesionId }))(
          proximaReunion(estado.contenido.sesiones, loQueVieneDeLaAgenda(leerLoLeido(f.test)).agenda, hoy),
        ),
        creadaEn: f.createdAt.toISOString(),
        actualizadaEn: f.updatedAt.toISOString(),
      };
    }),
  };
}

/** Quién puede llevar una preventa: el equipo activo CON ACCESO A VENTAS (Elías, 2026-10-05; responsable.ts). */
export { equipoParaLaPreventa } from "./responsable";

// ── Cambiar ───────────────────────────────────────────────────────────────────

export type ResultadoDeCambios =
  | { estado: "ok"; fila: FilaDeExploracion; confirmado: boolean; responsableAntes: string | null; antes: EstadoDeExploracion }
  | { estado: "no-existe" }
  | { estado: "invalido"; error: string }
  /** Otra persona cambió lo confirmado entretanto: la pantalla recarga en vez de pisar. */
  | { estado: "conflicto"; fila: FilaDeExploracion };

/** Bloquea la fila hasta el fin de la transacción (los dos escritores pasan por acá). */
export async function bloquearFila(tx: Prisma.TransactionClient, id: string): Promise<void> {
  await tx.$queryRaw`SELECT "id" FROM "ExploracionDeVenta" WHERE "id" = ${id} FOR UPDATE`;
}

export function datosParaGuardar(estado: EstadoDeExploracion): Prisma.ExploracionDeVentaUpdateInput {
  return {
    contenido: estado.contenido as unknown as Prisma.InputJsonValue,
    propuesta: estado.propuesta as unknown as Prisma.InputJsonValue,
    areas: estado.areas,
    edicion: estado.edicion,
    perfilCierre: estado.perfilCierre,
    perfilDespues: estado.perfilDespues,
    responsableEmail: estado.responsableEmail,
  };
}

/**
 * Aplica operaciones con la fila bloqueada. `eventosDeConfianza`: las arma el servidor (POST …/sesiones,
 * `mirarCalendario`) y pueden fijar el evento del calendario de una sesión. Sin eso (el PATCH de la pantalla), el
 * evento de cada sesión se conserva como estaba (contenido.ts › `operacionesDeLaPantalla`).
 */
export async function aplicarCambios(
  id: string,
  version: number,
  operaciones: readonly Operacion[],
  general: Escala,
  /** `db`: el cliente de un script (scripts/migrar-reuniones-de-los-documentos.ts, pool de 2). Sin él, el de la app. */
  o: {
    eventosDeConfianza?: boolean;
    quienPide?: string | null;
    db?: Pick<typeof prisma, "$transaction">;
    /**
     * «Pedirle a Nexus» (23 nov): la fila tiene que seguir como estaba cuando se leyó la página (su `updatedAt`). Si
     * cualquier cosa la cambió entretanto, conflicto: la pieza que se iba a cambiar pudo cambiar, y no se pisa.
     */
    sinCambiosDesde?: Date;
  } = {},
): Promise<ResultadoDeCambios> {
  const r = await (o.db ?? prisma).$transaction(async (tx) => {
    await bloquearFila(tx, id);
    const fila = await tx.exploracionDeVenta.findUnique({ where: { id }, select: SELECT_FILA });
    if (!fila) return { estado: "no-existe" } as const;
    // Archivada es de solo lectura: la pantalla ya no deja editar, y la API tampoco.
    if (fila.archivadaEn) return { estado: "invalido", error: "La preventa está archivada: ya no se puede cambiar." } as const;
    if (o.sinCambiosDesde && fila.updatedAt.getTime() !== o.sinCambiosDesde.getTime()) return { estado: "conflicto", fila } as const;

    const antes = estadoDesdeFila(fila);
    // Los ids se validan contra la escala con la edición que la exploración tiene AHORA. Los ids de
    // las dimensiones son los mismos en todas las ediciones; lo único propio de una edición son
    // algunos criterios, y la pantalla cambia la edición sola, en un pedido aparte.
    const deLaPantalla = o.eventosDeConfianza ? ({ ok: true, ops: [...operaciones] } as const) : operacionesDeLaPantalla(antes, operaciones, { quienPide: o.quienPide });
    if (!deLaPantalla.ok) return { estado: "invalido", error: deLaPantalla.error } as const;
    const r = aplicarOperaciones(
      antes,
      deLaPantalla.ops,
      validezPara(general, escalaDeLaExploracion(general, antes)),
      VALIDADOR_ESTRICTO,
      { por: o.quienPide ?? null, en: new Date().toISOString() },
      // Lo escrito a mano se firma con el diagnóstico que se ve (con lo propuesto), el mismo con que la página lo compara.
      { firmarCon: (e) => diagnosticoConLoPropuesto(general, e).estado.contenido.chequeo },
    );
    if (!r.ok) return { estado: "invalido", error: r.error } as const;

    const confirmado = cambioLoConfirmado(antes, r.estado);
    if (confirmado && fila.version !== version) return { estado: "conflicto", fila } as const;

    const actualizada = await tx.exploracionDeVenta.update({
      where: { id },
      data: {
        ...datosParaGuardar(r.estado),
        ...(r.estado.archivada && !antes.archivada ? { archivadaEn: new Date() } : {}),
        ...(confirmado ? { version: { increment: 1 } } : {}),
      },
      select: SELECT_FILA,
    });
    return { estado: "ok", fila: actualizada, confirmado, responsableAntes: antes.responsableEmail, antes } as const;
  });
  // Una nota de «Lo que sabes del cliente» quitada o editada se lleva los hechos que ya no dice (22 nov). Después de
  // guardar y sin lanzar: si falla, la nota queda guardada igual y la pantalla ya no muestra hechos de una nota quitada.
  // Un script (`o.db`) no edita esas notas.
  if (r.estado === "ok" && !o.db) {
    const despues = estadoDesdeFila(r.fila).contenido.notas;
    const { retirarHechosDeNotasCambiadas } = await import("@/lib/seguimiento/hechos-server");
    await retirarHechosDeNotasCambiadas({ exploracionId: id, clientId: r.fila.clientId, antes: r.antes.contenido.notas, despues });
  }
  return r;
}

/**
 * La ÚNICA puerta de lo que ve el cliente (la propuesta y la regeneración de su sección de la
 * escala): devuelve el bloque de contexto —sin lo interno ni ids— y la posición en la escala desde el
 * chequeo. Nunca el estado: lib/exploraciones/lectores.test.ts no deja que un lector de un documento
 * del cliente lea otra cosa. `bloque` vacío = la exploración no tiene nada que aportar todavía.
 */
export async function paraLaPropuesta(
  exploracionId: string,
  conEscala: boolean,
): Promise<{
  bloque: string;
  posicion: (lang: string | null | undefined) => PosicionEnLaEscala;
  /** Los casos de uso elegidos en la preventa, como líneas de la sección «Casos de uso» (sin lo interno). */
  casos: ReturnType<typeof casosElegidosParaLaPropuesta>;
  /** Los mismos casos como fuente de «Enviar a la propuesta» (lib/business-cases/casos-a-la-propuesta.ts). */
  fuentes: ReturnType<typeof fuentesDeLosCasos>;
  /** Quién lleva la preventa (su correo): el responsable comercial que cierra la propuesta (2026-12-02). */
  responsableEmail: string | null;
  /** Las áreas en juego, en el orden en que se eligieron (para sugerir casos cuando no hay elegidos). */
  areas: string[];
  /**
   * La pérdida VALIDADA con el cliente (2026-12-02), solo para la sección de payback (lib/business-cases/payback.ts): la
   * misma que muestra la página del resultado de La escala, por la misma función. Una por validar es null. El `bloque`
   * no la lleva: el agente de la propuesta, el correo de seguimiento y el handoff siguen sin leerla.
   */
  perdidaValidada: PerdidaDeLaEscala | null;
} | null> {
  const datos = await exploracionParaLaPropuesta(exploracionId);
  if (!datos) return null;
  return {
    casos: casosElegidosParaLaPropuesta(datos.estado.contenido, datos, queHacemosDelCaso),
    fuentes: fuentesDeLosCasos(datos.estado.contenido, datos, queHacemosDelCaso, actividadesDelElegidoServidor),
    responsableEmail: datos.estado.responsableEmail ?? null,
    areas: [...datos.estado.areas],
    perdidaValidada: perdidaDeLaEscala(datos.estado.contenido).validada,
    bloque: bloqueParaLaPropuesta({ ...datos, conEscala }),
    posicion: (lang) => posicionDesdeElChequeo(datos.chequeo, datos.escala, lang),
  };
}

/**
 * La agenda es lo que VIENE: la foto también conserva las reuniones de HubSpot que ya pasaron (las que
 * se avisan «sin leer» o se listan leídas, lectura.ts › `agendaRenovada`), y esas no son agenda.
 */
export function loQueVieneDeLaAgenda(leido: LoLeidoDeHubspot, ahora = Date.now()): LoLeidoDeHubspot {
  return { ...leido, agenda: leido.agenda.filter((a) => Date.parse(a.inicio) > ahora) };
}

/**
 * «Lo que la IA ya sabe, sin que elijas nada» en la página de inicio de la exploración (diseño v13). Lo
 * llena la memoria (lib/memoria › `queSabeLaIA`, en pantalla.ts) y lo muestra la página de inicio
 * (components/exploraciones/InicioDeLaExploracion.tsx, textos en lib/exploraciones/lo-que-sabe-la-ia.ts).
 * Son conteos, nunca el contenido.
 */
export interface LoQueSabeLaIA {
  /** En un proyecto: hay handoff. */
  handoff?: boolean;
  /** En un proyecto: cuándo se congeló el handoff (etapa 3b), o null si no está congelado. */
  handoffCongeladoAt?: string | null;
  /** En un proyecto: cómo se congeló el handoff (lib/handoff/congelado.ts › `ViaDelCongelado`). */
  handoffVia?: ViaDelCongelado | null;
  /** En un proyecto: si la empresa tuvo una preventa (lo aprendido ahí llega a la memoria interna). */
  preventa?: { fecha: string; archivada: boolean } | null;
  /** Los datos de Información del cliente: confirmados y propuestos. */
  ficha?: { confirmados: number; propuestos: number };
  /** Los propuestos, por quién los propuso («Preventa», «Handoff», «Sesiones»…): «3 datos propuestos al preparar». */
  propuestosPorOrigen?: Record<string, number>;
  /** En un proyecto: cuántas reuniones tienen minuta (se leyeron al llegar). */
  reunionesConMinuta?: number;
  /** En la preventa: lo leído de HubSpot (su actividad y sus negocios) y si hizo el test. */
  hubspot?: { actividad: boolean; negocios: boolean };
  test?: boolean;
  /** Adónde lleva «Ver la memoria del proyecto», cuando exista. */
  memoriaUrl?: string | null;
}

/** Lo que la pantalla del lienzo recibe: la fila ya leída, sin los objetos de Prisma. */
export interface ExploracionParaLaPantalla {
  id: string;
  version: number;
  /** El proyecto, si es la exploración de un proyecto (Customer Success); null = una preventa. */
  projectId: string | null;
  /** Qué se explora: la venta o la estrategia del cliente (lib/exploraciones/marco.ts). */
  marco: ClaveDeMarco;
  empresa: {
    clientId: string;
    nombre: string;
    hubspotCompanyId: string | null;
    industria: string | null;
    kind: string;
    /** De los datos de la empresa, para la lectura de preparación (N6). Cada uno puede faltar. */
    vende?: { aQuienVende: string | null; despues: string | null; trafico: string | null; base: string | null };
  };
  estado: EstadoDeExploracion;
  /** Lo que el agente leyó de HubSpot: el test, la agenda, los correos que no pudo leer. */
  leido: LoLeidoDeHubspot;
  /** Las reuniones que el agente todavía no leyó. Solo al abrir y al recargar (cuesta una consulta):
   *  la respuesta de un cambio no lo trae y la pantalla conserva lo que tenía. */
  sinLeer?: ReunionSinLeer[];
  /** Los proyectos cuyo handoff ya la recibe (lib/exploraciones/handoff.ts). Igual que `sinLeer`. */
  proyectos?: { id: string; nombre: string; clientId: string }[];
  /**
   * La preventa de un cliente (24 nov, «Ubicar con lo que ya sabemos»): los proyectos activos de la empresa que se pueden
   * leer como contexto (su handoff, cuestionarios, cronograma y memoria), el más nuevo primero: ese es el que se sugiere.
   * Igual que `sinLeer`: solo al abrir y al recargar. Un prospecto no lo trae.
   */
  proyectosDeLaEmpresa?: { id: string; nombre: string }[];
  /** Las sesiones y los documentos sumados a mano, sin el texto (lib/exploraciones/documentos.ts). Igual que `sinLeer`. */
  documentos?: DocumentoDeLaLista[];
  /** Todas las reuniones, leídas o no, para ligarlas a cada sesión (lib/exploraciones/guia.ts). Igual que `sinLeer`. */
  reuniones?: ReunionDeLaExploracion[];
  /** Las propuestas comerciales que nacieron de esta exploración. Igual que `sinLeer`. */
  propuestas?: { id: string; nombre: string; estado: string; creadaEn: string }[];
  /**
   * Un prospecto (etapa A, 2026-10-09): cada reunión con la empresa entra sola como sesión (se calcula al
   * leer: guia.ts › `pestanasDeSesiones` con `opcionesDeLasPestanas(automaticas, estado.contenido.fuera)`).
   * En un cliente o un proyecto, false: nada entra solo, se agrega con «+ Agregar sesión».
   */
  automaticas: boolean;
  /** «Lo que la IA ya sabe, sin que elijas nada» (la memoria, etapa 3). Viaja al abrir y al recargar; lo muestra la página de inicio. */
  loQueSabeLaIA?: LoQueSabeLaIA;
  /**
   * La última versión guardada de la escala de esta exploración de ANTES de hoy (ficha B, 2026-10-17): contra ella
   * «Qué explorar» dice lo que cambió. Igual que `sinLeer`: solo al abrir y al recargar. null = no hay.
   */
  escalaAnterior?: { dia: string; foto: FotoDeLaEscala } | null;
  /**
   * El position statement del prospecto se armó con uno de Smarteam que ya cambió en Marketing › Audiencia (K3): la
   * pantalla pide volver a preparar. Igual que `sinLeer`: solo al abrir y al recargar.
   */
  posicionamientoAnterior?: boolean;
  /**
   * Las preguntas para el demo que dejó el análisis de la última sesión (sexta vuelta, 2026-11-08): la Preparación de la
   * siguiente las muestra en «Para el demo». Solo en la preventa. Igual que `sinLeer`: solo al abrir y al recargar.
   */
  paraElDemo?: PreguntasDelDemo | null;
  creadaPor: string;
  creadaEn: string;
  actualizadaEn: string;
}

export function paraLaPantalla(fila: FilaDeExploracion): ExploracionParaLaPantalla {
  return {
    id: fila.id,
    version: fila.version,
    projectId: fila.projectId,
    marco: marcoDe(fila.marco).clave,
    empresa: {
      clientId: fila.client.id,
      nombre: fila.client.name,
      hubspotCompanyId: fila.client.hubspotCompanyId,
      industria: fila.client.industry,
      kind: fila.client.kind,
      vende: {
        aQuienVende: fila.client.aQuienVende ?? null,
        despues: fila.client.perfilDespues ?? null,
        trafico: fila.client.trafico ?? null,
        base: fila.client.baseConsentimiento ?? null,
      },
    },
    estado: estadoDesdeFila(fila),
    leido: loQueVieneDeLaAgenda(leerLoLeido(fila.test)),
    automaticas: !fila.projectId && fila.client.kind === "PROSPECTO",
    creadaPor: fila.creadaPor,
    creadaEn: fila.createdAt.toISOString(),
    actualizadaEn: fila.updatedAt.toISOString(),
  };
}

/**
 * La exploración enlazada a una propuesta, como la usa la generación (y la regeneración de la
 * sección de la Escala): su estado, la escala con su edición y su perfil, y el chequeo. null si la
 * tabla no está, si la exploración ya no existe o si la escala no está publicada: la propuesta se
 * genera igual, sin ella.
 */
export async function exploracionParaLaPropuesta(
  exploracionId: string,
): Promise<{ estado: EstadoDeExploracion; escala: EscalaDelLienzo; chequeo: ResultadoDelChequeo } | null> {
  const lectura = await leerExploracion(exploracionId);
  if (lectura.estado !== "ok") return null;
  const vigente = await escalaParaExplorar();
  if (vigente.estado !== "ok") return null;
  const estado = estadoDesdeFila(lectura.fila);
  const escala = escalaDeLaExploracion(vigente.general, estado);
  return { estado, escala, chequeo: chequeoDe(escala, estado) };
}

