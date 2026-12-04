"use client";
/**
 * components/conector-claude/ConexionesConClaude.tsx — la tabla de «Conexiones con Claude» y el botón «Cortar» (fase 1
 * del conector, docs/plan-conector-claude.md › 2.2). La página (app/(shell)/integrations/claude-connections) trae los
 * datos; esto solo los pinta y corta por POST /api/claude-connections/[id]/cut.
 */
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button, ConfirmDialog, EmptyState, Table, type TableColumn } from "@/components/ui";
import { useToast } from "@/components/ui/Toast";

export interface ConexionParaLaTabla {
  id: string;
  persona: string;
  cliente: string;
  /** ISO. */
  creada: string;
  ultimoUso: string | null;
  cortada: string | null;
  cortadaPor: string | null;
  vigente: boolean;
  llamadas30Dias: number;
}

export interface LecturaParaLaTabla {
  id: string;
  persona: string;
  herramienta: string;
  cuenta: string | null;
  resultado: string;
  caracteres: number;
  ms: number;
  /** ISO. */
  cuando: string;
}

const fecha = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString("es-CR", { timeZone: "America/Costa_Rica", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "—";

const RESULTADO: Record<string, string> = { ok: "Leyó", no_existe: "«No existe»", error: "Error", tope: "Frenada por el tope", ocupado: "Nexus ocupado" };

function estado(c: ConexionParaLaTabla): string {
  if (c.cortada) {
    const por = c.cortadaPor === "desde-claude" ? " desde Claude" : c.cortadaPor === "reuso-del-refresco" ? " (token reusado)" : c.cortadaPor ? ` por ${c.cortadaPor}` : "";
    return `Cortada el ${fecha(c.cortada)}${por}`;
  }
  return c.vigente ? "Conectada" : "Vencida: Claude pedirá entrar de nuevo";
}

export default function ConexionesConClaude({ conexiones, lecturas, conPersona }: { conexiones: ConexionParaLaTabla[]; lecturas: LecturaParaLaTabla[]; conPersona: boolean }) {
  const router = useRouter();
  const toast = useToast();
  const [porCortar, setPorCortar] = useState<ConexionParaLaTabla | null>(null);

  async function cortar() {
    if (!porCortar) return;
    const r = await fetch(`/api/claude-connections/${porCortar.id}/cut`, { method: "POST" }).catch(() => null);
    const j = (await r?.json().catch(() => null)) as { error?: string } | null;
    setPorCortar(null);
    if (!r?.ok) return void toast.error(j?.error ?? "No se pudo cortar. Vuelve a intentarlo.");
    toast.success("Conexión cortada: Claude ya no puede leer con ella.");
    router.refresh();
  }

  const columnas: TableColumn<ConexionParaLaTabla>[] = [
    ...(conPersona ? [{ key: "persona", header: "Persona", render: (c: ConexionParaLaTabla) => <span className="text-fg">{c.persona}</span> }] : []),
    { key: "cliente", header: "Desde", width: "w-32", render: (c) => c.cliente },
    { key: "creada", header: "Conectada el", width: "w-40", render: (c) => fecha(c.creada), hideOnMobile: true },
    { key: "uso", header: "Último uso", width: "w-40", render: (c) => fecha(c.ultimoUso) },
    { key: "lecturas", header: "Lecturas (30 días)", width: "w-36", align: "right", render: (c) => c.llamadas30Dias.toLocaleString("es-CR"), hideOnMobile: true },
    { key: "estado", header: "Estado", render: (c) => <span className={c.cortada || !c.vigente ? "text-fg-muted" : "text-fg"}>{estado(c)}</span> },
    {
      key: "accion",
      header: "",
      width: "w-28",
      align: "right",
      render: (c) =>
        c.cortada ? null : (
          <Button size="sm" variant="secondary" onClick={() => setPorCortar(c)}>
            Cortar
          </Button>
        ),
    },
  ];

  const columnasDeLecturas: TableColumn<LecturaParaLaTabla>[] = [
    { key: "cuando", header: "Cuándo", width: "w-40", render: (l) => fecha(l.cuando) },
    ...(conPersona ? [{ key: "persona", header: "Persona", width: "w-44", render: (l: LecturaParaLaTabla) => l.persona }] : []),
    { key: "herramienta", header: "Qué leyó", width: "w-48", render: (l) => <span className="font-mono text-xs text-fg">{l.herramienta}</span> },
    { key: "cuenta", header: "Cuenta", render: (l) => l.cuenta ?? "—" },
    { key: "resultado", header: "Resultado", width: "w-40", render: (l) => RESULTADO[l.resultado] ?? l.resultado },
    { key: "tamano", header: "Tamaño", width: "w-28", align: "right", render: (l) => `${l.caracteres.toLocaleString("es-CR")} car.`, hideOnMobile: true },
  ];

  return (
    <div className="space-y-6">
      <section className="space-y-2">
        <h2 className="text-sm font-semibold text-fg">Conexiones</h2>
        <Table
          columns={columnas}
          rows={conexiones}
          rowKey={(c) => c.id}
          empty={<EmptyState title="Todavía no hay conexiones" description="Cuando conectes Nexus desde Claude (Configuración › Conectores › Agregar, con la dirección de arriba), aparece acá." />}
        />
      </section>
      <section className="space-y-2">
        <h2 className="text-sm font-semibold text-fg">Últimas lecturas</h2>
        <p className="text-xs text-fg-muted">Una fila por cada lectura de Claude: qué herramienta, de qué cuenta y cuánto devolvió. Nunca el contenido.</p>
        <Table columns={columnasDeLecturas} rows={lecturas} rowKey={(l) => l.id} empty={<EmptyState title="Sin lecturas todavía" description="Las lecturas de Claude aparecen acá en cuanto empieza a preguntar." />} />
      </section>
      <ConfirmDialog
        open={!!porCortar}
        title="¿Cortar esta conexión?"
        description="Claude deja de leer Nexus con ella desde la próxima pregunta. Para volver a usarlo, hay que conectarlo de nuevo desde Claude."
        confirmLabel="Cortar"
        variant="destructive"
        onConfirm={cortar}
        onCancel={() => setPorCortar(null)}
      />
    </div>
  );
}
