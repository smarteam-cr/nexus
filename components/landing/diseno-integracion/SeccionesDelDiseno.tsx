"use client";

/**
 * components/landing/diseno-integracion/SeccionesDelDiseno.tsx — LAS TRES SECCIONES NUEVAS del diseño de la integración
 * (2026-12-04, docs/diseno-de-integracion-plan.md › «El diagrama de verdad»):
 *   · `di_historia` — la historia de un caso: el diagrama por etapas y, debajo, los pasos en palabras;
 *   · `di_modelo`   — el modelo de objetos: el central al medio, las asociaciones con su cardinalidad;
 *   · `di_tramas`   — las tramas: una tabla resumen y, por trama, sus cuatro datos, la secuencia, el mapeo, las reglas y el
 *                     mensaje de ejemplo.
 *
 * El dibujo es el SVG sin estado de `DiagramaSvg`, calculado de la especificación en cada render: en el editor la persona
 * edita la especificación como filas (agregar, quitar, cambiar una celda) y el dibujo se rehace solo. Nada se arrastra ni se
 * guardan posiciones (lo que dejó el PDF de hoy en círculo). En el enlace y en el PDF se pinta igual, sin controles; las
 * tablas del modelo de objetos, solo en el editor (`modeloConTablas`). Los colores son los literales del motor (`.stl-di-*`
 * en app/landing-engine.css), como todo documento.
 */
import { useId, useState, type FC, type ReactNode } from "react";
import type { SectionProps } from "../types";
import { AddBtn, Editable, InlineCheck, InlineSelect, RemoveBtn, appendItem, removeAt, replaceAt, type InlineOption } from "../inline";
import { DiagramaSvg, LeyendaDeSistemas } from "./DiagramaSvg";
import { geometriaDeLaHistoria, geometriaDelModelo, geometriaDeLaSecuencia, numeroDelPasoNuevo, numerosRepetidos, type Geometria } from "@/lib/diseno-integracion/diagramas";
import {
  ESTADOS_DE_LA_TRAMA,
  historiaDe,
  historiaVacia,
  modeloDe,
  modeloVacio,
  participantesDeLaTrama,
  reglasDeLaTrama,
  rotuloDelEstado,
  textoDeLasTramas,
  tonoDelEstado,
  tramaConContenido,
  tramaNueva,
  tramasDe,
  type DatosDeLaHistoria,
  type DatosDeLasTramas,
  type DatosDelModelo,
  type Trama,
} from "@/lib/diseno-integracion/secciones";

