/**
 * lib/sessions/quien-estuvo.ts — «QUIÉN ESTUVO», arriba de cada sesión (2026-11-27). PURO y client-safe.
 *
 * Elías, con la de Líneas Hospitalarias: ver muy arriba de la sesión quiénes participaron, en un desplegable. La única
 * reunión que Nexus le ofrecía era un sync de Smarteam con HubSpot sin nadie del cliente, y nada lo decía. Una línea
 * plegable («Estuvieron 2 de 3 · nadie del cliente») y, al abrirla, cada persona con su lado (Smarteam, el cliente u
 * otro, con su dominio), su respuesta a la invitación y, si fue por Meet, si entró y cuántos minutos.
 *
 * De dónde sale cada cosa: los invitados y su respuesta, de `ParticipanteDeReunion` (la sync del calendario, U1); la
 * entrada y los minutos, de la API de Meet (U3, lib/google/conferencias.ts), que también deja filas `meet:users/…` de
 * quien entró sin correo, con su nombre. Una reunión por Zoom o Teams solo tiene invitados: se dice así, sin inventar la
 * asistencia. Una reunión agregada a mano (sin filas) usa sus participantes.
 *
 * ⚠ Google pide no usar la asistencia de Meet para medir desempeño: esto dice quién estuvo en ESA reunión, para leerla.
 * Ningún número de acá va a una evaluación.
 */
import { PREFIJO_SIN_CORREO, pareceGrabador } from "@/lib/google/conferencias-reglas";
import type { Plataforma } from "@/lib/google/plataforma-del-evento";
import { avisoDePlataforma } from "@/lib/google/plataforma-del-evento";

export type LadoDeLaPersona = "smarteam" | "cliente" | "otro";
export type RespuestaALaInvitacion = "ACEPTO" | "TENTATIVA" | "RECHAZO" | "SIN_RESPONDER";

/** Una fila de `ParticipanteDeReunion`, con lo que hace falta. */
export interface FilaDeQuienEstuvo {
  correo: string;
  esDelEquipo: boolean;
  respuesta: RespuestaALaInvitacion | null;
  entro: Date | null;
  minutos: number | null;
  nombre: string | null;
}

export interface PersonaDeLaReunion {
  /** null = entró a Meet sin correo (una fila `meet:users/…`). */
  correo: string | null;
  nombre: string | null;
  cargo: string | null;
  lado: LadoDeLaPersona;
  /** El dominio, para decir de dónde es alguien del lado «otro» (hubspot.com). */
  dominio: string | null;
  respuesta: RespuestaALaInvitacion | null;
  /** true = entró; false = Meet dice que la reunión ocurrió y no entró; null = no se sabe (o no fue por Meet). */
  entro: boolean | null;
  minutos: number | null;
  organizo: boolean;
}

export interface QuienEstuvo {
  personas: PersonaDeLaReunion[];
  /** La línea plegada: «Estuvieron 2 de 3 · nadie del cliente». */
  resumen: string;
  /** ¿Hay asistencia de verdad (Meet dijo quién entró)? Sin ella, solo invitados. */
  conAsistencia: boolean;
  /** Nadie del lado del cliente: ni invitado (sin asistencia) ni entró (con asistencia). */
  nadieDelCliente: boolean;
  /** «Fue por Zoom: solo sabemos a quién se invitó». null = de Meet. */
  nota: string | null;
  /**
   * 2026-11-28 · Ni un invitado es del cliente (por su dominio o por ser su contacto de HubSpot), y sí hay alguien de
   * afuera del equipo (HubSpot, una agencia): la base para RECOMENDAR que es una sesión interna. Más estricto que
   * `nadieDelCliente`, que con asistencia mira solo a quien entró. false sin dominios ni contactos del dueño.
   */
  ningunInvitadoDelCliente: boolean;
  /** Los dominios de afuera que no son del cliente («hubspot.com»), para decirlo en la recomendación. */
  dominiosDeAfuera: string[];
}

