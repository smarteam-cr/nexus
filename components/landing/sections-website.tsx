"use client";

/**
 * components/landing/sections-website.tsx
 *
 * Secciones del template SITIO WEB (estructura de la propuesta RIGORA, 8 secciones).
 * La Portada reusa HeroSection (key "hero" → hereda portada con imagen y carry-forward)
 * y la "Arquitectura de conexión" reusa TechArchitectureSection (sections-shared.tsx).
 * Acá viven las 6 restantes. Mismo contrato inline-editable que sections.tsx.
 */
import { useState, type CSSProperties, type FC, type ReactNode } from "react";
import { Editable, RemoveBtn, AddBtn, replaceAt, removeAt, appendItem } from "./inline";
import { SortableItems } from "./sortable";
import { ConIntro } from "./partes";
import { CtaButton, CtaEditor } from "./sections";
import { landingLang, t, type LandingLang, type LandingStringKey } from "./i18n";
import type {
  InvestLabels,
  SectionProps,
  WebDiagnosisData,
  SiteArchitectureData,
  WebScopeData,
  WebMethodologyData,
  WebInvestmentData,
  WebInvestLine,
  WhyUsData,
} from "./types";
import { formatRango, montoParaLectura, parseMonto } from "@/lib/landing/money";
import { hubVisual } from "@/lib/landing/hubs-solucion";
import { CostoDeLicencia } from "./inversion-costo";
import { SelectorDelMotor } from "./selector-del-motor";
import {
  CON_PRECIO,
  codigoDeMoneda,
  moverLinea,
  OPCIONES_DE_CADENCIA,
  OPCIONES_DE_COSTO,
  OPCIONES_DE_IVA,
  opcionesDeHub,
  opcionesDeMoneda,
  OTRA_MONEDA,
  SIN_HUB,
  SIN_MONEDA,
  sePuedeMover,
  valorDeHub,
} from "@/lib/landing/inversion-editor";
import { labelForTag, normalizeTag } from "@/lib/tags/catalog";
import {
  adoptarRecurrentes,
  adoptarShapeNuevo,
  conciliarLicenciasHub,
  esInversionLegacy,
  gruposDeInversion,
  lineasDeLicenciaPorHub,
  precioDesdeMonto,
  textoDescuento,
  type GrupoInversion,
  contratoDe,
  esLineaActiva,
  esRecurrente,
  montoDeLinea,
  cadenciaDe,
  sinCostoDe,
  type Contrato,
} from "@/lib/landing/inversion";
import { debajoDelMinimo, textoDelMinimo } from "@/lib/business-cases/casos-a-la-propuesta";
import { ivaDelCierre, modoIvaDe, TASA_IVA_CR, type DesgloseIva, type ModoIva } from "@/lib/landing/iva";
import { NOMBRE_DE_LA_FUENTE, type PaisDelCliente } from "@/lib/business-cases/pais-del-cliente";
import { UMBRAL_DE_APROBACION, descuentoContraLaPrimera, estadoDeLaAprobacion, textoPorcentaje } from "@/lib/business-cases/descuento";

/** El rótulo de un total con su IVA: «Total servicios + IVA» · «Pago único · IVA incluido». */
function conIva(rotulo: string, modo: ModoIva, lang: LandingLang): string {
  if (modo === "mas") return `${rotulo} ${t(lang, "masIva")}`;
  if (modo === "incluido") return `${rotulo} · ${t(lang, "ivaIncluido")}`;
  return rotulo;
}

/**
 * El desglose del IVA debajo de un total que se firma (lib/landing/iva.ts). Va como una fila que
 * ocupa las DOS columnas de la rejilla del total (`grid-column: 1 / -1`): como tercer hijo suelto
 * se llevaría una celda y descentraría la píldora. Lo mismo en pantalla, en el link del cliente y
 * en el PDF: no tiene un solo control.
 */
function DesgloseDelIva({ desglose, lang, moneda }: { desglose: DesgloseIva; lang: LandingLang; moneda: string }) {
  const ivaRotulo = `${t(lang, "iva")} (${desglose.tasa}%)`;
  const filas: Array<[string, string, boolean]> =
    desglose.modo === "mas"
      ? [
          [ivaRotulo, formatRango(desglose.iva, moneda), false],
          [t(lang, "totalConIva"), formatRango(desglose.total, moneda), true],
        ]
      : [
          [t(lang, "montoSinIva"), formatRango(desglose.base, moneda), false],
          [ivaRotulo, formatRango(desglose.iva, moneda), false],
        ];
  return (
    <div className="stl-inv-iva">
      {filas.map(([rotulo, monto, fuerte]) => (
        <div key={rotulo} className={`stl-inv-iva-fila${fuerte ? " stl-inv-iva-fila--total" : ""}`}>
          <span>{rotulo}</span>
          <span className="stl-inv-iva-monto">{monto}</span>
        </div>
      ))}
    </div>
  );
}

/** El aviso del editor sobre el país del cliente, o null si no hay nada que decir. */
function avisoDelPais(pais: PaisDelCliente | null | undefined, modo: ModoIva): string | null {
  if (!pais || pais.costaRica === null) {
    return "No sabemos si el cliente es de Costa Rica: el IVA del 13% aplica solo allá. Revísalo antes de elegirlo.";
  }
  if (pais.costaRica === false && modo !== "sin") {
    const fuente = pais.fuente ? NOMBRE_DE_LA_FUENTE[pais.fuente] : "Nexus";
    return `Según ${fuente}, el cliente no es de Costa Rica${pais.pais ? ` (${pais.pais})` : ""}: revisa si lleva IVA.`;
  }
  return null;
}

/* ── 2) Dos columnas: una lista a la izquierda + un panel oscuro de consecuencias ──────
   Nació para la propuesta de sitio web —izquierda "Retos actuales", derecha "Por qué
   {plataforma}"— y hoy lo comparten CUATRO documentos. En los otros tres las columnas ya
   no son retos ni un "por qué" de una plataforma, así que los rótulos entran por
   `sectionChips` desde la definición de cada documento.
   Sin `sectionChips` se usan los literales de siempre, que en la propuesta de sitio web
   —la única de la familia que se publica al cliente— son los correctos. */
