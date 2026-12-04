/**
 * /oauth/authorize — la pantalla de permiso del conector de Claude (fase 1, docs/plan-conector-claude.md › 2.2).
 *
 * Claude abre esta dirección con el pedido de OAuth en la URL. Sin sesión, el portero (middleware.ts) guarda el pedido
 * en una cookie corta, manda al login de Google de siempre y, al volver, /oauth/continue lo trae de vuelta acá.
 *
 * ⛔ La persona es la de la sesión REAL (`getSupabaseUser`), nunca la de «Ver como». Tiene que pasar los filtros del
 * login y la celda del conector (lib/conector-claude/persona-server.ts). Un pedido con un cliente o una vuelta que no son
 * de Claude se muestra acá y no se manda a ningún lado; los demás errores vuelven a Claude con su código de OAuth.
 * «Permitir» va por POST a /oauth/authorize/decision, que vuelve a validar todo.
 */
import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { getSupabaseUser } from "@/lib/supabase/server";
import { Button } from "@/components/ui/Button";
import { clienteConocido } from "@/lib/conector-claude/cliente-oauth-server";
import { direccionesDeLaPantalla } from "@/lib/conector-claude/direcciones-server";
import { urlDeVuelta, validarPedido, type ParametrosDelPedido } from "@/lib/conector-claude/oauth";
import { personaPorCorreo } from "@/lib/conector-claude/persona-server";
import { CLAVES_DEL_PEDIDO as CLAVES } from "@/lib/conector-claude/pedido-guardado";
import { COOKIE_VER_COMO } from "@/lib/auth/ver-como";

export const dynamic = "force-dynamic";


function Marco({ children }: { children: React.ReactNode }) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-surface-muted px-4 py-10">
      <div className="w-full max-w-md space-y-6 rounded-xl border border-line bg-surface p-6 shadow-sm">{children}</div>
    </main>
  );
}

function Aviso({ titulo, texto }: { titulo: string; texto: string }) {
  return (
    <Marco>
      <div className="space-y-2">
        <h1 className="text-xl font-semibold text-fg">{titulo}</h1>
        <p className="text-sm text-fg-secondary">{texto}</p>
      </div>
    </Marco>
  );
}

export default async function PermisoDeClaude({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const crudos = await searchParams;
  const p: ParametrosDelPedido = {};
  for (const k of CLAVES) {
    const v = crudos[k];
    // Un parámetro repetido es un pedido mal armado (RFC 6749 3.1): no se elige uno.
    if (Array.isArray(v)) return <Aviso titulo="No se pudo conectar" texto={`El pedido trae «${k}» dos veces.`} />;
    if (v !== undefined) p[k] = v;
  }
  const d = await direccionesDeLaPantalla();
  const v = validarPedido(p, await clienteConocido(p.client_id), d);
  if (!v.ok && "mostrar" in v) {
    // Para diagnosticar desde el servidor (el client_id y la vuelta son públicos, no hay nada de la persona).
    // Recortado y en JSON: lo que manda el pedido no puede meter saltos de línea ni llenar el registro.
    const dato = (x: string | undefined) => JSON.stringify((x ?? "").slice(0, 200));
    console.warn(`[conector] pedido rechazado: ${v.mostrar} client_id=${dato(p.client_id)} redirect_uri=${dato(p.redirect_uri)}`);
    return <Aviso titulo="No se pudo conectar" texto={`${v.mostrar} Vuelve a Claude y prueba «Conectar» otra vez; si sigue pasando, avísale a Elías.`} />;
  }
  if (!v.ok) redirect(urlDeVuelta(v.volverA, { error: v.error, error_description: v.descripcion, state: v.state }, d.emisor));

  const usuario = await getSupabaseUser();
  const persona = usuario?.email ? await personaPorCorreo(usuario.email) : null;
  if (!persona) {
    return (
      <Aviso
        titulo="Tu usuario no puede conectar Claude todavía"
        texto="Para conectar tu Claude con Nexus necesitas el permiso «Conectar su Claude a Nexus». Pídeselo a Elías: se da por persona, en Equipo."
      />
    );
  }

  // Mirando como otra persona, Nexus es solo lectura (middleware.ts): «Permitir» terminaría en un 403 crudo.
  if ((await cookies()).has(COOKIE_VER_COMO)) {
    return (
      <Aviso
        titulo="Sal de «Ver como» para conectar Claude"
        texto="Estás mirando Nexus como otra persona, y así no se puede dar permisos. Sal de «Ver como» en Nexus y vuelve a conectar desde Claude: la conexión siempre queda a tu nombre."
      />
    );
  }

  const { pedido } = v;
  return (
    <Marco>
      <div className="space-y-2">
        <p className="text-xs font-semibold uppercase tracking-wide text-brand">Nexus · Smarteam</p>
        <h1 className="text-xl font-semibold text-fg">{pedido.nombreDelCliente} quiere trabajar en Nexus con tu usuario</h1>
        <p className="text-sm text-fg-secondary">
          Entras como <span className="font-medium text-fg">{persona.teamMember.name}</span> ({persona.appUser.email}).
        </p>
      </div>

      <div className="space-y-2">
        <h2 className="text-sm font-semibold text-fg">Podrá leer, solo de las cuentas que ves en Nexus</h2>
        <ul className="list-disc space-y-1 pl-5 text-sm text-fg-secondary">
          <li>Lo que Nexus sabe de cada cuenta, sus reuniones (también la transcripción) y sus documentos.</li>
          <li>Las tareas, la preventa, los negocios y las personas de HubSpot.</li>
          <li>Una cuenta por vez. Cada lectura queda registrada.</li>
        </ul>
        <h2 className="pt-2 text-sm font-semibold text-fg">Podrá guardar, siempre con tu aprobación en Claude</h2>
        <ul className="list-disc space-y-1 pl-5 text-sm text-fg-secondary">
          <li>Notas en la cuenta, marcadas «vía Claude» (solo en Nexus).</li>
          <li>Qué reuniones lee un documento, y generar un documento como el botón «Generar»: queda como borrador.</li>
        </ul>
        <h2 className="pt-2 text-sm font-semibold text-fg">No podrá</h2>
        <ul className="list-disc space-y-1 pl-5 text-sm text-fg-secondary">
          <li>Publicar nada al cliente ni escribir en HubSpot. Generar un documento que ya existe reescribe lo que escribió la IA: te lo pregunta antes.</li>
          <li>Ver cobranza, facturación, rentabilidad, comisiones ni salarios.</li>
        </ul>
      </div>

      <p className="text-xs text-fg-muted">
        Después vuelves a <span className="font-medium text-fg-secondary">{pedido.hostDeLaVuelta}</span>
        {pedido.tipoDeVuelta === "local" ? " (Claude Code, en tu computadora)" : ""}. Puedes cortar la conexión cuando quieras desde
        Nexus, en «Conexiones con Claude».
      </p>

      <form method="post" action="/oauth/authorize/decision" className="flex justify-end gap-2">
        {CLAVES.map((k) => (p[k] !== undefined ? <input key={k} type="hidden" name={k} value={p[k]} /> : null))}
        <Button type="submit" name="decision" value="no" variant="secondary">
          No permitir
        </Button>
        <Button type="submit" name="decision" value="si" variant="primary">
          Permitir
        </Button>
      </form>
    </Marco>
  );
}
