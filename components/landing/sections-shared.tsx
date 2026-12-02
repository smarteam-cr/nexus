"use client";

/**
 * components/landing/sections-shared.tsx
 *
 * Secciones COMPARTIDAS entre templates de Business Case (registradas por
 * `sectionType`, no por key): arquitectura tecnológica/de conexión y mapeo de
 * procesos. Data-driven (cards + flechas CSS), sin imágenes. Mismo contrato que
 * sections.tsx: vista pulida en lectura + edición inline en modo `editable`.
 */
import { Fragment, type FC } from "react";
import { Editable, RemoveBtn, AddBtn, InlineSelect, replaceAt, removeAt, appendItem } from "./inline";
import { SortableItems } from "./sortable";
import { ConIntro } from "./partes";
import { landingLang, t } from "./i18n";
import { formatRango, montoParaLectura } from "@/lib/landing/money";
import { contratoDe, esLineaActiva, montoDeLinea, sinCostoDe, type InversionData } from "@/lib/landing/inversion";
import { debajoDelMinimo, leerTipoDeCambio, monedaDeLaPropuesta, textoDelMinimo } from "@/lib/business-cases/casos-a-la-propuesta";
import { filaDeLaFase2, totalDeLaFase2 } from "@/lib/business-cases/fase-2";
import type { SectionProps, TechArchitectureData, ProcessMappingData, UseCasesData, UseCaseItem, CasosFase2Data, CasoFase2Item } from "./types";

// ── Arquitectura tecnológica / de conexión — CADENA con flechas ─────────────
export const TechArchitectureSection: FC<SectionProps<TechArchitectureData>> = ({ data, ctx, editable, onChange }) => {
  const lang = landingLang(ctx.lang);
  // Fallback LEGACY: data v1 (nodos + flujos separados) se aplana a la cadena.
  const cadena =
    data.cadena?.length
      ? data.cadena
      : (data.nodos ?? []).map((n) => ({ actor: n.rol, titulo: n.nombre, detalle: n.detalle }));
  const fuera = data.fueraDeAlcance ?? [];
  const opcionales = data.opcionales ?? [];
  const set = (next: Partial<TechArchitectureData>) => onChange?.({ ...data, ...next });
  // Escribir la cadena LIMPIA el legacy (`nodos`): si no, vaciar la lista resucita
  // los nodos v1 aplanados (imposible borrar el último paso).
  const setCadena = (list: { actor: string; titulo: string; detalle: string }[]) => set({ cadena: list, nodos: [] });

  return (
    <>
      <Editable as="p" className="stl-intro" editable={editable} value={data.intro ?? ""}
        placeholder="La idea central en 1-2 frases…" onCommit={(v) => set({ intro: v })} />

      {/* Cadena del flujo: cards con chip de actor + flechas. En modo drag, la
          flecha viaja DENTRO del wrapper (flex) para que el layout no cambie. */}
      <SortableItems items={cadena} disabled={!editable} onReorder={(next) => setCadena(next)}
        itemStyle={{ display: "flex", alignItems: "stretch", gap: 12, flex: "1 1 190px", minWidth: 190 }}
        container={(nodes) => <div className="stl-chain">{nodes}</div>}>
        {(c, i, handle) => (
          <Fragment>
            {i > 0 && <span className="stl-chain-arrow" aria-hidden>→</span>}
            <div className="stl-item stl-chain-card" style={editable ? { flex: 1 } : undefined}>
              {handle}
              {editable && <RemoveBtn onClick={() => setCadena(removeAt(cadena, i))} />}
              <Editable as="span" className="stl-chain-actor" editable={editable} value={c.actor}
                placeholder="Actor…" onCommit={(v) => setCadena(replaceAt(cadena, i, { ...c, actor: v }))} />
              <Editable as="h3" className="stl-chain-title" editable={editable} value={c.titulo}
                placeholder="Qué pasa (3-6 palabras)…" onCommit={(v) => setCadena(replaceAt(cadena, i, { ...c, titulo: v }))} />
              <Editable as="p" className="stl-chain-detail" editable={editable} value={c.detalle}
                placeholder="Detalle (1 línea)…" onCommit={(v) => setCadena(replaceAt(cadena, i, { ...c, detalle: v }))} />
            </div>
          </Fragment>
        )}
      </SortableItems>
      {editable && <AddBtn label="Agregar paso" onClick={() => setCadena(appendItem(cadena, { actor: "", titulo: "", detalle: "" }))} />}

      {/* Fuera de alcance + opcionales */}
      {(fuera.length > 0 || opcionales.length > 0 || editable) && (
        <div className="stl-grid stl-grid-2" style={{ marginTop: 28 }}>
          <div className="stl-field-card">
            <div className="stl-field-label">{t(lang, "fueraDeAlcance")}</div>
            <SortableItems items={fuera} disabled={!editable} onReorder={(next) => set({ fueraDeAlcance: next })}
              container={(nodes) => <div className="stl-ba-list">{nodes}</div>}>
              {(txt, i, handle) => (
                <div className="stl-item stl-plain-li">
                  {handle}
                  {editable && <RemoveBtn onClick={() => set({ fueraDeAlcance: removeAt(fuera, i) })} />}
                  <Editable as="span" editable={editable} value={txt} placeholder="Qué NO incluye esta fase…"
                    onCommit={(v) => set({ fueraDeAlcance: replaceAt(fuera, i, v) })} />
                </div>
              )}
            </SortableItems>
            {editable && <AddBtn label="Agregar" onClick={() => set({ fueraDeAlcance: appendItem(fuera, "") })} />}
          </div>
          <div className="stl-field-card">
            <div className="stl-field-label">{t(lang, "opcionales")}</div>
            <SortableItems items={opcionales} disabled={!editable} onReorder={(next) => set({ opcionales: next })}
              container={(nodes) => <div className="stl-ba-list">{nodes}</div>}>
              {(o, i, handle) => (
                <div className="stl-item stl-plain-li">
                  {handle}
                  {editable && <RemoveBtn onClick={() => set({ opcionales: removeAt(opcionales, i) })} />}
                  <Editable as="span" editable={editable} value={o.nombre} placeholder="Integración / módulo…"
                    onCommit={(v) => set({ opcionales: replaceAt(opcionales, i, { ...o, nombre: v }) })} />
                  {(o.detalle || editable) && (
                    <>
                      {" — "}
                      <Editable as="span" editable={editable} value={o.detalle} placeholder="detalle…"
                        onCommit={(v) => set({ opcionales: replaceAt(opcionales, i, { ...o, detalle: v }) })} />
                    </>
                  )}
                </div>
              )}
            </SortableItems>
            {editable && <AddBtn label="Agregar" onClick={() => set({ opcionales: appendItem(opcionales, { nombre: "", detalle: "" }) })} />}
          </div>
        </div>
      )}
    </>
  );
};

