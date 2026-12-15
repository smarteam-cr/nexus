/**
 * /claude-connector/finance — «Conector de Claude › Finanzas» (2026-12-15): lo que tu Claude puede responder y guardar de
 * Finanzas, con preguntas de ejemplo. Para Finanzas y dirección.
 *
 * ⛔ Se guarda del lado del servidor: muestra solo las herramientas de Finanzas que esta persona ve en Claude
 * (lib/conector-claude/finanzas-pestana-server.ts, la misma regla que la ruta MCP), y sin ninguna, manda a «Cómo
 * funciona». Que lo que guarda va aparte y si escribe sale de la definición de cada herramienta, no de esta página.
 *
 * Se pinta con la plantilla de las páginas informativas (components/pagina-informativa), como «Cómo funciona». Lo que
 * dice de cada herramienta y sus preguntas: lib/conector-claude/finanzas-en-la-pagina.ts (con su prueba contra las
 * herramientas reales y contra docs/conector-finanzas-preguntas.md).
 */
import Link from "next/link";
import { redirect } from "next/navigation";
import { Alert } from "@/components/ui";
import { cn } from "@/lib/cn";
import { requireInternalUser } from "@/lib/auth/supabase";
import { can } from "@/lib/auth/permissions/engine";
import { SHELL_DEFAULT } from "@/lib/ui/page-shell";
import { armarLaPestanaDeFinanzas, quienLaPuedeUsar, type HerramientaDeLaPestana } from "@/lib/conector-claude/finanzas-en-la-pagina";
import { herramientasDeFinanzasQueVe } from "@/lib/conector-claude/finanzas-pestana-server";
import CabeceraDelConector, { PESTANAS_DEL_CONECTOR } from "@/components/conector-claude/CabeceraDelConector";
import {
  Bloque,
  Consejo,
  ENLACE_INFORMATIVO,
  FONDO_DE_PAGINA,
  GrupoDeCapacidades,
  ListaDeReglas,
  LoQueNoHace,
  PILA_DE_LA_PAGINA,
  Portada,
  TarjetaDeCapacidad,
  TarjetaDeRegla,
} from "@/components/pagina-informativa";

export const dynamic = "force-dynamic";

