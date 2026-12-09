/**
 * lib/exploraciones/acceso-a-la-escala.ts — el «Acceso» de La escala: el enlace con que la empresa ve su escala
 * (Elías, 30 oct). SERVIDOR.
 *
 * Mismo modelo que un documento de la empresa (lib/clients/documentos-de-la-empresa-compartir.ts): la URL es el secreto
 * (256 bits), sin contraseña; revocar deja de abrirla y crear otro da un enlace NUEVO (el viejo pudo circular a quien ya
 * no debía verlo). Pide el permiso quien llama.
 *
 * PUBLICAR (16 nov, ./escala-publicada.ts): el cliente ve la foto que se publicó, no lo medido hoy. Crear el primer
 * acceso la publica (crearlo es querer compartirlo); después solo «Publicar» la pone al día, nunca un proceso en segundo
 * plano. Revocar no la borra: un enlace nuevo arranca con la misma foto hasta que alguien publique.
 *
 * PUBLICAR ES APROBAR (9 dic, Elías con TEC · TAE: «se genera con todo y se aprueba el entregable final»): el diagnóstico se
 * arma y se revisa con lo que propuso Nexus adentro (./lo-propuesto-en-el-diagnostico.ts). Publicar valida de una vez esas
 * partes (la operación `usarVarias`, con quién y cuándo) y recién después saca la foto, de lo validado: el cliente ve
 * exactamente lo que se revisó, y la marca «Propuesto por Nexus» nunca le llega. Valida solo lo que la pantalla dijo que
 * validaba (`validar`, los ids que trajo `estadoDelAcceso`): si Nexus propuso algo más o la exploración cambió entretanto,
 * no publica nada (409) y la pantalla vuelve a mirar.
 */
import "server-only";
import { randomBytes } from "node:crypto";
import { prisma } from "@/lib/db/prisma";
import type { Prisma } from "@prisma/client";
import { escalaAlPublicar, escalaParaElCliente, type EscalaParaElCliente } from "./escala-para-el-cliente-server";
import type { ItemPropuesto } from "./contenido";
import { sonLasMismasPropuestas } from "./lo-propuesto-en-el-diagnostico";
import { aplicarCambios, escalaParaExplorar } from "./servidor";
import { anotarVersionDelCambio } from "./versiones-de-la-escala";
import { faltaParaPublicar } from "@/lib/external/pagina-del-resumen";
import { fotoDe, mismaPagina, paginaDeLaFoto } from "./escala-publicada";
import { guardarAlPublicar } from "./versiones-del-resumen-server";

export interface EstadoDelAcceso {
  estado: "sin-generar" | "activo" | "revocado";
  enlace: string | null;
  creadoEn: string | null;
  ultimaVista: string | null;
  /** Lo que vería el cliente hoy: cuántas partes tienen nivel (de esas, cuántas por explorar), de cuántas hay en sus áreas. */
  medidas: number;
  porExplorar: number;
  total: number;
  /** Cuántos equipos vería hoy (0: ninguno elegido). */
  areas: number;
  /** False: la exploración ya no se puede mostrar (se archivó, por ejemplo), y un enlace activo da 404. */
  abre: boolean;
  /** Cuándo y quién publicó lo que ve el cliente. null: nunca se publicó (la página dice que no está lista). */
  publicadaEn: string | null;
  publicadaPor: string | null;
  /** Si lo de hoy es distinto de lo publicado: hay cambios que el cliente todavía no ve. */
  sinPublicar: boolean;
  /** Por qué no se puede publicar lo de hoy (21 nov: una página sin titular), o null. «Publicar» se bloquea con el motivo. */
  noSePublica: string | null;
  /**
   * Lo que propuso Nexus y está en el diagnóstico (9 dic): «Publicar» lo valida. Los ids de las sugerencias, que la pantalla
   * manda de vuelta al publicar (así no valida algo que no vio); su largo es cuántas partes dice que valida.
   */
  validaAlPublicar: string[];
}

export class ErrorDelAcceso extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

