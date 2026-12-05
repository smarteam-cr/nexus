/*
 * GENERADO por scripts/bajar-letras.ts: no se edita a mano. Para sumar una letra, un peso o un estilo, se cambia
 * scripts/lib/letras.ts y se vuelve a correr `npx tsx scripts/bajar-letras.ts`.
 *
 * Las letras de Nexus, servidas desde el repo con next/font/local: el build no sale a internet a buscarlas. Una
 * llamada por subconjunto de Google, todas con la font-family de la letra y su unicode-range (next/font/local no sabe
 * poner uno por archivo), en el orden de Google: donde dos rangos se pisan gana la @font-face de después, y el latin va
 * al final. next/font pone las @font-face y la precarga; las seis variables y los respaldos medidos contra Arial
 * los pone ./letras.css (ver `llamada` en scripts/lib/letras.ts: por qué no la opción `variable`). Las constantes no
 * las lee nadie: el import de next/font es de CSS y entra igual. Licencia de todas: SIL Open Font License 1.1.
 */
import localFont from "next/font/local";
import "./letras.css";

// ── Geist: cyrillic-ext, cyrillic, vietnamese, latin-ext, latin
// La letra de la app (variable, del 100 al 900). Se precarga en todas las páginas.
export const geistSansCyrillicExt = localFont({
  src: [
    { path: "./geist/cyrillic-ext.woff2", weight: "100 900", style: "normal" },
  ],
  display: "swap",
  preload: false,
  adjustFontFallback: false,
  declarations: [
    { prop: "font-family", value: "Geist" },
    { prop: "unicode-range", value: "U+0460-052F, U+1C80-1C8A, U+20B4, U+2DE0-2DFF, U+A640-A69F, U+FE2E-FE2F" },
  ],
});

export const geistSansCyrillic = localFont({
  src: [
    { path: "./geist/cyrillic.woff2", weight: "100 900", style: "normal" },
  ],
  display: "swap",
  preload: false,
  adjustFontFallback: false,
  declarations: [
    { prop: "font-family", value: "Geist" },
    { prop: "unicode-range", value: "U+0301, U+0400-045F, U+0490-0491, U+04B0-04B1, U+2116" },
  ],
});

export const geistSansVietnamese = localFont({
  src: [
    { path: "./geist/vietnamese.woff2", weight: "100 900", style: "normal" },
  ],
  display: "swap",
  preload: false,
  adjustFontFallback: false,
  declarations: [
    { prop: "font-family", value: "Geist" },
    { prop: "unicode-range", value: "U+0102-0103, U+0110-0111, U+0128-0129, U+0168-0169, U+01A0-01A1, U+01AF-01B0, U+0300-0301, U+0303-0304, U+0308-0309, U+0323, U+0329, U+1EA0-1EF9, U+20AB" },
  ],
});

export const geistSansLatinExt = localFont({
  src: [
    { path: "./geist/latin-ext.woff2", weight: "100 900", style: "normal" },
  ],
  display: "swap",
  preload: false,
  adjustFontFallback: false,
  declarations: [
    { prop: "font-family", value: "Geist" },
    { prop: "unicode-range", value: "U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+0304, U+0308, U+0329, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C4, U+2113, U+2C60-2C7F, U+A720-A7FF" },
  ],
});

export const geistSans = localFont({
  src: [
    { path: "./geist/latin.woff2", weight: "100 900", style: "normal" },
  ],
  display: "swap",
  adjustFontFallback: false,
  declarations: [
    { prop: "font-family", value: "Geist" },
    { prop: "unicode-range", value: "U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD" },
  ],
});

// ── Geist Mono: cyrillic-ext, cyrillic, symbols2, vietnamese, latin-ext, latin
// La monoespaciada de la app (variable, del 100 al 900).
export const geistMonoCyrillicExt = localFont({
  src: [
    { path: "./geist-mono/cyrillic-ext.woff2", weight: "100 900", style: "normal" },
  ],
  display: "swap",
  preload: false,
  adjustFontFallback: false,
  declarations: [
    { prop: "font-family", value: "Geist Mono" },
    { prop: "unicode-range", value: "U+0460-052F, U+1C80-1C8A, U+20B4, U+2DE0-2DFF, U+A640-A69F, U+FE2E-FE2F" },
  ],
});

