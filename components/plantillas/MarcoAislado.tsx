/**
 * components/plantillas/MarcoAislado.tsx — un HTML subido (una plantilla o un documento armado en Claude), en su marco
 * aislado. El `srcDoc` lo arma el servidor (lib/plantillas/aislado.ts › `htmlParaElMarco`: la CSP primero y los scripts
 * permitidos por huella); acá solo va el iframe con su sandbox. Alto fijo y se recorre adentro (ver aislado.ts).
 */
export const SANDBOX_DEL_MARCO = "allow-scripts";

export default function MarcoAislado({ srcDoc, titulo, className = "h-[80vh]" }: { srcDoc: string; titulo: string; className?: string }) {
  return (
    <iframe
      title={titulo}
      srcDoc={srcDoc}
      // Scripts sí (las pestañas de la plantilla, permitidas por su huella); mismo origen NUNCA.
      sandbox={SANDBOX_DEL_MARCO}
      allow=""
      referrerPolicy="no-referrer"
      className={`block w-full rounded-lg border border-line ${className}`}
      // El documento es siempre claro (como los del motor, que no flipean): sin fondo propio, se vería sobre el oscuro.
      style={{ background: "#fff" }}
    />
  );
}