/** PURA. ¿Recomendar que la sesión es interna? Sin nadie del cliente en la invitación, y con alguien de afuera. */
export function pareceSesionInterna(q: Pick<QuienEstuvo, "ningunInvitadoDelCliente">): boolean {
  return q.ningunInvitadoDelCliente;
}

export interface EntradaDeQuienEstuvo {
  filas: readonly FilaDeQuienEstuvo[];
  /** Los participantes de la sesión: los de una agregada a mano, o los de una sin filas todavía. */
  participantes: readonly string[];
  organizador: string | null;
  /** null = de Meet. */
  plataforma: Plataforma | null;
  /** `FirefliesSession.estadoDeConferencia`: OCURRIO / NO_OCURRIO = Meet dijo quién entró. */
  estadoDeConferencia: "OCURRIO" | "NO_OCURRIO" | "SIN_ACCESO" | null;
  /** Nombre por correo, del equipo. */
  equipo: ReadonlyMap<string, string>;
  /** Nombre y cargo por correo, de los contactos de HubSpot del DUEÑO de la reunión (nunca de otro cliente). */
  contactos: ReadonlyMap<string, { nombre: string; cargo: string | null }>;
  /** Los dominios del equipo (en minúsculas). */
  dominiosDelEquipo: ReadonlySet<string>;
  /** Los dominios del dueño de la reunión (`Client.emailDomains`, en minúsculas). Vacío sin dueño. */
  dominiosDelCliente: ReadonlySet<string>;
}

function dominioDe(correo: string): string | null {
  const i = correo.lastIndexOf("@");
  return i > 0 ? correo.slice(i + 1).toLowerCase() : null;
}

/** Un nombre en palabras comparables: sin tildes, en minúsculas, sin signos ni espacios de más. */
export function palabrasDelNombre(nombre: string): string[] {
  return nombre
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
}

/**
 * PURA. ¿Dos nombres pueden ser de la misma persona? El más corto (al menos dos palabras: «Jose» solo no dice quién es)
 * empieza por el mismo nombre de pila y sigue, sin saltos, desde la segunda o la tercera palabra del más largo: el nombre
 * de pila completo («Jose Pablo»), el nombre y el primer apellido («Jose Espinoza») o los dos apellidos («Jose Espinoza
 * Rivas») de «Jose Pablo Espinoza Rivas». Nunca el segundo apellido suelto («Jose Rivas»), otro nombre de pila («Pablo
 * Espinoza») ni la cuarta palabra («María Rodríguez» no es «Maria Fernanda Vargas Rodriguez»).
 */
export function mismoNombre(a: readonly string[], b: readonly string[]): boolean {
  const [corto, largo] = a.length <= b.length ? [a, b] : [b, a];
  if (corto.length < 2 || corto[0] !== largo[0]) return false;
  const resto = corto.slice(1);
  return [1, 2].some((desde) => desde + resto.length <= largo.length && resto.every((palabra, k) => largo[desde + k] === palabra));
}

/** Las palabras de un correo («noel.mondragon» → noel, mondragon; «jespinoza» → una sola). */
function palabrasDelCorreo(correo: string): string[] {
  return palabrasDelNombre(correo.split("@")[0] ?? "");
}

/**
 * Los apellidos que se pueden haber usado en un correo de inicial y apellido: el segundo nombre de dos palabras, el
 * segundo o el tercero de tres (no se sabe si el del medio es nombre o apellido) y el tercero de cuatro o más (el
 * segundo es otro nombre: «jcarlos@» no es «Juan Carlos Vega Rivera»). De tres letras o más: «Tomás I.» no es «ti@».
 */
function apellidosParaElCorreo(palabras: readonly string[]): string[] {
  const posiciones = palabras.length === 2 ? [1] : palabras.length === 3 ? [1, 2] : [2];
  return posiciones.map((k) => palabras[k]).filter((apellido): apellido is string => !!apellido && apellido.length >= 3);
}

