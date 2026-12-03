"use client";

/**
 * components/propuestas/EnviarCasosALaPropuesta.tsx — «Enviar a la propuesta» (2026-12-02, DECISIONS «La propuesta toma
 * los casos aceptados…»).
 *
 * Avisa en el editor de la propuesta cuando la preventa tiene casos aceptados que no están, que cambiaron, que ya no están
 * aceptados o que van en otro orden, o casos sin su «Por qué» para el cliente; y con un clic los manda. Nada se pisa solo:
 * el servidor arma las dos secciones («Casos de uso» e «Inversión») y las guarda ESTE editor, con su guardado de siempre
 * (Ctrl+Z lo deshace). La comparación es pura (lib/business-cases/casos-a-la-propuesta.ts › `novedadesDeLosCasos`).
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { fetchJson, ApiError } from "@/lib/api/fetch-json";
import { useToast } from "@/components/ui/Toast";
import { Button } from "@/components/ui/Button";
import {
  enviarALaPropuesta,
  hayNovedades,
  novedadesDeLosCasos,
  textoDeLasNovedades,
  type FilaDeCaso,
  type LoQueTraeLaPreventa,
} from "@/lib/business-cases/casos-a-la-propuesta";
import type { InversionData } from "@/lib/landing/inversion";
import type { PerdidaValidadaHoy } from "@/lib/business-cases/payback";

export interface CasosDeLaPreventaEnElEditor {
  preventa: {
    casos: { casoId: string; titulo: string; huella: string }[];
    tarifa: { nombre: string; usdPorHora: number; supuesta: boolean };
  } | null;
  responsable: { nombre: string; correo: string | null } | null;
  /** La pérdida validada con el cliente, para la sección de payback (2026-12-02). */
  perdida?: PerdidaValidadaHoy | null;
}

/** Lo que el editor necesita de la preventa: las huellas de sus casos y el responsable. Se relee al cambiar la preventa. */
export function useCasosDeLaPreventa(bcId: string, exploracionId: string | null | undefined) {
  const [datos, setDatos] = useState<CasosDeLaPreventaEnElEditor | null>(null);
  const [vuelta, setVuelta] = useState(0);
  const recargar = useCallback(() => setVuelta((n) => n + 1), []);
  useEffect(() => {
    let vigente = true;
    fetchJson<CasosDeLaPreventaEnElEditor>(`/api/business-cases/${bcId}/casos`)
      .then((d) => vigente && setDatos(d))
      .catch(() => vigente && setDatos(null));
    return () => {
      vigente = false;
    };
  }, [bcId, exploracionId, vuelta]);
  // Al volver a la pestaña: los casos se aceptan en la preventa, que suele estar abierta en otra.
  useEffect(() => {
    window.addEventListener("focus", recargar);
    return () => window.removeEventListener("focus", recargar);
  }, [recargar]);
  return { datos, recargar };
}

type RespuestaDelEnvio = LoQueTraeLaPreventa & { errorDelPorQue: string | null };

export default function EnviarCasosALaPropuesta({
  bcId,
  datos,
  casos,
  inversion,
  puedeEditar,
  onAplicar,
}: {
  bcId: string;
  datos: CasosDeLaPreventaEnElEditor | null;
  /** La sección «Casos de uso» como está ahora en el editor (null = la propuesta no la tiene). */
  casos: { items?: FilaDeCaso[] } | null;
  /** La sección «Inversión» como está ahora en el editor. */
  inversion: InversionData | null;
  puedeEditar: boolean;
  onAplicar: (casos: { items: FilaDeCaso[] }, inversion: InversionData) => void;
}) {
  const toast = useToast();
  const [enviando, setEnviando] = useState(false);
  /* Lo último que hay en pantalla: la respuesta tarda 20-40 s y lo que el vendedor escriba mientras tanto (un monto, la
     moneda, el tipo de cambio) tiene que entrar en la mezcla, no perderse (revisión). */
  const ultimo = useRef({ casos, inversion });
  useEffect(() => {
    ultimo.current = { casos, inversion };
  }, [casos, inversion]);
  const preventa = datos?.preventa ?? null;
  if (!preventa || !preventa.casos.length || !casos) return null;
  const novedades = novedadesDeLosCasos(preventa.casos, casos.items ?? []);
  if (!hayNovedades(novedades)) return null;
  const soloFaltaElPorQue = !novedades.nuevos.length && !novedades.cambiados.length && !novedades.quitados.length && !novedades.orden;

  const enviar = async () => {
    setEnviando(true);
    try {
      const r = await fetchJson<RespuestaDelEnvio>(`/api/business-cases/${bcId}/casos`, { method: "POST" });
      const { casos: casosNuevos, inversion: inversionNueva, resumen } = enviarALaPropuesta(r, ultimo.current.casos, ultimo.current.inversion);
      onAplicar(casosNuevos, inversionNueva);
      const partes = [`${resumen.casos === 1 ? "1 caso" : `${resumen.casos} casos`} en la propuesta`];
      if (resumen.conPorQue < resumen.casos) partes.push(`${resumen.casos - resumen.conPorQue} sin su «Por qué»${r.errorDelPorQue ? ` (${r.errorDelPorQue})` : ""}`);
      if (resumen.faltaMoneda) partes.push("elige la moneda en «Inversión» para calcular los mínimos");
      if (resumen.faltaTipoDeCambio) partes.push(`pon el tipo de cambio de ${resumen.moneda} en «Inversión» para calcular los mínimos`);
      if (resumen.bajoElMinimo.length) partes.push(`por debajo del mínimo: ${resumen.bajoElMinimo.join(", ")}`);
      // Son dos guardados (los casos y la Inversión): dos Ctrl+Z.
      const texto = `${partes.join(" · ")}. Para deshacerlo, Ctrl+Z dos veces.`;
      if (r.errorDelPorQue || resumen.faltaMoneda || resumen.faltaTipoDeCambio || resumen.bajoElMinimo.length) toast.info(texto);
      else toast.success(texto);
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "No se pudieron enviar los casos a la propuesta.");
    } finally {
      setEnviando(false);
    }
  };

  return (
    <section aria-label="Casos de la preventa" className="flex flex-wrap items-center gap-3 rounded-xl border border-info-line bg-info-surface px-4 py-3">
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="text-sm font-semibold text-fg">
          {soloFaltaElPorQue ? "Falta el «Por qué» de los casos para el cliente" : "Los casos de la preventa cambiaron"}
        </span>
        <span className="text-[13px] leading-[19px] text-fg-secondary">{textoDeLasNovedades(novedades)}.</span>
        <span className="text-xs leading-[17px] text-fg-muted">
          {enviando
            ? "Escribiendo el porqué de cada caso para el cliente… suele tardar menos de un minuto."
            : `Trae los casos en su orden, con su precio mínimo (tarifa ${preventa.tarifa.nombre}${preventa.tarifa.supuesta ? ", la empresa no tiene segmento" : ""}) y su porqué para el cliente. Un precio que cambiaste a mano, con su descuento, se queda.`}
        </span>
      </div>
      {puedeEditar && (
        <Button size="sm" onClick={() => void enviar()} loading={enviando} disabled={enviando}>
          Enviar a la propuesta
        </Button>
      )}
    </section>
  );
}