/** El enlace público de un token (la página la sirve app/external/escala/[token]). */
export function enlaceDeLaEscala(token: string): string {
  const base = (process.env.APP_URL ?? "").replace(/\/+$/, "");
  return `${base}/external/escala/${token}`;
}

/**
 * Lo que vería el cliente al publicar: la página con lo que propuso Nexus como si ya estuviera validado (9 dic), porque
 * publicar lo valida. `propuestas`: eso que valida.
 */
async function loQueVeElCliente(exploracionId: string): Promise<{
  medidas: number;
  porExplorar: number;
  total: number;
  abre: boolean;
  areas: number;
  pagina: EscalaParaElCliente | null;
  propuestas: ItemPropuesto[];
}> {
  const r = await escalaAlPublicar(exploracionId);
  const e = r?.pagina ?? null;
  return {
    pagina: e,
    propuestas: r?.propuestas ?? [],
    areas: e?.resultados.length ?? 0,
    medidas: (e?.resultados ?? []).reduce((n, r) => n + r.preguntadas, 0),
    porExplorar: Object.values(e?.porExplorar ?? {}).reduce((n, xs) => n + xs.length, 0),
    total: e?.partesEnJuego ?? 0,
    abre: !!e,
  };
}

export async function estadoDelAcceso(exploracionId: string): Promise<EstadoDelAcceso> {
  const [a, { pagina, propuestas, ...cuanto }] = await Promise.all([
    prisma.accesoALaEscala.findUnique({
      where: { exploracionId },
      select: { accessToken: true, enabledAt: true, revokedAt: true, lastUsedAt: true, publicada: true, publicadaEn: true, publicadaPor: true },
    }),
    loQueVeElCliente(exploracionId),
  ]);
  const vivo = !!a && !a.revokedAt;
  const foto = a ? paginaDeLaFoto(a.publicada) : null;
  return {
    estado: !a ? "sin-generar" : vivo ? "activo" : "revocado",
    enlace: vivo ? enlaceDeLaEscala(a.accessToken) : null,
    creadoEn: vivo ? a.enabledAt.toISOString() : null,
    ultimaVista: vivo ? (a.lastUsedAt?.toISOString() ?? null) : null,
    ...cuanto,
    // Una foto de otro formato no se sirve: cuenta como no publicada.
    publicadaEn: foto ? (a?.publicadaEn?.toISOString() ?? null) : null,
    publicadaPor: foto ? (a?.publicadaPor ?? null) : null,
    // Sin foto, hay algo que publicar solo si hay equipos; con foto, cualquier diferencia (también quitar todos los
    // equipos: publicarlo deja la página en «todavía no está lista»). Lo propuesto por validar también cuenta (9 dic).
    sinPublicar: !!pagina && (foto ? propuestas.length > 0 || !mismaPagina(pagina, foto) : pagina.resultados.length > 0),
    noSePublica: pagina?.resultados.length ? faltaParaPublicar(pagina.resumen) : null,
    validaAlPublicar: pagina ? propuestas.map((it) => it.id) : [],
  };
}

async function soloLoValidado(exploracionId: string): Promise<{ pagina: EscalaParaElCliente; propuestas: ItemPropuesto[]; leida: Date } | null> {
  const pagina = await escalaParaElCliente(exploracionId);
  return pagina ? { pagina, propuestas: [], leida: new Date(0) } : null;
}

const PROPUSO_OTRA_COSA =
  "Nexus propuso algo distinto de lo que tienes en pantalla (o alguien ya validó una parte): mira el diagnóstico y vuelve a publicar.";

/**
 * Valida lo propuesto que está en el diagnóstico, antes de sacar la foto (9 dic). Solo si es exactamente lo que la pantalla
 * mostró (`vistas`) y la exploración sigue como cuando se leyó (`leida`): si no, 409 sin tocar nada.
 */