/**
 * PURA. ¿El nombre de alguien calza con un correo? Para un invitado del que no se sabe el nombre: la parte de antes de la
 * arroba con su nombre («noel.mondragon», con las reglas de `mismoNombre») o con la inicial (o el nombre) y un apellido
 * («nmondragon», «jespinoza» por «Jose Pablo Espinoza Rivas»; ver `apellidosParaElCorreo`).
 */
export function calzaConElCorreo(palabras: readonly string[], correo: string): boolean {
  const partes = palabrasDelCorreo(correo);
  if (partes.length >= 2) return mismoNombre(palabras, partes);
  if (palabras.length < 2 || partes.length !== 1) return false;
  const pila = palabras[0];
  return apellidosParaElCorreo(palabras).some((apellido) => partes[0] === pila[0] + apellido || partes[0] === pila + apellido);
}

/**
 * ¿Un correo del que no se sabe el nombre PODRÍA ser de esa persona, aunque no calce? Una sola palabra («jsolis»,
 * «mcaro») que empieza con su inicial o lleva alguna de sus palabras, o varias cuya primera es su nombre o unas
 * iniciales suyas («jpz.personal»). Sirve para frenar, nunca para juntar: con un «José Pablo» en la sala, jespinoza@
 * (contacto José Pablo Espinoza) y jsolis@ (sin contacto) son dos posibles. «andrea.guardado» no lo es para «Ana».
 */
function podriaSerElCorreo(palabras: readonly string[], correo: string): boolean {
  const partes = palabrasDelCorreo(correo);
  if (!partes.length) return false;
  const [primera] = partes;
  if (partes.length >= 2) return primera === palabras[0] || (primera.length <= 3 && primera[0] === palabras[0][0]);
  return primera[0] === palabras[0][0] || palabras.some((palabra) => palabra.length >= 3 && primera.includes(palabra));
}

/** «Contacto sin nombre» o el correo puesto como nombre: un contacto de HubSpot sin nombre (lib/hubspot/company-contacts.ts). */
function esNombreDeVerdad(nombre: string): boolean {
  return !nombre.includes("@") && nombre.trim().toLowerCase() !== "contacto sin nombre";
}

/** Los minutos de varios tramos sin contar dos veces lo que se superpone (salió y volvió, o dos aparatos a la vez). */
function minutosSinRepetir(tramos: readonly { inicio: Date | null; minutos: number | null }[]): number | null {
  const conMinutos = tramos.filter((t): t is { inicio: Date | null; minutos: number } => t.minutos !== null);
  if (!conMinutos.length) return null;
  if (conMinutos.some((t) => !t.inicio)) return Math.max(...conMinutos.map((t) => t.minutos));
  const ordenados = conMinutos.map((t) => [t.inicio!.getTime(), t.inicio!.getTime() + t.minutos * 60_000] as const).sort((a, b) => a[0] - b[0]);
  let total = 0;
  let [desde, hasta] = ordenados[0];
  for (const [inicio, fin] of ordenados.slice(1)) {
    if (inicio > hasta) {
      total += hasta - desde;
      [desde, hasta] = [inicio, fin];
    } else hasta = Math.max(hasta, fin);
  }
  return Math.round((total + hasta - desde) / 60_000);
}

/** El orden de la lista: quien organizó, después el cliente, Smarteam y los demás; dentro, quien entró primero. */
const ORDEN_DEL_LADO: Record<LadoDeLaPersona, number> = { cliente: 0, smarteam: 1, otro: 2 };

