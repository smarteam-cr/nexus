"use client";

/**
 * components/artefactos/ContextoDeLaCopia.tsx — el «Contexto adicional» de una COPIA (etapa V3b de docs/artefactos-plan.md),
 * con las piezas de siempre: las reuniones que lee entera, las fuentes manuales (notas, transcripciones y archivos) y las
 * instrucciones. Es de esta copia y no de su tipo. Lo elegido pesa más que la memoria del proyecto: se lee entero.
 *
 * «Sumar una reunión interna» (4 dic): busca entre las reuniones del equipo SIN DUEÑO (las internas sobre el cliente que
 * nadie asignó) y la suma a ESTE documento; al sumarla queda del cliente (se adopta). Una de otro cliente no entra.
 */
import { useCallback, useEffect, useState } from "react";
import { Alert, Button, Input } from "@/components/ui";
import { useToast } from "@/components/ui/Toast";
import { ContextColumn, CTX_ICONS } from "@/components/clients/context-column";
import FuentesManualesColumn from "@/components/clients/FuentesManualesColumn";
import InstruccionesDelDocumento from "@/components/contexto/InstruccionesDelDocumento";
import { Casilla } from "@/components/contexto/ListaDeReuniones";
import { TOPE_NOTAS_DEL_DOCUMENTO } from "@/lib/contexto/documento";
import { piezaDeLasNotas, TOPE_DE_REUNIONES_DE_LA_COPIA } from "@/lib/artefactos/contexto-de-la-copia";
import { tipoDeArtefacto } from "@/lib/artefactos/tipos";
import { MIN_BUSQUEDA_SIN_DUENIO } from "@/lib/sessions/candidatas-internas";

interface Reunion {
  id: string;
  titulo: string;
  fecha: string;
  elegida: boolean;
  /** Una reunión de la empresa sumada a mano (no es del proyecto). */
  deLaEmpresa?: boolean;
}

interface SinDuenio {
  sessionId: string;
  title: string;
  date: string;
  sinContenido: boolean;
  motivoNoAdoptable: string | null;
}

/**
 * Buscar una reunión interna sin dueño y sumarla a esta copia. Mientras suma, la lista de «Reuniones» no se toca
 * (`onOcupado`), y mientras la lista guarda, no se suma (`ocupado`): los dos escriben el mismo Json.
 */
