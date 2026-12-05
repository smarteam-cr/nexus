/**
 * lib/ui/page-shell-coverage.test.ts — el registro de contenedores es EXHAUSTIVO
 * y VERAZ: toda ruta de app/(shell) está declarada, y las declaradas con `shell`
 * de verdad importan esa constante (una declaración que miente falla).
 */
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { RAIZ } from "./scan-source";
import { PAGE_SHELL_COVERAGE } from "./page-shell-coverage";

const BASE = path.join("app", "(shell)");

function rutasConPage(dir: string, acc: string[] = []): string[] {
  const abs = path.join(RAIZ, dir);
  for (const e of fs.readdirSync(abs, { withFileTypes: true })) {
    if (e.isDirectory()) rutasConPage(path.join(dir, e.name), acc);
    else if (e.name === "page.tsx") acc.push(dir);
  }
  return acc;
}

const norm = (s: string) => s.split(path.sep).join("/");
const RUTAS = rutasConPage(BASE).map((d) => norm(d).replace("app/(shell)/", "").replace("app/(shell)", ""));

describe("cobertura de contenedores (page-shell)", () => {
  it("toda ruta está declarada (una página nueva obliga a decidir su contenedor)", () => {
    const sinDeclarar = RUTAS.filter((r) => !(r in PAGE_SHELL_COVERAGE));
    expect(
      sinDeclarar,
      `Rutas sin declarar en PAGE_SHELL_COVERAGE (elegí un SHELL_* de lib/ui/page-shell ` +
        `o declarála custom con la razón):\n${sinDeclarar.join("\n")}`,
    ).toEqual([]);
  });

  it("no hay declaraciones huérfanas (rutas borradas salen del registro)", () => {
    const huerfanas = Object.keys(PAGE_SHELL_COVERAGE).filter((r) => !RUTAS.includes(r));
    expect(huerfanas, `Declaraciones sin ruta:\n${huerfanas.join("\n")}`).toEqual([]);
  });

  it("las rutas declaradas con `shell` importan ESA constante en su page.tsx", () => {
    const mentirosas: string[] = [];
    for (const [ruta, decl] of Object.entries(PAGE_SHELL_COVERAGE)) {
      if (!("shell" in decl)) continue;
      const src = fs.readFileSync(path.join(RAIZ, BASE, ...ruta.split("/"), "page.tsx"), "utf8");
      if (!src.includes(decl.shell)) mentirosas.push(`${ruta} (declara ${decl.shell})`);
    }
    expect(
      mentirosas,
      `Declaración y código no coinciden — el page.tsx no usa la constante declarada:\n${mentirosas.join("\n")}`,
    ).toEqual([]);
  });
});

describe("C-15: el shell no exporta `revalidate`, y las fuentes de landing no se precargan en la app", () => {
  /**
   * Toda página de app/(shell) es DINÁMICA: el layout lee la cookie del tema y cada page llama a
   * un `require…User`. Un `export const revalidate = N` ahí no cachea nada — solo promete algo
   * que Next ignora, y el próximo que lo lea cree que la página se sirve cacheada. Cinco páginas
   * lo tenían (medido el 2026-09-04). Y el layout raíz declara tres familias de landing que
   * ninguna página interna usa: con el default, Next precargaba sus archivos en TODAS.
   */
  it("ninguna page.tsx de app/(shell) exporta revalidate", () => {
    /* La edición que lo pone en rojo: volver a poner `export const revalidate = 60` en una page
       del shell «para que cachee» — no cachea, y miente. */
    const conRevalidate = RUTAS.map((r) => path.join(BASE, r, "page.tsx"))
      .filter((f) => /^export const revalidate\b/m.test(fs.readFileSync(path.join(RAIZ, f), "utf8")))
      .map(norm);
    expect(RUTAS.length, "la guarda no está mirando ninguna página").toBeGreaterThan(20);
    expect(conRevalidate, "revalidate en una ruta dinámica: no aplica y engaña al que lo lee").toEqual([]);
  });

  it("las familias de los documentos llevan preload: false; Geist (la de la app) no", () => {
    /* La edición que lo pone en rojo: sacar `preload: false` de una familia «porque la landing
       la usa» — la landing la sigue pidiendo igual; lo que vuelve es la precarga en toda la app.
       Desde el 2026-12-04 las letras se declaran en app/fonts/letras.ts (generado por
       scripts/bajar-letras.ts, con next/font/local): se mira la llamada del latin de cada familia,
       que es la que precargaría. Las de los otros subconjuntos nacen sin precarga. */
    const src = fs.readFileSync(path.join(RAIZ, "app/fonts/letras.ts"), "utf8");
    const bloque = (constante: string) => {
      const i = src.indexOf(`export const ${constante} = localFont(`);
      expect(i, `${constante} salió de app/fonts/letras.ts`).toBeGreaterThan(-1);
      return src.slice(i, src.indexOf("});", i));
    };
    for (const familia of ["montserrat", "openSans", "jakarta", "jetbrainsMono"]) {
      expect(bloque(familia), `${familia} se precarga en toda la app`).toContain("preload: false");
    }
    for (const familia of ["geistSans", "geistMono"]) {
      expect(bloque(familia), `${familia} es de la app: sí se precarga`).not.toContain("preload: false");
    }
    /* Y nada más: una llamada de otro subconjunto (cirílico, vietnamita, símbolos…) sin `preload: false`
       sumaría su archivo a la precarga de cada pantalla. Exactamente dos, y son el latin de Geist y de Geist Mono. */
    const precargadas = [...src.matchAll(/export const (\w+) = localFont\(\{([\s\S]*?)\r?\n\}\);/g)]
      .filter((m) => !m[2].includes("preload: false"))
      .map((m) => `${m[1]} ${/path: "\.\/([^"]+)"/.exec(m[2])?.[1]}`);
    expect(precargadas).toEqual(["geistSans geist/latin.woff2", "geistMono geist-mono/latin.woff2"]);
  });
});

