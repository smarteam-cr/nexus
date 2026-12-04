/**
 * lib/diseno-integracion/pasos-de-la-portada.ts — LA FRANJA DE LOS 5 PASOS de la portada del diseño de la integración, solo
 * en el editor (la coordinadora, 4 dic, como en Claude Design): Lo vendido · El diseño · Lo valida CS · Validación interna ·
 * Se construye. PURO y client-safe: lo arma el workspace con lo que ya existe y se lo pasa al motor ya armado
 * (`ctx.pasosDeLaPortada`); el motor no sabe de firmas ni de ventas.
 *
 * Sin inventar: un paso sin dato dice que falta o queda pendiente.
 *   1 · Lo vendido        ← la fecha de la reunión de handoff que el diseño YA usa como fuente principal (la misma regla
 *                           de la generación; sin ella, `Project.handoffGeneratedAt`) y quién vendió (`elegirLaVenta`):
 *                           el trato del proyecto, el de otro proyecto de la misma ficha o uno de la empresa, y si no
 *                           hay, la persona de Ventas que estuvo en esa reunión según el equipo. Sin nada de eso, «Falta».
 *   2 · El diseño         ← la última versión guardada del documento (`VersionDeDocumento`) y su fecha.
 *   3 · Lo valida CS      ← la firma CSE (lib/firmas/firmas.ts).
 *   4 · Validación interna← la firma «Validado», con la Técnica como detalle.
 *   5 · Se construye      ← la fase de desarrollo o integración del cronograma, si hay una en curso o terminada.
 * Una firma que se cayó porque el documento cambió después se dice («Se cayó: …»). El paso ACTUAL, el resaltado, es el
 * primero sin hacer.
 */
import type { PasoDeLaPortada } from "@/components/landing/types";
import { PAPELES, type EstadoDeLaFirma, type PapelDeLaFirma } from "@/lib/firmas/firmas";
import { isSalesMember, type TeamMemberLite } from "@/lib/sessions/areas";

/** Lo que el servidor junta para los pasos 1, 2 y 5 (la ruta de las firmas lo devuelve junto con ellas). */
export interface DatosDeLaFranja {
  /** `cerradaEn` es una FECHA sin hora («2026-09-01»): la columna es `@db.Date` y pasarla por la zona horaria la corre un día. */
  venta: { vendedor: string | null; handoffEn: string | null; cerradaEn: string | null } | null;
  /**
   * La última versión guardada del documento (ISO). Sin ninguna, null. Sin número a propósito: el historial guarda hasta
   * 30 por documento y borra las más viejas, así que contar las filas no da el número de la versión.
   */
  version: { en: string } | null;
  /** Las fases de desarrollo o integración del cronograma, juntas (`construccionDe`). */
  construccion: { fase: string; estado: string } | null;
}

const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

/** «12 sep» (sin año: la franja es corta). Una fecha sin hora («2026-09-01») se lee tal cual, sin zona. Lo que no es fecha, vacío. */
export function fechaCorta(iso: string | null | undefined): string {
  if (!iso) return "";
  const soloFecha = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (soloFecha) return `${Number(soloFecha[3])} ${MESES[Number(soloFecha[2]) - 1] ?? ""}`.trim();
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : `${d.getDate()} ${MESES[d.getMonth()]}`;
}

/** ¿El nombre de la fase es el trabajo técnico? «Desarrollo / Integración», «Integraciones», «Desarrollo». */
export function esFaseDeConstruccion(nombre: string): boolean {
  const n = nombre.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  return /\b(desarrollo|integracion|integraciones)\b/.test(n);
}

/**
 * Las fases técnicas, juntas: terminado solo si TODAS terminaron; en curso si alguna empezó (en curso o terminada); si
 * no, pendiente. El nombre que se muestra es el de la que está en curso, o el de la primera que falta.
 */
export function construccionDe(fases: readonly { name: string; status: string }[]): DatosDeLaFranja["construccion"] {
  const tecnicas = fases.filter((f) => esFaseDeConstruccion(f.name));
  if (!tecnicas.length) return null;
  if (tecnicas.every((f) => f.status === "DONE")) return { fase: tecnicas.map((f) => f.name).join(" y "), estado: "DONE" };
  const enCurso = tecnicas.find((f) => f.status === "IN_PROGRESS");
  const falta = tecnicas.find((f) => f.status !== "DONE")!;
  const empezo = !!enCurso || tecnicas.some((f) => f.status === "DONE");
  return { fase: (enCurso ?? falta).name, estado: empezo ? "IN_PROGRESS" : "PENDING" };
}

/** Un trato ganado, como lo lee la franja. `cerradaEn` en «AAAA-MM-DD». */
export interface TratoDeLaFranja {
  hubspotDealId: string;
  vendedor: string | null;
  cerradaEn: string | null;
}

/**
 * QUIÉN VENDIÓ y la fecha del handoff, para el paso 1 (la coordinadora, 4 dic: en Cemaco el proyecto del diseño no tiene
 * trato ni handoff propios; los tiene otro proyecto de la ficha). Orden:
 *   1. el trato del proyecto;  2. el de otro proyecto de la misma ficha (el más nuevo);  3. uno de la empresa (el más
 *   nuevo);  4. la persona de Ventas que estuvo en la reunión de handoff, si el equipo dice que es de Ventas.
 * El cierre sale del trato del proyecto, o del trato que dio el vendedor. La fecha del handoff es la de la reunión; sin
 * reunión, la de cuando se generó el handoff del proyecto.
 */