/** Un id apto para `url(#…)` del marcador de las flechas (useId trae caracteres que no lo son). */
const useIdDelDibujo = () => `di${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;

/** El `data` crudo como objeto: se conserva lo que el esquema no conoce al escribir. */
const crudo = (data: unknown): Record<string, unknown> => (data && typeof data === "object" && !Array.isArray(data) ? (data as Record<string, unknown>) : {});

// ── Una tabla de filas de texto, editable o legible ─────────────────────────────────────────────────────────────────

interface ColumnaDeFilas<K extends string> {
  key: K;
  titulo: string;
  tipo?: "texto" | "opciones" | "casilla";
  opciones?: readonly InlineOption[];
  /** El nombre técnico se copia y se pega: monoespaciado. */
  mono?: boolean;
  placeholder?: string;
}

function TablaDeFilas<K extends string>({
  columnas,
  filas,
  editable,
  onChange,
  nueva,
  agregar,
  quitar,
}: {
  columnas: readonly ColumnaDeFilas<K>[];
  filas: Record<K, string>[];
  editable?: boolean;
  onChange?: (filas: Record<K, string>[]) => void;
  nueva: () => Record<K, string>;
  agregar: string;
  quitar: string;
}) {
  if (!filas.length && !editable) return null;
  const celda = (fi: number, c: ColumnaDeFilas<K>) => {
    const f = filas[fi];
    const set = (v: string) => onChange?.(replaceAt(filas, fi, { ...f, [c.key]: v }));
    if (c.tipo === "opciones") return <InlineSelect value={f[c.key]} options={c.opciones ?? []} editable={editable} onCommit={set} ariaLabel={c.titulo} />;
    if (c.tipo === "casilla") return <InlineCheck value={f[c.key]} editable={editable} onCommit={set} ariaLabel={c.titulo} />;
    return <Editable as="span" className={c.mono ? "stl-props-campo" : undefined} editable={editable} value={f[c.key]} placeholder={c.placeholder ?? "—"} onCommit={set} />;
  };
  return (
    <>
      {filas.length > 0 && (
        <div className="stl-props-scroll stl-di-filas">
          <table className="stl-props">
            <thead>
              <tr>
                {columnas.map((c) => (
                  <th key={c.key}>{c.titulo}</th>
                ))}
                {editable && <th className="stl-props-actions" aria-label="Acciones" />}
              </tr>
            </thead>
            <tbody>
              {filas.map((_, fi) => (
                <tr key={fi}>
                  {columnas.map((c) => (
                    <td key={c.key}>{celda(fi, c)}</td>
                  ))}
                  {editable && (
                    <td className="stl-props-actions">
                      <RemoveBtn onClick={() => onChange?.(removeAt(filas, fi))} title={quitar} />
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {editable && <AddBtn label={agregar} onClick={() => onChange?.(appendItem(filas, nueva()))} />}
    </>
  );
}

/** El dibujo, con su leyenda, en su lienzo con scroll propio (la página nunca scrollea de lado). */
function Lienzo({ g, titulo, id, leyenda = true }: { g: Geometria; titulo: string; id: string; leyenda?: boolean }) {
  if (!g.cajas.length) return null;
  return (
    <>
      {leyenda && <LeyendaDeSistemas g={g} />}
      <div className="stl-di-lienzo">
        <DiagramaSvg g={g} titulo={titulo} idMarcador={id} />
      </div>
    </>
  );
}

const Subtitulo: FC<{ children: ReactNode }> = ({ children }) => <h3 className="stl-di-sub">{children}</h3>;

function Intro({ value, editable, onCommit, placeholder }: { value: string; editable?: boolean; onCommit: (v: string) => void; placeholder: string }) {
  if (!value && !editable) return null;
  return <Editable as="p" className="stl-lead" editable={editable} value={value} placeholder={placeholder} onCommit={onCommit} />;
}

// ── La historia de un caso ──────────────────────────────────────────────────────────────────────────────────────────

const ESTADOS_DEL_CAMINO: readonly InlineOption[] = [
  { value: "roto", label: "Roto" },
  { value: "a medias", label: "A medias" },
];

export const HistoriaSection: FC<SectionProps<unknown>> = ({ data, editable, onChange }) => {
  const id = useIdDelDibujo();
  const d = historiaDe(data);
  const set = (next: Partial<DatosDeLaHistoria>) => onChange?.({ ...crudo(data), ...d, ...next });
  const g = geometriaDeLaHistoria(d);
  const pasos = d.pasos.filter((p) => p.titulo.trim());
  if (!editable && historiaVacia(d)) return null;
  const repetidos = editable ? numerosRepetidos(d.pasos) : [];
  return (
    <>
      <Intro value={d.intro} editable={editable} onCommit={(v) => set({ intro: v })} placeholder="Una frase de qué cuenta la historia (opcional)…" />
      <Lienzo g={g} titulo={`La historia${d.persona ? ` de ${d.persona}` : ""}`} id={id} />
      {editable && !g.cajas.length && <p className="stl-di-vacio">Agrega los pasos abajo: el dibujo se arma solo.</p>}
      {!editable ? (
        /* Los pasos en palabras, como en el diseño aprobado (4 dic): «1. El título» en negrita y el dato del ejemplo, en dos
           columnas. La etapa y el sistema de cada paso los dice el dibujo (su franja y su color). */
        <div className="stl-di-pasos-negocio">
          {pasos.map((p, i) => (
            <p key={i}>
              <b>
                {p.n.trim() || i + 1}. {p.titulo}
              </b>
              {p.detalle.trim() ? ` ${p.detalle}` : ""}
            </p>
          ))}
        </div>
      ) : (
        <>
          <div className="stl-di-campo">
            <span>La persona de ejemplo</span>
            <Editable as="span" editable value={d.persona} placeholder="Ana" onCommit={(v) => set({ persona: v })} />
          </div>
          <Subtitulo>Los pasos</Subtitulo>
          <TablaDeFilas
            columnas={[
              { key: "n", titulo: "N.º", placeholder: "1" },
              { key: "zona", titulo: "Etapa", placeholder: "La compra" },
              { key: "sistema", titulo: "Sistema", placeholder: "POS" },
              { key: "titulo", titulo: "Qué pasa", placeholder: "El POS registra la venta" },
              { key: "detalle", titulo: "El dato del ejemplo", placeholder: "#48213 · Q 1,240" },
            ]}
            filas={d.pasos}
            editable
            onChange={(pasos) => set({ pasos })}
            nueva={() => ({ n: numeroDelPasoNuevo(d.pasos), zona: d.pasos[d.pasos.length - 1]?.zona ?? "", sistema: "", titulo: "", detalle: "" })}
            agregar="Agregar paso"
            quitar="Quitar este paso"
          />
          {repetidos.length > 0 && (
            <p className="stl-di-nota stl-di-nota--aviso" role="status">
              {repetidos.length === 1 ? `El número ${repetidos[0]} está repetido` : `Los números ${repetidos.join(", ")} están repetidos`}: las flechas van al
              primer paso con ese número. Cámbialo en la columna «N.º».
            </p>
          )}
          <Subtitulo>Las flechas</Subtitulo>
          <TablaDeFilas
            columnas={[
              { key: "de", titulo: "Del paso", placeholder: "1" },
              { key: "a", titulo: "Al paso", placeholder: "2" },
              { key: "estado", titulo: "Hoy", tipo: "opciones", opciones: ESTADOS_DEL_CAMINO },
              { key: "rotulo", titulo: "Qué viaja", placeholder: "la factura" },
            ]}
            filas={d.caminos}
            editable
            onChange={(caminos) => set({ caminos })}
            nueva={() => ({ de: "", a: "", estado: "", rotulo: "" })}
            agregar="Agregar flecha"
            quitar="Quitar esta flecha"
          />
        </>
      )}
    </>
  );
};

// ── El modelo de objetos ────────────────────────────────────────────────────────────────────────────────────────────

const TIPOS_DE_OBJETO: readonly InlineOption[] = [
  { value: "estándar", label: "Estándar" },
  { value: "personalizado", label: "Personalizado" },
];

/**
 * ¿Se ven las tablas de los objetos y de las asociaciones? Solo en el EDITOR (la coordinadora, 4 dic): sirven para editar
 * el dibujo. En el enlace del cliente y en el PDF se ve solo el dibujo. El PDF no edita nunca, aunque llegara `editable`.
 */
export function modeloConTablas({ editable, pdfMode }: { editable?: boolean; pdfMode?: boolean }): boolean {
  return !!editable && !pdfMode;
}

export const ModeloSection: FC<SectionProps<unknown>> = ({ data, editable, onChange, ctx }) => {
  const id = useIdDelDibujo();
  const d = modeloDe(data);
  const set = (next: Partial<DatosDelModelo>) => onChange?.({ ...crudo(data), ...d, ...next });
  const g = geometriaDelModelo(d);
  const conTablas = modeloConTablas({ editable, pdfMode: ctx.pdfMode });
  if (!editable && modeloVacio(d)) return null;
  return (
    <>
      <Intro value={d.intro} editable={editable} onCommit={(v) => set({ intro: v })} placeholder="Una frase sobre el modelo (opcional)…" />
      <Lienzo g={g} titulo="El modelo de objetos" id={id} leyenda={false} />
      {/* Sin las tablas, lo que no entró en el dibujo se nombra igual: nada se pierde de vista. */}
      {g.sinLugar.length > 0 && <p className="stl-di-nota">No entraron en el dibujo: {g.sinLugar.join(", ")}.{conTablas ? " Están en la tabla." : ""}</p>}
      {editable && !g.cajas.length && <p className="stl-di-vacio">Agrega los objetos abajo: el dibujo se arma solo.</p>}
      {conTablas && (
        <>
          <Subtitulo>Los objetos</Subtitulo>
          <TablaDeFilas
            columnas={[
              { key: "nombre", titulo: "Objeto", placeholder: "Negocio" },
              { key: "tipo", titulo: "Tipo", tipo: "opciones", opciones: TIPOS_DE_OBJETO },
              { key: "llave", titulo: "Llave única", mono: true, placeholder: "id_venta" },
              { key: "campos", titulo: "Campos que importan", placeholder: "amount · canal" },
              { key: "ejemplo", titulo: "Ejemplo", placeholder: "«Compra #48213»" },
              { key: "centro", titulo: "Central", tipo: "casilla" },
            ]}
            filas={d.objetos}
            editable
            onChange={(objetos) => set({ objetos })}
            nueva={() => ({ nombre: "", tipo: "estándar", llave: "", campos: "", ejemplo: "", centro: "" })}
            agregar="Agregar objeto"
            quitar="Quitar este objeto"
          />
          <Subtitulo>Las asociaciones</Subtitulo>
          <TablaDeFilas
            columnas={[
              { key: "de", titulo: "De", placeholder: "Contacto" },
              { key: "cardinalidad_de", titulo: "Cuántos", placeholder: "1" },
              { key: "verbo", titulo: "Cómo se lee", placeholder: "compra" },
              { key: "cardinalidad_a", titulo: "Cuántos", placeholder: "N" },
              { key: "a", titulo: "A", placeholder: "Negocio" },
            ]}
            filas={d.asociaciones}
            editable
            onChange={(asociaciones) => set({ asociaciones })}
            nueva={() => ({ de: "", a: "", cardinalidad_de: "1", cardinalidad_a: "N", verbo: "" })}
            agregar="Agregar asociación"
            quitar="Quitar esta asociación"
          />
        </>
      )}
    </>
  );
};

// ── Las tramas ──────────────────────────────────────────────────────────────────────────────────────────────────────

const EstadoDeLaTrama: FC<{ estado: string }> = ({ estado }) => <span className={`stl-di-estado stl-di-estado--${tonoDelEstado(estado)}`}>{rotuloDelEstado(estado)}</span>;

/** Un JSON escrito en una sola línea se lee indentado (como en el diseño aprobado); lo que no es JSON, tal cual. */
function legible(texto: string): string {
  const t = texto.trim();
  if (!/^[[{]/.test(t) || t.includes(String.fromCharCode(10))) return texto;
  try {
    return JSON.stringify(JSON.parse(t), null, 2);
  } catch {
    return texto;
  }
}

/** El mensaje de ejemplo: en lectura un bloque de código; en edición, un área de texto que guarda al salir. */
function Ejemplo({ value, editable, onCommit }: { value: string; editable?: boolean; onCommit: (v: string) => void }) {
  if (!editable) return value.trim() ? <pre className="stl-di-codigo">{legible(value)}</pre> : null;
  return (
    <textarea
      key={value}
      className="stl-di-codigo stl-di-codigo--editable"
      defaultValue={value}
      rows={Math.min(14, Math.max(4, value.split("\n").length + 1))}
      placeholder={'{ "id_venta": "48213", "total": 1240 }'}
      aria-label="El mensaje de ejemplo"
      spellCheck={false}
      onBlur={(e) => {
        if (e.currentTarget.value !== value) onCommit(e.currentTarget.value);
      }}
    />
  );
}

/** Las reglas de una trama: en lectura una lista; en edición, una fila por regla. Se guardan como texto, una por línea. */
function Reglas({ value, editable, onCommit }: { value: string; editable?: boolean; onCommit: (v: string) => void }) {
  if (!editable) {
    const reglas = reglasDeLaTrama({ reglas: value });
    return reglas.length ? (
      <ul className="stl-di-reglas">
        {reglas.map((r, i) => (
          <li key={i}>{r}</li>
        ))}
      </ul>
    ) : null;
  }
  return <ReglasEditables value={value} onCommit={onCommit} />;
}

/**
 * Las reglas en edición. Una fila nueva vive en el estado hasta que se escribe: guardada, una fila vacía es el texto "" y
 * desaparece al volver a pintar (así «Agregar regla» no hacía nada en una trama sin reglas, ni después de quitar la última).
 */
function ReglasEditables({ value, onCommit }: { value: string; onCommit: (v: string) => void }) {
  const [nuevas, setNuevas] = useState(0);
  const guardadas = value ? value.split(/\r?\n/) : [];
  const lineas = [...guardadas, ...Array.from({ length: nuevas }, () => "")];
  const guardar = (next: string[]) => {
    setNuevas(0);
    onCommit(next.join("\n"));
  };
  return (
    <>
      <ul className="stl-di-reglas">
        {lineas.map((l, i) => (
          <li key={i} className="stl-item">
            <Editable as="span" editable value={l} placeholder="Una regla…" onCommit={(v) => guardar(replaceAt(lineas, i, v.replace(/\r?\n/g, " ")))} />
            <RemoveBtn
              onClick={() => (i < guardadas.length ? guardar(removeAt(lineas, i)) : setNuevas((n) => Math.max(0, n - 1)))}
              title="Quitar esta regla"
            />
          </li>
        ))}
      </ul>
      <AddBtn label="Agregar regla" onClick={() => setNuevas((n) => n + 1)} />
    </>
  );
}

function BotonCopiar({ d }: { d: DatosDeLasTramas }) {
  const [copiadas, setCopiadas] = useState(false);
  return (
    <button
      type="button"
      className="stl-di-copiar"
      onClick={() => {
        void navigator.clipboard?.writeText(textoDeLasTramas(d)).then(() => {
          setCopiadas(true);
          setTimeout(() => setCopiadas(false), 2000);
        });
      }}
    >
      {copiadas ? "Copiadas" : "Copiar las tramas"}
    </button>
  );
}

const DATOS_DE_LA_TRAMA = [
  { key: "operacion", rotulo: "Operación", placeholder: "Upsert por id_venta" },
  { key: "direccion", rotulo: "Dirección", placeholder: "POS → HubSpot" },
  { key: "disparador", rotulo: "Cuándo se dispara", placeholder: "Al cerrar la venta" },
  { key: "si_falla", rotulo: "Si falla", placeholder: "Se reintenta y se avisa" },
] as const satisfies readonly { key: keyof Trama; rotulo: string; placeholder: string }[];

function UnaTrama({ t, i, editable, onChange, onQuitar, idBase }: { t: Trama; i: number; editable?: boolean; onChange: (t: Trama) => void; onQuitar: () => void; idBase: string }) {
  const set = (next: Partial<Trama>) => onChange({ ...t, ...next });
  const g = geometriaDeLaSecuencia({ participantes: participantesDeLaTrama(t), mensajes: t.mensajes });
  return (
    <article className="stl-di-trama">
      <header className="stl-di-trama-cab">
        <Editable as="span" className="stl-di-trama-id" editable={editable} value={t.id} placeholder="T1" onCommit={(v) => set({ id: v })} />
        <Editable as="h3" className="stl-di-trama-nombre" editable={editable} value={t.nombre} placeholder="Qué hace esta trama…" onCommit={(v) => set({ nombre: v })} />
        {editable ? (
          <InlineSelect value={t.estado} options={ESTADOS_DE_LA_TRAMA} editable onCommit={(v) => set({ estado: v })} ariaLabel="Estado de la trama" />
        ) : (
          <EstadoDeLaTrama estado={t.estado} />
        )}
        {editable && <RemoveBtn onClick={onQuitar} title="Quitar esta trama" />}
      </header>
      <dl className="stl-di-datos">
        {DATOS_DE_LA_TRAMA.filter((x) => editable || t[x.key].trim()).map((x) => (
          <div key={x.key}>
            <dt>{x.rotulo}</dt>
            <Editable as="dd" editable={editable} value={t[x.key]} placeholder={x.placeholder} onCommit={(v) => set({ [x.key]: v } as Partial<Trama>)} />
          </div>
        ))}
      </dl>
      {editable && <Subtitulo>La secuencia</Subtitulo>}
      {editable && (
        <div className="stl-di-campo">
          <span>Los sistemas, de izquierda a derecha</span>
          <Editable as="span" editable value={t.participantes} placeholder="POS, API de Smarteam, HubSpot" onCommit={(v) => set({ participantes: v })} />
        </div>
      )}
      <Lienzo g={g} titulo={`La secuencia de ${t.id || `la trama ${i + 1}`}`} id={`${idBase}t${i}`} leyenda={false} />
      {editable && (
        <TablaDeFilas
          columnas={[
            { key: "de", titulo: "De", placeholder: "POS" },
            { key: "a", titulo: "A", placeholder: "HubSpot" },
            { key: "texto", titulo: "Qué manda", placeholder: "la venta cerrada" },
            { key: "respuesta", titulo: "Es respuesta", tipo: "casilla" },
          ]}
          filas={t.mensajes}
          editable
          onChange={(mensajes) => set({ mensajes })}
          nueva={() => ({ de: "", a: "", texto: "", respuesta: "" })}
          agregar="Agregar mensaje"
          quitar="Quitar este mensaje"
        />
      )}
      {/* Debajo de la secuencia, dos columnas: los datos y las reglas a la izquierda, el mensaje de ejemplo a la derecha. */}
      <div className="stl-di-trama-cuerpo">
      <div className="stl-di-trama-izq">
      {(t.datos.length > 0 || editable) && <Subtitulo>Los datos</Subtitulo>}
      <TablaDeFilas
        columnas={[
          { key: "propiedad", titulo: "Propiedad en HubSpot", mono: true, placeholder: "Negocio · id_venta" },
          { key: "origen", titulo: "Origen del dato", placeholder: "POS · numero_venta" },
          { key: "transformacion", titulo: "Transformación", placeholder: "Ninguna" },
        ]}
        filas={t.datos}
        editable={editable}
        onChange={(datos) => set({ datos })}
        nueva={() => ({ propiedad: "", origen: "", transformacion: "" })}
        agregar="Agregar dato"
        quitar="Quitar este dato"
      />
      {editable && <Subtitulo>Las reglas</Subtitulo>}
      <Reglas value={t.reglas} editable={editable} onCommit={(v) => set({ reglas: v })} />
      </div>
      {(t.ejemplo.trim() || editable) && (
        <div className="stl-di-trama-der">
          <Subtitulo>Un mensaje de ejemplo</Subtitulo>
          <Ejemplo value={t.ejemplo} editable={editable} onCommit={(v) => set({ ejemplo: v })} />
        </div>
      )}
      </div>
    </article>
  );
}

export const TramasSection: FC<SectionProps<unknown>> = ({ data, editable, onChange, ctx }) => {
  const idBase = useIdDelDibujo();
  const d = tramasDe(data);
  const set = (next: Partial<DatosDeLasTramas>) => onChange?.({ ...crudo(data), ...d, ...next });
  // En lectura, solo las tramas con algo escrito (la misma regla que la `vacia` de la sección). En edición, todas: los
  // índices de las filas son los de `d.tramas`.
  const tramas = editable ? d.tramas : d.tramas.filter(tramaConContenido);
  if (!editable && !tramas.length) return null;
  return (
    <>
      <Intro value={d.intro} editable={editable} onCommit={(v) => set({ intro: v })} placeholder="Una frase sobre las tramas (opcional)…" />
      {tramas.length > 0 && (
        <>
          {!ctx.pdfMode && (
            <div className="stl-di-acciones">
              <BotonCopiar d={{ ...d, tramas }} />
            </div>
          )}
          <div className="stl-props-scroll stl-di-filas stl-di-resumen">
            <table className="stl-props">
              <thead>
                <tr>
                  <th>Trama</th>
                  <th>Operación</th>
                  <th>Dirección</th>
                  <th>Cuándo</th>
                  <th>Estado</th>
                </tr>
              </thead>
              <tbody>
                {tramas.map((t, i) => (
                  <tr key={i}>
                    <td>
                      <b>{t.id}</b>
                      {t.nombre.trim() ? ` · ${t.nombre}` : ""}
                    </td>
                    <td>{t.operacion || "—"}</td>
                    <td>{t.direccion || "—"}</td>
                    <td>{t.disparador || "—"}</td>
                    <td>
                      <EstadoDeLaTrama estado={t.estado} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      {tramas.map((t, i) => (
        <UnaTrama
          key={i}
          t={t}
          i={i}
          idBase={idBase}
          editable={editable}
          onChange={(nt) => set({ tramas: replaceAt(d.tramas, i, nt) })}
          onQuitar={() => set({ tramas: removeAt(d.tramas, i) })}
        />
      ))}
      {editable && <AddBtn label="Agregar trama" onClick={() => set({ tramas: appendItem(d.tramas, tramaNueva(d.tramas)) })} />}
    </>
  );
};
