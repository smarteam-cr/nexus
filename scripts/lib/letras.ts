/**
 * scripts/lib/letras.ts — lo puro de scripts/bajar-letras.ts: qué letras usa Nexus, cómo se lee la respuesta css2 de
 * Google y cómo se escribe app/fonts/letras.ts. Vive aparte para que lo pruebe lib/ui/letras-en-el-repo.test.ts.
 */

export type Familia = {
  /** El nombre de la familia en Google y en la @font-face. */
  nombre: string;
  /** La carpeta bajo app/fonts/. */
  carpeta: string;
  /** El nombre de la constante del subconjunto latin en app/fonts/letras.ts. */
  constante: string;
  variable: string;
  /** Solo la letra de la app se precarga: la de los documentos la pide la página que la usa. */
  precarga: boolean;
  /** Lo que va después de `family=` en la dirección css2: los ejes y pesos, como los pedía next/font/google. */
  css2: string;
  /** Para qué está, en el comentario del archivo generado. */
  nota: string;
};

/** Las seis letras, con los mismos pesos, estilos y variables que tenían con next/font/google. */
export const FAMILIAS: Familia[] = [
  {
    nombre: "Geist",
    carpeta: "geist",
    constante: "geistSans",
    variable: "--font-geist-sans",
    precarga: true,
    css2: "Geist:wght@100..900",
    nota: "La letra de la app (variable, del 100 al 900). Se precarga en todas las páginas.",
  },
  {
    nombre: "Geist Mono",
    carpeta: "geist-mono",
    constante: "geistMono",
    variable: "--font-geist-mono",
    precarga: true,
    css2: "Geist+Mono:wght@100..900",
    nota: "La monoespaciada de la app (variable, del 100 al 900).",
  },
  {
    nombre: "Montserrat",
    carpeta: "montserrat",
    constante: "montserrat",
    variable: "--font-montserrat",
    precarga: false,
    css2: "Montserrat:ital,wght@0,400;0,500;0,600;0,700;1,400;1,500;1,600;1,700",
    nota:
      "Las páginas externas de error y de acceso. Sin precarga (C-15, 2026-09-04): el layout raíz declara las letras\n" +
      "para toda la app, y con precarga cada página interna bajaba archivos que no usa.",
  },
  {
    nombre: "Open Sans",
    carpeta: "open-sans",
    constante: "openSans",
    variable: "--font-open-sans",
    precarga: false,
    css2: "Open+Sans:wght@400;500;600;700",
    nota: "Del sistema de diseño del kickoff anterior al retema. Sin precarga (C-15).",
  },
  {
    nombre: "Plus Jakarta Sans",
    carpeta: "plus-jakarta-sans",
    constante: "jakarta",
    variable: "--font-jakarta",
    precarga: false,
    css2: "Plus+Jakarta+Sans:wght@300;400;500;600;700;800",
    nota:
      "La familia única de los documentos que ve el cliente (retema 2026-07): business case, kickoff, desarrollo,\n" +
      "web. La usan `.stl` y `.kickoff-landing` por var(--font-jakarta). Sin precarga (C-15).",
  },
  {
    nombre: "JetBrains Mono",
    carpeta: "jetbrains-mono",
    constante: "jetbrainsMono",
    variable: "--font-jetbrains-mono",
    precarga: false,
    css2: "JetBrains+Mono:wght@400;500",
    nota:
      "Los datos técnicos del aspecto editorial del motor de documentos (2026-12-04, el diseño de la integración):\n" +
      "las llaves, las cifras y los mensajes de ejemplo. Solo `.stl.stl-editorial` la usa. Sin precarga.",
  },
];

/** El navegador con el que pedía next/font/google: a este Google le sirve woff2. */
export const NAVEGADOR =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/104.0.0.0 Safari/537.36";

export const urlCss2 = (f: Familia) => `https://fonts.googleapis.com/css2?family=${f.css2}&display=swap`;

export type Cara = {
  subconjunto: string;
  familia: string;
  estilo: string;
  peso: string;
  /** `font-stretch`: solo lo trae una letra con eje de ancho (Open Sans, `100%`). */
  estiramiento: string | null;
  url: string;
  rango: string;
};