function SumarReunionInterna({
  projectId,
  base,
  onSumada,
  ocupado,
  onOcupado,
}: {
  projectId: string;
  base: string;
  onSumada: (lista: Reunion[]) => void;
  ocupado: boolean;
  onOcupado: (sumando: boolean) => void;
}) {
  const [abierto, setAbierto] = useState(false);
  const [q, setQ] = useState("");
  /** El resultado de la búsqueda de `para` (así no se muestra el de una búsqueda anterior mientras busca la nueva). */
  const [encontradas, setEncontradas] = useState<{ para: string; sesiones: SinDuenio[] | "error" } | null>(null);
  const [sumando, setSumando] = useState<string | null>(null);
  const toast = useToast();

  const t = q.trim();
  const buscando = abierto && t.length >= MIN_BUSQUEDA_SIN_DUENIO;
  useEffect(() => {
    if (!buscando) return;
    const pedido = setTimeout(() => {
      void fetch(`/api/projects/${projectId}/session-candidates/sin-duenio?q=${encodeURIComponent(t)}`)
        .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
        .then((j: { sesiones?: SinDuenio[] }) => setEncontradas({ para: t, sesiones: j.sesiones ?? [] }))
        .catch(() => setEncontradas({ para: t, sesiones: "error" }));
    }, 300);
    return () => clearTimeout(pedido);
  }, [buscando, t, projectId]);
  // Con menos letras no se muestra nada; con otras letras, «Buscando…» hasta que llegue lo de estas.
  const lista = buscando && encontradas?.para === t ? encontradas.sesiones : null;
  const esperando = buscando && encontradas?.para !== t;

  const sumar = async (id: string) => {
    setSumando(id);
    onOcupado(true);
    const r = await fetch(base, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ sumar: id }) }).catch(() => null);
    const j = (await r?.json().catch(() => null)) as { reuniones?: Reunion[]; error?: string } | null;
    setSumando(null);
    onOcupado(false);
    if (!r?.ok || !j?.reuniones) return toast.error(j?.error ?? "No se pudo sumar. Vuelve a intentarlo.");
    onSumada(j.reuniones);
    setEncontradas((xs) => (xs && Array.isArray(xs.sesiones) ? { ...xs, sesiones: xs.sesiones.filter((x) => x.sessionId !== id) } : xs));
    toast.success("Sumada a este documento. Quedó como reunión del cliente.");
  };

  if (!abierto) {
    return (
      <Button size="xs" variant="ghost" onClick={() => setAbierto(true)}>
        + Sumar una reunión interna sin dueño
      </Button>
    );
  }
  return (
    <div className="space-y-2 rounded-md border border-line p-2">
      <p className="text-xs text-fg-muted">Las reuniones del equipo que nadie asignó a un cliente (por ejemplo, la de arquitectura de la integración). Al sumarla, queda de este cliente.</p>
      <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Busca por el título (al menos 3 letras)" aria-label="Buscar una reunión interna" autoFocus />
      {esperando && <p className="text-xs text-fg-muted">Buscando…</p>}
      {lista === "error" && <Alert variant="danger">No se pudo buscar. Vuelve a intentarlo.</Alert>}
      {Array.isArray(lista) && lista.length === 0 && <p className="text-xs text-fg-muted">No hay reuniones sin dueño con ese nombre.</p>}
      {Array.isArray(lista) && lista.length > 0 && (
        <ul className="max-h-56 space-y-1 overflow-y-auto">
          {lista.map((x) => {
            const motivo = x.sinContenido ? "No tiene transcripción ni notas: no hay nada que leer." : x.motivoNoAdoptable;
            return (
              <li key={x.sessionId} className="flex items-start gap-2 rounded-md px-1.5 py-1 hover:bg-surface-hover">
                <span className="min-w-0 flex-1 text-xs">
                  <span className="block truncate text-fg" title={x.title}>
                    {x.title}
                  </span>
                  <span className="block text-fg-muted">{motivo ?? fecha(x.date)}</span>
                </span>
                <Button size="xs" variant="secondary" disabled={!!motivo || sumando !== null || ocupado} loading={sumando === x.sessionId} onClick={() => void sumar(x.sessionId)}>
                  Sumar
                </Button>
              </li>
            );
          })}
        </ul>
      )}
      <div className="flex justify-end">
        <Button size="xs" variant="ghost" onClick={() => setAbierto(false)}>
          Cerrar
        </Button>
      </div>
    </div>
  );
}

const fecha = (iso: string) => new Date(iso).toLocaleDateString("es-CR", { day: "numeric", month: "short", year: "numeric", timeZone: "America/Costa_Rica" });