// ── Casos de uso del catálogo (sección determinística) ──────────────────────
// La escribe el generate con los seleccionados del checklist; acá solo se
// renderiza/edita (retocar texto/precio o borrar un caso antes de publicar).
//
// 2026-11-30 (Elías, propuesta de Salud en Casa: «que toda la parte de casos de uso esté muchísimo
// mejor explicada; un caso por row con bullets de lo que se hace y del resultado; hoy ni se ve bien
// el número»): una FILA por caso, a todo el ancho. Arriba el título, para qué sirve y el precio
// (formateado como el de la Inversión, en una sola línea); abajo «Qué hacemos» y «Qué logras» con
// las cajas de la comparación del motor (`.stl-cmp-now` / `.stl-cmp-future`). Sin listas (data de
// antes, o un caso libre sin actividades) la fila es la de siempre. Sin precio, fuera del editor no
// se pinta nada: antes el cliente veía «Precio…».
export const UseCasesSection: FC<SectionProps<UseCasesData>> = ({ data, ctx, editable, onChange }) => {
  const lang = landingLang(ctx.lang);
  const items = data.items ?? [];
  const set = (next: Partial<UseCasesData>) => onChange?.({ ...data, ...next });
  const setItem = (i: number, it: UseCaseItem) => set({ items: replaceAt(items, i, it) });
  return (
    <>
      <SortableItems items={items} disabled={!editable} onReorder={(next) => set({ items: next })}
        container={(nodes) => <div className="stl-casos">{nodes}</div>}>
        {(it, i, handle) => {
          // Fuera del editor, sin viñetas vacías (un «Agregar» sin escribir no se publica como un punto suelto).
          const hacemos = listaDeTexto(it.hacemos, !editable);
          const logras = listaDeTexto(it.logras, !editable);
          // La moneda es la de la Inversión del mismo documento: «1500000» en una propuesta en CRC es ₡, no $.
          // Un caso de la preventa (2026-12-02) lee su precio de SU línea de la Inversión: un solo número para lo mismo.
          const linea = precioDeLaLinea(it.casoId, ctx.propuesta?.inversion, lang);
          const precio = linea ? linea.texto : editable ? (it.price ?? "") : montoParaLectura(it.price, ctx.propuesta?.inversion?.moneda).texto;
          const conHacemos = hacemos.length > 0 || !!editable;
          const conLogras = logras.length > 0 || !!editable;
          return (
            <div className="stl-item stl-field-card stl-caso">
              {handle}
              {editable && <RemoveBtn onClick={() => set({ items: removeAt(items, i) })} />}
              <div className={`stl-caso-head${editable ? " is-editable" : ""}`}>
                <div className="stl-caso-textos">
                  <Editable as="h3" className="stl-card-title" editable={editable} value={it.title}
                    placeholder="Caso de uso…" onCommit={(v) => setItem(i, { ...it, title: v })} />
                  {(it.detail || editable) && (
                    <Editable as="p" className="stl-card-detail" editable={editable} value={it.detail ?? ""}
                      placeholder="Para qué le sirve al cliente, en una frase…" onCommit={(v) => setItem(i, { ...it, detail: v })} />
                  )}
                </div>
                {linea ? (
                  <span className="stl-caso-precio-col">
                    {linea.texto && <span className="stl-invest-amount stl-caso-precio">{linea.texto}</span>}
                    {/* Solo el editor: el cliente ve el precio, no de dónde sale ni el mínimo. */}
                    {editable && <span className="stl-caso-precio-nota">{linea.texto ? "Se cambia en «Inversión»" : "Ponle precio en «Inversión»"}</span>}
                    {editable && linea.bajoMinimo && <span className="stl-inv-warn">⚠ por debajo del mínimo ({linea.minimo})</span>}
                  </span>
                ) : (precio || editable) && (
                  <Editable as="span" className="stl-invest-amount stl-caso-precio" editable={editable} value={precio}
                    placeholder="Precio…" onCommit={(v) => setItem(i, { ...it, price: v })} />
                )}
              </div>
              {/* «Por qué para ti» y «Por qué en este paso» (2026-12-02): escritos para el cliente al enviar los casos de la
                  preventa. Sin texto, fuera del editor no se pinta nada. */}
              {((it.porQue ?? "").trim() || (editable && it.casoId)) && (
                <div className="stl-caso-porque">
                  <span className="stl-cmp-label">{t(lang, "porQueParaTi")}</span>
                  <Editable as="p" className="stl-caso-porque-texto" editable={editable} value={it.porQue ?? ""}
                    placeholder="Por qué este caso, para esta empresa (lo escribe «Enviar a la propuesta»)…"
                    onCommit={(v) => setItem(i, { ...it, porQue: v })} />
                </div>
              )}
              {((it.porQueAqui ?? "").trim() || (editable && it.casoId)) && (
                <div className="stl-caso-porque is-paso">
                  <span className="stl-cmp-label">{t(lang, "porQueEnEstePaso")}</span>
                  <Editable as="p" className="stl-caso-porque-texto" editable={editable} value={it.porQueAqui ?? ""}
                    placeholder="Por qué va en este lugar del plan…"
                    onCommit={(v) => setItem(i, { ...it, porQueAqui: v })} />
                </div>
              )}
              {(conHacemos || conLogras) && (
                <div className={`stl-cmp stl-caso-listas${conHacemos && conLogras ? "" : " is-una"}`}>
                  {conHacemos && (
                    <ListaDelCaso clase="stl-cmp-now" rotulo={t(lang, "queHacemos")} items={hacemos} editable={editable}
                      placeholder="Una actividad, en palabras del cliente…" agregar="Agregar actividad"
                      onChange={(next) => setItem(i, { ...it, hacemos: next })} />
                  )}
                  {conLogras && (
                    <ListaDelCaso clase="stl-cmp-future" rotulo={t(lang, "queLogras")} items={logras} editable={editable}
                      placeholder="Algo que el cliente puede hacer o ver que antes no…" agregar="Agregar resultado"
                      onChange={(next) => setItem(i, { ...it, logras: next })} />
                  )}
                </div>
              )}
            </div>
          );
        }}
      </SortableItems>
      {editable && (
        <AddBtn label="Agregar caso de uso" onClick={() => set({ items: appendItem(items, { title: "", detail: "", price: "", hacemos: [], logras: [] }) })} />
      )}
    </>
  );
};