export const geistMonoCyrillic = localFont({
  src: [
    { path: "./geist-mono/cyrillic.woff2", weight: "100 900", style: "normal" },
  ],
  display: "swap",
  preload: false,
  adjustFontFallback: false,
  declarations: [
    { prop: "font-family", value: "Geist Mono" },
    { prop: "unicode-range", value: "U+0301, U+0400-045F, U+0490-0491, U+04B0-04B1, U+2116" },
  ],
});

export const geistMonoSymbols2 = localFont({
  src: [
    { path: "./geist-mono/symbols2.woff2", weight: "100 900", style: "normal" },
  ],
  display: "swap",
  preload: false,
  adjustFontFallback: false,
  declarations: [
    { prop: "font-family", value: "Geist Mono" },
    { prop: "unicode-range", value: "U+2000-2001, U+2004-2008, U+200A, U+23B8-23BD, U+2500-259F" },
  ],
});

export const geistMonoVietnamese = localFont({
  src: [
    { path: "./geist-mono/vietnamese.woff2", weight: "100 900", style: "normal" },
  ],
  display: "swap",
  preload: false,
  adjustFontFallback: false,
  declarations: [
    { prop: "font-family", value: "Geist Mono" },
    { prop: "unicode-range", value: "U+0102-0103, U+0110-0111, U+0128-0129, U+0168-0169, U+01A0-01A1, U+01AF-01B0, U+0300-0301, U+0303-0304, U+0308-0309, U+0323, U+0329, U+1EA0-1EF9, U+20AB" },
  ],
});

export const geistMonoLatinExt = localFont({
  src: [
    { path: "./geist-mono/latin-ext.woff2", weight: "100 900", style: "normal" },
  ],
  display: "swap",
  preload: false,
  adjustFontFallback: false,
  declarations: [
    { prop: "font-family", value: "Geist Mono" },
    { prop: "unicode-range", value: "U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+0304, U+0308, U+0329, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C4, U+2113, U+2C60-2C7F, U+A720-A7FF" },
  ],
});

export const geistMono = localFont({
  src: [
    { path: "./geist-mono/latin.woff2", weight: "100 900", style: "normal" },
  ],
  display: "swap",
  adjustFontFallback: false,
  declarations: [
    { prop: "font-family", value: "Geist Mono" },
    { prop: "unicode-range", value: "U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD" },
  ],
});

// ── Montserrat: cyrillic-ext, cyrillic, vietnamese, latin-ext, latin
// Las páginas externas de error y de acceso. Sin precarga (C-15, 2026-09-04): el layout raíz declara las letras
// para toda la app, y con precarga cada página interna bajaba archivos que no usa.
export const montserratCyrillicExt = localFont({
  src: [
    { path: "./montserrat/cyrillic-ext-italic.woff2", weight: "400", style: "italic" },
    { path: "./montserrat/cyrillic-ext-italic.woff2", weight: "500", style: "italic" },
    { path: "./montserrat/cyrillic-ext-italic.woff2", weight: "600", style: "italic" },
    { path: "./montserrat/cyrillic-ext-italic.woff2", weight: "700", style: "italic" },
    { path: "./montserrat/cyrillic-ext.woff2", weight: "400", style: "normal" },
    { path: "./montserrat/cyrillic-ext.woff2", weight: "500", style: "normal" },
    { path: "./montserrat/cyrillic-ext.woff2", weight: "600", style: "normal" },
    { path: "./montserrat/cyrillic-ext.woff2", weight: "700", style: "normal" },
  ],
  display: "swap",
  preload: false,
  adjustFontFallback: false,
  declarations: [
    { prop: "font-family", value: "Montserrat" },
    { prop: "unicode-range", value: "U+0460-052F, U+1C80-1C8A, U+20B4, U+2DE0-2DFF, U+A640-A69F, U+FE2E-FE2F" },
  ],
});