export default async function FinanzasDelConectorPage() {
  const ctx = await requireInternalUser().catch(() => null);
  if (!ctx) redirect("/para-ti");
  const [ve, puedeUsar] = await Promise.all([herramientasDeFinanzasQueVe(ctx.teamMember), can(ctx.teamMember, "conectorClaude", "usar")]);
  // ⛔ Sin ninguna herramienta de Finanzas no hay pestaña: a «Cómo funciona» (lo prueba como-funciona.test.ts).
  const pestana = armarLaPestanaDeFinanzas(ve);
  if (!pestana) redirect(PESTANAS_DEL_CONECTOR.comoFunciona.href);
  const { suyas, areas, lecturas, escrituras } = pestana;

  return (
    <div className={cn(SHELL_DEFAULT, FONDO_DE_PAGINA)}>
      <div className={PILA_DE_LA_PAGINA}>
        <CabeceraDelConector conConexiones={puedeUsar} conFinanzas />

        <Portada
          id="finanzas-en-claude"
          rotulo="Finanzas en Claude"
          titulo="Pregúntale a Claude por Finanzas, con los números de Nexus."
          cifras={[
            { valor: suyas.length, texto: "herramientas de Finanzas que puedes usar" },
            { valor: lecturas.length, texto: "solo leen" },
            escrituras.length > 0 ? { valor: escrituras.length, texto: "guardan en Nexus, con tu aprobación" } : undefined,
          ]}
        >
          Le preguntas como le preguntarías a alguien de Finanzas, y responde con los mismos números de las pantallas de Nexus y la fecha
          de sus datos. Aquí están solo las que tu permiso te deja usar.
        </Portada>

        {!puedeUsar && (
          <Alert variant="info" title="Todavía no tienes el conector encendido">
            Sin él, tu Claude no se conecta a Nexus. Pídele a quien administra el equipo que te encienda «Conector de Claude» en Equipo.
          </Alert>
        )}

        <Bloque id="lo-que-puedes-preguntar" titulo="Lo que puedes preguntarle" nota="Son ejemplos: pregúntale con tus palabras.">
          {areas.map((a, k) => (
            <GrupoDeCapacidades key={a.clave} tono="lee" titulo={a.titulo} className={k > 0 ? "mt-[8px]" : undefined}>
              {a.herramientas.map((h) => (
                <Herramienta key={h.nombre} h={h} />
              ))}
            </GrupoDeCapacidades>
          ))}
          <Consejo>
            Para conectar tu Claude a Nexus, sigue los pasos de{" "}
            <Link href={PESTANAS_DEL_CONECTOR.comoFunciona.href} className={ENLACE_INFORMATIVO}>
              Cómo funciona
            </Link>
            .
          </Consejo>
        </Bloque>

        {escrituras.length > 0 && (
          <Bloque id="lo-que-guarda" titulo="Lo que guarda en Nexus" nota="Aparte de lo que lee: estas cambian algo en Nexus.">
            <GrupoDeCapacidades tono="guarda" titulo="Guarda en Nexus, con tu aprobación">
              {escrituras.map((h) => (
                <Herramienta key={h.nombre} h={h} />
              ))}
            </GrupoDeCapacidades>
            <ListaDeReglas>
              <TarjetaDeRegla icono="escudo" titulo="Te pide aprobación antes de guardar">
                Van marcadas como que escriben, así Claude te pide tu sí antes de usarlas (salvo que en Claude elijas «Permitir siempre»).
                Sin el permiso, Nexus le responde que no y no guarda nada.
              </TarjetaDeRegla>
              <TarjetaDeRegla icono="candado" titulo="Nunca toca nada del cliente">
                Guardan solo en Nexus, para Finanzas: no le publican ni le mandan nada a un cliente, y no escriben en HubSpot, en Odoo, en
                Mercury ni en el banco.
              </TarjetaDeRegla>
              <TarjetaDeRegla icono="lista" titulo="Quedan firmadas a tu nombre">
                Cada una guarda quién la hizo y cuándo, y el registro del conector anota cada llamada.
              </TarjetaDeRegla>
            </ListaDeReglas>
          </Bloque>
        )}

        <LoQueNoHace
          id="lo-que-no-hace"
          items={["No le manda nada a un cliente.", "No escribe en HubSpot, en Odoo ni en Mercury.", "No mueve plata ni paga nada."]}
        />

        <Bloque id="sus-reglas" titulo="Sus reglas">
          <ListaDeReglas>
            <TarjetaDeRegla icono="ojo" titulo="Solo lo que tu permiso deja">
              Cada herramienta pide el permiso de la pantalla de donde salen sus números; las que muestran lo que se corrige en Pendientes
              piden además poder editar Cobranza. Si no lo tienes, Claude no la ve; si la pide igual, Nexus le responde que no.
            </TarjetaDeRegla>
            <TarjetaDeRegla icono="medidor" titulo="Los mismos números que las pantallas">
              Salen de los mismos cálculos que las pantallas de Finanzas, y cada respuesta dice de qué fecha son sus datos: la última copia
              de Odoo, de Mercury y de HubSpot.
            </TarjetaDeRegla>
            <TarjetaDeRegla icono="capas" titulo="Responde por toda la empresa">
              El resto del conector lee una cuenta por vez. Las de Finanzas responden por todas las cuentas a la vez, como las pantallas de
              Finanzas: por eso cada una pide su permiso.
            </TarjetaDeRegla>
          </ListaDeReglas>
        </Bloque>
      </div>
    </div>
  );
}

/** Una herramienta: qué responde, sus preguntas de ejemplo, su nombre en Claude y, si guarda, quién la usa. */
function Herramienta({ h }: { h: HerramientaDeLaPestana }) {
  return (
    <TarjetaDeCapacidad
      tono={h.real.escribe ? "guarda" : "lee"}
      icono={h.icono}
      titulo={h.titulo}
      texto={h.responde}
      nota={h.real.escribe ? quienLaPuedeUsar(h.real.guarda) : undefined}
      ejemplos={h.preguntas}
      rotuloDeEjemplos={h.real.escribe ? "Pídeselo, por ejemplo:" : "Pregúntale, por ejemplo:"}
      nombres={[h.nombre]}
      rotuloDeNombres="En Claude se llama"
    />
  );
}
