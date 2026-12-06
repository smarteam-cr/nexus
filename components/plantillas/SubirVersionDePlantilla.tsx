"use client";

/**
 * components/plantillas/SubirVersionDePlantilla.tsx — «Subir versión nueva» de una plantilla HTML (`plantillas.edit`). El
 * HTML entra como archivo; las instrucciones arrancan con las de la versión vigente. Lo que la revisión rechaza vuelve con
 * cada problema en palabras, y nada se guarda.
 */
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Alert, Button, Field, Input, Modal, Textarea } from "@/components/ui";

export default function SubirVersionDePlantilla({ slug, instruccionesVigentes }: { slug: string; instruccionesVigentes: string }) {
  const router = useRouter();
  const [abierto, setAbierto] = useState(false);
  const [html, setHtml] = useState<string | null>(null);
  const [archivo, setArchivo] = useState("");
  const [instrucciones, setInstrucciones] = useState(instruccionesVigentes);
  const [nota, setNota] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [problemas, setProblemas] = useState<string[]>([]);

  async function leerArchivo(f: File | undefined) {
    setError(null);
    setProblemas([]);
    if (!f) return;
    setArchivo(f.name);
    setHtml(await f.text());
  }

  async function subir() {
    if (!html) return setError("Elige el archivo HTML.");
    setEnviando(true);
    setError(null);
    setProblemas([]);
    try {
      const r = await fetch(`/api/templates/${slug}/versions`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ html, instrucciones, nota: nota || null }),
      });
      const j = (await r.json().catch(() => ({}))) as { error?: string; problemas?: string[] };
      if (!r.ok) {
        setError(j.error ?? "No se pudo subir.");
        setProblemas(j.problemas ?? []);
        return;
      }
      setAbierto(false);
      setHtml(null);
      setArchivo("");
      setNota("");
      router.refresh();
    } catch {
      // Sin respuesta no se sabe si entró: la lista de versiones lo dice al recargar.
      setError("Se cortó la conexión y no sabemos si la versión entró. Recarga la página: si no está en Versiones, vuelve a subirla.");
    } finally {
      setEnviando(false);
    }
  }

  return (
    <>
      <Button variant="primary" onClick={() => setAbierto(true)}>
        Subir versión nueva
      </Button>
      <Modal
        open={abierto}
        onClose={() => !enviando && setAbierto(false)}
        title="Subir una versión nueva"
        description="Desde que la subes, es la que usan todos. La anterior queda en el historial."
        size="lg"
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setAbierto(false)} disabled={enviando}>
              Cancelar
            </Button>
            <Button variant="primary" onClick={subir} disabled={enviando || !html}>
              {enviando ? "Subiendo…" : "Subir"}
            </Button>
          </div>
        }
      >
        <div className="space-y-4">
          <Field label="El archivo HTML" hint={archivo || "Con sus secciones marcadas (data-seccion) y sin recursos externos."} required>
            <Input type="file" accept=".html,text/html" onChange={(e) => leerArchivo(e.currentTarget.files?.[0])} />
          </Field>
          <Field label="Instrucciones para el Claude que la llena" required>
            <Textarea rows={10} value={instrucciones} onChange={(e) => setInstrucciones(e.currentTarget.value)} />
          </Field>
          <Field label="Qué cambió" hint="Una línea: la ven todos en el historial.">
            <Input value={nota} onChange={(e) => setNota(e.currentTarget.value)} maxLength={500} />
          </Field>
          {error && (
            <Alert variant="danger" title={error}>
              {problemas.length > 0 && (
                <ul className="list-disc space-y-1 pl-4">
                  {problemas.map((p) => (
                    <li key={p}>{p}</li>
                  ))}
                </ul>
              )}
            </Alert>
          )}
        </div>
      </Modal>
    </>
  );
}