async function validarLoPropuesto(
  exploracionId: string,
  propuestas: readonly ItemPropuesto[],
  o: { leida: Date; vistas: readonly string[] | undefined; porEmail: string | null },
): Promise<void> {
  if (!sonLasMismasPropuestas(o.vistas, propuestas.map((it) => it.id))) throw new ErrorDelAcceso(409, PROPUSO_OTRA_COSA);
  const [general, fila] = await Promise.all([
    escalaParaExplorar(),
    prisma.exploracionDeVenta.findUnique({ where: { id: exploracionId }, select: { version: true } }),
  ]);
  if (general.estado !== "ok") throw new ErrorDelAcceso(503, "La escala no se pudo leer: vuelve a publicar en un momento.");
  if (!fila) throw new ErrorDelAcceso(409, "Esta escala ya no se puede mostrar (se archivó o cambió de empresa).");
  const r = await aplicarCambios(exploracionId, fila.version, [{ op: "usarVarias", items: propuestas.map((it) => ({ itemId: it.id })) }], general.general, {
    quienPide: o.porEmail,
    sinCambiosDesde: o.leida,
  });
  if (r.estado === "conflicto") throw new ErrorDelAcceso(409, "El diagnóstico cambió mientras publicabas: mira cómo quedó y vuelve a publicar.");
  if (r.estado === "no-existe") throw new ErrorDelAcceso(409, "Esta escala ya no se puede mostrar (se archivó o cambió de empresa).");
  if (r.estado === "invalido") throw new ErrorDelAcceso(409, r.error);
  if (r.confirmado) anotarVersionDelCambio(exploracionId, o.porEmail);
}

/**
 * Publica lo de hoy: desde ahora el cliente ve esto. Sin acceso creado no hay dónde (409); sin nada que mostrar, tampoco.
 * `siSigue`: solo si la foto guardada sigue siendo la de esa fecha (`null`: solo si nunca se publicó; así publica el primer
 * acceso, y dos personas que lo crean a la vez no publican dos veces). Devuelve si publicó.
 * `validar` (9 dic): los ids de lo propuesto que la pantalla dijo que publicar valida (`estadoDelAcceso().validaAlPublicar`).
 * Todo se mira ANTES de validar (que haya acceso, que la página tenga titular): validar es un cambio que queda, y no se
 * hace para una publicación que no va a ocurrir.
 */
