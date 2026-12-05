/**
 * lib/ui/letras-en-el-repo.test.ts — las letras viven en el repo: el build no las baja de internet.
 *
 * Con `next/font/google` cada `npm run build` las pedía a Google, y esa descarga fallaba a ratos: el deploy se caía
 * («next/font/google queries have exactly one entry», KNOWN-ERRORS) y había que reintentar a mano. Desde el
 * 2026-12-04 los woff2 están en `app/fonts/` y `app/fonts/letras.ts` (generado por scripts/bajar-letras.ts) los
 * declara con `next/font/local`; `app/fonts/letras.css` pone las variables y los respaldos. Esto lo cuida: nada vuelve
 * a importar `next/font/google`, cada archivo que letras.ts nombra existe y es un woff2, no sobra ninguno, y cada
 * variable apunta a una familia que existe.
 */
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { RAIZ } from "./scan-source";
import { agruparPorSubconjunto, leerCaras } from "@/scripts/lib/letras";

const LETRAS = path.join(RAIZ, "app", "fonts", "letras.ts");
const fuente = () => fs.readFileSync(LETRAS, "utf8");

function archivos(dir: string, ext: RegExp, acc: string[] = []): string[] {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name === "node_modules" || e.name.startsWith(".")) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) archivos(p, ext, acc);
    else if (ext.test(e.name)) acc.push(p);
  }
  return acc;
}

