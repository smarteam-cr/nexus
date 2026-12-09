"use client";

/**
 * AccesoALaEscala — el botón «Acceso» de La escala, en la cuenta y en la preventa (Elías, 30 oct). Con los estilos del
 * acceso de un proyecto (ExternalAccessPanel): verde activo, ámbar revocado, candado si todavía no se generó. Crea el
 * enlace con que la empresa ve su escala, una página como la del resultado del test, y lo revoca.
 * Datos: /api/sales/exploraciones/[id]/acceso. Lo que ve el cliente lo decide lib/exploraciones/escala-para-el-cliente.ts,
 * y le llega con «Publicar» (16 nov, PublicarLaEscala.tsx): crear el acceso publica la primera vez.
 *
 * «Qué equipos ve» (2026-11-08, Centauro Solutions): Nexus detecta de qué equipos se habló (equipos-de-la-escala.ts) y el
 * vendedor elige cuáles salen, con una casilla por área. Sin elegir, salen las en juego con algo usado (como antes: un
 * enlace ya enviado no suma áreas solo); las demás se suman con un clic. Desde el 8 nov un área sin nada usado también
 * se puede elegir: la página la muestra «En medición» (Elías: «también debería poder aparecer»). La elección vive SOLO
 * dentro de «Acceso»: el botón «Qué ve el cliente» que la repetía al lado se quitó el 9 nov (Elías: repetía el CTA).
 * Un equipo elegido sin sesiones con su equipo (12 nov) lo dice debajo: el cliente ve su pestaña apagada, al final, y su
 * tarjeta «Por explorar» en el Resumen; desmarcarlo lo saca de la página. Es la opción de mostrarla o no al compartir.
 */
import { useCallback, useEffect, useState } from "react";
import { Alert, Modal, useToast } from "@/components/ui";
import { BOTON_DE_HERRAMIENTA, BotonAzul, BotonBlanco, BotonEnlace } from "@/components/ui/sistema";
import type { EstadoDelAcceso } from "@/lib/exploraciones/acceso-a-la-escala";
import { areasParaElCliente, type AreaDeLaEscala } from "@/lib/exploraciones/equipos-de-la-escala";
import { diaYHora } from "@/lib/exploraciones/fechas";
import { queValidaAlPublicar } from "@/lib/exploraciones/lo-propuesto-en-el-diagnostico";
import { useAreasDeLaEscala } from "./useAreasDeLaEscala";
import { useLienzo } from "./contexto";
import { avisarQueLaEscalaCambio, ESCALA_PUBLICADA } from "./escala-al-dia";
import RespuestaDelCliente from "./RespuestaDelCliente";

/** Lo que se sabe de un área, en una línea: lo que vería el cliente o por qué no se puede elegir. */
function loQueTiene(a: AreaDeLaEscala): string {
  const usadas = [a.conEvidencia ? `${a.conEvidencia} con evidencia` : null, a.porExplorar ? `${a.porExplorar} por explorar` : null].filter(Boolean).join(" · ");
  if (usadas) return `${usadas} de ${a.partes}`;
  if (a.sugeridas) return `${a.sugeridas} ${a.sugeridas === 1 ? "sugerida" : "sugeridas"} sin usar: sale «En medición»; úsalas en el Diagnóstico de rendimiento para que tenga nivel`;
  return a.seHablo ? "se habló de ella, pero no tiene nada ubicado: sale «En medición»" : "todavía no se habló de ella: sale «En medición»";
}

/** Lo que ve el cliente de un equipo elegido sin sesiones, y cómo no mostrarlo. */
/* El Resumen guardado decide qué equipo sale «Por explorar» (las sesiones de cuando se armó): la nota no promete más que eso. */
const SIN_SESIONES = "Todavía sin sesiones con su equipo. Si el Resumen se arma o se rehace así, su pestaña sale apagada y al final, y su tarjeta dice «Por explorar». Desmárcalo si no quieres que salga.";