function ReunionesDeLaCopia({
  projectId,
  canvasId,
  onCuenta,
  onPuedeEditar,
}: {
  projectId: string;
  canvasId: string;
  onCuenta: (n: number) => void;
  onPuedeEditar: (puede: boolean) => void;
}) {
  const base = `/api/projects/${projectId}/artefactos/${canvasId}/contexto`;
  /** null = leyendo; «error» = no se pudo leer. */
  const [lista, setLista] = useState<Reunion[] | "error" | null>(null);
  const [filtro, setFiltro] = useState("");
  const [puedeEditar, setPuedeEditar] = useState(false);
  /** Sumando una reunión de la empresa, o guardando las casillas: los dos escriben el mismo Json, uno a la vez. */
  const [sumando, setSumando] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const toast = useToast();

  useEffect(() => {
    void (async () => {
      const r = await fetch(base).catch(() => null);
      const j = r?.ok ? ((await r.json().catch(() => null)) as { reuniones: Reunion[]; puedeEditar: boolean } | null) : null;
      setLista(j?.reuniones ?? "error");
      setPuedeEditar(!!j?.puedeEditar);
      onPuedeEditar(!!j?.puedeEditar);
    })();
  }, [base, onPuedeEditar]);

  const elegidas = Array.isArray(lista) ? lista.filter((x) => x.elegida) : [];
  useEffect(() => onCuenta(elegidas.length), [elegidas.length, onCuenta]);

  const alternar = useCallback(
    async (id: string) => {
      if (!Array.isArray(lista) || !puedeEditar || sumando) return;
      const nueva = lista.map((x) => (x.id === id ? { ...x, elegida: !x.elegida } : x));
      if (nueva.filter((x) => x.elegida).length > TOPE_DE_REUNIONES_DE_LA_COPIA) return toast.error(`Hasta ${TOPE_DE_REUNIONES_DE_LA_COPIA} reuniones por documento.`);
      setLista(nueva);
      setGuardando(true);
      const r = await fetch(base, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reuniones: nueva.filter((x) => x.elegida).map((x) => x.id) }),
      }).catch(() => null);
      setGuardando(false);
      if (!r?.ok) {
        setLista(lista);
        toast.error("No se pudo guardar. Vuelve a intentarlo.");
      }
    },
    [base, lista, puedeEditar, sumando, toast],
  );

  if (lista === "error") return <Alert variant="danger">No se pudieron cargar las reuniones del proyecto.</Alert>;
  if (lista === null) return <p className="text-xs text-fg-muted">Leyendo las reuniones…</p>;
  const sumarInterna = puedeEditar ? (
    <SumarReunionInterna projectId={projectId} base={base} onSumada={setLista} ocupado={guardando} onOcupado={setSumando} />
  ) : null;
  if (lista.length === 0) {
    return (
      <div className="space-y-2">
        <p className="text-xs text-fg-muted">Este proyecto todavía no tiene reuniones.</p>
        {sumarInterna}
      </div>
    );
  }
  const texto = filtro.trim().toLowerCase();
  const visibles = texto ? lista.filter((x) => x.titulo.toLowerCase().includes(texto)) : lista;
  return (
    <div className="space-y-2">
      {sumarInterna}
      {!puedeEditar && <p className="text-xs text-fg-muted">Solo lectura: elegirlas pide el permiso de generar este documento.</p>}
      <Input value={filtro} onChange={(e) => setFiltro(e.target.value)} placeholder="Buscar una reunión" aria-label="Buscar una reunión" />
      <ul className="max-h-72 space-y-0.5 overflow-y-auto">
        {visibles.map((x) => (
          <li key={x.id} className="flex items-start gap-2 rounded-md px-1.5 py-1 hover:bg-surface-hover">
            <Casilla marcada={x.elegida} onCambiar={() => void alternar(x.id)} etiqueta={`Elegir «${x.titulo}»`} className="mt-0.5" deshabilitada={sumando} />
            <span className="min-w-0 text-xs">
              <span className="block truncate text-fg" title={x.titulo}>
                {x.titulo}
              </span>
              <span className="block text-fg-muted">
                {fecha(x.fecha)}
                {x.deLaEmpresa ? " · interna, sumada a este documento" : ""}
              </span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export default function ContextoDeLaCopia({ projectId, canvasId, tipo }: { projectId: string; canvasId: string; tipo: string }) {
  const [reuniones, setReuniones] = useState(0);
  const [notas, setNotas] = useState(0);
  const [puedeEditar, setPuedeEditar] = useState(false);
  const t = tipoDeArtefacto(tipo);
  return (
    <div className="space-y-3">
      <p className="text-xs text-fg-muted">
        Con esto, más la memoria del proyecto, la IA escribe {t?.conArticulo ?? "el documento"}. Lee enteras las reuniones que elijas: pesan más que lo demás. Es solo de este
        documento.
      </p>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <ContextColumn icon={CTX_ICONS.meet} color="#16a34a" title="Reuniones" count={reuniones}>
          <ReunionesDeLaCopia projectId={projectId} canvasId={canvasId} onCuenta={setReuniones} onPuedeEditar={setPuedeEditar} />
        </ContextColumn>
        <ContextColumn icon={CTX_ICONS.note} color="#7c6df2" title="Notas, transcripciones y archivos" count={notas}>
          <FuentesManualesColumn
            endpoint={`/api/projects/${projectId}/contexto/${piezaDeLasNotas(canvasId)}/notas`}
            canEdit={puedeEditar}
            onCount={setNotas}
            tope={TOPE_NOTAS_DEL_DOCUMENTO}
            adjunto={{ projectId, origen: t?.contextoDe ?? "planning" }}
          />
        </ContextColumn>
      </div>
      <InstruccionesDelDocumento
        projectId={projectId}
        slug={tipo}
        canvasId={canvasId}
        soloLectura={!puedeEditar}
        elDocumento={t?.conArticulo ?? "el documento"}
        ejemplo="Ej.: enfócate en el equipo de Marketing; no incluyas lo de la fase 2."
      />
    </div>
  );
}