export const montserratCyrillic = localFont({
  src: [
    { path: "./montserrat/cyrillic-italic.woff2", weight: "400", style: "italic" },
    { path: "./montserrat/cyrillic-italic.woff2", weight: "500", style: "italic" },
    { path: "./montserrat/cyrillic-italic.woff2", weight: "600", style: "italic" },
    { path: "./montserrat/cyrillic-italic.woff2", weight: "700", style: "italic" },
    { path: "./montserrat/cyrillic.woff2", weight: "400", style: "normal" },
    { path: "./montserrat/cyrillic.woff2", weight: "500", style: "normal" },
    { path: "./montserrat/cyrillic.woff2", weight: "600", style: "normal" },
    { path: "./montserrat/cyrillic.woff2", weight: "700", style: "normal" },
  ],
  display: "swap",
  preload: false,
  adjustFontFallback: false,
  declarations: [
    { prop: "font-family", value: "Montserrat" },
    { prop: "unicode-range", value: "U+0301, U+0400-045F, U+0490-0491, U+04B0-04B1, U+2116" },
  ],
});

export const montserratVietnamese = localFont({
  src: [
    { path: "./montserrat/vietnamese-italic.woff2", weight: "400", style: "italic" },
    { path: "./montserrat/vietnamese-italic.woff2", weight: "500", style: "italic" },
    { path: "./montserrat/vietnamese-italic.woff2", weight: "600", style: "italic" },
    { path: "./montserrat/vietnamese-italic.woff2", weight: "700", style: "italic" },
    { path: "./montserrat/vietnamese.woff2", weight: "400", style: "normal" },
    { path: "./montserrat/vietnamese.woff2", weight: "500", style: "normal" },
    { path: "./montserrat/vietnamese.woff2", weight: "600", style: "normal" },
    { path: "./montserrat/vietnamese.woff2", weight: "700", style: "normal" },
  ],
  display: "swap",
  preload: false,
  adjustFontFallback: false,
  declarations: [
    { prop: "font-family", value: "Montserrat" },
    { prop: "unicode-range", value: "U+0102-0103, U+0110-0111, U+0128-0129, U+0168-0169, U+01A0-01A1, U+01AF-01B0, U+0300-0301, U+0303-0304, U+0308-0309, U+0323, U+0329, U+1EA0-1EF9, U+20AB" },
  ],
});

export const montserratLatinExt = localFont({
  src: [
    { path: "./montserrat/latin-ext-italic.woff2", weight: "400", style: "italic" },
    { path: "./montserrat/latin-ext-italic.woff2", weight: "500", style: "italic" },
    { path: "./montserrat/latin-ext-italic.woff2", weight: "600", style: "italic" },
    { path: "./montserrat/latin-ext-italic.woff2", weight: "700", style: "italic" },
    { path: "./montserrat/latin-ext.woff2", weight: "400", style: "normal" },
    { path: "./montserrat/latin-ext.woff2", weight: "500", style: "normal" },
    { path: "./montserrat/latin-ext.woff2", weight: "600", style: "normal" },
    { path: "./montserrat/latin-ext.woff2", weight: "700", style: "normal" },
  ],
  display: "swap",
  preload: false,
  adjustFontFallback: false,
  declarations: [
    { prop: "font-family", value: "Montserrat" },
    { prop: "unicode-range", value: "U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+0304, U+0308, U+0329, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C4, U+2113, U+2C60-2C7F, U+A720-A7FF" },
  ],
});

export const montserrat = localFont({
  src: [
    { path: "./montserrat/latin-italic.woff2", weight: "400", style: "italic" },
    { path: "./montserrat/latin-italic.woff2", weight: "500", style: "italic" },
    { path: "./montserrat/latin-italic.woff2", weight: "600", style: "italic" },
    { path: "./montserrat/latin-italic.woff2", weight: "700", style: "italic" },
    { path: "./montserrat/latin.woff2", weight: "400", style: "normal" },
    { path: "./montserrat/latin.woff2", weight: "500", style: "normal" },
    { path: "./montserrat/latin.woff2", weight: "600", style: "normal" },
    { path: "./montserrat/latin.woff2", weight: "700", style: "normal" },
  ],
  display: "swap",
  preload: false,
  adjustFontFallback: false,
  declarations: [
    { prop: "font-family", value: "Montserrat" },
    { prop: "unicode-range", value: "U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD" },
  ],
});

