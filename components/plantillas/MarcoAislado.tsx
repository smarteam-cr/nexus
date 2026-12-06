/**
 * components/plantillas/MarcoAislado.tsx — un HTML subido (una plantilla o un documento armado en Claude), en su marco
 * aislado. El `srcDoc` lo arma el servidor (lib/plantillas/aislado.ts › `htmlParaElMarco`: la CSP primero y los scripts
 * permitidos por huella); acá solo va el iframe con su sandbox. Alto fijo y se recorre adentro (ver aislado.ts).
 * `aPantallaCompleta`: el enlace del cliente, donde el documento ES la página (trae su propia marca): ocupa la ventana
 * entera, sin borde (un borde de la app flipearía con el tema) y con una sola barra de desplazamiento, la del documento.
 */
export const SANDBOX_DEL_MARCO = "allow-scripts";

export default function MarcoAislado({ srcDoc, titulo, aPantallaCompleta = false }: { srcDoc: string; titulo: string; aPantallaCompleta?: boolean }) {
  return (
    <iframe
      title={titulo}
      srcDoc={srcDoc}
      // Scripts sí (las pestañas de la plantilla, permitidas por su huella); mismo origen NUNCA.
      sandbox={SANDBOX_DEL_MARCO}
      allow=""
      referrerPolicy="no-referrer"
      className={aPantallaCompleta ? "block h-[100dvh] w-full border-0" : "block h-[80vh] w-full rounded-lg border border-line"}
      // El documento es siempre claro (como los del motor, que no flipean): sin fondo propio, se vería sobre el oscuro.
      style={{ background: "#fff" }}
    />
  );
}
