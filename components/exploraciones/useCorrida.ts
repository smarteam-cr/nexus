"use client";

/**
 * useCorrida — lanzar al agente de la exploración y seguir su corrida hasta que termina.
 *
 * La corrida vive en el servidor (AgentRun): si el vendedor sale y vuelve, al abrir se consulta la
 * última y, si sigue viva, se retoma el seguimiento. Al terminar recarga el lienzo para que lo
 * propuesto aparezca en su lugar.
 *
 * ⛔ UN seguimiento por exploración, compartido por todas las piezas que usan este hook
 * (lib/exploraciones/seguimiento-de-corrida.ts): con cuatro montadas hay una consulta cada 3 s, una
 * recarga y un aviso por corrida, y todos los botones se enteran de la corrida que lanzó cualquiera.
 */
import { useCallback, useEffect, useRef, useSyncExternalStore } from "react";
import { useToast } from "@/components/ui";
import type { ModoDeLaCorrida } from "@/lib/exploraciones/contenido";
import { FOTO_INICIAL, seguimientoDe } from "@/lib/exploraciones/seguimiento-de-corrida";
import { useLienzo } from "./contexto";

export type { CorridaEnCurso } from "@/lib/exploraciones/seguimiento-de-corrida";

const fotoDelServidor = () => FOTO_INICIAL;

export function useCorrida() {
  const { exp, recargar } = useLienzo();
  const toast = useToast();
  const s = seguimientoDe(exp.id);
  const { corrida, lanzando } = useSyncExternalStore(s.suscribir, s.foto, fotoDelServidor);

  useEffect(() => {
    s.conectar({ recargar, avisos: toast });
  }, [s, recargar, toast]);

  // La versión del lienzo al montar esta pieza (ver `revisar` en el seguimiento).
  const vistaAlMontar = useRef(exp.actualizadaEn);
  useEffect(() => s.montar(vistaAlMontar.current), [s]);

  /**
   * `sesionId`: para leer una reunión de Meet puntual (la de una pestaña de sesión). `sesionIds`: varias, en bloque (se
   * leen una por corrida). `hubspotId`: para resumir una de HubSpot ya leída. Si el agente ya trabaja, una lectura de
   * Meet espera en su cola (2026-11-17). Devuelve si el agente arrancó con este pedido (no si quedó en cola, ni si falló).
   * `proyectoDeContexto` (con «posicionar», 24 nov): en la preventa de un cliente, el proyecto que se lee como contexto.
   * `luegoElDiagnostico` (con «posicionar», 9 dic): «Generar con Nexus» en un clic; al terminar bien, el servidor escribe el
   * diagnóstico (agente.ts).
   */
  const lanzar = useCallback(
    async (
      modo: ModoDeLaCorrida,
      opciones: {
        sesionId?: string;
        sesionIds?: string[];
        hubspotId?: string;
        regenerar?: boolean;
        revisar?: boolean;
        instruccion?: string | null;
        proyectoDeContexto?: string | null;
        luegoElDiagnostico?: boolean | "siPropone";
      } = {},
    ): Promise<boolean> => {
      s.ponerLanzando(true);
      try {
        const res = await fetch(`/api/sales/exploraciones/${exp.id}/agente`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            modo,
            ...(opciones.sesionId ? { sesionId: opciones.sesionId } : {}),
            ...(opciones.sesionIds?.length ? { sesionIds: opciones.sesionIds } : {}),
            ...(opciones.hubspotId ? { hubspotId: opciones.hubspotId } : {}),
            ...(opciones.regenerar ? { regenerar: true } : {}),
            ...(opciones.revisar ? { revisar: true } : {}),
            // «Editar con IA» de la guía (décima vuelta): un texto la rehace con él; null, sin la de antes.
            ...(opciones.instruccion !== undefined ? { instruccion: opciones.instruccion } : {}),
            ...(opciones.proyectoDeContexto ? { proyectoDeContexto: opciones.proyectoDeContexto } : {}),
            ...(opciones.luegoElDiagnostico ? { luegoElDiagnostico: opciones.luegoElDiagnostico } : {}),
          }),
        });
        const data = (await res.json().catch(() => ({}))) as { error?: string; yaCorria?: boolean; encolada?: boolean };
        if (!res.ok) {
          toast.error(data.error ?? "No se pudo lanzar el agente.");
          return false;
        }
        if (data.encolada) toast.info("En cola: el agente la lee apenas termine con lo que está leyendo.");
        else if (data.yaCorria) toast.info("El agente ya está trabajando en esta preventa: cuando termine, lánzalo de nuevo si hace falta.");
        void s.seguir();
        return !data.yaCorria;
      } catch {
        toast.error("No se pudo lanzar el agente.");
        return false;
      } finally {
        s.ponerLanzando(false);
      }
    },
    [s, exp.id, toast],
  );

  return { corrida, corriendo: corrida?.estado === "RUNNING", lanzando, lanzar, seguir: s.seguir };
}