// ── Open Sans: cyrillic-ext, cyrillic, greek-ext, greek, hebrew, math, symbols, vietnamese, latin-ext, latin
// Del sistema de diseño del kickoff anterior al retema. Sin precarga (C-15).
export const openSansCyrillicExt = localFont({
  src: [
    { path: "./open-sans/cyrillic-ext.woff2", weight: "400", style: "normal" },
    { path: "./open-sans/cyrillic-ext.woff2", weight: "500", style: "normal" },
    { path: "./open-sans/cyrillic-ext.woff2", weight: "600", style: "normal" },
    { path: "./open-sans/cyrillic-ext.woff2", weight: "700", style: "normal" },
  ],
  display: "swap",
  preload: false,
  adjustFontFallback: false,
  declarations: [
    { prop: "font-family", value: "Open Sans" },
    { prop: "unicode-range", value: "U+0460-052F, U+1C80-1C8A, U+20B4, U+2DE0-2DFF, U+A640-A69F, U+FE2E-FE2F" },
    { prop: "font-stretch", value: "100%" },
  ],
});

export const openSansCyrillic = localFont({
  src: [
    { path: "./open-sans/cyrillic.woff2", weight: "400", style: "normal" },
    { path: "./open-sans/cyrillic.woff2", weight: "500", style: "normal" },
    { path: "./open-sans/cyrillic.woff2", weight: "600", style: "normal" },
    { path: "./open-sans/cyrillic.woff2", weight: "700", style: "normal" },
  ],
  display: "swap",
  preload: false,
  adjustFontFallback: false,
  declarations: [
    { prop: "font-family", value: "Open Sans" },
    { prop: "unicode-range", value: "U+0301, U+0400-045F, U+0490-0491, U+04B0-04B1, U+2116" },
    { prop: "font-stretch", value: "100%" },
  ],
});

export const openSansGreekExt = localFont({
  src: [
    { path: "./open-sans/greek-ext.woff2", weight: "400", style: "normal" },
    { path: "./open-sans/greek-ext.woff2", weight: "500", style: "normal" },
    { path: "./open-sans/greek-ext.woff2", weight: "600", style: "normal" },
    { path: "./open-sans/greek-ext.woff2", weight: "700", style: "normal" },
  ],
  display: "swap",
  preload: false,
  adjustFontFallback: false,
  declarations: [
    { prop: "font-family", value: "Open Sans" },
    { prop: "unicode-range", value: "U+1F00-1FFF" },
    { prop: "font-stretch", value: "100%" },
  ],
});

export const openSansGreek = localFont({
  src: [
    { path: "./open-sans/greek.woff2", weight: "400", style: "normal" },
    { path: "./open-sans/greek.woff2", weight: "500", style: "normal" },
    { path: "./open-sans/greek.woff2", weight: "600", style: "normal" },
    { path: "./open-sans/greek.woff2", weight: "700", style: "normal" },
  ],
  display: "swap",
  preload: false,
  adjustFontFallback: false,
  declarations: [
    { prop: "font-family", value: "Open Sans" },
    { prop: "unicode-range", value: "U+0370-0377, U+037A-037F, U+0384-038A, U+038C, U+038E-03A1, U+03A3-03FF" },
    { prop: "font-stretch", value: "100%" },
  ],
});

export const openSansHebrew = localFont({
  src: [
    { path: "./open-sans/hebrew.woff2", weight: "400", style: "normal" },
    { path: "./open-sans/hebrew.woff2", weight: "500", style: "normal" },
    { path: "./open-sans/hebrew.woff2", weight: "600", style: "normal" },
    { path: "./open-sans/hebrew.woff2", weight: "700", style: "normal" },
  ],
  display: "swap",
  preload: false,
  adjustFontFallback: false,
  declarations: [
    { prop: "font-family", value: "Open Sans" },
    { prop: "unicode-range", value: "U+0307-0308, U+0590-05FF, U+200C-2010, U+20AA, U+25CC, U+FB1D-FB4F" },
    { prop: "font-stretch", value: "100%" },
  ],
});

