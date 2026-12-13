/**
 * lib/ventas/grupo-de-empresa-server.ts — carga los grupos de empresa para la cobertura de ventas. Uno solo para los dos
 * que la miden (Cobranza › Seguimiento y la auditoría de Finanzas): si cada uno armara los suyos, podrían dejar de dar
 * lo mismo sin que nada avise. La regla, pura, vive en `grupo-de-empresa.ts`.
 */
import { prisma } from "@/lib/db/prisma";
import { gruposDeEmpresa } from "./grupo-de-empresa";

/** ficha → la llave de su grupo, para `clasificarVentas({ grupos })`. Solo lectura. */
export async function cargarGruposDeEmpresa(): Promise<Map<string, string>> {
  const unidades = await prisma.client.findMany({
    where: { comparteDominioConId: { not: null } },
    select: { id: true, comparteDominioConId: true, kind: true },
  });
  return gruposDeEmpresa(unidades);
}
