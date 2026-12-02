/**
 * lib/casos-de-uso/armado-server.ts — lo que el paso «Casos de uso» de la preventa necesita para contar horas y precio
 * (2026-11-08): la biblioteca de actividades (sin lo que pesa), las actividades por defecto de cada caso del catálogo y
 * la tarifa del segmento de la empresa. SERVIDOR: el JSON de las actividades no viaja entero al navegador.
 */
import "server-only";
import { prisma } from "@/lib/db/prisma";
import { actividadesDelCaso, bibliotecaDeActividades } from "./actividades-server";
import { actividadesPorDefecto, bibliotecaLigera, queHacemosParaLaPropuesta, tarifaDe, type ActividadDelCaso, type ActividadLigera, type TarifaDeLaEmpresa } from "./armado";
import { CATALOGO_DE_CASOS } from "./catalogo";

export interface ArmadoParaLaPreventa {
  biblioteca: ActividadLigera[];
  /** Las actividades marcadas por defecto de cada caso del catálogo, por el id del catálogo (sin `cat-`). */
  porDefecto: Record<string, ActividadDelCaso[]>;
  tarifa: TarifaDeLaEmpresa;
}

/** Las actividades marcadas por defecto de UN caso del catálogo (id sin `cat-`); [] si no tiene ficha de actividades. */
export function actividadesPorDefectoDelCaso(catalogoId: string): ActividadDelCaso[] {
  const a = actividadesDelCaso(catalogoId);
  return a ? actividadesPorDefecto(a) : [];
}

/**
 * «Qué hacemos» de un caso para la propuesta del cliente (lib/casos-de-uso/armado.ts › `nombresParaElCliente`): con sus
 * actividades propias si las tiene, si no las de la ficha; `catalogoId` null para un caso libre.
 */
export function queHacemosDelCaso(catalogoId: string | null, propias?: readonly ActividadDelCaso[]): string[] {
  return queHacemosParaLaPropuesta({
    biblioteca: bibliotecaDeActividades(),
    ficha: catalogoId ? actividadesDelCaso(catalogoId) : null,
    propias,
  });
}

/**
 * Las actividades de un caso elegido para contar sus horas (2026-12-02, «Enviar a la propuesta»): las suyas si las tiene; si
 * no, las de su ficha. Un caso libre sin actividades no tiene horas.
 */
export function actividadesDelElegidoServidor(catalogoId: string | null, propias?: readonly ActividadDelCaso[]): ActividadDelCaso[] {
  if (propias) return [...propias]; // como `actividadesDelElegido`: una lista vacía también es suya
  return catalogoId ? actividadesPorDefectoDelCaso(catalogoId) : [];
}

/** La biblioteca de actividades sin lo que pesa, por id: con ella se cuentan las horas de los casos. */
export function bibliotecaPorId(): Map<string, ActividadLigera> {
  return new Map(bibliotecaLigera(bibliotecaDeActividades()).map((a) => [a.id, a]));
}

export async function armadoParaLaPreventa(clientId: string): Promise<ArmadoParaLaPreventa> {
  const empresa = await prisma.client.findUnique({ where: { id: clientId }, select: { segmento: true } });
  const porDefecto: Record<string, ActividadDelCaso[]> = {};
  for (const c of CATALOGO_DE_CASOS) {
    if (actividadesDelCaso(c.id)) porDefecto[c.id] = actividadesPorDefectoDelCaso(c.id);
  }
  return { biblioteca: bibliotecaLigera(bibliotecaDeActividades()), porDefecto, tarifa: tarifaDe(empresa?.segmento) };
}
