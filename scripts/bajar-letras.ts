/**
 * scripts/bajar-letras.ts — trae de Google Fonts las letras de Nexus y escribe `app/fonts/`.
 *
 *   npx tsx scripts/bajar-letras.ts
 *
 * Las letras viven en el repo (2026-12-04): el build de producción no sale a internet a buscarlas. Con
 * `next/font/google` cada `npm run build` las bajaba de Google, y esa descarga fallaba a ratos («next/font/google
 * queries have exactly one entry», docs/KNOWN-ERRORS.md): el deploy se caía y había que reintentar a mano. Este
 * script es lo único que habla con Google, y solo cuando alguien lo corre para sumar una letra, un peso o un estilo
 * (la lista vive en scripts/lib/letras.ts).
 *
 * Copia lo que hacía `next/font/google`, para que nada cambie de aspecto:
 *   - la misma dirección css2 y el mismo navegador (Chrome 104, al que Google le sirve woff2);
 *   - TODOS los subconjuntos que Google sirve, cada uno con su unicode-range. El `subsets: ["latin"]` de
 *     next/font/google solo decidía qué archivo se precargaba: los demás (latin-ext, cirílico, vietnamita…) también
 *     se servían, y el navegador los pide solo si la página usa una letra de ese rango (₡, ő, ─…);
 *   - el mismo nombre de familia ('Geist', 'Plus Jakarta Sans'…), así que sigue andando el CSS que la nombra literal
 *     después de la variable (landing-engine.css, DiagramaSvg);
 *   - la misma variable CSS, la misma precarga (solo el latin de Geist y Geist Mono) y el mismo respaldo contra Arial,
 *     con las medidas que next/font/google sacaba de su tabla (se le piden a esa misma función de Next).
 *
 * Escribe `app/fonts/<familia>/<subconjunto>[-italic].woff2` (borra antes la carpeta de cada familia),
 * `app/fonts/letras.ts` y `app/fonts/letras.css`, solo después de haber bajado todo. No toca la base ni nada fuera de
 * app/fonts/. Baja la versión que Google tenga ese día: después de correrlo, `git diff --stat app/fonts` dice si cambió
 * algún archivo que ya estaba (Google actualizó esa letra; se decide si se acepta).
 */
import fs from "node:fs";
import path from "node:path";
import {
  FAMILIAS,
  NAVEGADOR,
  agruparPorSubconjunto,
  archivoDe,
  generarCss,
  generarModulo,
  leerCaras,
  urlCss2,
  type Respaldo,
} from "./lib/letras";

const DESTINO = path.resolve(__dirname, "..", "app", "fonts");

/**
 * Las medidas del respaldo que usaba next/font/google: salen de una tabla que trae Next, no del archivo. Es un módulo
 * interno de Next (si un día se muda, este script lo dice y se busca dónde quedó); el build no lo usa.
 */
function respaldoDe(familia: string): Respaldo {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const interno = require("next/dist/compiled/@next/font/dist/google/get-fallback-font-override-metrics") as {
    getFallbackFontOverrideMetrics: (familia: string) => (Respaldo & { fallbackFont: string }) | undefined;
  };
  const r = interno.getFallbackFontOverrideMetrics(familia);
  if (!r || r.fallbackFont !== "Arial") throw new Error(`Next no tiene las medidas de respaldo de ${familia}`);
  return { ascentOverride: r.ascentOverride, descentOverride: r.descentOverride, lineGapOverride: r.lineGapOverride, sizeAdjust: r.sizeAdjust };
}

async function bajar(url: string): Promise<Buffer> {
  const r = await fetch(url, { headers: { "User-Agent": NAVEGADOR } });
  if (!r.ok) throw new Error(`${r.status} al pedir ${url}`);
  return Buffer.from(await r.arrayBuffer());
}

async function main() {
  /* Primero se baja TODO a memoria (es menos de 1 MB) y se arman letras.ts y letras.css; recién entonces se toca
     app/fonts/. Si Google falla a mitad de camino (la misma falla que sacó las letras del build), no queda una carpeta
     a medias ni un letras.ts que nombre archivos que ya no están. */
  const familias = [];
  const archivos = new Map<string, Map<string, Buffer>>();
  for (const familia of FAMILIAS) {
    const subconjuntos = agruparPorSubconjunto(leerCaras((await bajar(urlCss2(familia))).toString("utf8")));
    const ajena = subconjuntos.flatMap((s) => s.caras).find((c) => c.familia !== familia.nombre);
    if (ajena) throw new Error(`Google devolvió «${ajena.familia}» al pedir ${familia.nombre}`);

    const deLaFamilia = new Map<string, Buffer>();
    for (const s of subconjuntos) {
      for (const [estilo, url] of s.archivos) {
        const datos = await bajar(url);
        if (datos.subarray(0, 4).toString("latin1") !== "wOF2") throw new Error(`${url} no es un woff2`);
        deLaFamilia.set(archivoDe(s.nombre, estilo), datos);
      }
    }
    archivos.set(familia.carpeta, deLaFamilia);
    familias.push({ familia, subconjuntos });
    console.log(`✓ ${familia.nombre}: ${subconjuntos.map((s) => s.nombre).join(", ")}`);
  }
  const modulo = generarModulo(familias);
  const css = generarCss(familias.map(({ familia }) => ({ familia, respaldo: respaldoDe(familia.nombre) })));

  let total = 0;
  for (const [carpeta, deLaFamilia] of archivos) {
    const dir = path.join(DESTINO, carpeta);
    fs.rmSync(dir, { recursive: true, force: true });
    fs.mkdirSync(dir, { recursive: true });
    for (const [nombre, datos] of deLaFamilia) {
      fs.writeFileSync(path.join(dir, nombre), datos);
      total++;
    }
  }
  fs.writeFileSync(path.join(DESTINO, "letras.ts"), modulo);
  fs.writeFileSync(path.join(DESTINO, "letras.css"), css);
  console.log(`✓ ${total} archivos woff2, app/fonts/letras.ts y app/fonts/letras.css`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