/** Una casilla por área: Nexus marca las que tienen algo; el vendedor decide. */
function EquiposQueVe() {
  const { exp, cambiar, puedeEditar, guardando } = useLienzo();
  const areas = useAreasDeLaEscala();
  const elegidas = exp.estado.contenido.areasAlCliente;
  const salen = areasParaElCliente(areas, elegidas);
  const alternar = (id: string) => {
    const base = elegidas ?? salen;
    void cambiar([{ op: "areasAlCliente", areas: base.includes(id) ? base.filter((x) => x !== id) : [...base, id] }]);
  };
  return (
    <fieldset className="space-y-1.5">
      <legend className="text-xs font-semibold text-fg">Qué equipos ve</legend>
      <p className="text-xs text-fg-muted">
        {elegidas ? "Los elegiste tú." : "Por ahora salen las áreas en juego; suma las otras de las que se habló."} Lo por explorar sale marcado así: es lo que
        creemos por lo conversado, para confirmarlo con ellos. Lo que el agente sugiere y nadie usó no sale.
      </p>
      <ul className="divide-y divide-line rounded-lg border border-line">
        {areas.map((a) => {
          return (
            <li key={a.id}>
              <label className={`flex items-start gap-2.5 px-3 py-2 ${puedeEditar ? "cursor-pointer" : ""}`}>
                <input
                  type="checkbox"
                  className="mt-0.5 accent-[var(--color-brand)]"
                  checked={salen.includes(a.id)}
                  disabled={!puedeEditar || guardando}
                  onChange={() => alternar(a.id)}
                />
                <span className="min-w-0">
                  <span className="block text-[13px] font-medium text-fg">
                    {a.nombre}
                    {a.seHablo && <span className="ml-1.5 text-[11px] font-normal text-fg-muted">se habló en las reuniones</span>}
                  </span>
                  <span className="block text-xs text-fg-muted">{loQueTiene(a)}</span>
                  {salen.includes(a.id) && a.sesiones === 0 && (
                    <span className="mt-0.5 block text-xs text-fg-muted">{SIN_SESIONES}</span>
                  )}
                </span>
              </label>
            </li>
          );
        })}
      </ul>
    </fieldset>
  );
}

const PUNTO = { activo: "bg-success-ink", revocado: "bg-warn-ink" } as const;
const NOMBRE_DEL_ESTADO = { activo: "activo", revocado: "revocado", "sin-generar": "sin generar" } as const;

