"use client";

/**
 * components/recorridos/ComentariosDelDocumento.tsx — los comentarios guardados de un documento, fuera del recorrido
 * (lib/recorridos/comentarios.ts): los por aplicar, agrupados por sección, y los ya aplicados con su fecha. Se borran uno a
 * uno; «Regenerar con mis comentarios» aplica los pendientes. Un pendiente de una sección que la IA no reescribe (una propia,
 * el cierre, una que se borró) lo dice: no se aplica, se corrige a mano y se borra.
 */
import { Button, Modal } from "@/components/ui";
import { pendientesPorSeccion, type ComentarioDeSeccion } from "@/lib/recorridos/comentarios";

const fecha = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleDateString("es", { day: "numeric", month: "short" });
};

function Fila({ c, onBorrar, puedeBorrar }: { c: ComentarioDeSeccion; onBorrar: (id: string) => void; puedeBorrar: boolean }) {
  return (
    <li className="flex items-start gap-2 rounded-md border border-line bg-surface-muted px-3 py-2 text-sm">
      <span className="min-w-0 flex-1">
        <span className="whitespace-pre-line text-fg">{c.texto}</span>
        <span className="mt-0.5 block text-xs text-fg-muted">
          {[c.por, fecha(c.en), c.aplicadoEn ? `aplicado el ${fecha(c.aplicadoEn)}` : ""].filter(Boolean).join(" · ")}
        </span>
      </span>
      {puedeBorrar && (
        <Button size="xs" variant="destructive" className="flex-none" onClick={() => onBorrar(c.id)} aria-label={`Borrar el comentario «${c.texto.slice(0, 40)}»`}>
          Borrar
        </Button>
      )}
    </li>
  );
}

export default function ComentariosDelDocumento({
  open,
  onClose,
  comentarios,
  nombreDe,
  puedeBorrar,
  seAplica,
  onBorrar,
  onRegenerar,
  ocupado,
}: {
  open: boolean;
  onClose: () => void;
  comentarios: readonly ComentarioDeSeccion[];
  /** El título de una sección por su key. */
  nombreDe: (key: string) => string;
  puedeBorrar: boolean;
  /** ¿Un comentario en esta sección se aplica al regenerar? */
  seAplica: (key: string) => boolean;
  onBorrar: (id: string) => void;
  onRegenerar: () => void;
  ocupado: boolean;
}) {
  const porSeccion = pendientesPorSeccion(comentarios);
  const hayQueAplicar = [...porSeccion.keys()].some(seAplica);
  const aplicados = comentarios.filter((c) => c.aplicadoEn).slice().reverse();
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Comentarios del documento"
      description="Lo que dejó el equipo al recorrerlo. «Regenerar con mis comentarios» reescribe solo las secciones comentadas."
      size="lg"
      footer={
        <div className="flex w-full items-center justify-end gap-2">
          <Button variant="secondary" size="sm" onClick={onClose}>
            Cerrar
          </Button>
          {hayQueAplicar && (
            <Button size="sm" disabled={ocupado} onClick={onRegenerar}>
              Regenerar con mis comentarios
            </Button>
          )}
        </div>
      }
    >
      <div className="space-y-6">
        {porSeccion.size === 0 && <p className="text-sm text-fg-muted">No hay comentarios por aplicar.</p>}
        {[...porSeccion.entries()].map(([key, lista]) => (
          <section key={key} className="space-y-2">
            <h2 className="text-sm font-semibold text-fg">{nombreDe(key)}</h2>
            {!seAplica(key) && <p className="text-xs text-fg-muted">La IA no reescribe esta sección: corrígela a mano y borra el comentario.</p>}
            <ul className="space-y-2">
              {lista.map((c) => (
                <Fila key={c.id} c={c} onBorrar={onBorrar} puedeBorrar={puedeBorrar} />
              ))}
            </ul>
          </section>
        ))}
        {aplicados.length > 0 && (
          <section className="space-y-2">
            <h2 className="text-sm font-semibold text-fg">Ya aplicados</h2>
            <ul className="space-y-2">
              {aplicados.map((c) => (
                <li key={c.id} className="list-none">
                  <p className="mb-1 text-xs text-fg-muted">{nombreDe(c.seccion)}</p>
                  <ul>
                    <Fila c={c} onBorrar={onBorrar} puedeBorrar={puedeBorrar} />
                  </ul>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </Modal>
  );
}