export const WebDiagnosisSection: FC<SectionProps<WebDiagnosisData>> = ({ data, ctx, editable, onChange, sectionChips }) => {
  const lang = landingLang(ctx.lang);
  const retos = data.retos ?? [];
  // Fallback LEGACY: `porQuePlataforma` (párrafo) → un bullet único sin título.
  const bullets =
    data.porQueBullets?.length
      ? data.porQueBullets
      : data.porQuePlataforma?.trim()
        ? [{ title: "", detail: data.porQuePlataforma }]
        : [];
  const set = (next: Partial<WebDiagnosisData>) => onChange?.({ ...data, ...next });
  // Escribir bullets LIMPIA el legacy: si no, al borrar el último bullet el render
  // re-deriva de `porQuePlataforma` y el bullet "resucita" (imposible vaciar la lista).
  const setBullets = (list: { title: string; detail: string }[]) => set({ porQueBullets: list, porQuePlataforma: "" });
  const rotuloRetosPorDefecto = sectionChips?.retos ?? t(lang, "retosActuales");
  return (
    <ConIntro data={data} editable={editable} onCambios={(c) => onChange?.({ ...data, ...c } as typeof data)} claseIntro="stl-intro" placeholder="Contexto esencial en una frase…">
      <div className="stl-diag">
        {/* Izquierda: retos actuales (cards de una línea) */}
        <div>
          {/* Ídem que el chip del panel: el override de una persona manda. */}
          {/* ⚠ El rótulo por defecto va como VALOR, no como placeholder (2026-09-28): el placeholder
              se pinta tenue —«escribe aquí»— y sobre el fondo oscuro de la pastilla quedaba ilegible
              en edición, y vacío en lectura y en el PDF. Escribir el mismo rótulo por defecto no
              guarda nada: sigue mandando el del documento. */}
          <span className="stl-diag-chip">
            <Editable as="span" editable={editable}
              value={data.rotuloRetos?.trim() || rotuloRetosPorDefecto}
              placeholder={rotuloRetosPorDefecto}
              onCommit={(v) => set({ rotuloRetos: v.trim() === rotuloRetosPorDefecto ? "" : v })} />
          </span>
          <SortableItems items={retos} disabled={!editable} onReorder={(next) => set({ retos: next })}
            container={(nodes) => <div className="stl-diag-retos">{nodes}</div>}>
            {(r, i, handle) => (
              <div className="stl-item stl-diag-reto">
                {handle}
                {editable && <RemoveBtn onClick={() => set({ retos: removeAt(retos, i) })} />}
                <Editable as="strong" editable={editable} value={r.title}
                  placeholder="Reto (3-6 palabras)…" onCommit={(v) => set({ retos: replaceAt(retos, i, { ...r, title: v }) })} />{" "}
                <Editable as="span" editable={editable} value={r.detail}
                  placeholder="Una frase corta…" onCommit={(v) => set({ retos: replaceAt(retos, i, { ...r, detail: v }) })} />
              </div>
            )}
          </SortableItems>
          {editable && <AddBtn label="Agregar reto" onClick={() => set({ retos: appendItem(retos, { title: "", detail: "" }) })} />}
        </div>

        {/* Derecha: panel oscuro "Por qué [plataforma]" con bullets + objetivo */}
        <div className="stl-diag-panel">
          <span className="stl-diag-panel-chip">
            {/* Con `panel` declarado el rótulo es UNO SOLO y fijo. Sin él, el histórico:
                "Por qué" + un campo que el agente llena con el nombre de la plataforma.
                Ese prefijo fijo es lo que producía "Por qué qué se rompe si el supuesto es
                falso" en Exploración: el brief le pedía al agente meter una frase entera en
                una ranura que ya venía prefijada. */}
            {/* ⭐ EDITABLE desde el 2026-08-23, a pedido de Elías: «debería poder cambiarse
                todo». El orden es lo que hace que no se pierda nada: manda lo que escribió una
                persona, después el rótulo que declara el documento, y al final el literal
                traducido. Es el mismo patrón que `subhead`: el override vive en `data`, fuera
                del esquema del AGENTE, así que `preserveNonSchemaKeys` lo acarrea y ninguna
                regeneración lo pisa. */}
            {sectionChips?.panel || data.rotuloPanel?.trim() ? (
              <Editable as="span" editable={editable}
                value={data.rotuloPanel?.trim() || (sectionChips?.panel ?? "")}
                placeholder={sectionChips?.panel ?? ""}
                onCommit={(v) => set({ rotuloPanel: v.trim() === (sectionChips?.panel ?? "") ? "" : v })} />
            ) : (
              <>
                {`${t(lang, "porQue")} `}
                <Editable as="span" editable={editable} value={data.plataforma ?? ""}
                  placeholder="HubSpot Content Hub…" onCommit={(v) => set({ plataforma: v })} />
              </>
            )}
          </span>
          <SortableItems items={bullets} disabled={!editable} onReorder={setBullets}
            container={(nodes) => <div className="stl-diag-bullets">{nodes}</div>}>
            {(b, i, handle) => (
              <div className="stl-item stl-diag-bullet">
                {handle}
                {editable && <RemoveBtn onClick={() => setBullets(removeAt(bullets, i))} />}
                <span className="stl-diag-dot" aria-hidden />
                <span>
                  {(b.title || editable) && (
                    <>
                      <Editable as="strong" editable={editable} value={b.title}
                        placeholder="Razón (2-4 palabras)…" onCommit={(v) => setBullets(replaceAt(bullets, i, { ...b, title: v }))} />
                      {(b.title || editable) && b.detail !== undefined && ": "}
                    </>
                  )}
                  <Editable as="span" editable={editable} value={b.detail ?? ""}
                    placeholder="Detalle (1 línea)…" onCommit={(v) => setBullets(replaceAt(bullets, i, { ...b, detail: v }))} />
                </span>
              </div>
            )}
          </SortableItems>
          {editable && <AddBtn label="Agregar razón" onClick={() => setBullets(appendItem(bullets, { title: "", detail: "" }))} />}
          {(data.objetivo || editable) && (
            <div className="stl-diag-footer">
              <span style={{ opacity: 0.75 }}>{t(lang, "objetivo")}: </span>
              <Editable as="span" editable={editable} value={data.objetivo ?? ""}
                placeholder="Una frase compacta…" onCommit={(v) => set({ objetivo: v })} />
            </div>
          )}
        </div>
      </div>
    </ConIntro>
  );
};

// ── 3) Arquitectura del sitio — diagrama: Home + fases con cards top-level ───
export const SiteArchitectureSection: FC<SectionProps<SiteArchitectureData>> = ({ data, editable, onChange }) => {
  const fases = data.fases ?? [];
  const set = (next: Partial<SiteArchitectureData>) => onChange?.({ ...data, ...next });
  // Normalización LEGACY: páginas string → { nombre, detalle: "" }.
  const pageOf = (p: { nombre: string; detalle: string } | string) =>
    typeof p === "string" ? { nombre: p, detalle: "" } : p;
  const setPagina = (fi: number, pi: number, next: { nombre: string; detalle: string }) => {
    const f = fases[fi];
    set({ fases: replaceAt(fases, fi, { ...f, paginas: replaceAt(f.paginas ?? [], pi, next) }) });
  };
  return (
    <>
      <Editable as="p" className="stl-intro" editable={editable} value={data.recorrido ?? ""}
        placeholder="Recorrido del usuario en una frase…" onCommit={(v) => set({ recorrido: v })} />

      {/* Nodo raíz: Home */}
      {(data.home || editable) && (
        <div className="stl-map-root">
          <span className="stl-map-home">
            <Editable as="span" editable={editable} value={data.home ?? ""}
              placeholder="Home · resumen del ecosistema…" onCommit={(v) => set({ home: v })} />
          </span>
          <span className="stl-map-stem" aria-hidden />
        </div>
      )}

      {fases.map((f, i) => {
        const soon = (f.badge ?? "").trim() !== "";
        return (
          <div key={i} className="stl-item stl-map-phase">
            {editable && <RemoveBtn onClick={() => set({ fases: removeAt(fases, i) })} />}
            <div className="stl-map-phase-head">
              <span className={`stl-map-phase-chip${soon ? " stl-map-phase-chip--soon" : ""}`}>
                <Editable as="span" editable={editable} value={f.nombre}
                  placeholder="Fase 1 · MVP…" onCommit={(v) => set({ fases: replaceAt(fases, i, { ...f, nombre: v }) })} />
              </span>
              {editable && (
                <span className="stl-sitemap-badge">
                  <Editable as="span" editable value={f.badge ?? ""} placeholder="Badge (vacío = fase actual)…"
                    onCommit={(v) => set({ fases: replaceAt(fases, i, { ...f, badge: v }) })} />
                </span>
              )}
              <span className="stl-map-phase-line" aria-hidden />
            </div>
            <SortableItems items={f.paginas ?? []} disabled={!editable}
              onReorder={(next) => set({ fases: replaceAt(fases, i, { ...f, paginas: next }) })}
              container={(nodes) => <div className="stl-map-cards">{nodes}</div>}>
              {(raw, j, handle) => {
                const p = pageOf(raw);
                return (
                  <div className={`stl-item stl-map-card${soon ? " stl-map-card--soon" : ""}`}>
                    {handle}
                    {editable && <RemoveBtn onClick={() => set({ fases: replaceAt(fases, i, { ...f, paginas: removeAt(f.paginas ?? [], j) }) })} />}
                    <Editable as="div" className="stl-map-card-title" editable={editable} value={p.nombre}
                      placeholder="Sección…" onCommit={(v) => setPagina(i, j, { ...p, nombre: v })} />
                    {(p.detalle || editable) && (
                      <Editable as="div" className="stl-map-card-detail" editable={editable} value={p.detalle}
                        placeholder="2-4 palabras…" onCommit={(v) => setPagina(i, j, { ...p, detalle: v })} />
                    )}
                  </div>
                );
              }}
            </SortableItems>
            {editable && (
              <AddBtn label="Sección" onClick={() => set({ fases: replaceAt(fases, i, { ...f, paginas: appendItem((f.paginas ?? []) as { nombre: string; detalle: string }[], { nombre: "", detalle: "" }) }) })} />
            )}
          </div>
        );
      })}
      {editable && <AddBtn label="Agregar fase" onClick={() => set({ fases: appendItem(fases, { nombre: "", badge: "", paginas: [] }) })} />}
    </>
  );
};