/** Lo que trae una @font-face de Google. Una propiedad nueva frena el script: copiarla a medias cambiaría la letra. */
const PROPIEDADES_CONOCIDAS = new Set([
  "font-family",
  "font-style",
  "font-weight",
  "font-stretch",
  "font-display",
  "src",
  "unicode-range",
]);

/** Lee las @font-face de una respuesta css2 de Google: cada una va debajo de un comentario con su subconjunto. */
export function leerCaras(css: string): Cara[] {
  const caras: Cara[] = [];
  for (const m of css.matchAll(/\/\*\s*([\w-]+)\s*\*\/\s*@font-face\s*\{([^}]*)\}/g)) {
    const [, subconjunto, cuerpo] = m;
    const desconocida = cuerpo
      .split(";")
      .map((d) => d.trim())
      .filter(Boolean)
      .map((d) => d.slice(0, d.indexOf(":")).trim())
      .find((p) => !PROPIEDADES_CONOCIDAS.has(p));
    if (desconocida) throw new Error(`Una @font-face de «${subconjunto}» trae «${desconocida}»: sumarla a la llamada`);
    const valor = (prop: string) => {
      const v = new RegExp(`${prop}:\\s*([^;]+);`).exec(cuerpo)?.[1]?.trim();
      if (!v) throw new Error(`Una @font-face de «${subconjunto}» no trae ${prop}`);
      return v;
    };
    const url = /src:\s*url\(([^)]+)\)\s*format\('woff2'\)/.exec(cuerpo)?.[1];
    if (!url) throw new Error(`Una @font-face de «${subconjunto}» no trae un woff2`);
    caras.push({
      subconjunto,
      familia: valor("font-family").replace(/['"]/g, ""),
      estilo: valor("font-style"),
      peso: valor("font-weight"),
      estiramiento: /font-stretch:\s*([^;]+);/.exec(cuerpo)?.[1]?.trim() ?? null,
      url,
      rango: valor("unicode-range"),
    });
  }
  return caras;
}

export type Subconjunto = {
  nombre: string;
  rango: string;
  estiramiento: string | null;
  archivos: Map<string, string>;
  caras: Cara[];
};

/**
 * Agrupa las caras por subconjunto, en el orden de Google. El orden importa: donde dos rangos se pisan (U+0304,
 * U+0308…) gana la @font-face declarada después, y Google pone el latin al final.
 */
export function agruparPorSubconjunto(caras: Cara[]): Subconjunto[] {
  const grupos = new Map<string, Subconjunto>();
  for (const c of caras) {
    let g = grupos.get(c.subconjunto);
    if (!g) {
      g = { nombre: c.subconjunto, rango: c.rango, estiramiento: c.estiramiento, archivos: new Map(), caras: [] };
      grupos.set(c.subconjunto, g);
    }
    if (g.rango !== c.rango) throw new Error(`«${c.subconjunto}» trae dos unicode-range distintos`);
    if (g.estiramiento !== c.estiramiento) throw new Error(`«${c.subconjunto}» trae dos font-stretch distintos`);
    const previo = g.archivos.get(c.estilo);
    if (previo && previo !== c.url) throw new Error(`«${c.subconjunto}» ${c.estilo} trae más de un archivo`);
    g.archivos.set(c.estilo, c.url);
    g.caras.push(c);
  }
  const lista = [...grupos.values()];
  if (lista.at(-1)?.nombre !== "latin") throw new Error("Google ya no pone el latin al final: revisar el orden");
  return lista;
}

export const archivoDe = (subconjunto: string, estilo: string) =>
  `${subconjunto}${estilo === "italic" ? "-italic" : ""}.woff2`;

const camello = (s: string) => s.replace(/(?:^|-)(\w)/g, (_, l: string) => l.toUpperCase());

/**
 * Una llamada a localFont por subconjunto. Ninguna lleva `variable` ni respaldo: con Turbopack (el build de
 * producción) la variable sale con el nombre de la CONSTANTE («geistSans») y no con la font-family declarada, así que
 * apuntaría a una familia que no existe y todo caería al respaldo; con webpack (el dev) sale bien, y nada lo avisaría.
 * Las variables y los respaldos los pone app/fonts/letras.css. Solo se precarga el latin de la letra de la app.
 */
