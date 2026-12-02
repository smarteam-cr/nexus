/**
 * lib/clients/propuesta-comercial.ts — de dónde sale la propuesta que se le vendió al cliente. PURO.
 *
 * La tarjeta «Propuesta comercial» del resumen del proyecto (encima del handoff, pedido de Elías del 2 dic 2026) lleva a
 * la propuesta en un clic. La propuesta puede vivir en dos lados, y se mira en este orden:
 *   1. En Nexus, la PUBLICADA (con su enlace vivo) de la preventa (`BusinessCase`). La del mismo negocio del proyecto,
 *      si la hay.
 *   2. En HubSpot: la propiedad «Propuesta aceptada (enlace)» de un negocio de la empresa. El negocio sale de
 *      `elegirNegocio`: el último GANADO; sin ganados, el ABIERTO con la fecha de cierre más cercana a hoy.
 *   3. En Nexus, la ACTIVA (el borrador más reciente), que solo se abre por dentro. Va DESPUÉS de HubSpot: un borrador
 *      nunca lo vio el cliente, y la aceptada sí (Cuprica: dos borradores en Nexus y la aceptada en HubSpot). Si
 *      HubSpot gana, la tarjeta nombra el borrador abajo.
 *   4. Nada: la tarjeta lo dice.
 *
 * Todo lo que decide vive acá, sin Prisma ni HubSpot, para que la regla tenga su prueba (propuesta-comercial.test.ts).
 * La lectura: lib/clients/propuesta-comercial-server.ts.
 */

/** Un negocio de HubSpot, ya traducido (lib/hubspot/propuesta-aceptada.ts). */
export interface NegocioConPropuesta {
  id: string;
  nombre: string;
  /** El rótulo de la etapa, o null si HubSpot no lo dio. */
  etapa: string | null;
  /** ISO, o null. */
  cierre: string | null;
  ganado: boolean;
  /** Cerrado: ganado O perdido. */
  cerrado: boolean;
  /** «Propuesta aceptada (enlace)», o null si está vacía. */
  enlace: string | null;
}

const tiempo = (iso: string | null): number | null => {
  if (!iso) return null;
  const t = new Date(iso).getTime();
  return Number.isNaN(t) ? null : t;
};

/**
 * El negocio del que se toma la propuesta: el GANADO más reciente (por fecha de cierre); sin ganados, el ABIERTO cuya
 * fecha de cierre está más cerca de hoy (antes o después: uno vencido de ayer está más cerca de cerrarse que uno de
 * dentro de seis meses); un abierto sin fecha va al final. Los perdidos no cuentan. null si no queda ninguno.
 */
export function elegirNegocio<N extends Pick<NegocioConPropuesta, "ganado" | "cerrado" | "cierre">>(
  negocios: readonly N[],
  ahora: Date = new Date(),
): N | null {
  const ganados = negocios.filter((n) => n.ganado);
  if (ganados.length > 0) {
    return [...ganados].sort((a, b) => (tiempo(b.cierre) ?? -Infinity) - (tiempo(a.cierre) ?? -Infinity))[0];
  }
  const abiertos = negocios.filter((n) => !n.cerrado);
  if (abiertos.length === 0) return null;
  const hoy = ahora.getTime();
  const distancia = (n: N) => {
    const t = tiempo(n.cierre);
    return t === null ? Infinity : Math.abs(t - hoy);
  };
  return [...abiertos].sort((a, b) => distancia(a) - distancia(b))[0];
}

/**
 * La propuesta de HubSpot. Si el negocio DEL PROYECTO (`Project.hubspotDealId`) tiene el enlace, ese gana: en una empresa
 * con varios proyectos, el ganado más reciente puede ser el de otro servicio. Si no, la regla de `elegirNegocio` entre
 * los negocios que TIENEN el enlace (un ganado sin el enlace no tapa al abierto que sí lo tiene). Si ninguno lo tiene,
 * `sinEnlace` es el negocio que la regla elegiría (o el del proyecto), para que la tarjeta diga dónde falta cargarlo.
 */