// ── 5) Alcance — checklist PLANA de entregables (≠ etapas: eso es el Cronograma) ──
export const WebScopeSection: FC<SectionProps<WebScopeData>> = ({ data, ctx, editable, onChange }) => {
  const lang = landingLang(ctx.lang);
  // Fallback LEGACY: data generada con el shape viejo por áreas (`bloques`) se
  // aplana a entregables para que canvases/snapshots previos no queden en blanco.
  const entregables =
    data.entregables?.length
      ? data.entregables
      : (data.bloques ?? []).flatMap((b) => (b.items ?? []).map((it) => ({ title: it, detail: "" })));
  const set = (next: Partial<WebScopeData>) => onChange?.({ ...data, ...next });
  // Escribir entregables LIMPIA el legacy (`bloques`): si no, vaciar la lista los resucita.
  const setEntregables = (list: { title: string; detail: string }[]) => set({ entregables: list, bloques: [] });
  return (
    <>
      <SortableItems items={entregables} disabled={!editable} onReorder={setEntregables}
        container={(nodes) => <div className="stl-grid stl-grid-2">{nodes}</div>}>
        {(e, i, handle) => (
          <div className="stl-item stl-deliverable">
            {handle}
            {editable && <RemoveBtn onClick={() => setEntregables(removeAt(entregables, i))} />}
            <span className="stl-deliverable-check" aria-hidden>✓</span>
            <div style={{ flex: 1, minWidth: 0 }}>
              <Editable as="div" className="stl-deliverable-title" editable={editable} value={e.title}
                placeholder="Entregable (ej. Sitio en Content Hub)…"
                onCommit={(v) => setEntregables(replaceAt(entregables, i, { ...e, title: v }))} />
              {(e.detail || editable) && (
                <Editable as="p" className="stl-card-detail" editable={editable} value={e.detail ?? ""}
                  placeholder="Qué incluye (1 línea)…"
                  onCommit={(v) => setEntregables(replaceAt(entregables, i, { ...e, detail: v }))} />
              )}
            </div>
          </div>
        )}
      </SortableItems>
      {editable && <AddBtn label="Agregar entregable" onClick={() => setEntregables(appendItem(entregables, { title: "", detail: "" }))} />}
      {(data.resultado || editable) && (
        <div className="stl-callout" style={{ marginTop: 28 }}>
          <div className="stl-field-label">{t(lang, "resultado")}</div>
          <Editable as="p" className="stl-field-value" editable={editable} value={data.resultado ?? ""}
            placeholder="Qué recibe el cliente al final…" onCommit={(v) => set({ resultado: v })} />
        </div>
      )}
    </>
  );
};

// ── 6) Metodología y cronograma ──────────────────────────────────────────────
export const WebMethodologySection: FC<SectionProps<WebMethodologyData>> = ({ data, editable, onChange }) => {
  const fases = data.fases ?? [];
  const set = (next: Partial<WebMethodologyData>) => onChange?.({ ...data, ...next });
  return (
    <>
      <SortableItems items={fases} disabled={!editable} onReorder={(next) => set({ fases: next })}
        container={(nodes) => <div>{nodes}</div>}>
        {(p, i, handle) => (
          <div className="stl-item stl-phase">
            {handle}
            {editable && <RemoveBtn onClick={() => set({ fases: removeAt(fases, i) })} />}
            <div className="stl-phase-num">{i + 1}</div>
            <div style={{ flex: 1 }}>
              <Editable as="div" className="stl-phase-name" editable={editable} value={p.name}
                placeholder="Nombre de la fase…" onCommit={(v) => set({ fases: replaceAt(fases, i, { ...p, name: v }) })} />
              <Editable as="div" className="stl-phase-duration" editable={editable} value={p.duration}
                placeholder="Semanas 1-2…" onCommit={(v) => set({ fases: replaceAt(fases, i, { ...p, duration: v }) })} />
              <Editable as="p" className="stl-body" editable={editable} value={p.detail}
                placeholder="Qué pasa en esta fase…" onCommit={(v) => set({ fases: replaceAt(fases, i, { ...p, detail: v }) })} />
            </div>
          </div>
        )}
      </SortableItems>
      {editable && <AddBtn label="Agregar fase" onClick={() => set({ fases: appendItem(fases, { name: "", detail: "", duration: "" }) })} />}
      {(data.cotizaAparte || editable) && (
        <Editable as="p" className="stl-invest-note" editable={editable} value={data.cotizaAparte ?? ""}
          placeholder="Qué se cotiza aparte (contenido, fotografía, integraciones extra)…" onCommit={(v) => set({ cotizaAparte: v })} />
      )}
    </>
  );
};

// ── 7) INVERSIÓN — line items de factura, una sola sección para los dos templates ──
//
// Antes convivían dos secciones distintas bajo la MISMA key `inversion`: la de HubSpot (dos
// tarjetas fijas, sin total) y ésta (tabla con total). Se unificaron, y el 2026-08-12 la rama
// de tarjetas se retiró del todo: TODA propuesta se lee como un documento de cobro. Las dos
// entradas del registry —`inversion` y `web_investment`— apuntan a este componente, así el
// snapshot de keys de `registry.test.ts` no cambia y los `sectionType` congelados de lo ya
// publicado siguen resolviendo.
//
// EL SHAPE VIEJO SE ADOPTA AL RENDERIZAR (patrón `DiagramSection`): `adoptarShapeNuevo` es
// pura y ya testeada, no persiste nada por su cuenta, y el primer guardado humano la fija.
// Es seguro para lo publicado porque esos montos son texto libre ("A definir en propuesta
// formal") ⇒ con el parser estricto ninguno suma ⇒ no aparece ningún total que el cliente no
// haya visto. Lo que cambia es la tipografía, no la aritmética. Es una garantía dependiente
// de los DATOS: se re-verifica con `scripts/verificar-inversion-publicada.ts` antes de subir.
//
// Con UN grupo con montos se pinta UN total (la píldora); el gran total aparece recién con
// DOS. Las reglas viven en `lib/landing/inversion.ts` y la aritmética en `lib/landing/money.ts`
// (puras y testeadas); acá solo está el markup.

/**
 * La aritmética de una línea calculada, como la lee el cliente (2026-12-02, la «Arquitectura de licenciamiento» de
 * referencia): una licencia mensual por usuario en un contrato anual dice «13 × $300,000 al mes × 12»; una anual,
 * «2 × $1,200 al año»; una mensual, «13 × $300,000 al mes». El precio anual escrito a mano manda y se lee «al año».
 */
function aritmeticaDeLaLinea(
  l: WebInvestLine,
  cantidad: number,
  unitario: { min: number; max: number },
  contrato: Contrato,
  moneda: string,
  lang: LandingLang,
): string {
  const cadencia = cadenciaDe(l);
  if (cadencia === "mensual" && contrato === "anual" && !(l.precioAnual ?? "").trim()) {
    const mes = { min: unitario.min / 12, max: unitario.max / 12 };
    return `${cantidad} × ${formatRango(mes, moneda)} ${t(lang, "alMes")} × 12`;
  }
  const sufijo = cadencia === "anual" || (cadencia === "mensual" && contrato === "anual") ? ` ${t(lang, "alAno")}` : cadencia === "mensual" ? ` ${t(lang, "alMes")}` : "";
  return `${cantidad} × ${formatRango(unitario, moneda)}${sufijo}`;
}

/** El descuento en los dos: «−10% · −$9,328,000» (o «−$200 · −5%»). Sin poder leer la resta, solo el tag de siempre. */
function descuentoEnLosDos(
  d: NonNullable<ReturnType<typeof montoDeLinea>["descuento"]>,
  bruto: { min: number; max: number },
  neto: { min: number; max: number } | null,
  moneda: string,
): string {
  const tag = textoDescuento(d, moneda);
  if (!neto || bruto.min !== bruto.max || neto.min !== neto.max || bruto.min <= 0) return tag;
  const rebaja = bruto.min - neto.min;
  if (d.tipo === "pct") return `${tag} · −${formatRango({ min: rebaja, max: rebaja }, moneda)}`;
  const pct = Math.round((rebaja / bruto.min) * 1000) / 10;
  return `${tag} · −${pct.toLocaleString("en-US")}%`;
}

