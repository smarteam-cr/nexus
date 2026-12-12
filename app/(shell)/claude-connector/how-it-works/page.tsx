/**
 * /claude-connector/how-it-works — «Conector de Claude › Cómo funciona»: qué es el conector, cómo se conecta, qué puede
 * hacer y sus reglas, escrito para Customer Success. Es de todo interno (explicar la herramienta no es un privilegio);
 * a quien todavía no tiene la celda del conector (`conectorClaude.usar`) se le dice que la pida.
 *
 * ⛔ Nada de lo que dice se escribe a mano si sale del código: lo que puede hacer es lib/conector-claude/como-funciona.ts
 * (con su prueba contra las herramientas reales), los topes son los de topes-server.ts, el tamaño de un documento el de
 * lib/plantillas/revisar-html.ts y los pasos para conectar salen de las mismas constantes que la página pública del
 * conector (lib/conector-claude/pagina-del-conector.ts).
 */
import Link from "next/link";
import { redirect } from "next/navigation";
import { Alert } from "@/components/ui";
import { requireInternalUser } from "@/lib/auth/supabase";
import { can } from "@/lib/auth/permissions/engine";
import { SHELL_DEFAULT } from "@/lib/ui/page-shell";
import { LO_QUE_PUEDE_HACER } from "@/lib/conector-claude/como-funciona";
import { LLAMADAS_A_LA_VEZ, POR_DIA, POR_MINUTO } from "@/lib/conector-claude/topes-server";
import { direccionesDeLaPantalla } from "@/lib/conector-claude/direcciones-server";
import {
  EN_UNA_CUENTA_PERSONAL,
  PASOS_DE_CADA_PERSONA,
  PASOS_DE_LA_ORGANIZACION,
  TAMBIEN_EN_ESCRITORIO_Y_TELEFONO,
  type TramoDelPaso,
} from "@/lib/conector-claude/pagina-del-conector";
import { TOPE_DEL_HTML } from "@/lib/plantillas/revisar-html";
import CabeceraDelConector, { PESTANAS_DEL_CONECTOR } from "@/components/conector-claude/CabeceraDelConector";

export const dynamic = "force-dynamic";

const MEGAS_DEL_HTML = Math.round(TOPE_DEL_HTML / (1024 * 1024));