export default function AccesoALaEscala() {
  const { exp, puedeEditar, recargar } = useLienzo();
  const toast = useToast();
  const [acceso, setAcceso] = useState<EstadoDelAcceso | null>(null);
  const [abierto, setAbierto] = useState(false);
  const [trabajando, setTrabajando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [revocando, setRevocando] = useState(false);

  const pedir = useCallback(
    async (method: "GET" | "POST" | "DELETE", validar?: string[]) => {
      // Crear el acceso publica la primera vez, y valida lo propuesto que dice el panel (9 dic).
      const cuerpo = method === "POST" && validar ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify({ validar }) } : {};
      const r = await fetch(`/api/sales/exploraciones/${exp.id}/acceso`, { method, cache: "no-store", ...cuerpo });
      const j = (await r.json().catch(() => null)) as (EstadoDelAcceso & { error?: string }) | null;
      if (!r.ok || !j) throw new Error(j?.error ?? "No se pudo hacer el cambio.");
      return j;
    },
    [exp.id],
  );

  useEffect(() => {
    let vivo = true;
    pedir("GET")
      .then((j) => vivo && setAcceso(j))
      .catch((e: unknown) => vivo && setError(e instanceof Error ? e.message : "No se pudo leer el acceso."));
    return () => {
      vivo = false;
    };
    // Con cada cambio de lo confirmado cambia lo que vería el cliente.
  }, [pedir, exp.version]);

  // Al publicar, la fecha de lo publicado que dice el panel.
  useEffect(() => {
    const otraVez = () => void pedir("GET").then(setAcceso, () => undefined);
    window.addEventListener(ESCALA_PUBLICADA, otraVez);
    return () => window.removeEventListener(ESCALA_PUBLICADA, otraVez);
  }, [pedir]);

  const hacer = async (method: "POST" | "DELETE") => {
    setTrabajando(true);
    setError(null);
    setRevocando(false);
    try {
      const validar = method === "POST" ? (acceso?.validaAlPublicar ?? []) : undefined;
      const j = await pedir(method, validar);
      setAcceso(j);
      // «Publicar» aparece (o se va) con el enlace.
      avisarQueLaEscalaCambio();
      // Publicó la primera vez y validó lo propuesto: el lienzo se pone al día.
      if (validar?.length && j.publicadaEn && !acceso?.publicadaEn) void recargar();
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo hacer el cambio.");
    } finally {
      setTrabajando(false);
    }
  };

  const copiar = async (enlace: string) => {
    try {
      await navigator.clipboard.writeText(enlace);
      toast.success("Enlace copiado.");
    } catch {
      toast.error("No se pudo copiar: selecciónalo y cópialo a mano.");
    }
  };

  const estado = acceso?.estado ?? "sin-generar";
  const noAbre = estado === "activo" && acceso?.abre === false;
  const punto = estado === "sin-generar" ? null : noAbre ? PUNTO.revocado : PUNTO[estado];
  const deEsas = acceso?.porExplorar ? ` (${acceso.porExplorar} por explorar)` : "";
  const cuanto =
    acceso && acceso.medidas < acceso.total
      ? `Hoy vería ${acceso.medidas} de ${acceso.total} partes${deEsas}. Un área con partes sin nada no muestra su nivel general.`
      : `Hoy vería todas las partes${deEsas}.`;

  return (
    <>
      <button type="button" disabled={!acceso && !error} onClick={() => setAbierto(true)} className={BOTON_DE_HERRAMIENTA} title={`Acceso del cliente al Diagnóstico de rendimiento: ${NOMBRE_DEL_ESTADO[estado]}`}>
        {punto ? (
          <span className={`h-2 w-2 flex-shrink-0 rounded-full ${punto}`} aria-hidden="true" />
        ) : (
          <svg className="h-[15px] w-[15px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <rect x="4" y="11" width="16" height="10" rx="2" />
            <path d="M8 11V7a4 4 0 0 1 8 0v4" />
          </svg>
        )}
        Acceso
      </button>
      <Modal open={abierto} onClose={() => { setAbierto(false); setRevocando(false); }} title="Acceso del cliente al Diagnóstico de rendimiento" description="Una página como la del resultado del test, con lo que la empresa ya tiene ubicado. Quien tenga el enlace la ve.">
        <div className="space-y-3">
          {error && <Alert variant="danger">{error}</Alert>}
          {noAbre && <Alert variant="warning">Este enlace ya no abre: este Diagnóstico de rendimiento se archivó. Revócalo y comparte el que siga vivo.</Alert>}
          {!noAbre && <EquiposQueVe />}
          {acceso && !noAbre && <p className="text-[13px] text-fg-secondary">{acceso.medidas ? cuanto : "Los equipos elegidos todavía no tienen nada ubicado: la página los muestra «En medición»."}</p>}
          {acceso?.enlace && (
            <>
              <input readOnly value={acceso.enlace} aria-label="Enlace para el cliente" onFocus={(e) => e.target.select()} className="w-full rounded-md border border-line bg-surface-muted px-2.5 py-1.5 text-[13px] text-fg-secondary" />
              <p className="text-xs text-fg-muted">{acceso.ultimaVista ? `Se abrió por última vez el ${diaYHora(acceso.ultimaVista)}.` : "Todavía nadie lo ha abierto."}{" "}
                {acceso.publicadaEn
                  ? `El cliente ve lo que se publicó el ${diaYHora(acceso.publicadaEn)}${acceso.sinPublicar ? ": lo que cambiaste después le llega con «Publicar»" : ""}.`
                  : "El cliente todavía no ve nada: falta publicar."}{" "}
                La preventa y la cuenta tienen cada una su enlace: revocar este no cierra el otro.</p>
              <div className="flex flex-wrap items-center gap-2">
                <BotonAzul onClick={() => void copiar(acceso.enlace!)}>Copiar enlace</BotonAzul>
                <a href={acceso.enlace} target="_blank" rel="noreferrer" className={BOTON_DE_HERRAMIENTA}>
                  Abrir la página
                </a>
                {puedeEditar && !revocando && <BotonEnlace onClick={() => setRevocando(true)}>Revocar el acceso</BotonEnlace>}
              </div>
              {revocando && (
                <div className="flex flex-wrap items-center gap-2 rounded-lg border border-line bg-surface-muted px-3 py-2">
                  <p className="text-[13px] text-fg-secondary">El enlace dejará de abrir para quien ya lo tiene, y uno nuevo será otra dirección.</p>
                  <BotonBlanco disabled={trabajando} onClick={() => void hacer("DELETE")}>
                    Sí, revocar
                  </BotonBlanco>
                  <BotonEnlace onClick={() => setRevocando(false)}>Cancelar</BotonEnlace>
                </div>
              )}
            </>
          )}
          {/* 21 nov: cuándo se presentó y qué respondió el cliente. Se presenta lo publicado: sin foto no hay nada que anotar. */}
          {acceso?.publicadaEn && !noAbre && <RespuestaDelCliente exploracionId={exp.id} puedeEditar={puedeEditar} />}
          {acceso && !acceso.enlace && puedeEditar && (
            <div className="flex items-center gap-2">
              {/* 9 dic: crear el enlace publica si nunca se publicó (también al renovar uno revocado), y publicar valida lo
                  que propuso Nexus. Sin titular no se publica: ahí no se promete. */}
              {(() => {
                const publica =
                  !acceso.publicadaEn && !acceso.noSePublica && acceso.validaAlPublicar?.length > 0
                    ? `Crearlo publica esta versión. ${queValidaAlPublicar(acceso.validaAlPublicar.length) ?? ""}`
                    : null;
                const texto = [estado === "revocado" ? "El enlace anterior ya no abre. El nuevo será otro." : null, publica].filter(Boolean).join(" ");
                return texto ? <p className="text-xs text-fg-muted">{texto}</p> : null;
              })()}
              <BotonBlanco disabled={trabajando} onClick={() => void hacer("POST")}>
                {estado === "revocado" ? "Crear un enlace nuevo" : "Crear el acceso"}
              </BotonBlanco>
            </div>
          )}
        </div>
      </Modal>
    </>
  );
}