// ── Fase 2: siguiente etapa recomendada (2026-12-02, lib/business-cases/fase-2.ts) ─────────────────────────────────
// Casos del catálogo que se recomiendan para DESPUÉS de la fase 1. Se lee de un vistazo como recomendación: la marca
// arriba, sus filas con qué resuelve y su precio, y un total propio con la nota fija. No suma a la Inversión ni a la
// forma de pago (esas dos solo leen la sección `inversion`). En el editor, un selector del catálogo agrega un caso con
// su precio mínimo en la moneda de la propuesta; después se retoca a mano.
export const CasosFase2Section: FC<SectionProps<CasosFase2Data>> = ({ data, ctx, editable, onChange }) => {
  const lang = landingLang(ctx.lang);
  const items = data.items ?? [];
  const set = (next: Partial<CasosFase2Data>) => onChange?.({ ...data, ...next });
  const setItem = (i: number, it: CasoFase2Item) => set({ items: replaceAt(items, i, it) });
  const inversion = ctx.propuesta?.inversion;
  const moneda = monedaDeLaPropuesta(inversion);
  const total = totalDeLaFase2(items, moneda);
  const nota = (data.nota ?? "").trim() || t(lang, "fase2Nota");

  // El selector del catálogo (solo el editor): los que ya están no se ofrecen otra vez. Los de la fase 1 ya los saca el
  // editor al armar `catalogoFase2` (BusinessCaseWorkspace): un caso no se cobra y se recomienda a la vez.
  const catalogo = editable ? (ctx.propuesta?.catalogoFase2 ?? []) : [];
  const yaEstan = new Set(items.map((x) => x.casoId).filter(Boolean));
  const opciones = catalogo.filter((c) => !yaEstan.has(c.casoId)).map((c) => ({ value: c.casoId, label: c.titulo }));
  const tipoDeCambio = moneda === "USD" ? null : leerTipoDeCambio(inversion?.tipoDeCambio);
  const faltaTipoDeCambio = editable && moneda !== "USD" && !tipoDeCambio && catalogo.length > 0;
  const agregarDelCatalogo = (casoId: string) => {
    const c = catalogo.find((x) => x.casoId === casoId);
    if (c) set({ items: appendItem(items, filaDeLaFase2(c, moneda, tipoDeCambio)) });
  };

  return (
    <>
      <p className="stl-fase2-badge">{t(lang, "fase2Badge")}</p>
      {/* Sin casos no hay intro: una intro sola publicaría la sección con la marca y nada debajo (la sección está «vacía»
          solo si todos sus textos lo están, lib/landing/is-blank.ts). */}
      {items.length > 0 && ((data.intro ?? "").trim() || editable) && (
        <Editable as="p" className="stl-intro" editable={editable} value={data.intro ?? ""}
          placeholder="Por qué esta es la siguiente etapa, en una o dos frases (opcional)…" onCommit={(v) => set({ intro: v })} />
      )}
      <SortableItems items={items} disabled={!editable} onReorder={(next) => set({ items: next })}
        container={(nodes) => <div className="stl-casos stl-fase2">{nodes}</div>}>
        {(it, i, handle) => {
          const precio = editable ? (it.price ?? "") : montoParaLectura(it.price, moneda).texto;
          return (
            <div className="stl-item stl-field-card stl-caso">
              {handle}
              {/* Al quitar el último caso se van también la intro y la nota: la sección queda vacía y no se publica. */}
              {editable && <RemoveBtn onClick={() => set(items.length === 1 ? { items: [], intro: "", nota: "", tambien: "" } : { items: removeAt(items, i) })} />}
              <div className={`stl-caso-head${editable ? " is-editable" : ""}`}>
                <div className="stl-caso-textos">
                  <Editable as="h3" className="stl-card-title" editable={editable} value={it.title}
                    placeholder="Caso de uso…" onCommit={(v) => setItem(i, { ...it, title: v })} />
                  {(it.detail || editable) && (
                    <p className="stl-card-detail">
                      <span className="stl-fase2-k">{t(lang, "queResuelve")}: </span>
                      <Editable as="span" editable={editable} value={it.detail ?? ""}
                        placeholder="Qué resuelve, en una frase…" onCommit={(v) => setItem(i, { ...it, detail: v })} />
                    </p>
                  )}
                </div>
                {(precio || editable) && (
                  <Editable as="span" className="stl-invest-amount stl-caso-precio" editable={editable} value={precio}
                    placeholder="Precio…" onCommit={(v) => setItem(i, { ...it, price: v })} />
                )}
              </div>
            </div>
          );
        }}
      </SortableItems>
      {editable && (
        <div className="stl-fase2-agregar">
          {opciones.length > 0 && (
            <InlineSelect editable value="" options={opciones} placeholder="Agregar un caso del catálogo…"
              ariaLabel="Agregar un caso del catálogo a la fase 2" onCommit={(v) => { if (v) agregarDelCatalogo(v); }} />
          )}
          <AddBtn label="Agregar a mano" onClick={() => set({ items: appendItem(items, { title: "", detail: "", price: "" }) })} />
          {faltaTipoDeCambio && <span className="stl-inv-warn">⚠ Pon el tipo de cambio en «Inversión» para que el caso traiga su precio.</span>}
        </div>
      )}
      {/* Lo que también se puede sumar y se cotiza después (2026-12-02): antes del total y FUERA de él. */}
      {items.length > 0 && ((data.tambien ?? "").trim() || editable) && (
        <Editable as="p" className="stl-fase2-tambien" editable={editable} value={data.tambien ?? ""}
          placeholder="Lo que también se puede sumar y se cotiza después (opcional, no suma al total)…"
          onCommit={(v) => set({ tambien: v })} />
      )}
      {items.length > 0 && (total.texto || editable) && (
        <div className="stl-fase2-total">
          <span className="stl-fase2-total-k">{t(lang, "fase2Total")}</span>
          <span className="stl-invest-amount">{total.texto || "—"}</span>
          {editable && total.pendientes > 0 && <span className="stl-inv-warn">⚠ {total.pendientes} sin un monto que se pueda sumar</span>}
        </div>
      )}
      {items.length > 0 && (
        <p className="stl-inv-nota stl-fase2-nota">
          {editable ? (
            <Editable as="span" editable value={data.nota ?? ""} placeholder={t(lang, "fase2Nota")} onCommit={(v) => set({ nota: v })} />
          ) : (
            nota
          )}
        </p>
      )}
    </>
  );
};