export const openSansMath = localFont({
  src: [
    { path: "./open-sans/math.woff2", weight: "400", style: "normal" },
    { path: "./open-sans/math.woff2", weight: "500", style: "normal" },
    { path: "./open-sans/math.woff2", weight: "600", style: "normal" },
    { path: "./open-sans/math.woff2", weight: "700", style: "normal" },
  ],
  display: "swap",
  preload: false,
  adjustFontFallback: false,
  declarations: [
    { prop: "font-family", value: "Open Sans" },
    { prop: "unicode-range", value: "U+0302-0303, U+0305, U+0307-0308, U+0310, U+0312, U+0315, U+031A, U+0326-0327, U+032C, U+032F-0330, U+0332-0333, U+0338, U+033A, U+0346, U+034D, U+0391-03A1, U+03A3-03A9, U+03B1-03C9, U+03D1, U+03D5-03D6, U+03F0-03F1, U+03F4-03F5, U+2016-2017, U+2034-2038, U+203C, U+2040, U+2043, U+2047, U+2050, U+2057, U+205F, U+2070-2071, U+2074-209F, U+20D0-20DC, U+20E1, U+20E5-20EF, U+2100-2112, U+2114-2115, U+2117-2121, U+2123-214F, U+2190, U+2192, U+2194-21AE, U+21B0-21E5, U+21F1-21F2, U+21F4-2211, U+2213-2214, U+2216-22FF, U+2308-230B, U+2310, U+2319, U+231C-2321, U+2336-237A, U+237C, U+2395, U+239B-23B7, U+23D0, U+23DC-23E1, U+2474-2475, U+25AF, U+25B3, U+25B7, U+25BD, U+25C1, U+25CA, U+25CC, U+25FB, U+266D-266F, U+27C0-27FF, U+2900-2AFF, U+2B0E-2B11, U+2B30-2B4C, U+2BFE, U+3030, U+FF5B, U+FF5D, U+1D400-1D7FF, U+1EE00-1EEFF" },
    { prop: "font-stretch", value: "100%" },
  ],
});

export const openSansSymbols = localFont({
  src: [
    { path: "./open-sans/symbols.woff2", weight: "400", style: "normal" },
    { path: "./open-sans/symbols.woff2", weight: "500", style: "normal" },
    { path: "./open-sans/symbols.woff2", weight: "600", style: "normal" },
    { path: "./open-sans/symbols.woff2", weight: "700", style: "normal" },
  ],
  display: "swap",
  preload: false,
  adjustFontFallback: false,
  declarations: [
    { prop: "font-family", value: "Open Sans" },
    { prop: "unicode-range", value: "U+0001-000C, U+000E-001F, U+007F-009F, U+20DD-20E0, U+20E2-20E4, U+2150-218F, U+2190, U+2192, U+2194-2199, U+21AF, U+21E6-21F0, U+21F3, U+2218-2219, U+2299, U+22C4-22C6, U+2300-243F, U+2440-244A, U+2460-24FF, U+25A0-27BF, U+2800-28FF, U+2921-2922, U+2981, U+29BF, U+29EB, U+2B00-2BFF, U+4DC0-4DFF, U+FFF9-FFFB, U+10140-1018E, U+10190-1019C, U+101A0, U+101D0-101FD, U+102E0-102FB, U+10E60-10E7E, U+1D2C0-1D2D3, U+1D2E0-1D37F, U+1F000-1F0FF, U+1F100-1F1AE, U+1F1E6-1F1FF, U+1F30D-1F30F, U+1F315, U+1F31C, U+1F31E, U+1F320-1F32C, U+1F336, U+1F378, U+1F37D, U+1F382, U+1F393-1F39F, U+1F3A7-1F3A8, U+1F3AC-1F3AF, U+1F3C2, U+1F3C4-1F3C6, U+1F3CA-1F3CE, U+1F3D4-1F3E0, U+1F3ED, U+1F3F1-1F3F3, U+1F3F5-1F3F7, U+1F408, U+1F415, U+1F41F, U+1F426, U+1F43F, U+1F441-1F442, U+1F444, U+1F446-1F449, U+1F44C-1F44E, U+1F453, U+1F46A, U+1F47D, U+1F4A3, U+1F4B0, U+1F4B3, U+1F4B9, U+1F4BB, U+1F4BF, U+1F4C8-1F4CB, U+1F4D6, U+1F4DA, U+1F4DF, U+1F4E3-1F4E6, U+1F4EA-1F4ED, U+1F4F7, U+1F4F9-1F4FB, U+1F4FD-1F4FE, U+1F503, U+1F507-1F50B, U+1F50D, U+1F512-1F513, U+1F53E-1F54A, U+1F54F-1F5FA, U+1F610, U+1F650-1F67F, U+1F687, U+1F68D, U+1F691, U+1F694, U+1F698, U+1F6AD, U+1F6B2, U+1F6B9-1F6BA, U+1F6BC, U+1F6C6-1F6CF, U+1F6D3-1F6D7, U+1F6E0-1F6EA, U+1F6F0-1F6F3, U+1F6F7-1F6FC, U+1F700-1F80B, U+1F810-1F847, U+1F850-1F859, U+1F860-1F887, U+1F890-1F8AD, U+1F8B0-1F8BB, U+1F8C0-1F8C1, U+1F8D0-1F8D8, U+1F900-1F90B, U+1F93B, U+1F946, U+1F984, U+1F996, U+1F9E9, U+1FA00-1FA6F, U+1FA70-1FA7C, U+1FA80-1FAC6, U+1FAC8, U+1FACC-1FADD, U+1FADF-1FAEB, U+1FAEF-1FAFA, U+1FB00-1FBFF" },
    { prop: "font-stretch", value: "100%" },
  ],
});

