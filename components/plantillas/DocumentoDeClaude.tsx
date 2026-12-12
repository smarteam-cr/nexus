"use client";

/**
 * components/plantillas/DocumentoDeClaude.tsx — un DOCUMENTO ARMADO EN CLAUDE abierto en el proyecto (piloto de plantillas
 * HTML, 5 dic; DECISIONS «Plantillas HTML del conector»). Se lee, no se edita: lo cambia el Claude de la persona subiendo
 * otra versión. Arriba, de qué plantilla partió, qué cambió frente a ella, el dato que falta y con qué reuniones se armó
 * («Armado con:», si Claude las dijo); abajo, el documento en su marco aislado. El equipo lo ve entero, con el rótulo
 * «Solo para el equipo» sobre lo interno; «Ver como el cliente» muestra lo que le llega por el enlace (sin lo interno), y
 * con huecos sin llenar no se le puede mostrar (12 dic, lib/plantillas/para-el-cliente.ts).
 */
import { useEffect, useState } from "react";
import Link from "next/link";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { SkeletonPanel, SkeletonText } from "@/components/ui/Skeleton";
import { Selector } from "@/components/ui/Selector";
import MarcoAislado from "@/components/plantillas/MarcoAislado";
import { fechaCorta } from "@/lib/plantillas/fechas";

/** «Armado con:» muestra estas y pliega el resto (Claude puede decir hasta 200). */
const REUNIONES_A_LA_VISTA = 8;

interface Respuesta {
  numero: number;
  /** null si esta versión ya no pasa la revisión (se lee `bloqueado`). */
  srcDoc: string | null;
  bloqueado: string[];
  /** La versión que ve el cliente por su enlace (la que eligió una persona); null si nunca se eligió. */
  alCliente: number | null;
  compartido: boolean;
  scriptsQueNoCorren: number;
  plantilla: { slug: string; nombre: string; version: number } | null;
  diferencias: Array<{ tipo: string; texto: string }> | null;
  faltan: string[] | null;
  versiones: Array<{ numero: number; en: string; por: string; bytes: number }>;
  /** Las reuniones con que se armó esta versión (solo las de la cuenta); [] si Claude no dijo ninguna. */
  reuniones?: Array<{ id: string; titulo: string; en: string }>;
  /** Lo que vería el cliente de esta versión: si se le puede mostrar, por qué no, qué se le oculta y cómo lo ve. */
  paraElCliente?: { listo: boolean; motivo: string | null; huecos: string[]; ocultas: string[]; srcDoc: string | null };
}

const quien = (email: string) => email.split("@")[0];