/**
 * El precio de un caso de la preventa, leído de SU línea de la Inversión (`caso`). null = la fila no es de la preventa o
 * su línea no está (entonces manda el `price` de la fila, como antes). Una línea apagada o sin monto da texto vacío.
 */
function precioDeLaLinea(
  casoId: string | undefined,
  inversion: InversionData | null | undefined,
  lang: ReturnType<typeof landingLang>,
): { texto: string; bajoMinimo: boolean; minimo: string } | null {
  if (!casoId || !inversion) return null;
  const l = (inversion.lineas ?? []).find((x) => x?.caso === casoId);
  if (!l) return null;
  const moneda = monedaDeLaPropuesta(inversion);
  if (!esLineaActiva(l)) return { texto: "", bajoMinimo: false, minimo: "" };
  const sinCosto = sinCostoDe(l);
  if (sinCosto) return { texto: t(lang, sinCosto === "bonificado" ? "bonificado" : "sinCosto"), bajoMinimo: false, minimo: "" };
  const m = montoDeLinea(l, moneda, contratoDe(inversion));
  if (!m.rango || m.sucio) return { texto: m.sucio ? (l.monto ?? "").trim() : "", bajoMinimo: false, minimo: "" };
  return { texto: formatRango(m.rango, moneda), bajoMinimo: debajoDelMinimo(l, moneda, m.rango.min), minimo: textoDelMinimo(l, moneda) };
}

