"use client";

/**
 * components/recorridos/RecorridoDelDocumento.tsx — «Recorrer el diseño» (Elías, 4 dic): un panel fijo abajo a la derecha
 * que lleva sección por sección por un documento del motor, con una explicación de cada una (la de la IA cuando llega,
 * lib/recorridos/explicaciones.ts; mientras tanto, la de respaldo de lib/recorridos/del-documento.ts) y un cuadro para dejar un comentario en cada una (lib/recorridos/comentarios.ts). Al
 * final, «Regenerar con mis comentarios».
 *
 * No usa el globo de React Joyride de los recorridos de pantalla (RecorridosProvider) a propósito: una sección del
 * documento suele ser más alta que la pantalla, y el globo pegado a ella quedaba cortado o tapándola; y el velo no deja
 * leer el documento mientras se escribe el comentario. Acá el documento queda a la vista y se puede leer y desplazar; quien
 * lo usa le dice a la pantalla a qué sección ir (`onIr`: cambiar de pestaña, desplazarse y marcarla).
 *
 * Mismo aspecto que el globo (rótulo, «2 de 9», la barra de avance). Teclado: → avanza y ← vuelve, salvo dentro del cuadro
 * de texto (ahí las flechas mueven el cursor); Esc sale (dentro del cuadro, solo lo suelta); Ctrl+Enter guarda.
 * Recomendado, nunca obligatorio: se cierra cuando se quiera y nada se bloquea. Moverse de paso o salir guarda lo escrito.
 *
 * Usa el rincón de las preguntas flotantes («¿cuánto te tomó?», la pregunta sobre la cuenta): pide su turno con la prioridad
 * más alta (components/ui/turno-de-tarjetas.ts) y, mientras está abierto, ellas esperan. En una sección que la IA no
 * reescribe (una propia o el cierre, `seComenta`) no se ofrece comentar: el comentario no tendría cómo aplicarse.
 */
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { Button, Field, Textarea } from "@/components/ui";
import { cn } from "@/lib/cn";
import { Z } from "@/lib/ui/z";
import { PRIORIDAD_DE_TARJETA, useTurnoDeTarjeta } from "@/components/ui/turno-de-tarjetas";
import { esCustomKey } from "@/lib/landing/custom-sections";
import type { PasoDelDocumento } from "@/lib/recorridos/del-documento";
import { LARGO_DEL_COMENTARIO, pendientes, type ComentarioDeSeccion } from "@/lib/recorridos/comentarios";
import { ROTULO } from "./estilos";