export async function publicarLaEscala(
  exploracionId: string,
  porEmail: string | null,
  o: { siSigue?: Date | null; validar?: readonly string[]; soloLoValidado?: boolean } = {},
): Promise<boolean> {
  // `soloLoValidado`: la primera foto de los enlaces de antes del 16 nov (scripts/publicar-escalas-compartidas.ts), lo
  // mismo que el cliente veía: sin lo propuesto y sin validar nada.
  const alPublicar = o.soloLoValidado ? await soloLoValidado(exploracionId) : await escalaAlPublicar(exploracionId);
  if (!alPublicar) throw new ErrorDelAcceso(409, "Esta escala ya no se puede mostrar (se archivó o cambió de empresa).");
  const { propuestas, leida } = alPublicar;
  const antes = await prisma.accesoALaEscala.findUnique({ where: { exploracionId }, select: { publicadaEn: true } });
  // Sin equipos se publica solo para retirar lo que el cliente ya veía (queda «Tu Diagnóstico de rendimiento todavía no está listo»).
  if (!alPublicar.pagina.resultados.length && !antes?.publicadaEn) {
    throw new ErrorDelAcceso(409, "Todavía no hay nada que mostrarle al cliente: elige al menos un equipo en «Acceso».");
  }
  /* Una página sin titular no se publica (21 nov): el cliente vería el Resumen roto. Al crear el primer acceso (`siSigue`
     null) no se publica y listo: el enlace abre en «Tu Diagnóstico de rendimiento todavía no está listo» hasta que alguien publique.
     Se mira en la página que va a quedar (con lo propuesto adentro). */
  const falta = alPublicar.pagina.resultados.length ? faltaParaPublicar(alPublicar.pagina.resumen) : null;
  if (falta) {
    if (o.siSigue === null) return false;
    throw new ErrorDelAcceso(409, falta);
  }
  if (!antes && o.siSigue === undefined) throw new ErrorDelAcceso(409, "Primero crea el acceso del cliente: la página se publica en su enlace.");
  // La foto que se iba a reemplazar ya no es esa (otra persona publicó, o ya había una): no se publica ni se valida.
  if (o.siSigue !== undefined && (antes?.publicadaEn?.getTime() ?? null) !== (o.siSigue?.getTime() ?? null)) return false;
  /* La pantalla dijo qué validaba (`validar`, aunque sea ninguna): tiene que ser exactamente lo de hoy, también cuando hoy
     no queda nada propuesto (otra pestaña lo validó o lo descartó, y la página ya no es la que se revisó). Al crear el
     acceso, lo distinto no se publica: el enlace abre sin publicar, hasta «Publicar». */
  const ids = propuestas.map((it) => it.id);
  if (!o.soloLoValidado && (o.validar !== undefined || propuestas.length) && !sonLasMismasPropuestas(o.validar, ids)) {
    if (o.siSigue === null) return false;
    throw new ErrorDelAcceso(409, PROPUSO_OTRA_COSA);
  }
  if (propuestas.length) await validarLoPropuesto(exploracionId, propuestas, { leida, vistas: o.validar, porEmail });
  // La foto se saca de lo validado: sin la marca de lo propuesto, que es solo de adentro.
  const pagina = propuestas.length ? await escalaParaElCliente(exploracionId) : alPublicar.pagina;
  if (!pagina) throw new ErrorDelAcceso(409, "Esta escala ya no se puede mostrar (se archivó o cambió de empresa).");
  const { count } = await prisma.accesoALaEscala.updateMany({
    where: { exploracionId, ...(o.siSigue !== undefined ? { publicadaEn: o.siSigue } : {}) },
    data: { publicada: fotoDe(pagina) as unknown as Prisma.InputJsonValue, publicadaEn: new Date(), publicadaPor: porEmail },
  });
  if (!count && o.siSigue === undefined) throw new ErrorDelAcceso(409, "Primero crea el acceso del cliente: la página se publica en su enlace.");
  // El historial de versiones del Resumen (21 nov): lo publicado queda como «Lo que ve el cliente». Nunca lanza.
  if (count > 0) await guardarAlPublicar(exploracionId, porEmail);
  return count > 0;
}

/**
 * Crea el enlace (o devuelve el vivo). Sin ningún equipo en la página no se crea: saldría vacía. Un equipo elegido sin
 * nada ubicado sí cuenta: sale «En medición» (8 nov), la misma regla que la página.
 */
export async function crearAcceso(exploracionId: string, porEmail: string | null, o: { validar?: readonly string[] } = {}): Promise<EstadoDelAcceso> {
  if (!(await loQueVeElCliente(exploracionId)).areas) {
    throw new ErrorDelAcceso(409, "Todavía no hay equipos para mostrar: elige al menos uno en «Qué equipos ve», o usa algo de lo que sugiere Nexus.");
  }
  // Con dos personas a la vez, una sola crea o renueva: la otra se queda con el mismo enlace.
  const token = randomBytes(32).toString("hex");
  await prisma.accesoALaEscala.createMany({ data: [{ exploracionId, accessToken: token, creadoPor: porEmail }], skipDuplicates: true });
  await prisma.accesoALaEscala.updateMany({
    where: { exploracionId, revokedAt: { not: null } },
    data: { accessToken: token, revokedAt: null, enabledAt: new Date(), lastUsedAt: null, creadoPor: porEmail },
  });
  // El primer acceso publica lo de hoy: crearlo es querer compartirlo. Uno que ya tenía foto la conserva.
  await publicarLaEscala(exploracionId, porEmail, { siSigue: null, ...(o.validar ? { validar: o.validar } : {}) });
  return estadoDelAcceso(exploracionId);
}

/** Revoca: el enlace deja de abrir. */
export async function revocarAcceso(exploracionId: string): Promise<EstadoDelAcceso> {
  await prisma.accesoALaEscala.updateMany({ where: { exploracionId, revokedAt: null }, data: { revokedAt: new Date() } });
  return estadoDelAcceso(exploracionId);
}