/** Solo los textos de verdad: la data viene de la base y de la IA, y los tipos no existen en ejecución. */
function listaDeTexto(xs: unknown, sinVacias: boolean): string[] {
  const textos = Array.isArray(xs) ? xs.filter((x): x is string => typeof x === "string") : [];
  return sinVacias ? textos.filter((x) => x.trim()) : textos;
}

/** Una de las dos listas de un caso («Qué hacemos» / «Qué logras»): viñetas editables, quitar y agregar. */
function ListaDelCaso({ clase, rotulo, items, editable, placeholder, agregar, onChange }: {
  clase: string;
  rotulo: string;
  items: string[];
  editable?: boolean;
  placeholder: string;
  agregar: string;
  onChange: (next: string[]) => void;
}) {
  return (
    <div className={clase}>
      <div className="stl-cmp-label">{rotulo}</div>
      <SortableItems items={items} disabled={!editable} onReorder={onChange}
        container={(nodes) => <div className="stl-ba-list">{nodes}</div>}>
        {(txt, j, handle) => (
          <div className="stl-item stl-plain-li">
            {handle}
            {editable && <RemoveBtn onClick={() => onChange(removeAt(items, j))} />}
            <Editable as="span" editable={editable} value={txt} placeholder={placeholder}
              onCommit={(v) => onChange(replaceAt(items, j, v))} />
          </div>
        )}
      </SortableItems>
      {editable && <AddBtn label={agregar} onClick={() => onChange(appendItem(items, ""))} />}
    </div>
  );
}