export const openSansVietnamese = localFont({
  src: [
    { path: "./open-sans/vietnamese.woff2", weight: "400", style: "normal" },
    { path: "./open-sans/vietnamese.woff2", weight: "500", style: "normal" },
    { path: "./open-sans/vietnamese.woff2", weight: "600", style: "normal" },
    { path: "./open-sans/vietnamese.woff2", weight: "700", style: "normal" },
  ],
  display: "swap",
  preload: false,
  adjustFontFallback: false,
  declarations: [
    { prop: "font-family", value: "Open Sans" },
    { prop: "unicode-range", value: "U+0102-0103, U+0110-0111, U+0128-0129, U+0168-0169, U+01A0-01A1, U+01AF-01B0, U+0300-0301, U+0303-0304, U+0308-0309, U+0323, U+0329, U+1EA0-1EF9, U+20AB" },
    { prop: "font-stretch", value: "100%" },
  ],
});

export const openSansLatinExt = localFont({
  src: [
    { path: "./open-sans/latin-ext.woff2", weight: "400", style: "normal" },
    { path: "./open-sans/latin-ext.woff2", weight: "500", style: "normal" },
    { path: "./open-sans/latin-ext.woff2", weight: "600", style: "normal" },
    { path: "./open-sans/latin-ext.woff2", weight: "700", style: "normal" },
  ],
  display: "swap",
  preload: false,
  adjustFontFallback: false,
  declarations: [
    { prop: "font-family", value: "Open Sans" },
    { prop: "unicode-range", value: "U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+0304, U+0308, U+0329, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C4, U+2113, U+2C60-2C7F, U+A720-A7FF" },
    { prop: "font-stretch", value: "100%" },
  ],
});

export const openSans = localFont({
  src: [
    { path: "./open-sans/latin.woff2", weight: "400", style: "normal" },
    { path: "./open-sans/latin.woff2", weight: "500", style: "normal" },
    { path: "./open-sans/latin.woff2", weight: "600", style: "normal" },
    { path: "./open-sans/latin.woff2", weight: "700", style: "normal" },
  ],
  display: "swap",
  preload: false,
  adjustFontFallback: false,
  declarations: [
    { prop: "font-family", value: "Open Sans" },
    { prop: "unicode-range", value: "U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD" },
    { prop: "font-stretch", value: "100%" },
  ],
});

