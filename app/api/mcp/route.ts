/**
 * app/api/mcp/route.ts — Nexus como conector de Claude: el servidor MCP (fase 1, solo lectura; docs/plan-conector-claude.md).
 *
 * Transporte Streamable HTTP sin sesiones con `mcp-handler` sobre el SDK oficial. Las lecturas viven en
 * lib/conector-claude/ (el orden, en registro-server.ts); acá solo se verifica quién llama, se ponen los topes, se
 * registra cada llamada y se traduce.
 *
 * Dos entradas:
 *  - **El token de la puerta OAuth propia** (lib/conector-claude/conexiones-server.ts › `verificarAcceso`): vigente, de
 *    una conexión sin cortar, emitido PARA este recurso, y de una persona del equipo, activa y con la celda del conector.
 *    Si no, 401 con la dirección de los metadatos (RFC 9728) y Claude abre el login.
 *  - **El token de prueba** de la fase 0 (./token-de-prueba.ts): solo con la base local y fuera de un build de
 *    producción. Contra producción no abre nada.
 *
 * Los ATAJOS (2026-12-09, lib/conector-claude/atajos.ts): un prompt por plantilla HTML activa («plantilla-…»), con la
 * cuenta y lo que pide la persona. El completado de la cuenta lo responde un manejador propio porque el del SDK no sabe
 * quién llama: con la persona, devuelve SOLO las cuentas que ve (`cuentasQueVe`, la lista de `buscar_cuenta`).
 *
 * Los FLUJOS (2026-12-11, lib/conector-claude/flujos.ts): un prompt por trabajo frecuente con una cuenta («nexus-…»:
 * preparar una reunión, el seguimiento, cómo va, el riesgo, el resumen para la dirección, lo vendido contra lo hecho, qué
 * dijo el cliente), con el mismo completado de la cuenta. Tampoco leen nada: ponen el pedido.
 *
 * FINANZAS (2026-12-15, lib/conector-claude/finanzas-server.ts): cada herramienta pide el permiso de su pantalla. El
 * servidor se arma en cada pedido, sabiendo quién llama (`pedidoEnCurso`): a quien no tiene el permiso no se le listan.
 * Si igual llama a una, se registra habilitada solo para ese `tools/call` y responde la negativa de su guarda (en vez del
 * «Tool disabled» en inglés del SDK). La guarda se mira dos veces: acá, antes de leer, y dentro de la herramienta.
 *
 * ⛔ El middleware deja pasar `/api/mcp` sin la cookie de Supabase porque la autenticación es el token, acá.
 */