/** PURA. Quién estuvo en UNA reunión. */
export function armarQuienEstuvo(e: EntradaDeQuienEstuvo): QuienEstuvo {
  const deMeet = !e.plataforma || e.plataforma === "MEET";
  const conAsistencia = deMeet && (e.estadoDeConferencia === "OCURRIO" || e.estadoDeConferencia === "NO_OCURRIO");
  const organizador = e.organizador?.trim().toLowerCase() || null;

  const ladoDe = (correo: string, esDelEquipo: boolean): LadoDeLaPersona => {
    const d = dominioDe(correo);
    if (esDelEquipo || e.equipo.has(correo) || (d && e.dominiosDelEquipo.has(d))) return "smarteam";
    if (e.contactos.has(correo) || (d && e.dominiosDelCliente.has(d))) return "cliente";
    return "otro";
  };

  const porCorreo = new Map<string, PersonaDeLaReunion>();
  const sinCorreo: PersonaDeLaReunion[] = [];
  /** Los nombres que se le conocen a cada invitado: el del equipo, el de su contacto de HubSpot y el que traiga su fila. */
  const nombresDe = new Map<string, string[]>();
  const anotarNombres = (correo: string, ...nombres: (string | null | undefined)[]) =>
    nombresDe.set(correo, [...new Set(nombres.map((n) => n?.trim() ?? "").filter((n) => n && esNombreDeVerdad(n)))]);
  /** Cuándo entró cada fila sin correo, para sumar sus minutos sin repetir. */
  const inicioDe = new Map<PersonaDeLaReunion, Date | null>();
  for (const f of e.filas) {
    if (f.correo.startsWith(PREFIJO_SIN_CORREO)) {
      const persona: PersonaDeLaReunion = { correo: null, nombre: f.nombre, cargo: null, lado: "otro", dominio: null, respuesta: null, entro: f.entro ? true : null, minutos: f.minutos, organizo: false };
      sinCorreo.push(persona);
      inicioDe.set(persona, f.entro);
      continue;
    }
    const correo = f.correo.trim().toLowerCase();
    const contacto = e.contactos.get(correo);
    anotarNombres(correo, e.equipo.get(correo), contacto?.nombre, f.nombre);
    porCorreo.set(correo, {
      correo,
      nombre: e.equipo.get(correo) ?? contacto?.nombre ?? f.nombre,
      cargo: contacto?.cargo ?? null,
      lado: ladoDe(correo, f.esDelEquipo),
      dominio: dominioDe(correo),
      respuesta: f.respuesta,
      entro: !conAsistencia ? null : f.entro ? true : false,
      minutos: conAsistencia ? f.minutos : null,
      organizo: correo === organizador,
    });
  }
  // Sin filas (agregada a mano, o la sync todavía no las escribió): los participantes de la sesión, sin respuesta.
  for (const crudo of [...e.participantes, ...(organizador ? [organizador] : [])]) {
    const correo = crudo.trim().toLowerCase();
    if (!correo || porCorreo.has(correo)) continue;
    const contacto = e.contactos.get(correo);
    anotarNombres(correo, e.equipo.get(correo), contacto?.nombre, correo.includes("@") ? null : crudo);
    porCorreo.set(correo, {
      correo,
      nombre: e.equipo.get(correo) ?? contacto?.nombre ?? (correo.includes("@") ? null : crudo.trim()),
      cargo: contacto?.cargo ?? null,
      lado: correo.includes("@") ? ladoDe(correo, false) : "otro",
      dominio: dominioDe(correo),
      respuesta: null,
      entro: conAsistencia ? false : null,
      minutos: null,
      organizo: correo === organizador,
    });
  }

  /*
   * Quien entró a Meet sin correo, con el nombre de UN invitado de esta reunión, es ese invitado (Cemaco · Costa Rica, 11
   * dic: José Pablo entró desde otra cuenta con su nombre y salía dos veces, como «no entró» y entre los de afuera).
   * Las reglas, para no juntar a dos personas distintas (revisión del 11 dic):
   * - Solo con la asistencia de Meet ya cerrada, y solo contra los invitados de ESTA reunión que NO entraron con su
   *   cuenta: quien ya está adentro no es el que entró sin correo.
   * - Los que calzan con cada participante: los invitados cuyo nombre (el del equipo, el del contacto de HubSpot o el
   *   que traiga la fila) puede ser el suyo (`mismoNombre`), y los que no tienen nombre conocido y cuyo correo calza
   *   (`calzaConElCorreo`). Se junta solo si calza UNO, y ese invitado no calza con ningún otro nombre. Un correo sin nombre
   *   que no calza pero podría (`podriaSerElCorreo`: jsolis@ para «José Pablo») también frena, salvo que el nombre sea
   *   idéntico al del invitado que calza.
   * - Con alguien de Smarteam, solo con el nombre idéntico; con alguien de afuera (HubSpot, una agencia, un dominio que la
   *   cuenta no tiene), nunca: quien entra sin correo frena «nadie del cliente», y juntarlo con alguien de afuera quita el
   *   freno aunque fuera del cliente (2.ª revisión: jcastro@grupocemaco.com). Los de afuera igual cuentan para frenar.
   * - Un nombre que calza con alguien que ya está adentro (con su cuenta, o juntado en una vuelta anterior) no se junta:
   *   puede ser esa persona desde otro aparato.
   * - Un contacto sin nombre de verdad («Contacto sin nombre», su correo) se mira por el correo; uno de una palabra
   *   («María») descarta a quien tenga otro nombre de pila.
   * - Filas sin correo con el mismo nombre son la misma persona (salió y volvió a entrar, o dos aparatos): cuentan una
   *   vez, con sus minutos sin repetir lo superpuesto.
   * - Un grabador con el nombre de alguien («… (Copilot)», `pareceGrabador`) no se junta.
   * El invitado juntado entró; si no se sabía su nombre, toma el que mostró Meet.
   */
  const juntados = new Set<PersonaDeLaReunion>();
  if (conAsistencia) {
    const iguales = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((palabra, k) => palabra === b[k]);
    const porNombre = new Map<string, { filas: PersonaDeLaReunion[]; palabras: string[] }>();
    for (const p of sinCorreo) {
      const palabras = palabrasDelNombre(p.nombre ?? "");
      if (p.entro !== true || palabras.length < 2 || pareceGrabador(p.nombre ?? "")) continue;
      const clave = palabras.join(" ");
      const grupo = porNombre.get(clave) ?? { filas: [], palabras };
      grupo.filas.push(p);
      porNombre.set(clave, grupo);
    }
    type Posible = { inv: PersonaDeLaReunion; calza: boolean; identico: boolean; sePuedeJuntar: boolean };
    /** Con quién se puede juntar: con el cliente, por las reglas; con Smarteam, solo idéntico; con los de afuera, nunca. */
    const sePuedeJuntarCon = (inv: PersonaDeLaReunion, identico: boolean) => inv.lado === "cliente" || (inv.lado === "smarteam" && identico);
    /** Los posibles de un nombre entre unos invitados. */
    const posiblesDe = (palabras: string[], invitados: PersonaDeLaReunion[]): Posible[] => {
      const posibles: Posible[] = [];
      for (const inv of invitados) {
        const correo = inv.correo as string;
        const conocidos = (nombresDe.get(correo) ?? []).map(palabrasDelNombre).filter((n) => n.length > 0);
        const nombres = conocidos.filter((n) => n.length >= 2);
        if (nombres.length) {
          if (!nombres.some((n) => mismoNombre(palabras, n))) continue;
          const identico = nombres.some((n) => iguales(palabras, n));
          posibles.push({ inv, calza: true, identico, sePuedeJuntar: sePuedeJuntarCon(inv, identico) });
          continue;
        }
        // Un nombre de una palabra («María») no alcanza para juntar, pero descarta a quien tiene otro nombre de pila.
        if (conocidos.length && !conocidos.some((n) => n[0] === palabras[0])) continue;
        if (!correo.includes("@")) continue;
        const partes = palabrasDelCorreo(correo);
        if (calzaConElCorreo(palabras, correo)) {
          const identico = partes.length >= 2 && iguales(palabras, partes);
          posibles.push({ inv, calza: true, identico, sePuedeJuntar: sePuedeJuntarCon(inv, identico) });
        } else if (podriaSerElCorreo(palabras, correo)) posibles.push({ inv, calza: false, identico: false, sePuedeJuntar: false });
      }
      return posibles;
    };
    /*
     * Por vueltas: en cada una se juntan solo los pares sin duda, y lo juntado sale de la mesa para la siguiente (si
     * mhoyos@ calza con «Miroslava Hoyos», deja de ser un «podría ser» para «María José García»).
     */
    for (let otraVuelta = true; otraVuelta; ) {
      otraVuelta = false;
      const sinEntrar = [...porCorreo.values()].filter((inv) => inv.entro === false && inv.correo);
      const adentro = [...porCorreo.values()].filter((inv) => inv.entro === true && inv.correo);
      const posibles = new Map([...porNombre].map(([clave, { palabras }]) => [clave, posiblesDe(palabras, sinEntrar)]));
      const nombresQueCalzan = new Map<PersonaDeLaReunion, number>();
      for (const lista of posibles.values()) for (const { inv, calza } of lista) if (calza) nombresQueCalzan.set(inv, (nombresQueCalzan.get(inv) ?? 0) + 1);
      for (const [clave, { filas, palabras }] of porNombre) {
        const lista = posibles.get(clave) ?? [];
        if (posiblesDe(palabras, adentro).some((x) => x.calza)) continue;
        const queCalzan = lista.filter((x) => x.calza);
        if (queCalzan.length !== 1) continue;
        const [elegido] = queCalzan;
        // Un «podría ser» frena, salvo que el nombre sea idéntico al del invitado (el contacto «Saul Orozco» y «Saul Orozco»).
        if (!elegido.sePuedeJuntar || nombresQueCalzan.get(elegido.inv) !== 1 || (lista.length > 1 && !elegido.identico)) continue;
        const inv = elegido.inv;
        if (inv.entro !== false) continue;
        inv.entro = true;
        inv.minutos = minutosSinRepetir(filas.map((p) => ({ inicio: inicioDe.get(p) ?? null, minutos: p.minutos })));
        if (!inv.nombre || !esNombreDeVerdad(inv.nombre)) inv.nombre = filas[0].nombre?.trim() || inv.nombre;
        for (const p of filas) juntados.add(p);
        porNombre.delete(clave);
        otraVuelta = true;
      }
    }
  }

  const personas = [...porCorreo.values(), ...sinCorreo.filter((p) => !juntados.has(p))].sort(
    (a, b) =>
      Number(b.organizo) - Number(a.organizo) ||
      ORDEN_DEL_LADO[a.lado] - ORDEN_DEL_LADO[b.lado] ||
      Number(b.entro === true) - Number(a.entro === true) ||
      (a.nombre ?? a.correo ?? "").localeCompare(b.nombre ?? b.correo ?? ""),
  );

  const invitados = [...porCorreo.values()];
  const delCliente = (p: PersonaDeLaReunion) => p.lado === "cliente";
  // Sin dominios del dueño ni contactos (una reunión sin dueño, o una ficha sin dominios), no hay con qué reconocer a
  // alguien del cliente: no se afirma «nadie del cliente» (la misma regla que el buscador, `sinNadieDelCliente`).
  // ⚠ Y alguien sin correo (anotado por su nombre en una reunión agregada a mano, o entrado a Meet sin cuenta) puede ser
  // del cliente: con él en la lista tampoco se afirma (revisión del 2026-11-28: «Ana Pérez» pegada a mano daba «interna»).
  const sinCorreoEn = (lista: readonly PersonaDeLaReunion[]) => lista.some((p) => !p.dominio);
  const sePuedeSaberEn = (lista: readonly PersonaDeLaReunion[]) => (e.dominiosDelCliente.size > 0 || e.contactos.size > 0) && !sinCorreoEn(lista);
  const delClienteEn = (lista: readonly PersonaDeLaReunion[]) => {
    const n = lista.filter(delCliente).length;
    return n > 0 ? ` · ${n} del cliente` : sePuedeSaberEn(lista) ? " · nadie del cliente" : "";
  };
  let resumen: string;
  let nadieDelCliente: boolean;
  if (conAsistencia) {
    const entraron = personas.filter((p) => p.entro === true);
    nadieDelCliente = sePuedeSaberEn(entraron) && !entraron.some(delCliente);
    const deCuantos = Math.max(invitados.length, entraron.length);
    resumen =
      entraron.length === 0
        ? `No entró nadie de ${deCuantos} ${deCuantos === 1 ? "invitado" : "invitados"}`
        : `${entraron.length === 1 ? "Estuvo" : "Estuvieron"} ${entraron.length} de ${deCuantos}`;
    resumen += delClienteEn(entraron);
  } else {
    nadieDelCliente = sePuedeSaberEn(invitados) && !invitados.some(delCliente);
    const n = invitados.length;
    resumen = `${n} ${n === 1 ? "invitado" : "invitados"}` + delClienteEn(invitados);
  }

  const dominiosDeAfuera = [...new Set(invitados.filter((p) => p.lado === "otro" && p.dominio).map((p) => p.dominio as string))].sort();
  // Hace falta alguien de afuera del equipo: una de puertas adentro ya no entra sola a la exploración (otra regla).
  // Los de afuera cuentan solo con correo y dominio; uno sin correo (en la lista o entrado a Meet) frena la recomendación.
  const ningunInvitadoDelCliente =
    sePuedeSaberEn([...invitados, ...personas.filter((p) => p.entro === true)]) && !invitados.some(delCliente) && invitados.some((p) => p.lado === "otro" && !!p.dominio);
  const aviso = avisoDePlataforma(e.plataforma);
  const nota = aviso
    ? `${aviso}: solo sabemos a quién se invitó, no quién entró.`
    : conAsistencia
      ? null
      : e.estadoDeConferencia === "SIN_ACCESO"
        ? "La organizó alguien de afuera y nadie del equipo entró: Meet no dice quién estuvo."
        : "Meet todavía no dice quién entró: por ahora, los invitados.";
  return { personas, resumen, conAsistencia, nadieDelCliente, nota, ningunInvitadoDelCliente, dominiosDeAfuera };
}

