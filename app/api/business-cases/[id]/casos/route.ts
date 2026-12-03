/**
 * /api/business-cases/[id]/casos — los casos aceptados en la preventa de esta propuesta (2026-12-02, DECISIONS «La
 * propuesta toma los casos aceptados…»).
 *
 *   GET  → la huella de cada caso, en orden, para que el editor diga qué cambió desde que se envió; la tarifa del segmento
 *          y el responsable comercial que cierra la propuesta. Sin IA.
 *   POST → los casos de la preventa con sus horas y lo que el agente escribió para el cliente (el «Por qué» y «Qué
 *          hacemos»; unos 20-40 s). NO arma ni escribe las secciones: el editor las mezcla al llegar la respuesta con lo
 *          que tiene EN ESE MOMENTO (`enviarALaPropuesta`, lib/business-cases/casos-a-la-propuesta.ts) y las guarda con su
 *          guardado de siempre, así lo que se editó durante la espera no se pierde y Ctrl+Z lo deshace.
 *
 * Gateado con guardSalesAccess, como el resto de la propuesta. Sin preventa: 409.
 */
import { NextRequest, NextResponse } from "next/server";
import { guardSalesAccess } from "@/lib/auth/api-guards";
import type { LoQueTraeLaPreventa } from "@/lib/business-cases/casos-a-la-propuesta";
import { casosDeLaPreventa, hayUnEnvioEnCurso, huellasDeLaPreventa, responsableDeLaPropuesta, textosParaElCliente } from "@/lib/business-cases/casos-a-la-propuesta-server";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_req: NextRequest, { params }: Ctx) {
  const { id } = await params;
  const guard = await guardSalesAccess();
  if (guard instanceof NextResponse) return guard;
  const [casos, responsable] = await Promise.all([casosDeLaPreventa(id), responsableDeLaPropuesta(id).catch(() => null)]);
  return NextResponse.json({
    preventa: casos
      ? {
          casos: huellasDeLaPreventa(casos),
          tarifa: { nombre: casos.tarifa.nombre, usdPorHora: casos.tarifa.usdPorHora, supuesta: casos.tarifa.supuesta },
        }
      : null,
    // El responsable comercial que cierra la propuesta: el editor lo muestra como lo verá el cliente al subirla.
    responsable,
    // La pérdida VALIDADA con el cliente, para traerla a la sección de payback (lib/business-cases/payback.ts).
    perdida: casos?.perdida ?? null,
  });
}

export async function POST(_req: NextRequest, { params }: Ctx) {
  const { id } = await params;
  const guard = await guardSalesAccess();
  if (guard instanceof NextResponse) return guard;

  const casos = await casosDeLaPreventa(id);
  if (!casos) return NextResponse.json({ error: "Esta propuesta no usa una preventa: no hay casos aceptados que enviar." }, { status: 409 });
  if (!casos.fuentes.length) return NextResponse.json({ error: "La preventa no tiene casos aceptados todavía." }, { status: 409 });
  // Uno a la vez: dos pestañas (o un clic tras recargar) pagaban dos veces la misma IA y ganaba la última.
  if (await hayUnEnvioEnCurso(id)) {
    return NextResponse.json({ error: "Ya se están enviando los casos de esta propuesta: espera a que termine (menos de un minuto)." }, { status: 409 });
  }

  const { textos, error } = await textosParaElCliente({ casos, businessCaseId: id, email: guard.user.email ?? null });
  const respuesta: LoQueTraeLaPreventa & { errorDelPorQue: string | null } = {
    // Sin las actividades: solo cuentan horas (ya van en `reparto`) y sus nombres los escribió el agente que lee lo interno.
    fuentes: casos.fuentes.map(({ casoId, titulo, detalle, hacemos, logras, razon, despuesDe, conexiones }) => ({
      casoId, titulo, detalle, hacemos, logras, razon, despuesDe, conexiones,
    })),
    reparto: casos.reparto,
    usdPorHora: casos.tarifa.usdPorHora,
    lang: casos.lang,
    // Si el agente falló, sin `textos`: las filas quedan sin «Por qué» y el aviso deja volver a pedirlo.
    ...(error ? {} : { textos }),
    errorDelPorQue: error,
  };
  return NextResponse.json(respuesta);
}