export default async function ComoFuncionaPage() {
  const ctx = await requireInternalUser().catch(() => null);
  if (!ctx) redirect("/para-ti");
  const puedeUsar = await can(ctx.teamMember, "conectorClaude", "usar");
  const { recurso } = await direccionesDeLaPantalla();

  return (
    <div className={SHELL_DEFAULT}>
      <div className="space-y-6">
        <CabeceraDelConector conConexiones={puedeUsar} />

        <section className="space-y-2">
          <h2 className="text-sm font-semibold text-fg">Qué es</h2>
          <p className="max-w-3xl text-sm text-fg-secondary">
            Es la puerta entre tu Claude de Smarteam y Nexus. Trabajas en Claude, como siempre: le pides un documento o le preguntas por una
            cuenta, y él lee en Nexus lo que tú ves (las cuentas, sus reuniones, sus documentos y sus tareas). Cuando se lo dices, guarda en
            Nexus lo que armó. Una cuenta por vez.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-sm font-semibold text-fg">Cómo te conectas</h2>
          {!puedeUsar && (
            <Alert variant="info" title="Todavía no tienes el conector encendido">
              Sin él, Nexus no te deja tocar «Permitir». Pídele a quien administra el equipo que te encienda «Conector de Claude» en Equipo.
            </Alert>
          )}
          <div className="space-y-3 rounded-lg border border-line bg-surface p-4">
            <p className="text-xs text-fg-muted">Con tu cuenta de Claude de Smarteam:</p>
            <Pasos pasos={PASOS_DE_CADA_PERSONA} />
            <p className="text-xs text-fg-muted">{TAMBIEN_EN_ESCRITORIO_Y_TELEFONO}</p>
            <details className="text-xs text-fg-muted">
              <summary className="cursor-pointer">¿No aparece Nexus en Conectores?</summary>
              <div className="mt-2 space-y-2">
                <p>Quien administra la organización en Claude lo agrega una sola vez, con esta dirección:</p>
                <p className="font-mono text-sm text-fg">{recurso}</p>
                <Pasos pasos={PASOS_DE_LA_ORGANIZACION} />
                <p>En una cuenta personal de Claude: {EN_UNA_CUENTA_PERSONAL}</p>
              </div>
            </details>
          </div>
        </section>

        <section className="space-y-2">
          <h2 className="text-sm font-semibold text-fg">Qué puede hacer</h2>
          <ul className="grid gap-3 md:grid-cols-2">
            {LO_QUE_PUEDE_HACER.map((g) => (
              <li key={g.titulo} className="space-y-1 rounded-lg border border-line bg-surface p-4">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <span className="text-sm font-semibold text-fg">{g.titulo}</span>
                  {g.guarda && <span className="text-xs text-fg-muted">Guarda en Nexus, con tu aprobación</span>}
                </div>
                <p className="text-sm text-fg-secondary">{g.texto}</p>
                {g.herramientas.length > 0 && <p className="text-xs text-fg-muted">En Claude se llama: {g.herramientas.join(", ")}</p>}
              </li>
            ))}
          </ul>
          <p className="max-w-3xl text-xs text-fg-muted">
            Para empezar más rápido, el conector trae un atajo por plantilla («Plantilla: …»): eliges la plantilla, escribes la cuenta y el atajo
            arma el pedido. Las plantillas que hay están en{" "}
            <Link href={PESTANAS_DEL_CONECTOR.plantillas.href} className="text-brand hover:underline">
              Plantillas
            </Link>
            .
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-sm font-semibold text-fg">Sus reglas</h2>
          <ul className="divide-y divide-line rounded-lg border border-line bg-surface">
            <Regla titulo="Solo ve tus cuentas">
              Las mismas que ves en Nexus, con la misma regla. Si le pides una que no es tuya, Nexus le responde «No existe».
            </Regla>
            <Regla titulo="Nada llega al cliente sin que alguien lo publique">
              Lo que sube es una versión nueva del documento en el proyecto, y lo que genera con la IA queda como borrador. La versión que ve el
              cliente la elige una persona en Nexus.
            </Regla>
            <Regla titulo="Antes de guardar, te pide aprobación">
              Leer no cambia nada. Lo que guarda (subir un documento, generarlo, dejar una nota o elegir reuniones para un documento) va marcado
              para que Claude te pida aprobación antes, y generar un documento que ya existe te lo pregunta otra vez antes de reescribirlo. No
              escribe en HubSpot, no toca la cobranza y no borra documentos, notas ni reuniones.
            </Regla>
            <Regla titulo="Tiene límites de uso">
              Hasta {POR_MINUTO} lecturas por minuto y {POR_DIA} en 24 horas por persona; si llegas, Claude te dice cuándo volver a intentar. Como
              mucho {LLAMADAS_A_LA_VEZ} llamadas a la vez en todo Nexus: si está lleno, responde que Nexus está ocupado y conviene reintentar en
              un momento. Un documento subido pesa hasta {MEGAS_DEL_HTML} MB. Generar con la IA de Nexus cuenta en el mismo tope diario de gasto
              que el botón «Generar».
            </Regla>
            <Regla titulo="Queda registro">
              Cada llamada se anota (quién, qué hizo, en qué cuenta y cuándo), nunca el contenido.
              {puedeUsar ? (
                <>
                  {" "}
                  Lo ves en{" "}
                  <Link href={PESTANAS_DEL_CONECTOR.conexiones.href} className="text-brand hover:underline">
                    Mis conexiones
                  </Link>
                  , donde también puedes cortar una conexión.
                </>
              ) : null}
            </Regla>
          </ul>
        </section>
      </div>
    </div>
  );
}

function Pasos({ pasos }: { pasos: readonly (readonly TramoDelPaso[])[] }) {
  return (
    <ol className="list-decimal space-y-1 pl-5 text-sm text-fg-secondary">
      {pasos.map((paso, i) => (
        <li key={i}>
          {paso.map((t, j) =>
            typeof t === "string" ? (
              <span key={j}>{t}</span>
            ) : (
              <span key={j} className="font-medium text-fg">
                {t.fuerte}
              </span>
            ),
          )}
        </li>
      ))}
    </ol>
  );
}

function Regla({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <li className="space-y-1 px-4 py-3">
      <p className="text-sm font-medium text-fg">{titulo}</p>
      <p className="text-sm text-fg-secondary">{children}</p>
    </li>
  );
}