export function propuestaDeHubspot(
  negocios: readonly NegocioConPropuesta[],
  ahora: Date = new Date(),
  dealDelProyecto: string | null = null,
): { negocio: NegocioConPropuesta & { enlace: string } } | { sinEnlace: NegocioConPropuesta | null } {
  const conEnlace = negocios.filter((n): n is NegocioConPropuesta & { enlace: string } => !!n.enlace?.trim());
  const delProyecto = dealDelProyecto ? negocios.find((n) => n.id === dealDelProyecto) : undefined;
  const delProyectoConEnlace = delProyecto ? conEnlace.find((n) => n.id === delProyecto.id) : undefined;
  if (delProyectoConEnlace) return { negocio: delProyectoConEnlace };
  const elegido = elegirNegocio(conEnlace, ahora);
  if (elegido) return { negocio: elegido };
  return { sinEnlace: delProyecto ?? elegirNegocio(negocios, ahora) };
}

/** Una propuesta de Nexus, con lo que hace falta para elegirla. */
export interface PropuestaDeNexusCandidata {
  id: string;
  nombre: string;
  hubspotDealId: string | null;
  publicada: boolean;
  /** Publicada, con el enlace sin revocar y sin vencer (`enlaceVigente`). */
  enlaceVivo: boolean;
  aprobada: boolean;
  publishedAt: Date | null;
  updatedAt: Date;
}

/**
 * ¿El cliente puede abrir hoy la propuesta publicada? Subida, con acceso, sin revocar y sin vencer. Una aprobada no
 * vence (lib/external/business-case-view.ts: el cliente puede releer lo que aprobó). Una vencida o revocada cuenta como
 * borrador: no tapa la propuesta aceptada de HubSpot.
 */
export function enlaceVigente(
  b: {
    publishedAt: Date | null;
    approvedAt: Date | null;
    access: { revokedAt: Date | null; expiresAt: Date | null } | null;
  },
  ahora: Date = new Date(),
): boolean {
  if (!b.publishedAt || !b.access || b.access.revokedAt) return false;
  const vencida = !!b.access.expiresAt && b.access.expiresAt.getTime() <= ahora.getTime() && !b.approvedAt;
  return !vencida;
}

/**
 * La propuesta de Nexus para un proyecto: si alguna es del mismo negocio que el proyecto, solo esas cuentan. Entre las
 * que cuentan: la aprobada con enlace vivo, después la publicada con enlace vivo más reciente, después la más
 * recientemente tocada (la activa). null si no hay ninguna.
 */
export function elegirPropuestaDeNexus<P extends PropuestaDeNexusCandidata>(
  propuestas: readonly P[],
  dealDelProyecto: string | null,
): P | null {
  if (propuestas.length === 0) return null;
  const delNegocio = dealDelProyecto ? propuestas.filter((p) => p.hubspotDealId === dealDelProyecto) : [];
  const pool = delNegocio.length > 0 ? delNegocio : propuestas;
  const rango = (p: P) => (p.enlaceVivo && p.aprobada ? 0 : p.enlaceVivo ? 1 : 2);
  return [...pool].sort((a, b) => {
    const r = rango(a) - rango(b);
    if (r !== 0) return r;
    const fa = (rango(a) < 2 ? a.publishedAt : a.updatedAt)?.getTime() ?? 0;
    const fb = (rango(b) < 2 ? b.publishedAt : b.updatedAt)?.getTime() ?? 0;
    return fb - fa;
  })[0];
}