export default function RecorridoDelDocumento({
  rotulo,
  pasos,
  comentarios,
  puedeComentar,
  seComenta,
  onIr,
  onComentar,
  onBorrar,
  onCerrar,
  onRegenerar,
  ocupado,
  onLlegoAlFinal,
  explicando = false,
}: {
  /** «Recorrido · Diseño de la integración». */
  rotulo: string;
  pasos: readonly PasoDelDocumento[];
  comentarios: readonly ComentarioDeSeccion[];
  puedeComentar: boolean;
  /** ¿Un comentario en esta sección se aplica al regenerar? (la IA la reescribe y sigue en el documento). */
  seComenta: (key: string) => boolean;
  /** Llevar la pantalla a esa sección (y su pestaña). */
  onIr: (paso: PasoDelDocumento) => void;
  onComentar: (seccion: string, texto: string) => Promise<boolean>;
  onBorrar: (id: string) => Promise<void>;
  onCerrar: () => void;
  onRegenerar: () => void;
  /** Hay una corrida en curso: regenerar no se ofrece. */
  ocupado: boolean;
  /** Llegó al final: hizo el recorrido (las firmas lo usan). */
  onLlegoAlFinal?: () => void;
  /** La IA está escribiendo las explicaciones: el paso que todavía muestra el respaldo lo dice. */
  explicando?: boolean;
}) {
  const [i, setI] = useState(0);
  /* El borrador de cada sección vive acá, fuera del paso: ir y volver no lo pierde. */
  const [borradores, setBorradores] = useState<Record<string, string>>({});
  const [guardando, setGuardando] = useState(false);
  const titulo = useRef<HTMLHeadingElement>(null);
  const total = pasos.length;
  const alFinal = i >= total;
  const paso = alFinal ? null : pasos[Math.min(i, total - 1)];
  const porAplicar = pendientes(comentarios).filter((c) => seComenta(c.seccion));
  // El rincón es suyo mientras está abierto: las preguntas flotantes esperan su turno.
  useTurnoDeTarjeta("recorrido-del-documento", true, PRIORIDAD_DE_TARJETA.recorrido);
  const secciones = new Set(porAplicar.map((c) => c.seccion)).size;

  // Al cambiar de paso: la pantalla va a la sección, y el foco al título (el lector de pantalla lo anuncia).
  useEffect(() => {
    if (paso) onIr(paso);
    else onLlegoAlFinal?.();
    titulo.current?.focus({ preventScroll: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- solo al cambiar de paso, no cuando la pantalla re-pinta
  }, [i, paso?.key]);

  const borrador = paso ? (borradores[paso.key] ?? "") : "";
  const guardar = async (): Promise<boolean> => {
    if (!paso || !borrador.trim() || guardando) return true;
    setGuardando(true);
    const ok = await onComentar(paso.key, borrador);
    setGuardando(false);
    if (ok) setBorradores((b) => ({ ...b, [paso.key]: "" }));
    return ok;
  };
  /* Moverse de paso guarda lo escrito: dejar un comentario no exige un clic más. Si no se pudo guardar (el tope de
     comentarios, la red), se mueve igual: lo escrito queda en su paso para volver a intentarlo, y el error ya se avisó.
     Nunca deja a la persona atrapada en un paso (revisión del 4 dic). */
  const ir = async (a: number) => {
    await guardar();
    setI(Math.max(0, Math.min(a, total)));
  };
  /* Salir (el botón o Esc) también intenta guardar, y sale igual: el error, si lo hubo, ya se avisó. */
  const salir = async () => {
    await guardar();
    onCerrar();
  };

  const alTeclear = (e: KeyboardEvent<HTMLDivElement>) => {
    const enTexto = e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLInputElement;
    if (e.key === "Escape") {
      e.preventDefault();
      if (enTexto) (e.target as HTMLElement).blur();
      else void salir();
      return;
    }
    if (enTexto) {
      if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        void guardar();
      }
      return;
    }
    if (e.key === "ArrowRight" && !alFinal) {
      e.preventDefault();
      void ir(i + 1);
    } else if (e.key === "ArrowLeft" && i > 0) {
      e.preventDefault();
      void ir(i - 1);
    }
  };

  const deLaSeccion = paso ? comentarios.filter((c) => c.seccion === paso.key && !c.aplicadoEn) : [];

  return (
    <div
      role="dialog"
      aria-modal="false"
      aria-label={`${rotulo}${paso ? `, paso ${i + 1} de ${total}` : ", final"}`}
      onKeyDown={alTeclear}
      style={{ zIndex: Z.DRAWER }}
      className="fixed bottom-4 right-4 flex max-h-[min(640px,calc(100vh-32px))] w-[380px] max-w-[calc(100vw-32px)] flex-col gap-2.5 overflow-y-auto rounded-xl border border-line bg-surface p-4 text-left text-sm leading-[1.45] text-fg shadow-xl"
    >
      <div className="flex items-baseline justify-between gap-3">
        <p className={ROTULO}>{rotulo}</p>
        <span className="flex-none text-xs tabular-nums text-fg-muted">{alFinal ? "Final" : `${i + 1} de ${total}`}</span>
      </div>
      <div aria-hidden="true" className="grid gap-1" style={{ gridTemplateColumns: `repeat(${total + 1}, minmax(0, 1fr))` }}>
        {Array.from({ length: total + 1 }, (_, k) => (
          <span key={k} className={cn("h-1 rounded-full", k <= i ? "bg-brand" : "bg-line")} />
        ))}
      </div>

      {paso ? (
        <>
          <div>
            {paso.vista && <p className="text-[11px] text-fg-muted">{paso.vista === "negocio" ? "Para el negocio" : "Para quien integra"}</p>}
            <h2 ref={titulo} tabIndex={-1} className="text-[15px] font-semibold leading-[1.35] text-fg outline-none">
              {paso.titulo}
            </h2>
          </div>
          <p className={cn("text-[13px] leading-normal", paso.vacia ? "text-fg-muted" : "text-fg-secondary")} aria-live="polite">
            {paso.explicacion}
          </p>
          {explicando && !paso.deLaIa && <p className="-mt-1.5 text-[11px] text-fg-muted">Nexus está preparando una explicación más clara: la primera vez tarda alrededor de medio minuto. Mientras, ves este resumen.</p>}

          {deLaSeccion.length > 0 && (
            <ul className="space-y-1.5" aria-label="Comentarios de esta sección">
              {deLaSeccion.map((c) => (
                <li key={c.id} className="flex items-start gap-2 rounded-md border border-line bg-surface-muted px-2.5 py-1.5 text-xs">
                  <span className="min-w-0 flex-1 whitespace-pre-line text-fg">
                    {c.texto}
                    {c.por && <span className="text-fg-muted"> · {c.por}</span>}
                  </span>
                  {puedeComentar && (
                    <Button size="xs" variant="destructive" className="-my-1 flex-none" onClick={() => void onBorrar(c.id)} aria-label={`Borrar el comentario «${c.texto.slice(0, 40)}»`}>
                      Borrar
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          )}

          {!seComenta(paso.key) ? (
            <p className="text-xs text-fg-muted">
              {esCustomKey(paso.key) ? "Esta sección la escribiste tú: la IA no la regenera." : "Esta sección no la escribe la IA."} Si algo está mal, corrígelo
              directo en el documento.
            </p>
          ) : puedeComentar ? (
            <Field label="¿Algo está mal o falta? Déjalo aquí" hint="Al avanzar se guarda. Ctrl+Enter también.">
              <Textarea
                rows={3}
                maxLength={LARGO_DEL_COMENTARIO}
                value={borrador}
                onChange={(e) => setBorradores((b) => ({ ...b, [paso.key]: e.target.value }))}
                placeholder="Ej.: el ERP no manda en las facturas, manda el POS"
              />
            </Field>
          ) : (
            <p className="text-xs text-fg-muted">Tu rol no deja comentarios en este documento.</p>
          )}

          <div className="mt-1 flex items-center gap-2">
            <Button size="xs" variant="ghost" disabled={guardando} onClick={() => void salir()}>
              Salir
            </Button>
            {puedeComentar && seComenta(paso.key) && borrador.trim() && (
              <Button size="xs" variant="secondary" loading={guardando} onClick={() => void guardar()}>
                Guardar
              </Button>
            )}
            <span className="flex-1" />
            {i > 0 && (
              <Button size="xs" variant="secondary" onClick={() => void ir(i - 1)}>
                Anterior
              </Button>
            )}
            <Button size="xs" variant="primary" disabled={guardando} onClick={() => void ir(i + 1)}>
              {i === total - 1 ? "Terminar" : "Siguiente"}
            </Button>
          </div>
        </>
      ) : (
        <>
          <h2 ref={titulo} tabIndex={-1} className="text-[15px] font-semibold leading-[1.35] text-fg outline-none">
            {porAplicar.length ? "Listo: tus comentarios quedaron guardados" : "Llegaste al final"}
          </h2>
          <p className="text-[13px] leading-normal text-fg-secondary">
            {porAplicar.length
              ? `Hay ${porAplicar.length === 1 ? "1 comentario" : `${porAplicar.length} comentarios`} por aplicar en ${secciones === 1 ? "1 sección" : `${secciones} secciones`}. La IA reescribe solo esas, con cada comentario como instrucción; las demás no cambian. Lo de antes queda en las versiones.`
              : "No quedaron comentarios por aplicar. Si algo no te convenció, vuelve a esa sección y déjalo escrito."}
          </p>
          <div className="mt-1 flex items-center gap-2">
            {total > 0 && (
              <Button size="xs" variant="secondary" onClick={() => void ir(total - 1)}>
                Anterior
              </Button>
            )}
            <span className="flex-1" />
            {porAplicar.length > 0 ? (
              <>
                <Button size="xs" variant="secondary" onClick={onCerrar}>
                  Después
                </Button>
                <Button size="xs" variant="primary" disabled={ocupado} onClick={onRegenerar}>
                  Regenerar con mis comentarios
                </Button>
              </>
            ) : (
              <Button size="xs" variant="primary" onClick={onCerrar}>
                Cerrar
              </Button>
            )}
          </div>
        </>
      )}
    </div>
  );
}
