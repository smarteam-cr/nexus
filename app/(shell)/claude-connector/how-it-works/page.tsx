/**
 * /claude-connector/how-it-works — «Conector de Claude › Cómo funciona»: qué es el conector, cómo se conecta, qué puede
 * hacer y sus reglas, escrito para Customer Success. Es de todo interno (explicar la herramienta no es un privilegio);
 * a quien todavía no tiene la celda del conector (`conectorClaude.usar`) se le dice que la pida.
 *
 * Se pinta con la plantilla de las páginas informativas (components/pagina-informativa), diseño aprobado el 2026-12-12:
 * https://claude.ai/artifact/9qvNZvkY847fnAerYvPeTM.
 *
 * ⛔ Nada de lo que dice se escribe a mano si sale del código: lo que puede hacer es lib/conector-claude/como-funciona.ts
 * (con su prueba contra las herramientas reales), los topes son los de topes-server.ts, el tamaño de un documento el de
 * lib/plantillas/revisar-html.ts y los pasos para conectar salen de las mismas constantes que la página pública del
 * conector (lib/conector-claude/pagina-del-conector.ts).
 */
import Link from "next/link";
import { redirect } from "next/navigation";
import { Alert } from "@/components/ui";
import { cn } from "@/lib/cn";
import { requireInternalUser } from "@/lib/auth/supabase";
import { can } from "@/lib/auth/permissions/engine";
import { SHELL_DEFAULT } from "@/lib/ui/page-shell";
import {
  CUENTAS_POR_PEDIDO,
  LO_QUE_PUEDE_HACER,
  NOTA_DE_COMO_TE_CONECTAS,
  PREGUNTAS_AL_CONECTARTE,
  type LoQuePuedeHacer,
} from "@/lib/conector-claude/como-funciona";
import { LLAMADAS_A_LA_VEZ, POR_DIA, POR_MINUTO } from "@/lib/conector-claude/topes-server";
import { direccionesDeLaPantalla } from "@/lib/conector-claude/direcciones-server";
import { veLaPestanaDeFinanzas } from "@/lib/conector-claude/finanzas-pestana-server";
import {
  EN_UNA_CUENTA_PERSONAL,
  PASOS_DE_CADA_PERSONA,
  PASOS_DE_LA_ORGANIZACION,
  TAMBIEN_EN_ESCRITORIO_Y_TELEFONO,
  type TramoDelPaso,
} from "@/lib/conector-claude/pagina-del-conector";
import { TOPE_DEL_HTML } from "@/lib/plantillas/revisar-html";
import CabeceraDelConector, { PESTANAS_DEL_CONECTOR } from "@/components/conector-claude/CabeceraDelConector";
import {
  Bloque,
  Consejo,
  ENLACE_INFORMATIVO,
  FONDO_DE_PAGINA,
  Fuerte,
  GrupoDeCapacidades,
  ListaDeReglas,
  LoQueNoHace,
  PasosNumerados,
  PieDeLosPasos,
  PILA_DE_LA_PAGINA,
  Portada,
  PreguntasFrecuentes,
  ReglaConCifras,
  TarjetaDeCapacidad,
  TarjetaDeRegla,
} from "@/components/pagina-informativa";

export const dynamic = "force-dynamic";

const MEGAS_DEL_HTML = Math.round(TOPE_DEL_HTML / (1024 * 1024));

const SOLO_LEEN = LO_QUE_PUEDE_HACER.filter((g) => !g.guarda);
const GUARDAN = LO_QUE_PUEDE_HACER.filter((g) => g.guarda);