function llamada(f: Familia, s: Subconjunto, esLatin: boolean): string {
  const nombre = esLatin ? f.constante : `${f.constante}${camello(s.nombre)}`;
  const src = s.caras
    .map((c) => `    { path: "./${f.carpeta}/${archivoDe(s.nombre, c.estilo)}", weight: "${c.peso}", style: "${c.estilo}" },`)
    .join("\n");
  const opciones = [
    `  src: [\n${src}\n  ],`,
    `  display: "swap",`,
    ...(esLatin && f.precarga ? [] : [`  preload: false,`]),
    `  adjustFontFallback: false,`,
    `  declarations: [`,
    `    { prop: "font-family", value: "${f.nombre}" },`,
    `    { prop: "unicode-range", value: "${s.rango}" },`,
    ...(s.estiramiento ? [`    { prop: "font-stretch", value: "${s.estiramiento}" },`] : []),
    `  ],`,
  ];
  return `export const ${nombre} = localFont({\n${opciones.join("\n")}\n});`;
}

const AVISO = `GENERADO por scripts/bajar-letras.ts: no se edita a mano. Para sumar una letra, un peso o un estilo, se cambia
 * scripts/lib/letras.ts y se vuelve a correr \`npx tsx scripts/bajar-letras.ts\`.`;

/** El texto de app/fonts/letras.ts. */
export function generarModulo(familias: Array<{ familia: Familia; subconjuntos: Subconjunto[] }>): string {
  const bloques = familias.map(({ familia: f, subconjuntos }) => {
    const nota = f.nota.split("\n").map((l) => `// ${l}`).join("\n");
    const llamadas = subconjuntos.map((s, i) => llamada(f, s, i === subconjuntos.length - 1));
    return `// ── ${f.nombre}: ${subconjuntos.map((s) => s.nombre).join(", ")}\n${nota}\n${llamadas.join("\n\n")}`;
  });
  return `/*
 * ${AVISO}
 *
 * Las letras de Nexus, servidas desde el repo con next/font/local: el build no sale a internet a buscarlas. Una
 * llamada por subconjunto de Google, todas con la font-family de la letra y su unicode-range (next/font/local no sabe
 * poner uno por archivo), en el orden de Google: donde dos rangos se pisan gana la @font-face de después, y el latin va
 * al final. next/font pone las @font-face y la precarga; las seis variables y los respaldos medidos contra Arial
 * los pone ./letras.css (ver \`llamada\` en scripts/lib/letras.ts: por qué no la opción \`variable\`). Las constantes no
 * las lee nadie: el import de next/font es de CSS y entra igual. Licencia de todas: SIL Open Font License 1.1.
 */
import localFont from "next/font/local";
import "./letras.css";

${bloques.join("\n\n")}
`;
}

/** Las métricas del respaldo contra Arial, las mismas que calculaba next/font/google (ascent, descent, line-gap, size). */
export type Respaldo = { ascentOverride: string; descentOverride: string; lineGapOverride: string; sizeAdjust: string };

/** El texto de app/fonts/letras.css: un respaldo por familia y las seis variables, como las ponía next/font/google. */
export function generarCss(familias: Array<{ familia: Familia; respaldo: Respaldo }>): string {
  const respaldos = familias.map(
    ({ familia: f, respaldo: r }) => `@font-face {
  font-family: "${f.nombre} Fallback";
  src: local("Arial");
  ascent-override: ${r.ascentOverride};
  descent-override: ${r.descentOverride};
  line-gap-override: ${r.lineGapOverride};
  size-adjust: ${r.sizeAdjust};
}`,
  );
  const variables = familias.map(({ familia: f }) => `  ${f.variable}: "${f.nombre}", "${f.nombre} Fallback";`);
  return `/*
 * ${AVISO}
 *
 * El respaldo de cada letra mientras carga (Arial con las medidas corregidas para que el texto no salte) y las seis
 * variables que usa el CSS de la app y de los documentos. Las @font-face de las letras las pone app/fonts/letras.ts.
 */
${respaldos.join("\n\n")}

body {
${variables.join("\n")}
}
`;
}