describe("D-01: las páginas FUERA de app/(shell) están declaradas, con el motivo escrito", () => {
  /**
   * Los registros de cobertura (page-shell, skeleton) solo miran app/(shell). Todo lo que vive
   * afuera queda sin dueño: así sobrevivió /portal meses sin que nada lo enlazara, con un botón
   * que posteaba a un logout inexistente, y así el retiro de las etapas dejó pantallas huérfanas
   * que seguían siendo alcanzables. Este censo es la lista cerrada: una página nueva fuera del
   * shell se declara acá con su porqué, o es un rojo.
   *
   * ⚠ Las cuatro de «existente al 2026-09-04» NO se auditaron en D-01 (el ítem era /portal):
   * quedan declaradas tal como están para que el censo sea honesto, no como aval.
   */
  const FUERA_DEL_SHELL: Record<string, string> = {
    "app/page.tsx": "la raíz: entrada de la app (login) y redirección al shell",
    "app/contenido/page.tsx": "existente al 2026-09-04 — no se auditó su enlace en D-01",
    "app/dashboard/page.tsx": "existente al 2026-09-04 — no se auditó su enlace en D-01",
    "app/exito-cliente/page.tsx": "existente al 2026-09-04 — no se auditó su enlace en D-01",
    "app/icp/page.tsx": "existente al 2026-09-04 — no se auditó su enlace en D-01",
    "app/print/canvas/[clientId]/[canvasId]/page.tsx": "el render de un canvas para el PDF (puppeteer)",
    "app/print/doc/[type]/[id]/page.tsx": "el render unificado de documentos para el PDF (puppeteer)",
    // Trivias (2026-11-19): el teléfono del jugador, sin menú. Pide usuario interno en la página (no el permiso de
    // Trivias: juega cualquiera del equipo). Ver DECISIONS «Trivias».
    "app/(juego)/trivia/play/page.tsx": "el teléfono del jugador de una trivia: escribe el código de la partida",
    "app/(juego)/trivia/play/[code]/page.tsx": "el teléfono del jugador de una trivia: la partida en vivo, sin menú",
    // El conector de Claude (2026-12-03): la pantalla de permiso de OAuth, que Claude abre en el navegador fuera del menú.
    // Pide el login (middleware.ts) y la celda del conector en la página. Ver docs/plan-conector-claude.md › 2.2.
    "app/oauth/authorize/page.tsx": "la pantalla de permiso del conector de Claude: «Claude quiere trabajar en Nexus con tu usuario»",
  };

  function paginasFueraDelShell(dir: string, acc: string[] = []): string[] {
    for (const e of fs.readdirSync(path.join(RAIZ, dir), { withFileTypes: true })) {
      const rel = norm(path.join(dir, e.name));
      if (e.isDirectory()) {
        if (rel === "app/(shell)" || rel === "app/api" || rel === "app/external") continue;
        paginasFueraDelShell(rel, acc);
      } else if (e.name === "page.tsx") {
        acc.push(rel);
      }
    }
    return acc;
  }

  it("ninguna página fuera del shell sin declarar — /portal no vuelve sin decir para qué", () => {
    /* La edición que lo pone en rojo: crear app/portal/page.tsx (o cualquier page.tsx fuera del
       shell) sin sumarla acá con su motivo. */
    const reales = paginasFueraDelShell("app").sort();
    expect(reales.length, "el censo no está mirando nada").toBeGreaterThan(3);
    const sinDeclarar = reales.filter((r) => !(r in FUERA_DEL_SHELL));
    expect(sinDeclarar, "páginas fuera de app/(shell) que nadie declaró (¿quién las enlaza?)").toEqual([]);
    const huerfanas = Object.keys(FUERA_DEL_SHELL).filter((r) => !reales.includes(r));
    expect(huerfanas, "entradas del censo que ya no existen: borralas").toEqual([]);
    for (const [ruta, motivo] of Object.entries(FUERA_DEL_SHELL)) {
      expect(motivo.trim().length, `${ruta} sin motivo`).toBeGreaterThan(10);
    }
  });

  it("y lo que D-01 borró no está: /portal, su botón de cambiar cuenta y el LoginForm huérfano", () => {
    for (const ido of ["app/portal", "app/LoginForm.tsx"]) {
      expect(fs.existsSync(path.join(RAIZ, ido)), `${ido} volvió`).toBe(false);
    }
  });
});