export function elegirLaVenta(o: {
  dealDelProyecto: string | null;
  dealsDeOtrosProyectos: readonly string[];
  /** Los tratos de la ficha (de sus proyectos y los de la empresa), del más nuevo al más viejo. */
  tratos: readonly TratoDeLaFranja[];
  reunion: { fecha: string; participants: readonly string[] } | null;
  roster: ReadonlyArray<TeamMemberLite & { name: string }>;
  handoffGeneradoEn: string | null;
}): DatosDeLaFranja["venta"] {
  const conVendedor = (t: TratoDeLaFranja | undefined) => (t?.vendedor?.trim() ? t : undefined);
  const propio = o.dealDelProyecto ? o.tratos.find((t) => t.hubspotDealId === o.dealDelProyecto) : undefined;
  const otros = new Set(o.dealsDeOtrosProyectos);
  const elegido = conVendedor(propio) ?? o.tratos.find((t) => otros.has(t.hubspotDealId) && conVendedor(t)) ?? o.tratos.find((t) => conVendedor(t));
  let vendedor = elegido?.vendedor?.trim() || null;
  if (!vendedor && o.reunion) {
    const presentes = new Set(o.reunion.participants.map((e) => e.trim().toLowerCase()));
    vendedor = o.roster.find((m) => presentes.has(m.email.trim().toLowerCase()) && isSalesMember(m))?.name.trim() || null;
  }
  const cerradaEn = (propio ?? elegido)?.cerradaEn ?? null;
  const handoffEn = o.reunion?.fecha ?? o.handoffGeneradoEn;
  return vendedor || handoffEn || cerradaEn ? { vendedor, handoffEn, cerradaEn } : null;
}

type SinPosicion = Omit<PasoDeLaPortada, "estado"> & { hecho: boolean };

const juntar = (...partes: (string | false | null | undefined)[]) => partes.filter(Boolean).join(" · ");

function pasoDeFirma(n: number, rotulo: string, quienSinFirmar: string, e: EstadoDeLaFirma | undefined, extra: string): SinPosicion {
  const f = e?.firma ?? null;
  if (f && e?.vigente) return { n, rotulo, quien: f.por || quienSinFirmar, detalle: juntar(`Firmó el ${fechaCorta(f.en)}`, extra), hecho: true };
  if (f) {
    return {
      n,
      rotulo,
      quien: f.por || quienSinFirmar,
      detalle: juntar(`Se cayó: el documento cambió después del ${fechaCorta(f.en)}`, extra),
      hecho: false,
      aviso: true,
    };
  }
  return { n, rotulo, quien: quienSinFirmar, detalle: juntar("Falta su firma", extra), hecho: false };
}

export function armarPasosDeLaPortada(datos: DatosDeLaFranja | null, firmas: readonly EstadoDeLaFirma[]): PasoDeLaPortada[] {
  const firma = (p: PapelDeLaFirma) => firmas.find((e) => e.papel === p);
  const venta = datos?.venta ?? null;

  // 1 · Lo vendido
  const vendedor = venta?.vendedor?.trim() || "";
  const handoff = fechaCorta(venta?.handoffEn);
  const cierre = fechaCorta(venta?.cerradaEn);
  const vendido: SinPosicion =
    vendedor || handoff
      ? {
          n: 1,
          rotulo: "Lo vendido",
          quien: vendedor || "Sin vendedor en Nexus",
          detalle: handoff ? `Handoff del ${handoff}` : `Venta cerrada${cierre ? ` el ${cierre}` : ""} · sin handoff`,
          hecho: !!handoff,
          aviso: !handoff || !vendedor,
        }
      : { n: 1, rotulo: "Lo vendido", quien: "Falta", detalle: "Falta quién lo vendió y el handoff", hecho: false, aviso: true };

  // 2 · El diseño
  const v = datos?.version ?? null;
  const diseno: SinPosicion = v
    ? { n: 2, rotulo: "El diseño", quien: "Esta página", detalle: `Última versión · ${fechaCorta(v.en)}`, hecho: true }
    : { n: 2, rotulo: "El diseño", quien: "Esta página", detalle: "Sin versiones guardadas todavía", hecho: false };

  // 3 · Lo valida CS
  const corto = (p: PapelDeLaFirma) => PAPELES.find((x) => x.id === p)?.corto ?? "";
  const cs = pasoDeFirma(3, "Lo valida CS", corto("cse"), firma("cse"), "");

  // 4 · Validación interna (la técnica, como detalle)
  const t = firma("tecnica");
  const tecnica = t?.firma ? (t.vigente ? `Técnica: ${t.firma.por || "firmada"}` : "La técnica se cayó") : "Sin la firma técnica";
  const interna = pasoDeFirma(4, "Validación interna", corto("validado"), firma("validado"), tecnica);

  // 5 · Se construye
  const c = datos?.construccion ?? null;
  const construye: SinPosicion =
    c && c.estado === "DONE"
      ? { n: 5, rotulo: "Se construye", quien: "Desarrollo", detalle: `${c.fase}: terminada`, hecho: true }
      : c && c.estado === "IN_PROGRESS"
        ? { n: 5, rotulo: "Se construye", quien: "Desarrollo", detalle: `${c.fase}: en curso`, hecho: false }
        : { n: 5, rotulo: "Se construye", quien: "Desarrollo", detalle: "Pendiente", hecho: false };

  const todos = [vendido, diseno, cs, interna, construye];
  const actual = todos.findIndex((p) => !p.hecho);
  return todos.map(({ hecho, ...p }, i) => ({ ...p, estado: hecho ? "hecho" : i === actual ? "actual" : "pendiente" }));
}