/** PURA. Las iniciales para el círculo de la persona, como en Google Calendar («Liz Navarro» → «LN», «ana@x.com» → «A»). */
export function inicialesDe(p: Pick<PersonaDeLaReunion, "nombre" | "correo">): string {
  const base = (p.nombre ?? p.correo ?? "?").trim();
  const palabras = base.includes("@") ? [base.split("@")[0]] : base.split(/\s+/);
  return palabras
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");
}

/**
 * PURA. La lista de «Participantes» de la página con el lado de cada uno tomado de «Quién estuvo»: una sola regla de
 * quién es del cliente en la misma página. Quien no está en «Quién estuvo» queda como venía.
 */
export function conElLadoDe<T extends { email: string; lado: LadoDeLaPersona }>(lista: readonly T[], q: QuienEstuvo): T[] {
  const ladoDe = new Map(q.personas.filter((p) => p.correo).map((p) => [p.correo as string, p.lado]));
  return lista.map((i) => {
    const lado = ladoDe.get(i.email.trim().toLowerCase());
    return lado ? { ...i, lado } : i;
  });
}

/** «Aceptó», «Quizás», «No va», «Sin responder». null = el calendario no lo dijo. */
export function textoDeLaRespuesta(r: RespuestaALaInvitacion | null): string | null {
  switch (r) {
    case "ACEPTO":
      return "Aceptó";
    case "TENTATIVA":
      return "Quizás";
    case "RECHAZO":
      return "No va";
    case "SIN_RESPONDER":
      return "Sin responder";
    default:
      return null;
  }
}

/**
 * PURA. ¿No hay nadie del cliente entre los participantes? Para el buscador, sin leer las filas de invitados: alguien es
 * del cliente si su dominio es uno de los del dueño. Con `dominiosDelCliente` vacío (sin dueño, o una ficha sin
 * dominios) no se afirma nada: devuelve false.
 */
export function sinNadieDelCliente(participantes: readonly string[], dominiosDelCliente: ReadonlySet<string>): boolean {
  if (dominiosDelCliente.size === 0) return false;
  return !participantes.some((p) => {
    const d = dominioDe(p.trim().toLowerCase());
    return d !== null && dominiosDelCliente.has(d);
  });
}