/** Una tabla de líneas con su cierre. La usan los DOS grupos — servicios y licencias. */
function GrupoTabla({
  grupo, lang, moneda, editable, chip, rotuloTotal, destacado, pendientes, asistente, avisoLinea, onSet,
  contrato, pdf, onToggle, desglose, onMover,
}: {
  grupo: GrupoInversion;
  lang: LandingLang;
  moneda: string;
  editable?: boolean;
  /** El plazo con el que se cotizan las líneas recurrentes. */
  contrato: Contrato;
  /** En el PDF no hay checks ni líneas apagadas: se imprime la oferta, no la exploración. */
  pdf?: boolean;
  /** Prender/apagar una línea. En edición PERSISTE (`activa`); en lectura es EFÍMERO — el
   *  check existe para la reunión: se apagan productos y el total baja en vivo. */
  onToggle?: (i: number, prender: boolean) => void;
  chip: string;
  rotuloTotal: string;
  /** El IVA de este subtotal, cuando ES el total de la sección (`ivaDelCierre`). */
  desglose?: DesgloseIva | null;
  /** true = este subtotal ES el total de la sección (un solo grupo) → píldora. */
  destacado: boolean;
  /** Cuántas líneas quedaron FUERA del número que este bloque muestra. Con `destacado` son
   *  las de TODA la sección (este total ES el total); si no, las del grupo. Va como prop y no
   *  como `grupo.pendientes` porque el pendiente del OTRO grupo, cuando ese grupo no aporta
   *  total, no se pintaba en NINGÚN lado — y un total que excluye líneas sin decirlo es
   *  exactamente la mentira que `money.ts` existe para no cometer. */
  pendientes: number;
  /** Chrome de EDICIÓN propio del grupo (el asistente de licencias). Nunca en lectura. */
  asistente?: ReactNode;
  /** Aviso por línea, SOLO en edición. Devuelve null cuando no hay nada que decir. */
  avisoLinea?: (l: WebInvestLine) => string | null;
  onSet: (next: Partial<WebInvestmentData>) => void;
  /** Pasar la línea al otro grupo (servicios ↔ licencias). Solo en edición. */
  onMover?: (i: number) => void;
}) {
  const lineas = grupo.lineas as WebInvestLine[];
  const set = (next: WebInvestLine[]) => onSet({ [grupo.clave]: next } as Partial<WebInvestmentData>);
  const nueva = () => set(appendItem(lineas, { concepto: "", monto: "", detalle: "" }));
  // Un grupo vacío no se pinta en lectura: el de licencias no existe en las propuestas viejas
  // y no puede aparecer como un bloque en blanco.
  if (!editable && !lineas.length) return null;

  return (
    <div className="stl-inv-grupo">
      {/* El chip ES el rótulo de la columna izquierda y "MONTO" abre la derecha, los dos
          apoyados en la regla que abre la factura. */}
      <div className="stl-inv-head">
        <span className="stl-inv-chip">{chip}</span>
        <span className="stl-inv-col">{t(lang, "montoCol")}</span>
      </div>

      <div className="stl-inv-table">
        <SortableItems items={lineas} disabled={!editable} onReorder={(next) => set(next)}
          container={(nodes) => <>{nodes}</>}>
          {(l, i, handle) => {
            /* El importe de la línea. Con `precioUnitario` sale de cantidad × precio − descuento;
               sin él, del `monto` de texto libre — que es el camino de TODO lo publicado. */
            const calc = montoDeLinea(l, moneda, contrato);
            const activa = esLineaActiva(l);
            /* `|| calc.descuento`: desde el 2026-08-21 una línea de monto libre TAMBIÉN se
               descuenta, así que su importe ya no es el `monto` tal cual — hay que pintar el
               resultado. Sin esto la casilla mostraba el precio de lista y el descuento se
               veía aplicado en el tag pero no en el número, que es peor que no aplicarlo. */
            const m = calc.calculada || calc.descuento
              ? { texto: calc.rango ? formatRango(calc.rango, moneda) : "", libre: calc.sucio }
              : montoParaLectura(l.monto, moneda);
            /* El eco de "cómo lo va a ver el cliente". ⚠ NUNCA se le pasa a `Editable`: ése
               comitea su propio textContent al blur Y al desmontarse (inline.tsx), así que un
               valor DERIVADO adentro se auto-persiste y le reescribe el monto a Ventas. Es
               literalmente el bug de la portada documentado en ese archivo. */
            const eco = !m.libre && m.texto && m.texto !== (l.monto ?? "").trim() ? m.texto : "";
            /* IDENTIDAD, NO DERIVACIÓN: el ícono sale del slug que escribió la siembra, no de
               adivinar el `concepto`. Ventas puede renombrar la línea sin perderlo, una
               licencia de un tercero no lo gana por parecerse a un Hub, y una línea SIN `hub`
               —todas las de las propuestas publicadas— cae en `{icon:null}` y renderiza
               EXACTAMENTE el mismo DOM que antes de este cambio. */
            const { icon } = hubVisual(l.hub ?? "");
            const aviso = editable ? avisoLinea?.(l) ?? "" : "";
            /* Los DOS campos de la fila —"1 × precio de lista" y el monto de la derecha— son
               dos vistas del MISMO número. Cuando la línea solo tiene `monto` (el caso de casi
               todo lo escrito a mano), el precio de lista se DERIVA de él en vez de quedarse
               en gris para siempre; y el monto de una línea calculada se puede editar y se
               invierte a precio unitario. Sin eso, escribir por un lado dejaba el otro mudo. */
            /* ⚠ `calc.bruto ?? calc.rango`, no `calc.rango` a secas: con descuento el `rango`
               ES EL NETO, así que derivar de él ponía el precio ya rebajado en la casilla del
               PRECIO DE LISTA — y ahí el descuento se leería aplicado dos veces. El `bruto` es
               justamente el de lista. */
            const listaVisible = calc.bruto ?? calc.rango;
            const unitarioTxt =
              (l.precioUnitario ?? "").trim() ||
              (!calc.calculada && listaVisible ? formatRango(listaVisible, moneda) : "");
            /** Escribir en el monto de una línea CALCULADA: se deshace la cuenta y el precio de
             *  lista queda coherente. Un texto que no es número (una condición, un rango
             *  imposible de repartir) hace lo contrario: el monto libre manda y el precio se
             *  retira — la precedencia que ya documenta `montoDeLinea`. */
            const escribirMonto = (v: string) => {
              // Sin edición real no se toca NADA: `Editable` comitea su textContent al blur y
              // al desmontarse, así que sin esta guarda un simple foco reescribiría la línea.
              if (v.trim() === (m.texto ?? "").trim()) return;
              const parsed = parseMonto(v, moneda);
              const unit =
                parsed && parsed !== "sucio" ? precioDesdeMonto(parsed, calc.cantidad, calc.descuento) : null;
              if (!unit) {
                set(replaceAt(lineas, i, { ...l, monto: v, precioUnitario: "", precioAnual: "" }));
                return;
              }
              // La misma regla que `montoDeLinea`: el precio anual solo existe para una MENSUAL con contrato anual (una anual ya es por año).
              const campo = contrato === "anual" && cadenciaDe(l) === "mensual" ? "precioAnual" : "precioUnitario";
              set(replaceAt(lineas, i, { ...l, [campo]: formatRango(unit, moneda) }));
            };
            return (
              <div className={`stl-item stl-inv-row${activa ? "" : " stl-inv-row--off"}`}>
                {handle}
                {editable && <RemoveBtn onClick={() => set(removeAt(lineas, i))} />}


                {/* ⚠ El check y el ícono van DENTRO de un adorno único, no sueltos en la fila.
                    `.stl-inv-row` es una rejilla DECLARADA de dos columnas (concepto | monto)
                    que comparten el encabezado y los totales: un hijo más se lleva una celda y
                    el monto se cae a la fila siguiente — que es exactamente lo que se vio. */}
                <div className={`stl-inv-row-main${icon || (!pdf && onToggle) ? " stl-inv-row-main--adorno" : ""}`}>
                  {(icon || (!pdf && onToggle)) && (
                    <span className="stl-inv-adorno">
                      {/* El check. En el EDITOR persiste (`activa`): es la curaduría de Ventas.
                          En la propuesta publicada es EFÍMERO — existe para la reunión, donde
                          se apagan productos y el total baja en vivo; al recargar vuelve a la
                          oferta. En el PDF no se pinta: un documento formal no lleva controles. */}
                      {!pdf && onToggle && (
                        <input
                          type="checkbox"
                          className="stl-inv-check"
                          checked={activa}
                          onChange={(e) => onToggle(i, e.currentTarget.checked)}
                          aria-label={`Incluir ${l.concepto || "esta línea"}`}
                        />
                      )}
                      {icon && (
                    /* MÁSCARA CSS, la misma técnica de `.stl-hub-pill-icon`: el SVG oficial de
                       public/hubs queda intacto y el color lo pone `--hub-accent`. DECORATIVO
                       (`aria-hidden`): el nombre del Hub está escrito al lado, así que el ícono
                       no carga significado propio — mismo criterio que la píldora de "Qué se
                       implementa". Es HERMANO del `Editable`, jamás un hijo suyo: adentro, el
                       commit por `textContent` lo borraría al primer blur. */
                        <span
                          className="stl-inv-ico"
                          aria-hidden="true"
                          style={{ "--hub-icon": `url("${icon}")` } as CSSProperties}
                        />
                      )}
                    </span>
                  )}
                  <Editable as="span" className="stl-inv-concept" editable={editable} value={l.concepto}
                    placeholder="Concepto…" onCommit={(v) => set(replaceAt(lineas, i, { ...l, concepto: v }))} />
                  <Editable as="span" className="stl-inv-detail" editable={editable} value={l.detalle}
                    placeholder="qué incluye…" onCommit={(v) => set(replaceAt(lineas, i, { ...l, detalle: v }))} />
                  {/* La aritmética de la línea, a la vista: cantidad × precio de lista − descuento.
                      En LECTURA es texto (el cliente tiene que poder rehacer la cuenta a mano); en
                      EDICIÓN son campos. Va debajo del concepto y no en columnas propias porque una
                      tabla de 5 columnas se rompe en celular y en el PDF, y acá el número que manda
                      —el subtotal— ya tiene su columna. */}
                  {editable ? (
                    <span className="stl-inv-calc">
                      <Editable as="span" className="stl-inv-num" editable value={l.cantidad ?? ""}
                        placeholder="1" onCommit={(v) => set(replaceAt(lineas, i, { ...l, cantidad: v }))} />
                      <span className="stl-inv-x">×</span>
                      {/* El valor MOSTRADO puede venir del monto (ver `unitarioTxt`). La guarda
                          de "sin edición real" evita que un simple foco lo persista y convierta
                          la línea en calculada sin que nadie haya escrito nada. */}
                      <Editable as="span" className="stl-inv-num" editable value={unitarioTxt}
                        placeholder="precio de lista"
                        onCommit={(v) => {
                          if (v.trim() === unitarioTxt.trim()) return;
                          set(replaceAt(lineas, i, { ...l, precioUnitario: v }));
                        }} />
                      <span className="stl-inv-x">−</span>
                      <Editable as="span" className="stl-inv-num" editable value={l.descuento ?? ""}
                        placeholder="dcto (15% o $200)" onCommit={(v) => set(replaceAt(lineas, i, { ...l, descuento: v }))} />
                      <SelectorDelMotor
                        etiqueta="Cada cuánto se cobra"
                        opciones={[...OPCIONES_DE_CADENCIA]}
                        valor={cadenciaDe(l)}
                        onElegir={(v) => set(replaceAt(lineas, i, { ...l, recurrencia: v }))}
                      />
                      {/* «Bonificado» / «Sin costo» (2026-12-02): suma cero y lo dice, como los créditos de IA de la propuesta
                          de referencia. «con precio» BORRA la key = se cobra como siempre. */}
                      <SelectorDelMotor
                        etiqueta="Si tiene costo"
                        opciones={[...OPCIONES_DE_COSTO]}
                        valor={sinCostoDe(l) ?? CON_PRECIO}
                        onElegir={(v) => set(replaceAt(lineas, i, { ...l, sinCosto: v === CON_PRECIO ? undefined : v }))}
                      />
                      {/* El Hub que factura la licencia (2026-12-02): antes solo lo escribían la siembra y el asistente.
                          Decide el ícono y si la línea cuenta para «Sin línea propia». «Sin Hub» BORRA la key. */}
                      {grupo.clave === "licencias" && (
                        <SelectorDelMotor
                          etiqueta="Qué Hub factura esta línea"
                          opciones={opcionesDeHub()}
                          valor={valorDeHub(l)}
                          onElegir={(v) => set(replaceAt(lineas, i, { ...l, hub: v === SIN_HUB ? undefined : v }))}
                        />
                      )}
                      {onMover && sePuedeMover(l) && (
                        <button type="button" className="stl-inv-recur" onClick={() => onMover(i)}
                          title={grupo.clave === "lineas" ? "Pasar esta línea a las licencias" : "Pasar esta línea a los servicios"}>
                          {grupo.clave === "lineas" ? "→ a licencias" : "→ a servicios"}
                        </button>
                      )}
                      {contrato === "anual" && cadenciaDe(l) === "mensual" && (
                        <Editable as="span" className="stl-inv-num" editable value={l.precioAnual ?? ""}
                          placeholder="precio anual (opc.)" onCommit={(v) => set(replaceAt(lineas, i, { ...l, precioAnual: v }))} />
                      )}
                    </span>
                  ) : (
                    calc.calculada && calc.unitario && !sinCostoDe(l) ? (
                      <span className="stl-inv-calc">
                        {aritmeticaDeLaLinea(l, calc.cantidad, calc.unitario, contrato, moneda, lang)}
                      </span>
                    ) : esRecurrente(l) && !sinCostoDe(l) && (calc.rango || calc.sucio) ? (
                      /* Una línea recurrente escrita a mano TAMBIÉN dice cada cuánto se cobra (2026-12-02: «no dice si las
                         licencias son mensuales o anuales»). */
                      <span className="stl-inv-calc">
                        {t(lang, cadenciaDe(l) === "anual" || contrato === "anual" ? "alAno" : "alMes")}
                      </span>
                    ) : null
                  )}
                  {/* Solo-editor, igual que "⚠ no suma": el cliente ve la línea tal cual la
                      dejó Ventas, no nuestra opinión sobre ella. */}
                  {aviso && <span className="stl-inv-aviso">⚠ {aviso}</span>}
                  {/* El precio mínimo de un caso de la preventa (2026-12-02): solo en el editor. Por debajo se puede,
                      pero se nota. `minimo` no llega al cliente (`sinLoInterno`). */}
                  {editable && (l.minimo ?? "").trim() && (
                    debajoDelMinimo(l, moneda, calc.rango?.min ?? null)
                      ? <span className="stl-inv-aviso">{`⚠ por debajo del mínimo (${textoDelMinimo(l, moneda)})`}</span>
                      : <span className="stl-inv-eco">{`mínimo ${textoDelMinimo(l, moneda)}`}</span>
                  )}
                  {/* INTERNO: lo que se le paga al proveedor y el margen. Solo en edición y solo en licencias;
                      lo que guarda lo saca `sinLoInterno` de todo lo que ve el cliente. */}
                  {editable && grupo.clave === "licencias" && (
                    <CostoDeLicencia linea={l} moneda={moneda} contrato={contrato}
                      onCambio={(next) => set(replaceAt(lineas, i, { ...l, ...next }))} />
                  )}
                </div>

                <div className="stl-inv-cell">
                  {sinCostoDe(l) ? (
                    <span className="stl-inv-amount">{t(lang, sinCostoDe(l) === "bonificado" ? "bonificado" : "sinCosto")}</span>
                  ) : (<>
                  {/* LA REBAJA, a la par del monto: tag del descuento + el precio de lista
                      TACHADO. Sin esto el descuento se aplicaba en silencio y el cliente veía
                      un número más chico sin saber por qué — no podía verificar la resta, que
                      es lo único que una línea de cotización tiene que permitir. Solo con
                      descuento LEGIBLE: uno ilegible ensucia la línea (⚠ no suma) y ahí no se
                      afirma una rebaja que no se pudo leer. */}
                  {calc.descuento && calc.bruto && (
                    <span className="stl-inv-rebaja">
                      {/* En porcentaje Y en monto (2026-12-02): «−10% · −$9,328,000». */}
                      <span className="stl-inv-dcto">{descuentoEnLosDos(calc.descuento, calc.bruto, calc.rango, moneda)}</span>
                      <s className="stl-inv-bruto">{formatRango(calc.bruto, moneda)}</s>
                    </span>
                  )}
                  {editable && (calc.calculada || calc.descuento) ? (
                    /* El subtotal de una línea calculada TAMBIÉN se edita: al soltarlo se
                       invierte la cuenta y el precio de lista queda coherente (`escribirMonto`).
                       `|| calc.descuento` suma acá a la línea de monto libre CON descuento: su
                       importe ya no es lo tipeado, y dejarla en la rama de abajo mostraba el
                       precio de lista en grande, tachado justo encima, y el neto solo en el eco
                       chiquito. El número grande tiene que ser el que se cobra.
                       ⚠ Lo que hacía peligroso esto —`Editable` comitea su textContent al blur
                       y al desmontarse, así que un valor DERIVADO adentro se auto-persistía— lo
                       cierra la guarda de "sin edición real, no se toca nada". */
                    <>
                      <Editable as="span" className={`stl-inv-amount${calc.sucio ? " stl-inv-amount--libre" : ""}`}
                        editable value={m.texto} placeholder="$0" onCommit={escribirMonto} />
                      {calc.sucio && (
                        <span className="stl-inv-warn" title="Revisa el precio o el descuento: la línea no entra en el total.">
                          ⚠ no suma
                        </span>
                      )}
                    </>
                  ) : editable ? (
                    <>
                      <Editable as="span" className="stl-inv-amount" editable value={l.monto}
                        placeholder="$0–0" onCommit={(v) => set(replaceAt(lineas, i, { ...l, monto: v }))} />
                      {eco && <span className="stl-inv-eco" title="Así lo va a ver el cliente.">{eco}</span>}
                      {/* El aviso de "no suma" es SOLO del editor: el cliente ve el monto tal
                          cual lo escribió Ventas, no nuestra opinión sobre él. */}
                      {m.libre && (
                        <span className="stl-inv-warn" title="Este monto no entra en el total: deja solo el número o el rango.">
                          ⚠ no suma
                        </span>
                      )}
                    </>
                  ) : m.texto ? (
                    <span className={`stl-inv-amount${m.libre ? " stl-inv-amount--libre" : ""}`}>{m.texto}</span>
                  ) : (
                    /* Guion y no vacío: una celda que desaparece rompe la columna justo donde
                       tiene que estar más firme. */
                    <span className="stl-inv-amount stl-inv-amount--vacio">—</span>
                  )}
                  </>)}
                </div>
              </div>
            );
          }}
        </SortableItems>

        {grupo.total && (
          <div className={`stl-inv-sum${destacado ? " stl-inv-sum--total" : ""}`}>
            <div className="stl-inv-sum-label">
              {rotuloTotal}
              {pendientes > 0 && (
                <span className="stl-inv-sum-note">
                  {`+${pendientes} ${t(lang, "montoPorDefinir")} · ${t(lang, "noSuman")}`}
                </span>
              )}
            </div>
            {/* TODOS los totales llevan la píldora naranja (2026-08-14): antes el subtotal de un
                grupo era texto pelado y el de abajo una píldora, así que dos números del mismo
                rango de lectura se veían de dos jerarquías distintas. La diferencia entre
                subtotal y cierre la hace el TAMAÑO (`--total` la agranda), no el color. */}
            <div className="stl-inv-sum-amount">
              <span className="stl-inv-total-pill">{formatRango(grupo.total, moneda)}</span>
            </div>
            {desglose && <DesgloseDelIva desglose={desglose} lang={lang} moneda={moneda} />}
          </div>
        )}
      </div>
      {editable && asistente}
      {editable && <AddBtn label="Agregar línea" onClick={nueva} />}
    </div>
  );
}

