"use client";

/**
 * useEnQueVaGenerar — en qué va «Generar con Nexus» (9 dic): sus dos pasos como UNA cosa para la persona.
 *
 * Junta los dos seguimientos que ya existían, el del agente (useCorrida: la ubicación) y el del Resumen
 * (useResumenEnCurso: el diagnóstico), y espera el instante entre los dos: la ubicación terminó y el servidor todavía no
 * arrancó el Resumen. La lógica es pura (lib/exploraciones/generar-el-diagnostico.ts, con su prueba); acá solo se conecta.
 * UNA espera por exploración, compartida por las piezas que la usan: un solo aviso al terminar.
 */
import { useEffect, useSyncExternalStore } from "react";
import { useToast } from "@/components/ui";
import { cuantoLleva } from "@/lib/exploraciones/corrida-del-resumen";
import {
  avisoAlTerminarElDiagnostico,
  crearEsperaDelResumen,
  enQueVaGenerar,
  type EnQueVa,
  type EsperaDelResumen,
} from "@/lib/exploraciones/generar-el-diagnostico";
import { useLienzo } from "./contexto";
import { useCorrida } from "./useCorrida";
import { seguimientoDelResumen, useResumenEnCurso } from "./useResumenEnCurso";

const esperas = new Map<string, EsperaDelResumen>();

function esperaDe(id: string): EsperaDelResumen {
  let e = esperas.get(id);
  if (!e) {
    const s = seguimientoDelResumen(id);
    e = crearEsperaDelResumen({
      mirar: s.mirar,
      ultima: () => s.foto().corrida,
      esperar: (ms) => new Promise((r) => window.setTimeout(r, ms)),
    });
    esperas.set(id, e);
  }
  return e;
}

const nadie = () => null;

export function useEnQueVaGenerar(): EnQueVa | null {
  const { exp, recargar } = useLienzo();
  const toast = useToast();
  const { corrida, lanzando } = useCorrida();
  const resumen = useResumenEnCurso(exp.id);
  const espera = esperaDe(exp.id);
  const esperando = useSyncExternalStore(espera.suscribir, espera.esperando, nadie);
  useEffect(() => {
    void espera.notar(corrida).then((r) => {
      if (!r) return;
      const aviso = avisoAlTerminarElDiagnostico(r, cuantoLleva(r.empezo, Date.parse(r.termino ?? new Date().toISOString())));
      if (aviso.tipo === "ok") {
        // La página se pone al día sola cuando vio correr el Resumen; en «Comparar áreas» no está montada.
        void recargar();
        toast.success(aviso.texto);
      } else toast.error(aviso.texto);
    });
  }, [espera, corrida, recargar, toast]);
  return enQueVaGenerar({ ubicar: corrida, resumen: resumen.corrida, esperando, lanzando: { leer: lanzando, escribir: resumen.lanzando } });
}
