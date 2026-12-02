"use client";

/**
 * components/clients/PropuestaComercialDelProyecto.tsx — la propuesta que se le vendió al cliente, a un clic, en el
 * resumen del proyecto, encima del handoff (pedido de Elías, 2 dic 2026).
 *
 * Dice de dónde viene: la propuesta de Nexus (publicada o activa) o la «Propuesta aceptada (enlace)» de un negocio de
 * HubSpot, con su nombre y su etapa. Abre en una pestaña nueva. Sin ninguna, lo dice. La regla:
 * lib/clients/propuesta-comercial.ts. La de Nexus se abre en el editor interno, nunca por el enlace del cliente (su
 * apertura contaría como «el cliente la abrió»).
 *
 * Pide los datos recién cuando el resumen se ve (`visible`), como el handoff de al lado: el resumen vive oculto mientras
 * se mira otro documento, y no tiene sentido leer HubSpot para nadie.
 */
import { useEffect, useState } from "react";
import { fetchJson } from "@/lib/api/fetch-json";
import { Badge } from "@/components/ui/Badge";
import { Skeleton } from "@/components/ui/Skeleton";
import { ROTULO_DEL_SISTEMA } from "@/components/ui/sistema";
import type { PropuestaComercial } from "@/lib/clients/propuesta-comercial";

function Abrir({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex flex-shrink-0 items-center gap-1.5 rounded-lg border border-line bg-surface px-3 py-1.5 text-xs font-semibold text-brand transition-colors hover:bg-surface-hover"
    >
      {children}
      <svg aria-hidden className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M14 5h5v5M19 5l-8 8M10 5H6a1 1 0 00-1 1v12a1 1 0 001 1h12a1 1 0 001-1v-4" />
      </svg>
    </a>
  );
}

export default function PropuestaComercialDelProyecto({ projectId, visible }: { projectId: string; visible: boolean }) {
  // Guardado con su proyecto: al cambiar de proyecto, la del anterior no se pinta mientras llega la nueva.
  const [leido, setLeido] = useState<{ projectId: string; propuesta: PropuestaComercial | null; fallo: boolean } | null>(null);

  const yaLeido = leido?.projectId === projectId;
  useEffect(() => {
    if (!visible || yaLeido) return;
    let vivo = true;
    fetchJson<{ propuesta: PropuestaComercial | null }>(`/api/projects/${encodeURIComponent(projectId)}/propuesta-comercial`)
      .then((r) => {
        if (vivo) setLeido({ projectId, propuesta: r.propuesta, fallo: false });
      })
      .catch(() => {
        if (vivo) setLeido({ projectId, propuesta: null, fallo: true });
      });
    return () => {
      vivo = false;
    };
  }, [projectId, visible, yaLeido]);

  const actual = leido && leido.projectId === projectId ? leido : null;
  const p = actual?.propuesta ?? null;

  let cuerpo: React.ReactNode;
  if (!actual) {
    cuerpo = (
      <div className="flex flex-col gap-2">
        <Skeleton className="h-4 w-2/3" />
        <Skeleton className="h-3 w-1/3" />
      </div>
    );
  } else if (p?.fuente === "nexus") {
    cuerpo = (
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-1">
          <p className="truncate text-sm font-semibold text-fg">{p.nombre}</p>
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge size="xs" variant="primary">En Nexus</Badge>
            <Badge size="xs">{p.estado === "publicada" ? "Publicada" : "Activa, sin publicar"}</Badge>
            {p.aprobada && <Badge size="xs">Aprobada por el cliente</Badge>}
          </div>
          {p.estado === "activa" && <p className="text-xs text-fg-muted">El cliente no tiene un enlace vigente a esta propuesta.</p>}
          {!p.href && <p className="text-xs text-fg-muted">Se abre desde Ventas: pídesela a quien la armó.</p>}
        </div>
        {p.href && <Abrir href={p.href}>{p.estado === "publicada" ? "Ver la propuesta" : "Abrir el borrador"}</Abrir>}
      </div>
    );
  } else if (p?.fuente === "hubspot") {
    cuerpo = (
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-1">
          <p className="truncate text-sm font-semibold text-fg">{p.negocio}</p>
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge size="xs" variant="primary">En HubSpot</Badge>
            {p.etapa && <Badge size="xs">{p.etapa}</Badge>}
          </div>
          <p className="text-xs text-fg-muted">
            {p.ganado ? "Del último negocio ganado" : "Del negocio abierto más próximo a cerrarse"}, en «Propuesta aceptada (enlace)».
          </p>
          {p.borradorEnNexus && (
            <p className="text-xs text-fg-muted">
              En Nexus hay una propuesta sin enlace vigente para el cliente:{" "}
              {p.borradorEnNexus.href ? (
                <a href={p.borradorEnNexus.href} target="_blank" rel="noopener noreferrer" className="font-semibold text-brand hover:text-brand-light">
                  {p.borradorEnNexus.nombre}
                </a>
              ) : (
                <span className="font-semibold text-fg-secondary">{p.borradorEnNexus.nombre}</span>
              )}
              .
            </p>
          )}
        </div>
        <Abrir href={p.href}>Ver la propuesta</Abrir>
      </div>
    );
  } else {
    const sinEnlace = p?.fuente === "ninguna" ? p.negocioSinEnlace : null;
    const hubspotFallo = p?.fuente === "ninguna" && p.hubspotFallo;
    cuerpo = (
      <div className="flex flex-col gap-1">
        <p className="text-sm font-semibold text-fg-secondary">
          {actual.fallo ? "No pudimos cargar la propuesta" : hubspotFallo ? "No pudimos revisar HubSpot ahora" : "Sin propuesta"}
        </p>
        <p className="text-xs leading-relaxed text-fg-muted">
          {actual.fallo
            ? "Vuelve a abrir el resumen en un momento."
            : hubspotFallo
            ? "En Nexus no hay una propuesta de esta empresa. Vuelve a abrir el resumen en un momento para revisar HubSpot."
            : sinEnlace
              ? `No hay una propuesta en Nexus, y el negocio «${sinEnlace.nombre}»${sinEnlace.etapa ? ` (${sinEnlace.etapa})` : ""} no tiene cargada la «Propuesta aceptada (enlace)» en HubSpot.`
              : "No hay una propuesta en Nexus ni un negocio en HubSpot con la «Propuesta aceptada (enlace)»."}
        </p>
      </div>
    );
  }

  return (
    <section aria-label="Propuesta comercial" className="flex flex-col gap-3 rounded-xl border border-line bg-surface p-5">
      <h2 className={ROTULO_DEL_SISTEMA}>Propuesta comercial</h2>
      {cuerpo}
    </section>
  );
}