// ── Plus Jakarta Sans: cyrillic-ext, vietnamese, latin-ext, latin
// La familia única de los documentos que ve el cliente (retema 2026-07): business case, kickoff, desarrollo,
// web. La usan `.stl` y `.kickoff-landing` por var(--font-jakarta). Sin precarga (C-15).
export const jakartaCyrillicExt = localFont({
  src: [
    { path: "./plus-jakarta-sans/cyrillic-ext.woff2", weight: "300", style: "normal" },
    { path: "./plus-jakarta-sans/cyrillic-ext.woff2", weight: "400", style: "normal" },
    { path: "./plus-jakarta-sans/cyrillic-ext.woff2", weight: "500", style: "normal" },
    { path: "./plus-jakarta-sans/cyrillic-ext.woff2", weight: "600", style: "normal" },
    { path: "./plus-jakarta-sans/cyrillic-ext.woff2", weight: "700", style: "normal" },
    { path: "./plus-jakarta-sans/cyrillic-ext.woff2", weight: "800", style: "normal" },
  ],
  display: "swap",
  preload: false,
  adjustFontFallback: false,
  declarations: [
    { prop: "font-family", value: "Plus Jakarta Sans" },
    { prop: "unicode-range", value: "U+0460-052F, U+1C80-1C8A, U+20B4, U+2DE0-2DFF, U+A640-A69F, U+FE2E-FE2F" },
  ],
});

export const jakartaVietnamese = localFont({
  src: [
    { path: "./plus-jakarta-sans/vietnamese.woff2", weight: "300", style: "normal" },
    { path: "./plus-jakarta-sans/vietnamese.woff2", weight: "400", style: "normal" },
    { path: "./plus-jakarta-sans/vietnamese.woff2", weight: "500", style: "normal" },
    { path: "./plus-jakarta-sans/vietnamese.woff2", weight: "600", style: "normal" },
    { path: "./plus-jakarta-sans/vietnamese.woff2", weight: "700", style: "normal" },
    { path: "./plus-jakarta-sans/vietnamese.woff2", weight: "800", style: "normal" },
  ],
  display: "swap",
  preload: false,
  adjustFontFallback: false,
  declarations: [
    { prop: "font-family", value: "Plus Jakarta Sans" },
    { prop: "unicode-range", value: "U+0102-0103, U+0110-0111, U+0128-0129, U+0168-0169, U+01A0-01A1, U+01AF-01B0, U+0300-0301, U+0303-0304, U+0308-0309, U+0323, U+0329, U+1EA0-1EF9, U+20AB" },
  ],
});

export const jakartaLatinExt = localFont({
  src: [
    { path: "./plus-jakarta-sans/latin-ext.woff2", weight: "300", style: "normal" },
    { path: "./plus-jakarta-sans/latin-ext.woff2", weight: "400", style: "normal" },
    { path: "./plus-jakarta-sans/latin-ext.woff2", weight: "500", style: "normal" },
    { path: "./plus-jakarta-sans/latin-ext.woff2", weight: "600", style: "normal" },
    { path: "./plus-jakarta-sans/latin-ext.woff2", weight: "700", style: "normal" },
    { path: "./plus-jakarta-sans/latin-ext.woff2", weight: "800", style: "normal" },
  ],
  display: "swap",
  preload: false,
  adjustFontFallback: false,
  declarations: [
    { prop: "font-family", value: "Plus Jakarta Sans" },
    { prop: "unicode-range", value: "U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+0304, U+0308, U+0329, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C4, U+2113, U+2C60-2C7F, U+A720-A7FF" },
  ],
});

export const jakarta = localFont({
  src: [
    { path: "./plus-jakarta-sans/latin.woff2", weight: "300", style: "normal" },
    { path: "./plus-jakarta-sans/latin.woff2", weight: "400", style: "normal" },
    { path: "./plus-jakarta-sans/latin.woff2", weight: "500", style: "normal" },
    { path: "./plus-jakarta-sans/latin.woff2", weight: "600", style: "normal" },
    { path: "./plus-jakarta-sans/latin.woff2", weight: "700", style: "normal" },
    { path: "./plus-jakarta-sans/latin.woff2", weight: "800", style: "normal" },
  ],
  display: "swap",
  preload: false,
  adjustFontFallback: false,
  declarations: [
    { prop: "font-family", value: "Plus Jakarta Sans" },
    { prop: "unicode-range", value: "U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD" },
  ],
});