/**
 * La franja que pide aprobar un descuento grande en los servicios (2026-10-18, lib/business-cases/descuento.ts). Chrome
 * del editor: solo existe cuando el editor arma el canal (`ctx.propuesta.descuento`), así que no llega a la propuesta
 * publicada ni al PDF. Solo AVISA: no frena «Subir al cliente».
 */
function AprobacionDelDescuento({ data, canal }: { data: WebInvestmentData; canal: NonNullable<SectionProps<WebInvestmentData>["ctx"]["propuesta"]>["descuento"] }) {
  const [ocupado, setOcupado] = useState(false);
  // Contra la primera propuesta del trato (2026-10-21): sin otra versión con qué comparar, no hay descuento que medir.
  if (!canal?.primera) return null;
  const desc = descuentoContraLaPrimera(canal.primera.inversion, data);
  if (desc.porcentaje <= UMBRAL_DE_APROBACION) return null;
  const estado = estadoDeLaAprobacion(desc.porcentaje, canal.aprobaciones);
  const cuanto = `Descuento del ${textoPorcentaje(desc.porcentaje)} en los servicios contra la primera propuesta (${formatRango({ min: desc.descontado, max: desc.descontado }, desc.moneda)} en 12 meses)`;
  if (estado.estado === "aprobado") {
    // La fecha en Costa Rica (UTC-6, sin horario de verano), armada a mano: `toLocale…` escribe distinto en Node y el navegador.
    const dia = new Date(+new Date(estado.aprobacion.en) - 6 * 3_600_000);
    const fecha = `${dia.getUTCDate()}/${dia.getUTCMonth() + 1}/${dia.getUTCFullYear()}`;
    return (
      <div className="stl-inv-asist">
        <span>{`${cuanto}: lo aprobó ${estado.aprobacion.porNombre} el ${fecha}, hasta el ${textoPorcentaje(estado.aprobacion.porcentaje)}.`}</span>
      </div>
    );
  }
  return (
    <div className="stl-inv-asist">
      <span className="stl-inv-asist-warn">
        {`${cuanto}: pasa el ${UMBRAL_DE_APROBACION} % y lo aprueba Marco antes de enviarla.`}
        {estado.estado === "falta" && estado.anterior ? ` Lo aprobado antes llegaba al ${textoPorcentaje(estado.anterior.porcentaje)}.` : ""}
      </span>
      {canal.puedeAprobar ? (
        <button
          type="button"
          className="stl-add"
          disabled={ocupado}
          onClick={async () => {
            setOcupado(true);
            try {
              await canal.aprobar();
            } finally {
              setOcupado(false);
            }
          }}
        >
          {ocupado ? "Aprobando…" : "Aprobar el descuento"}
        </button>
      ) : (
        <span>Pídele a Marco que lo apruebe en esta propuesta.</span>
      )}
    </div>
  );
}