// ── Mapeo de procesos (opcional) ─────────────────────────────────────────────
export const ProcessMappingSection: FC<SectionProps<ProcessMappingData>> = ({ data, ctx, editable, onChange, sectionCompara }) => {
  const lang = landingLang(ctx.lang);
  const procesos = data.procesos ?? [];
  const set = (next: Partial<ProcessMappingData>) => onChange?.({ ...data, ...next });
  return (
    <ConIntro data={data} editable={editable} onCambios={(c) => onChange?.({ ...data, ...c } as typeof data)} claseIntro="stl-intro" placeholder="Qué procesos del cliente cambian con la implementación…">
      <SortableItems items={procesos} disabled={!editable} onReorder={(next) => set({ procesos: next })}
        container={(nodes) => <>{nodes}</>}>
        {(p, i, handle) => (
        <div className="stl-item stl-cmp-row" style={{ marginTop: i === 0 ? 24 : 26 }}>
          {handle}
          {editable && <RemoveBtn onClick={() => set({ procesos: removeAt(procesos, i) })} />}
          <Editable as="h3" className="stl-cmp-aspect" editable={editable} value={p.nombre}
            placeholder="Proceso (ventas, cobranza, onboarding…)…" onCommit={(v) => set({ procesos: replaceAt(procesos, i, { ...p, nombre: v }) })} />
          <div className="stl-cmp">
            <div className="stl-cmp-now">
              <div className="stl-cmp-label">{t(lang, sectionCompara?.izquierda ?? "hoy")}</div>
              {(p.resumenHoy || editable) && (
                <Editable as="h4" className="stl-cmp-sub" editable={editable} value={p.resumenHoy ?? ""}
                  placeholder="En una línea…" onCommit={(v) => set({ procesos: replaceAt(procesos, i, { ...p, resumenHoy: v }) })} />
              )}
              <Editable as="p" className="stl-cmp-text" editable={editable} value={p.comoEsHoy}
                placeholder={t(lang, sectionCompara?.phIzquierda ?? "comoFuncionaHoy")}
                onCommit={(v) => set({ procesos: replaceAt(procesos, i, { ...p, comoEsHoy: v }) })} />
            </div>
            <div className="stl-cmp-future">
              <div className="stl-cmp-label">{t(lang, sectionCompara?.derecha ?? "conImplementacion")}</div>
              {(p.resumenSera || editable) && (
                <Editable as="h4" className="stl-cmp-sub" editable={editable} value={p.resumenSera ?? ""}
                  placeholder="En una línea…" onCommit={(v) => set({ procesos: replaceAt(procesos, i, { ...p, resumenSera: v }) })} />
              )}
              <Editable as="p" className="stl-cmp-text" editable={editable} value={p.comoSera}
                placeholder={t(lang, sectionCompara?.phDerecha ?? "comoQuedara")}
                onCommit={(v) => set({ procesos: replaceAt(procesos, i, { ...p, comoSera: v }) })} />
            </div>
          </div>
          {(p.sistemas || editable) && (
            <div className="stl-invest-detail" style={{ marginTop: 8 }}>
              <Editable as="span" editable={editable} value={p.sistemas}
                placeholder="Sistemas involucrados…" onCommit={(v) => set({ procesos: replaceAt(procesos, i, { ...p, sistemas: v }) })} />
            </div>
          )}
        </div>
        )}
      </SortableItems>
      {editable && <AddBtn label="Agregar proceso" onClick={() => set({ procesos: appendItem(procesos, { nombre: "", resumenHoy: "", comoEsHoy: "", resumenSera: "", comoSera: "", sistemas: "" }) })} />}
    </ConIntro>
  );
};