export default function DocumentoDeClaude({ projectId, canvasId }: { projectId: string; canvasId: string }) {
  const [version, setVersion] = useState<number | null>(null);
  const [datos, setDatos] = useState<Respuesta | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cargando, setCargando] = useState(true);
  const [mostrando, setMostrando] = useState(false);
  const [vuelta, setVuelta] = useState(0);
  const [todasLasReuniones, setTodasLasReuniones] = useState(false);
  const [comoElCliente, setComoElCliente] = useState(false);
  const [verLoOculto, setVerLoOculto] = useState(false);
  const url = `/api/projects/${projectId}/artefactos/${canvasId}/html`;

  useEffect(() => {
    let vivo = true;
    setCargando(true);
    fetch(`${url}${version ? `?version=${version}` : ""}`)
      .then(async (r) => {
        const j = (await r.json().catch(() => null)) as (Respuesta & { error?: string }) | null;
        if (!vivo) return;
        if (!r.ok || !j) {
          setError(j?.error ?? "No se pudo abrir el documento.");
          return;
        }
        setError(null);
        setDatos(j);
      })
      .catch(() => vivo && setError("Se cortó la conexión. Vuelve a intentarlo."))
      .finally(() => vivo && setCargando(false));
    return () => {
      vivo = false;
    };
  }, [url, version, vuelta]);

  async function mostrarAlCliente(numero: number) {
    setMostrando(true);
    try {
      const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ numero }) });
      const j = (await r.json().catch(() => null)) as { error?: string } | null;
      if (!r.ok) setError(j?.error ?? "No se pudo cambiar lo que ve el cliente.");
      else {
        setError(null);
        setVuelta((n) => n + 1);
      }
    } catch {
      setError("Se cortó la conexión. Vuelve a intentarlo.");
    } finally {
      setMostrando(false);
    }
  }

  // Sin nada cargado todavía, el error ocupa el lugar; con datos, va arriba y lo de antes se queda.
  if (error && !datos) return <Alert variant="danger">{error}</Alert>;
  if (!datos) {
    return (
      <div className="space-y-4">
        <SkeletonPanel minH="min-h-[64px]">
          <SkeletonText lines={2} />
        </SkeletonPanel>
        <SkeletonPanel minH="min-h-[70vh]">
          <SkeletonText lines={4} />
        </SkeletonPanel>
      </div>
    );
  }
  const ultima = datos.versiones[0];
  const esta = datos.versiones.find((v) => v.numero === datos.numero) ?? ultima;
  const diferencias = datos.diferencias ?? [];
  const faltan = datos.faltan ?? [];
  const reuniones = datos.reuniones ?? [];
  const cliente = datos.paraElCliente ?? { listo: true, motivo: null, huecos: [], ocultas: [], srcDoc: datos.srcDoc };
  const verComoElCliente = comoElCliente && !!cliente.srcDoc;
  const loQueVeElCliente = !datos.compartido
    ? "Todavía no se comparte con el cliente."
    : datos.alCliente
      ? `El cliente ve la versión ${datos.alCliente} por su enlace.`
      : "Se comparte, pero todavía no hay una versión elegida para el cliente.";

  return (
    <div className="space-y-4">
      {error && <Alert variant="danger">{error}</Alert>}
      <div className="space-y-3 rounded-lg border border-line bg-surface p-4">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-xs text-fg-muted">
          <span className="font-semibold text-fg">Armado en Claude</span>
          {datos.plantilla ? (
            <span>
              con la plantilla{" "}
              <Link href={`/claude-connector/templates/${datos.plantilla.slug}`} className="text-brand hover:underline">
                {datos.plantilla.nombre}
              </Link>{" "}
              (versión {datos.plantilla.version})
            </span>
          ) : (
            <span>de una versión de plantilla que ya no está</span>
          )}
          <span>
            · subido por {quien(esta.por)} el {fechaCorta(esta.en)}
          </span>
          {datos.versiones.length > 1 && (
            <div className="ml-auto w-56">
              <Selector
                etiqueta="Versión del documento"
                placeholder="Versión"
                valor={String(datos.numero)}
                opciones={datos.versiones.map((v) => ({
                  value: String(v.numero),
                  label: `Versión ${v.numero}`,
                  hint: `${fechaCorta(v.en)} · ${quien(v.por)}`,
                  ...(v.numero === ultima.numero ? { marca: "la última" } : {}),
                }))}
                onElegir={(v) => setVersion(Number(v))}
              />
            </div>
          )}
          {cargando && <span aria-live="polite">Abriendo…</span>}
        </div>
        <div className="flex flex-wrap items-center gap-3 text-sm text-fg-secondary">
          <span>{loQueVeElCliente}</span>
          {datos.compartido && datos.alCliente !== datos.numero && datos.srcDoc && (
            <Button
              size="sm"
              variant="ghost"
              loading={mostrando}
              disabled={mostrando || cargando || !cliente.listo}
              onClick={() => mostrarAlCliente(datos.numero)}
            >
              Mostrar esta versión al cliente
            </Button>
          )}
          {cliente.srcDoc && (
            <Button size="sm" variant="ghost" onClick={() => setComoElCliente((v) => !v)}>
              {verComoElCliente ? "Ver como el equipo" : "Ver como el cliente"}
            </Button>
          )}
        </div>
        {!cliente.listo && cliente.motivo && datos.srcDoc && (
          <Alert variant="warning" title="Esta versión todavía no se le puede mostrar al cliente">
            <p>{cliente.motivo}</p>
            {cliente.huecos.length > 0 && (
              <ul className="mt-1 list-disc space-y-0.5 pl-4">
                {cliente.huecos.map((h) => (
                  <li key={h}>{h}</li>
                ))}
              </ul>
            )}
            <p className="mt-1">
              {cliente.huecos.length > 0
                ? "Pídele a tu Claude que los llene y que suba otra versión."
                : "Pídele a tu Claude que suba otra versión con lo del equipo bien marcado (data-interno) y cerrado."}
            </p>
          </Alert>
        )}
        {cliente.ocultas.length > 0 && (
          <div className="space-y-1 text-sm text-fg-secondary">
            <p>
              {cliente.ocultas.length === 1
                ? "Una pieza va marcada «Solo para el equipo»: el cliente no la ve, ni en el enlace."
                : `${cliente.ocultas.length} piezas van marcadas «Solo para el equipo»: el cliente no las ve, ni en el enlace.`}{" "}
              <Button size="sm" variant="ghost" onClick={() => setVerLoOculto((v) => !v)}>
                {verLoOculto ? "Ocultar la lista" : "Ver cuáles"}
              </Button>
            </p>
            {verLoOculto && (
              <ul className="list-disc space-y-0.5 pl-4 text-xs text-fg-muted">
                {cliente.ocultas.map((o, i) => (
                  <li key={i}>{o}</li>
                ))}
              </ul>
            )}
          </div>
        )}
        {datos.bloqueado.length > 0 && (
          <Alert variant="danger" title="Esta versión no se muestra: ya no pasa la revisión">
            <ul className="list-disc space-y-0.5 pl-4">
              {datos.bloqueado.map((b) => (
                <li key={b}>{b}</li>
              ))}
            </ul>
          </Alert>
        )}
        {faltan.length > 0 && (
          <Alert variant="warning" title={faltan.length === 1 ? "Falta un dato que la plantilla pide" : `Faltan ${faltan.length} datos que la plantilla pide`}>
            <ul className="list-disc space-y-0.5 pl-4">
              {faltan.map((f) => (
                <li key={f}>{f}</li>
              ))}
            </ul>
          </Alert>
        )}
        {datos.diferencias && (
          <div className="space-y-1">
            <h2 className="text-sm font-semibold text-fg">Frente a la plantilla</h2>
            {diferencias.length ? (
              <ul className="space-y-0.5 text-sm text-fg-secondary">
                {diferencias.map((d, i) => (
                  <li key={i}>{d.texto}</li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-fg-secondary">Tiene las mismas secciones que la plantilla.</p>
            )}
          </div>
        )}
        {reuniones.length > 0 && (
          <div className="space-y-1">
            <h2 className="text-sm font-semibold text-fg">Armado con:</h2>
            <ul className="space-y-0.5 text-sm text-fg-secondary">
              {(todasLasReuniones ? reuniones : reuniones.slice(0, REUNIONES_A_LA_VISTA)).map((r) => (
                <li key={r.id}>
                  <Link href={`/sessions/${r.id}`} className="text-brand hover:underline">
                    {r.titulo || "Reunión sin título"}
                  </Link>{" "}
                  <span className="text-xs text-fg-muted">· {fechaCorta(r.en)}</span>
                </li>
              ))}
            </ul>
            {reuniones.length > REUNIONES_A_LA_VISTA && (
              <Button size="sm" variant="ghost" onClick={() => setTodasLasReuniones((v) => !v)}>
                {todasLasReuniones ? "Ver menos" : `Ver las ${reuniones.length} reuniones`}
              </Button>
            )}
          </div>
        )}
        {datos.scriptsQueNoCorren > 0 && (
          <p className="text-xs text-fg-muted">
            {datos.scriptsQueNoCorren === 1 ? "Un script propio del documento no corre" : `${datos.scriptsQueNoCorren} scripts propios del documento no corren`}
            : en Nexus solo corre el kit de interacciones (pestañas, mostrar y ocultar, copiar), por atributos. Al subirlo, Claude recibió cómo pasarlo al kit.
          </p>
        )}
      </div>
      {verComoElCliente && cliente.srcDoc ? (
        <MarcoAislado srcDoc={cliente.srcDoc} titulo={`Documento armado en Claude, versión ${datos.numero}, como lo ve el cliente`} />
      ) : (
        datos.srcDoc && <MarcoAislado srcDoc={datos.srcDoc} titulo={`Documento armado en Claude, versión ${datos.numero}`} />
      )}
    </div>
  );
}