export const InvestmentSection: FC<SectionProps<WebInvestmentData>> = (props) => {
  const { data, ctx, editable, onChange, sectionInvest } = props;
  const lang = landingLang(ctx.lang);

  /* La proyección del shape viejo (ver el header). ⚠ TODOS los lectores y escritores de abajo
     parten de `d`, nunca de `data`: si `set` partiera de `data`, el guardado dejaría un
     HÍBRIDO (keys legacy + `lineas`) y borrar una fila sería imposible — `esInversionLegacy`
     volvería a dar true y la resucitaría en el render siguiente. */
  const d: WebInvestmentData = adoptarRecurrentes(
    esInversionLegacy(data)
      ? adoptarShapeNuevo(data, {
          servicios: t(lang, "implementacionSmarteam"),
          licencias: t(lang, "licenciasHubspot"),
        })
      : data,
  );

  const set = (next: Partial<WebInvestmentData>) => onChange?.({ ...d, ...next });

  /* Los apagados EFÍMEROS de la reunión. Solo existen en LECTURA: ahí el documento está
     congelado y no hay a dónde escribir, así que el check sirve para explorar en vivo ("si
     sacamos Sales Hub, ¿cuánto queda?") y al recargar vuelve a ser la oferta que se publicó.
     En el editor no se usan: ahí el check ESCRIBE `activa`, que es la curaduría de Ventas. */
  const [apagadas, setApagadas] = useState<Set<string>>(new Set());
  /* «Otra moneda…» abre un campo para escribir el código (BRL, ARS…). Local: lo que se guarda es el código. */
  const [otraMoneda, setOtraMoneda] = useState(false);
  const clave = (grupo: "lineas" | "licencias", i: number) => `${grupo}:${i}`;
  const apagar = (grupo: "lineas" | "licencias", ls: WebInvestLine[] | undefined) =>
    (ls ?? []).map((l, i) => (apagadas.has(clave(grupo, i)) ? { ...l, activa: "no" } : l));
  const dVivo: WebInvestmentData = editable
    ? d
    : { ...d, lineas: apagar("lineas", d.lineas), licencias: apagar("licencias", d.licencias) };

  /** El check de una fila. En edición persiste; en lectura vive en el estado local. */
  const toggle = (grupo: "lineas" | "licencias", i: number, prender: boolean) => {
    if (editable) {
      const ls = (grupo === "lineas" ? d.lineas : d.licencias) ?? [];
      set({ [grupo]: replaceAt(ls, i, { ...ls[i], activa: prender ? "" : "no" }) } as Partial<WebInvestmentData>);
      return;
    }
    setApagadas((prev) => {
      const next = new Set(prev);
      if (prender) next.delete(clave(grupo, i));
      else next.add(clave(grupo, i));
      return next;
    });
  };

  const contrato = contratoDe(d);
  const g = gruposDeInversion(dVivo);
  const moneda = g.moneda; // la que se SUMÓ (ver gruposDeInversion)
  const extras = d.extras ?? [];
  // Con un solo grupo, ese subtotal ES el total y lleva la píldora — valga para servicios o
  // para licencias. Los dos lo reciben; el que no tiene total no pinta nada.
  const unSoloGrupo = g.gruposConMonto <= 1;
  const rot = (k: keyof InvestLabels, fallback: LandingStringKey) => t(lang, sectionInvest?.[k] ?? fallback);
  const hayLicencias = (d.licencias ?? []).length > 0;

  /* El IVA de Costa Rica (lib/landing/iva.ts). Sin la key `iva` —todo lo publicado— el modo es
     `sin` y nada de lo de abajo cambia un píxel. El modo viaja en el `data`, así que el link del
     cliente y el PDF lo leen igual que el editor; el PAÍS solo lo tiene el editor. */
  const modoIva = modoIvaDe(d);
  const cierreIva = ivaDelCierre(g, modoIva);
  const rotIva = (r: string) => conIva(r, modoIva, lang);
  const pais = ctx.propuesta?.pais;
  // Se ofrece salvo que se SEPA que el cliente no es de Costa Rica; si ya se eligió, sigue a la
  // vista para poder sacarlo.
  const ofrecerIva = editable && (pais?.costaRica !== false || modoIva !== "sin");
  const avisoIva = editable ? avisoDelPais(pais, modoIva) : null;
  const leyendaIva =
    modoIva === "mas"
      ? `${t(lang, "montosMasIva")} (+ ${TASA_IVA_CR}%)`
      : modoIva === "incluido"
        ? `${t(lang, "montosIvaIncluido")} (${TASA_IVA_CR}%)`
        : "";

  /* Los Hubs vendidos llegan por el canal del documento y SOLO existen en el editor
     (`BusinessCaseWorkspace` los arma leyendo la sección `solucion` del mismo canvas). En las
     otras 3 superficies el array es vacío ⇒ nada de esto se pinta ni se calcula: no es un flag
     apagado, es un camino que no existe. El ÍCONO no depende de esto — sale de `linea.hub`,
     que viaja adentro del data y por eso llega a las cuatro. */
  const vendidos = ctx.propuesta?.hubsVendidos ?? [];
  const rec = conciliarLicenciasHub(d.licencias, vendidos);
  const sobran = new Set(rec.sobran);
  /* Una línea de licencia SIN `hub`: la genérica proyectada ("Licencias HubSpot / año") o una
     de un tercero. El asistente NO la toca —no puede saber si su monto ya cubre lo que se va a
     agregar— pero lo DICE, que es lo único honesto que puede hacer con ella. */
  const hayGenerica = (d.licencias ?? []).some((l) => !(l.hub ?? "").trim());

  const asistenteLicencias =
    editable && vendidos.length > 0 ? (
      <div className="stl-inv-asist">
        {rec.faltan.length > 0 ? (
          <>
            <span>{`Sin línea propia: ${rec.faltan.map(labelForTag).join(" · ")}.`}</span>
            <button
              type="button"
              className="stl-add"
              onClick={() =>
                set({ licencias: [...(d.licencias ?? []), ...lineasDeLicenciaPorHub(rec.faltan)] })
              }
            >
              {rec.faltan.length === 1 ? "Agregar la licencia" : `Agregar las ${rec.faltan.length} licencias`}
            </button>
            {hayGenerica && (
              <span className="stl-inv-asist-warn">Revisa la línea general: su monto puede quedar duplicado.</span>
            )}
          </>
        ) : (
          <span>{`Las ${vendidos.length} licencias de «Qué se implementa» están listadas.`}</span>
        )}
        {rec.sinMonto > 0 && (
          <span className="stl-inv-asist-warn">{`${rec.sinMonto} sin monto: el cliente vería "—" y no vas a poder subir la propuesta.`}</span>
        )}
      </div>
    ) : null;

  return (
    <div className="stl-inv">
      {(d.moneda || editable || leyendaIva) && (
        <div className="stl-inv-bar">
          {editable ? (
            <span className="stl-inv-currency stl-inv-currency--edit">
              {t(lang, "montosEn")}
              {/* La opción vacía existe porque "sin moneda" es un estado REAL con el que el
                  motor suma: el `|| "USD"` de antes le afirmaba al CSE una moneda que el
                  parser no estaba usando. «Otra moneda…» abre el campo del código. */}
              <SelectorDelMotor
                etiqueta="Moneda de la sección"
                opciones={opcionesDeMoneda(d.moneda)}
                valor={otraMoneda ? OTRA_MONEDA : (d.moneda ?? "").trim().toUpperCase() || SIN_MONEDA}
                onElegir={(v) => {
                  if (v === OTRA_MONEDA) return setOtraMoneda(true);
                  setOtraMoneda(false);
                  set({ moneda: v === SIN_MONEDA ? "" : v });
                }}
              />
              {otraMoneda && (
                <input
                  className="stl-inv-tdc"
                  autoFocus
                  maxLength={3}
                  placeholder="código (BRL)"
                  aria-label="Código de la moneda"
                  onKeyDown={(e) => {
                    if (e.key === "Escape") setOtraMoneda(false);
                    if (e.key === "Enter") e.currentTarget.blur();
                  }}
                  onBlur={(e) => {
                    const c = codigoDeMoneda(e.currentTarget.value);
                    if (c) set({ moneda: c });
                    setOtraMoneda(false);
                  }}
                />
              )}
            </span>
          ) : (
            d.moneda && <span className="stl-inv-currency">{`${t(lang, "montosEn")} ${d.moneda}`}</span>
          )}
          {/* El control del IVA, solo en el editor. "Sin IVA" BORRA la key: lo que no la trae se
              ve exactamente como antes de que existiera este control. */}
          {ofrecerIva && (
            <span className="stl-inv-currency stl-inv-currency--edit">
              IVA
              <SelectorDelMotor
                etiqueta="IVA de los montos"
                opciones={[...OPCIONES_DE_IVA]}
                valor={modoIva}
                onElegir={(v) => set({ iva: v === "sin" ? undefined : v })}
              />
            </span>
          )}
          {/* El tipo de cambio (2026-12-02): con otra moneda que USD, convierte el precio mínimo de los casos, que sale en
              dólares. INTERNO: no llega al cliente (`sinLoInterno`). */}
          {editable && (d.moneda ?? "").trim() && (d.moneda ?? "").trim().toUpperCase() !== "USD" && (
            <label className="stl-inv-currency stl-inv-currency--edit" title="Para convertir el precio mínimo de los casos, que sale en dólares. El cliente no lo ve.">
              1 USD =
              <input
                className="stl-inv-tdc"
                value={d.tipoDeCambio ?? ""}
                placeholder="tipo de cambio"
                inputMode="decimal"
                onChange={(e) => set({ tipoDeCambio: e.target.value })}
              />
              {d.moneda}
            </label>
          )}
          {!editable && leyendaIva && <span className="stl-inv-currency">{leyendaIva}</span>}
          {avisoIva && <span className="stl-inv-iva-aviso">⚠ {avisoIva}</span>}
        </div>
      )}

      {/* El plazo del contrato. Solo se pinta cuando hay algo recurrente que cotizar: un
          switch que no mueve ningún número es un control roto. Mueve SOLO lo recurrente —
          una implementación cuesta lo mismo en un contrato anual que en uno mensual. */}
      {g.hayRecurrentes && (
        <div className="stl-inv-plazo" role="group" aria-label="Plazo del contrato">
          {(["mensual", "anual"] as const).map((op) => (
            <button
              key={op}
              type="button"
              className={`stl-inv-plazo-btn${contrato === op ? " is-on" : ""}`}
              aria-pressed={contrato === op}
              /* En LECTURA también se puede mover: es el otro control de la reunión ("¿y si
                 lo tomamos a un año?"). En el editor persiste; en la propuesta publicada
                 `onChange` no existe, así que el clic no escribe nada — y por eso el estado
                 lo lleva el propio dato, no un `useState` que mentiría al recargar. */
              onClick={() => set({ contrato: op })}
              disabled={!onChange}
            >
              {op === "mensual" ? "Mensual" : "Anual"}
            </button>
          ))}
        </div>
      )}

      <GrupoTabla
        grupo={g.servicios} lang={lang} moneda={moneda} editable={editable}
        chip={rot("servicios", "inversionServicios")}
        rotuloTotal={rotIva(rot("totalServicios", "totalServicios"))}
        desglose={cierreIva.lineas}
        destacado={unSoloGrupo}
        pendientes={unSoloGrupo ? g.pendientesTotales : g.servicios.pendientes}
        contrato={contrato}
        pdf={ctx.pdfMode}
        onToggle={(i, prender) => toggle("lineas", i, prender)}
        onMover={editable ? (i) => onChange?.(moverLinea(d, "lineas", i)) : undefined}
        onSet={set}
      />

      {editable && <AprobacionDelDescuento data={d} canal={ctx.propuesta?.descuento} />}

      {(hayLicencias || editable) && (
        <GrupoTabla
          grupo={g.licencias} lang={lang} moneda={moneda} editable={editable}
          chip={rot("licencias", "inversionLicencias")}
          rotuloTotal={rotIva(rot("totalLicencias", "totalLicencias"))}
          desglose={cierreIva.licencias}
          destacado={unSoloGrupo}
          pendientes={unSoloGrupo ? g.pendientesTotales : g.licencias.pendientes}
          contrato={contrato}
          pdf={ctx.pdfMode}
          onToggle={(i, prender) => toggle("licencias", i, prender)}
          asistente={asistenteLicencias}
          onMover={editable ? (i) => onChange?.(moverLinea(d, "licencias", i)) : undefined}
          /* ⚠ Gateado por `vendidos.length`, con la MISMA condición que el asistente. Sin eso,
             un documento sin `activos` —la mayoría de los canvases vivos hoy— da
             `sobran = todos` y marcaría las líneas con "ya no está en «Qué se implementa»"
             mientras el cliente ve las seis columnas como incluidas: el documento
             contradiciéndose solo. */
          avisoLinea={
            vendidos.length
              ? (l) =>
                  l.hub && sobran.has(normalizeTag(l.hub) ?? l.hub.trim())
                    ? "ya no está en «Qué se implementa»"
                    : null
              : undefined
          }
          onSet={set}
        />
      )}
      {/* Debajo del total de licencias (2026-12-02, Líneas Hospitalarias): quién las factura y qué falta confirmar. */}
      {(hayLicencias || editable) && ((d.notaLicencias ?? "").trim() || editable) && (
        <Editable as="p" className="stl-inv-licnota" editable={editable} value={d.notaLicencias ?? ""}
          placeholder="Nota de las licencias (quién las factura, qué falta confirmar)…"
          onCommit={(v) => set({ notaLicencias: v })} />
      )}

      {/* Cierre con recurrencia: DOS números que sí se pueden firmar. Un cobro único y una
          mensualidad no se suman —es plata de naturalezas distintas— así que el gran total se
          apaga y en su lugar van los dos. Solo aparece cuando alguna línea se declara
          recurrente, o sea nunca en lo ya publicado. */}
      {g.hayRecurrentes && (g.unico || g.recurrente || g.porAno) && (
        <div className="stl-inv-cierre">
          {/* Los DOS con el mismo tratamiento (píldora naranja, mismo tamaño): son los dos
              números que se firman y ninguno manda sobre el otro. Antes el pago único era
              texto pelado al lado de una píldora, y eso lo leía como un dato secundario. */}
          {g.unico && (
            <div className="stl-inv-sum stl-inv-sum--total stl-inv-sum--par">
              <div className="stl-inv-sum-label">{rotIva(t(lang, "pagoUnico"))}</div>
              <div className="stl-inv-sum-amount">
                <span className="stl-inv-total-pill">{formatRango(g.unico, moneda)}</span>
              </div>
              {cierreIva.unico && <DesgloseDelIva desglose={cierreIva.unico} lang={lang} moneda={moneda} />}
            </div>
          )}
          {g.recurrente && (
            <div className="stl-inv-sum stl-inv-sum--total stl-inv-sum--par">
              <div className="stl-inv-sum-label">
                {rotIva(t(lang, contrato === "anual" ? "porAno" : "porMes"))}
                {g.pendientesTotales > 0 && (
                  <span className="stl-inv-sum-note">
                    {`+${g.pendientesTotales} ${t(lang, "montoPorDefinir")} · ${t(lang, "noSuman")}`}
                  </span>
                )}
              </div>
              <div className="stl-inv-sum-amount">
                <span className="stl-inv-total-pill">{formatRango(g.recurrente, moneda)}</span>
              </div>
              {cierreIva.recurrente && <DesgloseDelIva desglose={cierreIva.recurrente} lang={lang} moneda={moneda} />}
            </div>
          )}
          {/* Las líneas que se cobran POR AÑO con un contrato mensual (2026-12-02): su propio número, al lado. */}
          {g.porAno && (
            <div className="stl-inv-sum stl-inv-sum--total stl-inv-sum--par">
              <div className="stl-inv-sum-label">{rotIva(t(lang, "porAno"))}</div>
              <div className="stl-inv-sum-amount">
                <span className="stl-inv-total-pill">{formatRango(g.porAno, moneda)}</span>
              </div>
              {cierreIva.porAno && <DesgloseDelIva desglose={cierreIva.porAno} lang={lang} moneda={moneda} />}
            </div>
          )}
        </div>
      )}

      {/* Gran total: SOLO con los dos grupos sumables. ⚠ El rótulo tiene que declarar qué
          cubre — mezcla un CapEx de implementación con licencias que suelen ser anuales, así
          que el número solo es honesto con su etiqueta y con la `nota`. */}
      {g.granTotal && (
        <div className="stl-inv-sum stl-inv-sum--total stl-inv-sum--gran">
          <div className="stl-inv-sum-label">
            {rotIva(rot("granTotal", "inversionTotal"))}
            {g.pendientesTotales > 0 && (
              <span className="stl-inv-sum-note">
                {`+${g.pendientesTotales} ${t(lang, "montoPorDefinir")} · ${t(lang, "noSuman")}`}
              </span>
            )}
          </div>
          <div className="stl-inv-sum-amount">
            <span className="stl-inv-total-pill">{formatRango(g.granTotal, moneda)}</span>
          </div>
          {cierreIva.granTotal && <DesgloseDelIva desglose={cierreIva.granTotal} lang={lang} moneda={moneda} />}
        </div>
      )}

      {/* La NOTA baja al PIE: es la letra chica de la factura y va donde está el número.
          Arriba, como píldora de 12px, las notas reales (153-365 caracteres medidos en prod)
          se leían como 3 renglones dentro de una cápsula diseñada para 4 palabras. */}
      {(d.nota || editable) && (
        <p className="stl-inv-nota">
          <span className="stl-inv-nota-k">{t(lang, "nota").toUpperCase()}</span>
          <Editable as="span" editable={editable} value={d.nota ?? ""}
            placeholder="impuestos no contemplados…" onCommit={(v) => set({ nota: v })} />
        </p>
      )}

      {/* Extras OPCIONALES: costos asociados que se muestran y NO suman —un opcional no está
          comprado—. Tampoco se normalizan: la normalización existe para que una COLUMNA se lea
          pareja, y una card no tiene columna.
          ⚠ El card «Recurrente mensual» que vivía acá al lado se RETIRÓ el 2026-08-14: lo
          recurrente ya se declara por línea (`recurrencia`), donde además SUMA en el cierre —
          en el card no sumaba nunca. Lo que había escrito ahí baja a la tabla con
          `adoptarRecurrentes` (ver lib/landing/inversion.ts), así que ninguna propuesta
          publicada pierde una línea. */}
      {(extras.length > 0 || editable) && (
        <div className="stl-inv-below">
          <SortableItems items={extras} disabled={!editable} onReorder={(next) => set({ extras: next })}
            container={(nodes) => <>{nodes}</>}>
            {(l, i, handle) => (
              <div className="stl-item stl-inv-extra">
                {handle}
                {editable && <RemoveBtn onClick={() => set({ extras: removeAt(extras, i) })} />}
                <div className="stl-inv-extra-head">
                  <Editable as="strong" editable={editable} value={l.concepto}
                    placeholder="Extra…" onCommit={(v) => set({ extras: replaceAt(extras, i, { ...l, concepto: v }) })} />
                  <span className="stl-inv-extra-tag">{t(lang, "opcional")}</span>
                </div>
                <Editable as="p" className="stl-inv-extra-detail" editable={editable} value={l.detalle}
                  placeholder="Qué incluye…" onCommit={(v) => set({ extras: replaceAt(extras, i, { ...l, detalle: v }) })} />
                <Editable as="div" className="stl-inv-extra-amount" editable={editable} value={l.monto}
                  placeholder="+$0" onCommit={(v) => set({ extras: replaceAt(extras, i, { ...l, monto: v }) })} />
              </div>
            )}
          </SortableItems>
          {editable && (
            <button type="button" className="stl-inv-extra stl-inv-extra--add"
              onClick={() => set({ extras: appendItem(extras, { concepto: "", monto: "", detalle: "" }) })}>
              + {t(lang, "extrasOpcionales")}
            </button>
          )}
        </div>
      )}
    </div>
  );
};

