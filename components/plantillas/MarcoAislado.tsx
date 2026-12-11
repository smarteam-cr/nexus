/**
 * components/plantillas/MarcoAislado.tsx — un HTML subido (una plantilla o un documento armado en Claude), en su marco
 * aislado. El `srcDoc` lo arma el servidor (lib/plantillas/aislado.ts › `htmlParaElMarco`: la CSP primero y los scripts
 * permitidos por huella); acá solo va el iframe con su sandbox. Alto fijo y se recorre adentro (ver aislado.ts).
 * `aPantallaCompleta`: el enlace del cliente, donde el documento ES la página (trae su propia marca): ocupa la ventana
 * entera, sin borde (un borde de la app flipearía con el tema) y con una sola barra de desplazamiento, la del documento.
 * `MiniaturaAislada`: la previsualización del listado de plantillas (Conector de Claude › Plantillas): el MISMO marco, con
 * el mismo sandbox, pintado a una ventana de escritorio y achicado; no se puede enfocar ni tocar (el clic es de la
 * tarjeta que lo envuelve).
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

/** La ventana de escritorio en la que se pinta la miniatura, y cuánto se achica (1280 × 800 → 384 × 240). */
const ANCHO_DE_LA_VENTANA = 1280;
const ALTO_DE_LA_VENTANA = 800;
const ESCALA_DE_LA_MINIATURA = 0.3;

export function MiniaturaAislada({ srcDoc, titulo }: { srcDoc: string; titulo: string }) {
  return (
    <div
      aria-hidden="true"
      // inert: ni el foco ni el teclado entran a la miniatura (sus pestañas no son de la lista); el clic es de la tarjeta.
      inert
      className="relative shrink-0 overflow-hidden rounded-md border border-line"
      style={{ width: ANCHO_DE_LA_VENTANA * ESCALA_DE_LA_MINIATURA, maxWidth: "100%", height: ALTO_DE_LA_VENTANA * ESCALA_DE_LA_MINIATURA, background: "#fff" }}
    >
      <iframe
        title={titulo}
        srcDoc={srcDoc}
        sandbox={SANDBOX_DEL_MARCO}
        allow=""
        referrerPolicy="no-referrer"
        loading="lazy"
        tabIndex={-1}
        className="pointer-events-none absolute left-0 top-0 border-0"
        style={{
          width: ANCHO_DE_LA_VENTANA,
          height: ALTO_DE_LA_VENTANA,
          transform: `scale(${ESCALA_DE_LA_MINIATURA})`,
          transformOrigin: "top left",
          background: "#fff",
        }}
      />
    </div>
  );
}
