/**
 * /api/projects/[projectId]/artefactos/[canvasId]/firmas — LAS FIRMAS de una copia, sin candados (Elías, 4 dic, el diseño
 * de la integración; lib/firmas/firmas.ts). GET: cada firma, si sigue valiendo contra la huella de hoy, y cuáles puede
 * firmar quien pide, y lo que junta el servidor para la franja de pasos de la portada del editor (`franja`,
 * lib/diseno-integracion/franja-server.ts). POST: firma un papel.
 *
 * Firmar pide el acceso al proyecto y la celda de ese papel (CSE: generar el tipo; Técnica: `desarrollo.estimate`;
 * Validado: `desarrollo.validate`). Nunca espera a otra firma: lo que falta lo acepta quien firma y queda escrito en su
 * firma. `aceptado` tiene que cubrir lo que falta HOY (si alguien firmó o algo cambió en el medio, 409 y se vuelve a
 * mostrar). La huella la calcula el servidor; la copia se busca por proyecto e id (la de otro proyecto, 404).
 */
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { guardAccessToProject, guardPermission } from "@/lib/auth/api-guards";
import { cuerpoInvalido } from "@/lib/api/cuerpo-invalido";
import { copiaDelProyecto } from "@/lib/artefactos/contexto-server";
import {
  aceptoLoQueFalta,
  CELDA_DE_LA_FIRMA,
  estadoDeLasFirmas,
  firmasDe,
  loQueFaltaAlFirmar,
  PAPELES,
  type PapelDeLaFirma,
} from "@/lib/firmas/firmas";
import { huellaDelDocumento } from "@/lib/firmas/huella-server";
import { guardarFirma } from "@/lib/firmas/firmas-server";
import { tieneRecorrido } from "@/lib/artefactos/recorrido-del-tipo";
import { datosDeLaFranja } from "@/lib/diseno-integracion/franja-server";

type Params = Promise<{ projectId: string; canvasId: string }>;

const cuerpo = z.strictObject({
  papel: z.enum(["cse", "tecnica", "validado"]),
  aceptado: z.array(z.string().max(200)).max(10),
  /** Lo dice quien firma: ¿recorrió el documento? */
  recorrido: z.boolean(),
});

const noEsCopia = () => NextResponse.json({ error: "Ese documento no es de este proyecto." }, { status: 404 });

type Copia = NonNullable<Awaited<ReturnType<typeof copiaDelProyecto>>>;

/** El permiso de ese papel en esta copia (el ctx de quien firma, o la respuesta de error). */
function permisoDe(copia: Copia, papel: PapelDeLaFirma) {
  const c = CELDA_DE_LA_FIRMA[papel];
  const seccion = c.seccion === "del tipo" ? copia.tipo.permiso : c.seccion;
  return guardPermission(seccion as Parameters<typeof guardPermission>[0], c.accion as never);
}

export async function GET(_req: NextRequest, { params }: { params: Params }) {
  const { projectId, canvasId } = await params;
  const acceso = await guardAccessToProject(projectId);
  if (acceso instanceof NextResponse) return acceso;
  const copia = await copiaDelProyecto(projectId, canvasId);
  if (!copia || !tieneRecorrido(copia.tipo.id)) return noEsCopia();
  const [huella, franja, ...permisos] = await Promise.all([
    huellaDelDocumento(canvasId),
    // La franja es un adorno del editor: si falla, las firmas se leen igual y la franja no se pinta (null), nunca con
    // pasos «Falta» que no son ciertos. El error queda en el log.
    datosDeLaFranja(projectId, canvasId).catch((e) => {
      console.error("[firmas] no se pudo leer la franja de pasos", { projectId, canvasId, error: e instanceof Error ? e.message : e });
      return null;
    }),
    ...PAPELES.map((p) => permisoDe(copia, p.id)),
  ]);
  return NextResponse.json({
    firmas: estadoDeLasFirmas(firmasDe(copia.sections), huella),
    puede: Object.fromEntries(PAPELES.map((p, i) => [p.id, !(permisos[i] instanceof NextResponse)])),
    franja,
  });
}

export async function POST(req: NextRequest, { params }: { params: Params }) {
  const { projectId, canvasId } = await params;
  const acceso = await guardAccessToProject(projectId);
  if (acceso instanceof NextResponse) return acceso;
  const copia = await copiaDelProyecto(projectId, canvasId);
  if (!copia || !tieneRecorrido(copia.tipo.id)) return noEsCopia();
  const parsed = cuerpo.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return cuerpoInvalido(parsed.error);
  const quien = await permisoDe(copia, parsed.data.papel);
  if (quien instanceof NextResponse) return quien;

  const huella = await huellaDelDocumento(canvasId);
  const estado = estadoDeLasFirmas(firmasDe(copia.sections), huella);
  const falta = loQueFaltaAlFirmar(parsed.data.papel, estado, parsed.data.recorrido);
  if (!aceptoLoQueFalta(falta, parsed.data.aceptado)) {
    return NextResponse.json({ error: "Cambió lo que falta para firmar: revísalo y vuelve a firmar.", falta, firmas: estado }, { status: 409 });
  }
  const firmas = await guardarFirma(canvasId, {
    papel: parsed.data.papel,
    por: quien.teamMember?.name?.trim() || quien.user.email || "",
    porEmail: quien.user.email ?? "",
    en: new Date().toISOString(),
    huella,
    sinCumplir: falta,
  });
  return NextResponse.json({ firmas: estadoDeLasFirmas(firmas, huella) }, { status: 201 });
}