// ── 8) Por qué Smarteam + siguiente paso ─────────────────────────────────────
export const WhyUsSection: FC<SectionProps<WhyUsData>> = ({ data, editable, onChange }) => {
  const cards = data.cards ?? [];
  const set = (next: Partial<WhyUsData>) => onChange?.({ ...data, ...next });
  return (
    <>
      <SortableItems items={cards} disabled={!editable} onReorder={(next) => set({ cards: next })}
        container={(nodes) => <div className="stl-grid stl-grid-2">{nodes}</div>}>
        {(c, i, handle) => (
          <div className="stl-item stl-card">
            {handle}
            {editable && <RemoveBtn onClick={() => set({ cards: removeAt(cards, i) })} />}
            <Editable as="h3" className="stl-card-title" editable={editable} value={c.title}
              placeholder="Partner Elite / equipo / método…" onCommit={(v) => set({ cards: replaceAt(cards, i, { ...c, title: v }) })} />
            <Editable as="p" className="stl-card-detail" editable={editable} value={c.detail}
              placeholder="Por qué importa para este proyecto…" onCommit={(v) => set({ cards: replaceAt(cards, i, { ...c, detail: v }) })} />
          </div>
        )}
      </SortableItems>
      {editable && <AddBtn label="Agregar card" onClick={() => set({ cards: appendItem(cards, { title: "", detail: "" }) })} />}
      <div className="stl-cta-wrap" style={{ marginTop: 36 }}>
        <Editable as="p" className="stl-lead" editable={editable} value={data.siguientePaso ?? ""}
          placeholder="Siguiente paso propuesto…" onCommit={(v) => set({ siguientePaso: v })} />
        {editable ? (
          <CtaEditor label={data.buttonLabel} url={data.buttonUrl} target={data.buttonTarget}
            labelPlaceholder="Agendar siguiente paso…"
            onLabel={(v) => set({ buttonLabel: v })}
            onUrl={(v) => set({ buttonUrl: v })} onTarget={(v) => set({ buttonTarget: v })} />
        ) : (
          <CtaButton label={data.buttonLabel} url={data.buttonUrl} target={data.buttonTarget} />
        )}
      </div>
    </>
  );
};