import { AsyncLocalStorage } from "node:async_hooks";
import { createMcpHandler, withMcpAuth } from "mcp-handler";
import type { AuthInfo, McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { contextoDeOperacion } from "@/lib/operaciones/contexto-server";
import { personaDelConector, type PersonaDelConector } from "@/lib/conector-claude/persona-server";
import { tokenDePruebaValido } from "@/lib/conector-claude/token-de-prueba";
import { verificarAcceso } from "@/lib/conector-claude/conexiones-server";
import { direccionesDeLaPuerta } from "@/lib/conector-claude/direcciones-server";
import { ALCANCES_QUE_HAY } from "@/lib/conector-claude/oauth";
import { faltaElAlcance } from "@/lib/conector-claude/alcance";
import { HERRAMIENTAS_DEL_CONECTOR, comoRespuestaDeMcp } from "@/lib/conector-claude/registro-server";
import { NO_EXISTE, type Herramienta } from "@/lib/conector-claude/base-server";
import { esUnNavegador, paginaDelConector } from "@/lib/conector-claude/pagina-del-conector";
import { TURNOS_DE_LA_MEMORIA, TURNOS_DEL_CONECTOR, conTurno, motivoDelTope, registrarLlamada, type ResultadoDeLaLlamada } from "@/lib/conector-claude/topes-server";
import { atajosVigentes, completarCuenta } from "@/lib/conector-claude/atajos-server";
import { mensajeDelAtajo, nombreDelAtajo, tituloDelAtajo, type PlantillaDelAtajo } from "@/lib/conector-claude/atajos";
import { FLUJOS, mensajeDelFlujo, nombreDelFlujo, tituloDelFlujo } from "@/lib/conector-claude/flujos";
import { INSTRUCCIONES_DEL_CONECTOR } from "@/lib/conector-claude/instrucciones";
import { puedeEnFinanzas, veLaHerramienta } from "@/lib/conector-claude/finanzas-acceso-server";
import { negativaDeFinanzas } from "@/lib/conector-claude/finanzas-guardas";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const error = (text: string) => ({ content: [{ type: "text" as const, text }], isError: true });
const OCUPADO = "Nexus está ocupado respondiendo otras lecturas. Vuelve a intentarlo en unos segundos.";

/** Lo que la verificación deja en `authInfo.extra` para las herramientas: quién es y de qué conexión. */
interface QuienLlama {
  persona: PersonaDelConector;
  conexionId: string | null;
}

function quienLlama(authInfo: AuthInfo | undefined): QuienLlama | null {
  const q = authInfo?.extra?.quien as QuienLlama | undefined;
  return q?.persona ? q : null;
}

/** Lo que el servidor de cada pedido sabe al armarse: quién llama y qué método pide. */
const pedidoEnCurso = new AsyncLocalStorage<{ quien: QuienLlama | null; metodo: string | null }>();

/** El método JSON-RPC del pedido. null si no se puede leer o es un lote (entonces se arma como para listar). */
async function metodoDelPedido(req: Request): Promise<string | null> {
  if (req.method !== "POST") return null;
  try {
    const cuerpo: unknown = await req.clone().json();
    if (!cuerpo || typeof cuerpo !== "object" || Array.isArray(cuerpo)) return null;
    const metodo = (cuerpo as { method?: unknown }).method;
    return typeof metodo === "string" ? metodo : null;
  } catch {
    return null;
  }
}

/** Cada herramienta, con su esquema de entrada (zod) y su lectura. El SDK valida la entrada antes de llamar. */
function registrar(server: McpServer, h: Herramienta<z.ZodObject>) {
  return server.registerTool(
    h.nombre,
    {
      title: h.titulo,
      description: h.descripcion,
      inputSchema: h.entrada,
      // Las que leen corren sin pedir aprobación cada vez; las que escriben (fase 3) la piden: `readOnlyHint: false`.
      annotations: h.escribe
        ? { readOnlyHint: false, destructiveHint: !!h.reescribe, idempotentHint: false, openWorldHint: false }
        : { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async (args, ctx) => {
      const quien = quienLlama(ctx.http?.authInfo);
      if (!quien) return error("Falta la autorización.");
      // La segunda barrera del alcance (la primera es `requiredScopes`, abajo): ./lib/conector-claude/alcance.ts.
      const falta = faltaElAlcance(h, ctx.http?.authInfo?.scopes ?? []);
      if (falta) return error(falta);
      // ⛔ Finanzas: el permiso de su pantalla, antes de leer (la herramienta lo vuelve a mirar adentro).
      if (h.guarda && !(await puedeEnFinanzas(quien.persona.teamMember, h.guarda))) return error(negativaDeFinanzas(h.guarda));
      const t0 = Date.now();
      // Por su id; con el nombre, el id al que se resolvió (`cuentaResuelta`): «Conexiones con Claude» busca la cuenta por id.
      let cuentaPedida = typeof (args as { cuenta?: unknown }).cuenta === "string" ? ((args as { cuenta: string }).cuenta as string) : null;
      const anotar = (resultado: ResultadoDeLaLlamada, caracteres: number) =>
        registrarLlamada({ conexionId: quien.conexionId, appUserId: quien.persona.appUser.id, herramienta: h.nombre, cuentaPedida, resultado, caracteres, ms: Date.now() - t0 });

      const tope = await motivoDelTope(quien.persona.appUser.id);
      if (tope) {
        await anotar("tope", 0);
        return error(tope);
      }
      try {
        const leer = () => h.leer(contextoDeOperacion(quien.persona.teamMember), args);
        // Como mucho 3 llamadas a la vez, y una sola lectura de la memoria (abre muchas conexiones a la base).
        const hecho = await conTurno(TURNOS_DEL_CONECTOR, () => (h.leeLaMemoria ? conTurno(TURNOS_DE_LA_MEMORIA, leer) : leer().then((r) => ({ hecho: r }))));
        if (!hecho?.hecho) {
          await anotar("ocupado", 0);
          return error(OCUPADO);
        }
        cuentaPedida = hecho.hecho.hecho.cuentaResuelta ?? cuentaPedida;
        const r = comoRespuestaDeMcp(hecho.hecho.hecho);
        const largo = r.content[0]?.text.length ?? 0;
        // «No existe.» solo, o seguido de la guía (una cuenta pedida por un nombre que no ve): lo mismo para el registro.
        await anotar(r.isError ? (r.content[0]?.text.startsWith(NO_EXISTE) ? "no_existe" : "error") : "ok", largo);
        return r;
      } catch (e) {
        console.error(`[conector] ${h.nombre} falló:`, e instanceof Error ? `${e.name}: ${e.message}` : String(e));
        await anotar("error", 0);
        return error("No pude leer Nexus ahora. Vuelve a intentarlo en un rato.");
      }
    },
  );
}

/** Lo que pide un atajo: la cuenta (con completado) y, si quiere, qué más pide la persona. */
const ARGUMENTOS_DEL_ATAJO = z.object({
  cuenta: z.string().trim().min(1).max(120).describe("La cuenta (cliente o prospecto): su nombre o parte del nombre, como está en Nexus."),
  instrucciones: z.string().trim().max(4_000).optional().describe("Lo que quieres además, si algo: un énfasis, qué dejar fuera, para quién es…"),
});

const SIN_VALORES = { completion: { values: [], total: 0, hasMore: false } };
/** Claude pide un completado por cada letra: si los turnos están ocupados, no espera más que esto (sin sugerencias). */
const ESPERA_DEL_COMPLETADO_MS = 1_500;

/** Se anota como una llamada más (sin leer nada): así se ve si el equipo usa los atajos y los flujos. */
async function anotarElPrompt(authInfo: AuthInfo | undefined, nombre: string, texto: string) {
  const quien = quienLlama(authInfo);
  // `cuentaPedida` es un id, y aquí solo hay lo que escribió la persona: va vacía.
  if (quien) await registrarLlamada({ conexionId: quien.conexionId, appUserId: quien.persona.appUser.id, herramienta: nombre, cuentaPedida: null, resultado: "ok", caracteres: texto.length, ms: 0 });
}

/** Un atajo por plantilla y un prompt por flujo, y el completado de su cuenta con las cuentas que ve quien llama. */
function registrarAtajos(server: McpServer, atajos: readonly PlantillaDelAtajo[]) {
  const nombres = new Set<string>();
  for (const f of FLUJOS) {
    const nombre = nombreDelFlujo(f.clave);
    nombres.add(nombre);
    const argumentos = f.instrucciones
      ? ARGUMENTOS_DEL_ATAJO.extend({ instrucciones: z.string().trim().max(4_000).optional().describe(f.instrucciones) })
      : ARGUMENTOS_DEL_ATAJO;
    server.registerPrompt(nombre, { title: tituloDelFlujo(f.titulo), description: f.descripcion, argsSchema: argumentos }, async (args, ctx) => {
      const texto = mensajeDelFlujo(f, args);
      await anotarElPrompt(ctx.http?.authInfo, nombre, texto);
      return { description: `${f.titulo} · «${args.cuenta}»`, messages: [{ role: "user" as const, content: { type: "text" as const, text: texto } }] };
    });
  }
  for (const a of atajos) {
    const nombre = nombreDelAtajo(a.slug);
    nombres.add(nombre);
    server.registerPrompt(nombre, { title: tituloDelAtajo(a.nombre), description: a.paraQue, argsSchema: ARGUMENTOS_DEL_ATAJO }, async (args, ctx) => {
      const texto = mensajeDelAtajo(a, args);
      await anotarElPrompt(ctx.http?.authInfo, nombre, texto);
      return { description: `${a.nombre} para «${args.cuenta}»`, messages: [{ role: "user" as const, content: { type: "text" as const, text: texto } }] };
    });
  }
  server.server.setRequestHandler("completion/complete", async (req, ctx) => {
    const { ref, argument } = req.params;
    if (ref.type !== "ref/prompt" || !nombres.has(ref.name) || argument.name !== "cuenta") return SIN_VALORES;
    const quien = quienLlama(ctx.http?.authInfo);
    if (!quien) return SIN_VALORES;
    try {
      // Con turno, como las herramientas: una ráfaga de completados no puede ocupar el pool de toda la app.
      const hecho = await conTurno(TURNOS_DEL_CONECTOR, () => completarCuenta(contextoDeOperacion(quien.persona.teamMember), argument.value), ESPERA_DEL_COMPLETADO_MS);
      return hecho ? { completion: hecho.hecho } : SIN_VALORES;
    } catch (e) {
      console.error("[conector] el completado de la cuenta falló:", e instanceof Error ? `${e.name}: ${e.message}` : String(e));
      return SIN_VALORES;
    }
  });
}

const servidor = createMcpHandler(
  async (server) => {
    const pedido = pedidoEnCurso.getStore();
    const persona = pedido?.quien?.persona.teamMember ?? null;
    for (const h of HERRAMIENTAS_DEL_CONECTOR) {
      const registrada = registrar(server, h);
      // ⛔ Una de Finanzas sin el permiso de su pantalla no se lista; en un `tools/call` queda, y su guarda dice que no.
      if (h.guarda && pedido?.metodo !== "tools/call" && !(persona && (await veLaHerramienta(persona, h)))) registrada.disable();
    }
    registrarAtajos(server, await atajosVigentes());
  },
  {
    serverInfo: { name: "nexus", version: "1.0.0" },
    // Los atajos, los flujos y su completado se declaran siempre: la conexión los negocia al empezar.
    capabilities: { prompts: { listChanged: false }, completions: {} },
    instructions: INSTRUCCIONES_DEL_CONECTOR,
  },
);

/** Quién llama: el token de la puerta OAuth, o el de prueba con la base local. */
async function verificar(req: Request, bearer?: string): Promise<AuthInfo | undefined> {
  const entorno = { token: process.env.NEXUS_CONECTOR_TOKEN_DE_PRUEBA, databaseUrl: process.env.DATABASE_URL, nodeEnv: process.env.NODE_ENV };
  if (tokenDePruebaValido(bearer, entorno)) {
    const persona = await personaDelConector({ email: process.env.NEXUS_CONECTOR_PERSONA_DE_PRUEBA ?? "" });
    if (!persona) return undefined;
    const quien: QuienLlama = { persona, conexionId: null };
    return { token: "prueba-local", clientId: "prueba-local", scopes: [...ALCANCES_QUE_HAY], extra: { quien } };
  }
  const { recurso } = direccionesDeLaPuerta(req);
  const a = await verificarAcceso(bearer, recurso);
  if (!a) return undefined;
  const quien: QuienLlama = { persona: a.persona, conexionId: a.conexionId };
  return { token: bearer ?? "", clientId: a.clienteOAuth, scopes: a.alcances, expiresAt: a.venceEn, resource: new URL(recurso), extra: { quien } };
}

/** Con la ruta del recurso en la dirección de los metadatos (RFC 9728 §3.1); los dos caminos responden lo mismo. */
/** El servidor del pedido, sabiendo quién llama y qué pide (`withMcpAuth` deja la autorización en `req.auth`). */
async function servidorDelPedido(req: Request) {
  const quien = quienLlama((req as Request & { auth?: AuthInfo }).auth);
  return pedidoEnCurso.run({ quien, metodo: await metodoDelPedido(req) }, () => servidor(req));
}

function handler(req: Request) {
  return withMcpAuth(servidorDelPedido, verificar, {
    required: true,
    /* Los dos alcances (2026-12-04): una conexión de antes, que solo tiene `nexus.leer`, recibe 403 insufficient_scope y
       Claude vuelve a pedir permiso con los dos (step-up). Así una conexión nueva también los pide (va en el desafío). */
    requiredScopes: [...ALCANCES_QUE_HAY],
    resourceUrl: direccionesDeLaPuerta(req).emisor,
    resourceMetadataPath: "/.well-known/oauth-protected-resource/api/mcp",
  })(req);
}

/**
 * Una persona que abre la dirección en el navegador ve qué es y cómo se conecta (./pagina-del-conector.ts), en vez de un
 * 401 sin cuerpo. Claude (con token, o pidiendo el stream) sigue por el servidor MCP.
 */
function GET(req: Request) {
  if (esUnNavegador(req)) {
    return new Response(paginaDelConector(direccionesDeLaPuerta(req)), { status: 200, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } });
  }
  return handler(req);
}

export { GET, handler as POST, handler as DELETE };