/** Lo que la tarjeta pinta. */
export type PropuestaComercial =
  | {
      fuente: "nexus";
      nombre: string;
      /** «publicada»: la que el cliente puede abrir. «activa»: el borrador (o una vencida o revocada). */
      estado: "publicada" | "activa";
      aprobada: boolean;
      /**
       * Adónde lleva el botón: SIEMPRE el editor interno, nunca el enlace del cliente (su apertura se anotaría como
       * «el cliente la abrió», y su token es de Ventas). El editor pide `ventas.read`: sin ese permiso, null.
       */
      href: string | null;
    }
  | {
      fuente: "hubspot";
      negocio: string;
      etapa: string | null;
      ganado: boolean;
      href: string;
      /** Un borrador de Nexus de la misma empresa, que no se publicó. */
      borradorEnNexus: { nombre: string; href: string | null } | null;
    }
  | {
      fuente: "ninguna";
      /** El negocio de HubSpot donde faltaría el enlace, si lo hay. */
      negocioSinEnlace: { nombre: string; etapa: string | null } | null;
      /** HubSpot no respondió: la tarjeta no puede afirmar que no hay. */
      hubspotFallo: boolean;
    };

/** Un enlace de HubSpot que no es http(s) no se abre: la propiedad es texto libre. */
export function enlaceSeguro(enlace: string): string | null {
  const s = enlace.trim();
  try {
    const u = new URL(s);
    return u.protocol === "https:" || u.protocol === "http:" ? u.toString() : null;
  } catch {
    return null;
  }
}

/**
 * La propuesta de Nexus elegida, como la pinta la tarjeta: publicada o borrador, con el enlace al editor interno solo
 * para quien tiene `ventas.read`.
 */
export function propuestaDeNexus(
  elegida: Pick<PropuestaDeNexusCandidata, "id" | "nombre" | "enlaceVivo" | "aprobada"> | null,
  puedeVerVentas: boolean,
): { publicada: Extract<PropuestaComercial, { fuente: "nexus" }> | null; borrador: Extract<PropuestaComercial, { fuente: "nexus" }> | null } {
  if (!elegida) return { publicada: null, borrador: null };
  const p: Extract<PropuestaComercial, { fuente: "nexus" }> = {
    fuente: "nexus",
    nombre: elegida.nombre,
    estado: elegida.enlaceVivo ? "publicada" : "activa",
    aprobada: elegida.aprobada,
    href: puedeVerVentas ? `/business-cases/${elegida.id}` : null,
  };
  return elegida.enlaceVivo ? { publicada: p, borrador: null } : { publicada: null, borrador: p };
}

/** Lo que dijo HubSpot: la propuesta elegida (o el negocio sin enlace), que falló, o que la empresa no está en HubSpot. */
export type LecturaDeHubspot = ReturnType<typeof propuestaDeHubspot> | "fallo" | "sin-empresa";

/**
 * El orden del encabezado: la publicada de Nexus > la aceptada de HubSpot > el borrador de Nexus > nada. Con
 * `publicada`, HubSpot ni se consulta (quien llama pasa `"sin-empresa"`).
 */
export function armarPropuesta(a: {
  publicada: Extract<PropuestaComercial, { fuente: "nexus" }> | null;
  borrador: Extract<PropuestaComercial, { fuente: "nexus" }> | null;
  hubspot: LecturaDeHubspot;
}): PropuestaComercial {
  if (a.publicada) return a.publicada;
  const h = a.hubspot;
  if (typeof h === "object" && "negocio" in h) {
    return {
      fuente: "hubspot",
      negocio: h.negocio.nombre,
      etapa: h.negocio.etapa,
      ganado: h.negocio.ganado,
      href: h.negocio.enlace,
      borradorEnNexus: a.borrador ? { nombre: a.borrador.nombre, href: a.borrador.href } : null,
    };
  }
  if (a.borrador) return a.borrador;
  const sinEnlace = typeof h === "object" ? h.sinEnlace : null;
  return {
    fuente: "ninguna",
    negocioSinEnlace: sinEnlace ? { nombre: sinEnlace.nombre, etapa: sinEnlace.etapa } : null,
    hubspotFallo: h === "fallo",
  };
}
