export type VersionMeta = {
  canvasId: string;
  version: number;
  isActive: boolean;
  name: string;
  /** Cuándo se editó su contenido por última vez (ISO), por cualquier camino: el editor, el chat, otra pestaña o un script. */
  contentUpdatedAt?: string | null;
};
