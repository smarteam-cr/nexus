/**
 * lib/ui/iconos-informativos.ts — los nombres de los íconos de las páginas informativas (components/pagina-informativa).
 * PURO: el contenido de una página (p. ej. lib/conector-claude/como-funciona.ts) elige un ícono por nombre sin importar
 * React; el dibujo de cada uno vive en components/pagina-informativa/Icono.tsx, que no compila si falta alguno.
 */

export const ICONOS_INFORMATIVOS = [
  "buscar",
  "libro",
  "conversacion",
  "pulso",
  "lista-con-marcas",
  "capas",
  "subir-archivo",
  "varita",
  "nota",
  "ojo",
  "candado",
  "escudo",
  "medidor",
  "lista",
  "rayo",
  "dispositivos",
] as const;

export type IconoInformativo = (typeof ICONOS_INFORMATIVOS)[number];