/** Un import (estático, dinámico o require) de next/font/google al principio de una línea: un comentario que lo nombra no cuenta. */
const IMPORTA_GOOGLE =
  /^\s*(?:import|export)\b[^;]*?\bfrom\s+["']next\/font\/google["']|\b(?:import|require)\(\s*["']next\/font\/google["']\s*\)/m;
/** Este archivo trae ejemplos del import prohibido para probar el detector: no se barre. */
const ESTE_ARCHIVO = path.join(RAIZ, "lib", "ui", "letras-en-el-repo.test.ts");

describe("las letras viven en el repo", () => {
  it("ningún archivo importa next/font/google", () => {
    /* La edición que lo pone en rojo: sumar una letra con `import { Inter } from "next/font/google"` en vez de
       agregarla a scripts/bajar-letras.ts. El build vuelve a depender de que Google responda. */
    const conGoogle = ["app", "components", "lib", "hooks"]
      .flatMap((d) => archivos(path.join(RAIZ, d), /\.(ts|tsx|js|jsx|mjs)$/))
      .filter((f) => f !== ESTE_ARCHIVO && IMPORTA_GOOGLE.test(fs.readFileSync(f, "utf8")))
      .map((f) => path.relative(RAIZ, f).split(path.sep).join("/"));
    expect(conGoogle, "las letras se suman con scripts/bajar-letras.ts (next/font/local)").toEqual([]);
  });

  it("el detector ve un import de verdad y no un comentario", () => {
    expect(IMPORTA_GOOGLE.test('import { Geist } from "next/font/google";')).toBe(true);
    expect(IMPORTA_GOOGLE.test('import {\n  Geist,\n  Inter,\n} from "next/font/google";')).toBe(true);
    expect(IMPORTA_GOOGLE.test('const f = require("next/font/google");')).toBe(true);
    expect(IMPORTA_GOOGLE.test('// antes: `import { Geist } from "next/font/google"`')).toBe(false);
  });

  it("cada archivo que letras.ts nombra existe y es un woff2, y no sobra ninguno", () => {
    const nombrados = [...fuente().matchAll(/path: "\.\/([^"]+)"/g)].map((m) => m[1]);
    expect(nombrados.length, "letras.ts no nombra ningún archivo").toBeGreaterThan(0);
    for (const rel of new Set(nombrados)) {
      const abs = path.join(RAIZ, "app", "fonts", rel);
      expect(fs.existsSync(abs), `falta app/fonts/${rel}`).toBe(true);
      expect(fs.readFileSync(abs).subarray(0, 4).toString("latin1"), `app/fonts/${rel} no es un woff2`).toBe("wOF2");
    }
    const enDisco = archivos(path.join(RAIZ, "app", "fonts"), /\.woff2$/).map((f) =>
      path.relative(path.join(RAIZ, "app", "fonts"), f).split(path.sep).join("/"),
    );
    expect(enDisco.filter((f) => !nombrados.includes(f)), "woff2 que nadie declara").toEqual([]);
  });

  it("ninguna llamada usa la opción variable de next/font: las variables van en letras.css", () => {
    /* La trampa (2026-12-04): con Turbopack, el build de producción, la variable de next/font/local sale con el nombre
       de la CONSTANTE («geistSans») y no con la font-family declarada; apunta a una familia que no existe y todo cae al
       respaldo. Con webpack, el dev, sale bien: nadie lo vería hasta producción. */
    expect(fuente()).not.toMatch(/\bvariable:/);
    expect(fuente(), "un respaldo de next/font se llamaría como la constante, no como la letra").not.toMatch(
      /adjustFontFallback: (?!false)/,
    );
    expect([...fuente().matchAll(/localFont\(\{/g)].length).toBe([...fuente().matchAll(/adjustFontFallback: false/g)].length);
  });

  it("la raíz carga las letras, y las letras cargan sus variables", () => {
    /* La edición que lo pone en rojo: borrar `import "./fonts/letras"` de app/layout.tsx al limpiar (no usa nada a la
       vista: las constantes no las lee nadie) o el `import "./letras.css"` de letras.ts. tsc, eslint, el build y el
       resto de las pruebas siguen en verde, y en producción toda la app sale con la letra del sistema. */
    const layout = fs.readFileSync(path.join(RAIZ, "app", "layout.tsx"), "utf8");
    expect(layout, "app/layout.tsx no carga las letras").toMatch(/^import "\.\/fonts\/letras";\r?$/m);
    expect(fuente(), "letras.ts no carga sus variables").toMatch(/^import "\.\/letras\.css";\r?$/m);
    const css = fs.readFileSync(path.join(RAIZ, "app", "fonts", "letras.css"), "utf8");
    const body = /^body \{([^}]*)\}/m.exec(css)?.[1] ?? "";
    expect([...body.matchAll(/--font-[\w-]+(?=:)/g)].length, "las seis variables van en body").toBe(6);
  });

  it("cada variable apunta a una letra declarada y a su respaldo", () => {
    const css = fs.readFileSync(path.join(RAIZ, "app", "fonts", "letras.css"), "utf8");
    const variables = Object.fromEntries(
      [...css.matchAll(/(--font-[\w-]+):\s*"([^"]+)",\s*"([^"]+)";/g)].map((m) => [m[1], [m[2], m[3]]]),
    );
    expect(Object.keys(variables).sort()).toEqual(
      [
        "--font-geist-mono",
        "--font-geist-sans",
        "--font-jakarta",
        "--font-jetbrains-mono",
        "--font-montserrat",
        "--font-open-sans",
      ].sort(),
    );
    const familias = new Set([...fuente().matchAll(/prop: "font-family", value: "([^"]+)"/g)].map((m) => m[1]));
    const respaldos = new Set([...css.matchAll(/font-family:\s*"([^"]+)";\s*src:\s*local\("Arial"\)/g)].map((m) => m[1]));
    for (const [variable, [letra, respaldo]] of Object.entries(variables)) {
      expect(familias.has(letra), `${variable} apunta a «${letra}», que letras.ts no declara`).toBe(true);
      expect(respaldo, `${variable}: el respaldo`).toBe(`${letra} Fallback`);
      expect(respaldos.has(respaldo), `falta la @font-face de «${respaldo}» en letras.css`).toBe(true);
    }
  });
});

describe("scripts/bajar-letras.ts lee la respuesta de Google", () => {
  const CSS = `/* cyrillic */
@font-face {
  font-family: 'Plus Jakarta Sans';
  font-style: normal;
  font-weight: 400;
  font-display: swap;
  src: url(https://fonts.gstatic.com/s/x/cyr.woff2) format('woff2');
  unicode-range: U+0400-045F;
}
/* latin */
@font-face {
  font-family: 'Plus Jakarta Sans';
  font-style: normal;
  font-weight: 400;
  font-display: swap;
  src: url(https://fonts.gstatic.com/s/x/lat.woff2) format('woff2');
  unicode-range: U+0000-00FF, U+20AC;
}
/* cyrillic */
@font-face {
  font-family: 'Plus Jakarta Sans';
  font-style: normal;
  font-weight: 700;
  font-display: swap;
  src: url(https://fonts.gstatic.com/s/x/cyr.woff2) format('woff2');
  unicode-range: U+0400-045F;
}
/* latin */
@font-face {
  font-family: 'Plus Jakarta Sans';
  font-style: normal;
  font-weight: 700;
  font-display: swap;
  src: url(https://fonts.gstatic.com/s/x/lat.woff2) format('woff2');
  unicode-range: U+0000-00FF, U+20AC;
}`;

  it("agrupa por subconjunto en el orden de Google, con un archivo por estilo y todos los pesos", () => {
    const grupos = agruparPorSubconjunto(leerCaras(CSS));
    expect(grupos.map((g) => g.nombre)).toEqual(["cyrillic", "latin"]);
    expect(grupos[1].rango).toBe("U+0000-00FF, U+20AC");
    expect([...grupos[1].archivos]).toEqual([["normal", "https://fonts.gstatic.com/s/x/lat.woff2"]]);
    expect(grupos[1].caras.map((c) => c.peso)).toEqual(["400", "700"]);
    expect(grupos[1].caras[0].familia).toBe("Plus Jakarta Sans");
  });

  it("copia el font-stretch de una letra con eje de ancho y frena ante una propiedad que no conoce", () => {
    /* Open Sans trae `font-stretch: 100%` en cada cara: la primera versión del script no lo copiaba (lo cazó la
       comparación del CSS construido antes y después, 2026-12-04). */
    const conAncho = CSS.replace(/font-weight: (\d+);/g, "font-weight: $1;\n  font-stretch: 100%;");
    expect(agruparPorSubconjunto(leerCaras(conAncho)).map((g) => g.estiramiento)).toEqual(["100%", "100%"]);
    expect(agruparPorSubconjunto(leerCaras(CSS)).map((g) => g.estiramiento)).toEqual([null, null]);
    expect(() => leerCaras(CSS.replace("font-display: swap;", "font-display: swap;\n  size-adjust: 90%;"))).toThrow(
      /size-adjust/,
    );
  });

  it("se niega si el latin no viene al final (es el que gana donde los rangos se pisan)", () => {
    const alReves = CSS.split("/* latin */").join("/* zz */").split("/* cyrillic */").join("/* latin */");
    expect(() => agruparPorSubconjunto(leerCaras(alReves))).toThrow(/latin/);
  });
});