// ── JetBrains Mono: cyrillic-ext, cyrillic, greek, vietnamese, latin-ext, latin
// Los datos técnicos del aspecto editorial del motor de documentos (2026-12-04, el diseño de la integración):
// las llaves, las cifras y los mensajes de ejemplo. Solo `.stl.stl-editorial` la usa. Sin precarga.
export const jetbrainsMonoCyrillicExt = localFont({
  src: [
    { path: "./jetbrains-mono/cyrillic-ext.woff2", weight: "400", style: "normal" },
    { path: "./jetbrains-mono/cyrillic-ext.woff2", weight: "500", style: "normal" },
  ],
  display: "swap",
  preload: false,
  adjustFontFallback: false,
  declarations: [
    { prop: "font-family", value: "JetBrains Mono" },
    { prop: "unicode-range", value: "U+0460-052F, U+1C80-1C8A, U+20B4, U+2DE0-2DFF, U+A640-A69F, U+FE2E-FE2F" },
  ],
});

export const jetbrainsMonoCyrillic = localFont({
  src: [
    { path: "./jetbrains-mono/cyrillic.woff2", weight: "400", style: "normal" },
    { path: "./jetbrains-mono/cyrillic.woff2", weight: "500", style: "normal" },
  ],
  display: "swap",
  preload: false,
  adjustFontFallback: false,
  declarations: [
    { prop: "font-family", value: "JetBrains Mono" },
    { prop: "unicode-range", value: "U+0301, U+0400-045F, U+0490-0491, U+04B0-04B1, U+2116" },
  ],
});

export const jetbrainsMonoGreek = localFont({
  src: [
    { path: "./jetbrains-mono/greek.woff2", weight: "400", style: "normal" },
    { path: "./jetbrains-mono/greek.woff2", weight: "500", style: "normal" },
  ],
  display: "swap",
  preload: false,
  adjustFontFallback: false,
  declarations: [
    { prop: "font-family", value: "JetBrains Mono" },
    { prop: "unicode-range", value: "U+0370-0377, U+037A-037F, U+0384-038A, U+038C, U+038E-03A1, U+03A3-03FF" },
  ],
});

export const jetbrainsMonoVietnamese = localFont({
  src: [
    { path: "./jetbrains-mono/vietnamese.woff2", weight: "400", style: "normal" },
    { path: "./jetbrains-mono/vietnamese.woff2", weight: "500", style: "normal" },
  ],
  display: "swap",
  preload: false,
  adjustFontFallback: false,
  declarations: [
    { prop: "font-family", value: "JetBrains Mono" },
    { prop: "unicode-range", value: "U+0102-0103, U+0110-0111, U+0128-0129, U+0168-0169, U+01A0-01A1, U+01AF-01B0, U+0300-0301, U+0303-0304, U+0308-0309, U+0323, U+0329, U+1EA0-1EF9, U+20AB" },
  ],
});

export const jetbrainsMonoLatinExt = localFont({
  src: [
    { path: "./jetbrains-mono/latin-ext.woff2", weight: "400", style: "normal" },
    { path: "./jetbrains-mono/latin-ext.woff2", weight: "500", style: "normal" },
  ],
  display: "swap",
  preload: false,
  adjustFontFallback: false,
  declarations: [
    { prop: "font-family", value: "JetBrains Mono" },
    { prop: "unicode-range", value: "U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+0304, U+0308, U+0329, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C4, U+2113, U+2C60-2C7F, U+A720-A7FF" },
  ],
});

export const jetbrainsMono = localFont({
  src: [
    { path: "./jetbrains-mono/latin.woff2", weight: "400", style: "normal" },
    { path: "./jetbrains-mono/latin.woff2", weight: "500", style: "normal" },
  ],
  display: "swap",
  preload: false,
  adjustFontFallback: false,
  declarations: [
    { prop: "font-family", value: "JetBrains Mono" },
    { prop: "unicode-range", value: "U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD" },
  ],
});