export default async function ComoFuncionaPage() {
  const ctx = await requireInternalUser().catch(() => null);
  if (!ctx) redirect("/para-ti");
  const [puedeUsar, conFinanzas, { recurso }] = await Promise.all([
    can(ctx.teamMember, "conectorClaude", "usar"),
    veLaPestanaDeFinanzas(ctx.teamMember),
    direccionesDeLaPantalla(),
  ]);

  return (
    <div className={cn(SHELL_DEFAULT, FONDO_DE_PAGINA)}>
      <div className={PILA_DE_LA_PAGINA}>
        <CabeceraDelConector conConexiones={puedeUsar} conFinanzas={conFinanzas} />

        <Portada
          id="que-es"
          rotulo="Qué es"
          titulo="Es la puerta entre tu Claude de Smarteam y Nexus."
          cifras={[
            { valor: LO_QUE_PUEDE_HACER.length, texto: "cosas que puede hacer" },
            { valor: GUARDAN.length, texto: "guardan en Nexus, con tu aprobación" },
            { valor: CUENTAS_POR_PEDIDO, texto: "cuenta por vez" },
          ]}
        >
          Trabajas en Claude, como siempre: le pides un documento o le preguntas por una cuenta, y él lee en Nexus lo que tú ves (las
          cuentas, sus reuniones, sus documentos y sus tareas). Cuando se lo dices, guarda en Nexus lo que armó.
        </Portada>

        <Bloque id="como-te-conectas" titulo="Cómo te conectas" nota={NOTA_DE_COMO_TE_CONECTAS}>
          {!puedeUsar && (
            <Alert variant="info" title="Todavía no tienes el conector encendido">
              Sin él, Nexus no te deja tocar «Permitir». Pídele a quien administra el equipo que te encienda «Conector de Claude» en Equipo.
            </Alert>
          )}
          <PasosNumerados
            pasos={PASOS_DE_CADA_PERSONA.map((paso, i) => (
              <Tramos key={i} paso={paso} />
            ))}
          />
          <PieDeLosPasos icono="dispositivos">{TAMBIEN_EN_ESCRITORIO_Y_TELEFONO}</PieDeLosPasos>
          <PreguntasFrecuentes
            preguntas={[
              {
                pregunta: PREGUNTAS_AL_CONECTARTE.noAparece,
                respuesta: (
                  <>
                    <p>Quien administra la organización en Claude lo agrega una sola vez, con esta dirección:</p>
                    <Direccion recurso={recurso} />
                    <ol className="flex list-decimal flex-col gap-[4px] pl-[20px]">
                      {PASOS_DE_LA_ORGANIZACION.map((paso, i) => (
                        <li key={i}>
                          <Tramos paso={paso} />
                        </li>
                      ))}
                    </ol>
                  </>
                ),
              },
              {
                pregunta: PREGUNTAS_AL_CONECTARTE.cuentaPersonal,
                respuesta: (
                  <>
                    <p>{EN_UNA_CUENTA_PERSONAL}</p>
                    <Direccion recurso={recurso} />
                  </>
                ),
              },
            ]}
          />
        </Bloque>

        <Bloque id="que-puede-hacer" titulo="Qué puede hacer">
          <GrupoDeCapacidades tono="lee" titulo="Solo lee: no cambia nada">
            {SOLO_LEEN.map((g) => (
              <Capacidad key={g.titulo} grupo={g} />
            ))}
          </GrupoDeCapacidades>
          <GrupoDeCapacidades tono="guarda" titulo="Guarda en Nexus, con tu aprobación" className="mt-[8px]">
            {GUARDAN.map((g) => (
              <Capacidad key={g.titulo} grupo={g} />
            ))}
          </GrupoDeCapacidades>
          <Consejo>
            Para empezar más rápido, el conector trae un atajo por plantilla («Plantilla: …»): eliges la plantilla, escribes la cuenta y el
            atajo arma el pedido. Las plantillas que hay están en{" "}
            <Link href={PESTANAS_DEL_CONECTOR.plantillas.href} className={ENLACE_INFORMATIVO}>
              Plantillas
            </Link>
            .
          </Consejo>
        </Bloque>

        <LoQueNoHace
          id="lo-que-no-hace"
          items={["No escribe en HubSpot.", "No toca la cobranza.", "No borra documentos, notas ni reuniones."]}
        />

        <Bloque id="sus-reglas" titulo="Sus reglas">
          <ListaDeReglas>
            <TarjetaDeRegla icono="ojo" titulo="Solo ve tus cuentas">
              Las mismas que ves en Nexus, con la misma regla. Si le pides una que no es tuya, Nexus le responde «No existe».
            </TarjetaDeRegla>
            <TarjetaDeRegla icono="candado" titulo="Nada llega al cliente sin que alguien lo publique">
              Lo que sube es una versión nueva del documento en el proyecto, y lo que genera con la IA queda como borrador. La versión que
              ve el cliente la elige una persona en Nexus.
            </TarjetaDeRegla>
            <TarjetaDeRegla icono="escudo" titulo="Antes de guardar, te pide aprobación">
              Leer no cambia nada. Lo que guarda (subir un documento, generarlo, dejar una nota o elegir reuniones para un documento) va
              marcado para que Claude te pida aprobación antes, y generar un documento que ya existe te lo pregunta otra vez antes de
              reescribirlo.
            </TarjetaDeRegla>
            <TarjetaDeRegla icono="lista" titulo="Queda registro">
              Cada llamada se anota (quién, qué hizo, en qué cuenta y cuándo), nunca el contenido.
              {puedeUsar ? (
                <>
                  {" "}
                  Lo ves en{" "}
                  <Link href={PESTANAS_DEL_CONECTOR.conexiones.href} className={ENLACE_INFORMATIVO}>
                    Mis conexiones
                  </Link>
                  , donde también puedes cortar una conexión.
                </>
              ) : null}
            </TarjetaDeRegla>
          </ListaDeReglas>
          <ReglaConCifras
            icono="medidor"
            titulo="Tiene límites de uso"
            cifras={[
              { valor: POR_MINUTO, texto: "lecturas por minuto, por persona" },
              { valor: POR_DIA, texto: "lecturas en 24 horas, por persona" },
              { valor: LLAMADAS_A_LA_VEZ, texto: "llamadas a la vez, en todo Nexus" },
              { valor: `${MEGAS_DEL_HTML} MB`, texto: "pesa como mucho un documento subido" },
            ]}
          >
            Si llegas a tu tope, Claude te dice cuándo volver a intentar. Si Nexus está lleno, responde que está ocupado y conviene
            reintentar en un momento. Generar con la IA de Nexus cuenta en el mismo tope diario de gasto que el botón «Generar».
          </ReglaConCifras>
        </Bloque>
      </div>
    </div>
  );
}

function Capacidad({ grupo }: { grupo: LoQuePuedeHacer }) {
  return (
    <TarjetaDeCapacidad
      tono={grupo.guarda ? "guarda" : "lee"}
      icono={grupo.icono}
      titulo={grupo.titulo}
      texto={grupo.texto}
      nombres={grupo.herramientas}
      rotuloDeNombres="En Claude se llama"
    />
  );
}

/** Un paso para conectar, con lo que se toca en negrita. */
function Tramos({ paso }: { paso: readonly TramoDelPaso[] }) {
  return <>{paso.map((t, j) => (typeof t === "string" ? <span key={j}>{t}</span> : <Fuerte key={j}>{t.fuerte}</Fuerte>))}</>;
}

/** La dirección del conector, lista para copiar. Va en las dos preguntas: cada una se lee sola. */
function Direccion({ recurso }: { recurso: string }) {
  return (
    <p className="break-all rounded-[10px] border border-line bg-page px-[12px] py-[10px] font-mono text-[13.5px] leading-[20px] font-medium text-fg">
      {recurso}
    </p>
  );
}
