/**
 * lib/conector-claude/pagina-del-conector.ts — lo que ve una PERSONA que abre la dirección del conector en el navegador
 * (https://nexus.smarteamcr.com/api/mcp). PURO: la prueba es ./pagina-del-conector.test.ts.
 *
 * Por qué (4 dic): Elías la abrió y «no vio nada»: la ruta le respondía a Claude (un 401 sin cuerpo). Ahora, a un GET de
 * navegador (pide `text/html`, sin token) le responde una página que dice qué es y cómo se conecta. A Claude (POST, o el
 * GET de streaming que pide `text/event-stream`) le sigue respondiendo el servidor MCP, igual que antes. La página no
 * lleva datos de nadie: solo la dirección.
 */

/** ¿Es una persona con el navegador, y no Claude? */
export function esUnNavegador(req: Request): boolean {
  if (req.method !== "GET" || req.headers.get("authorization")) return false;
  const acepta = (req.headers.get("accept") ?? "").toLowerCase();
  return acepta.includes("text/html") && !acepta.includes("text/event-stream");
}

const escapar = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export function paginaDelConector(d: { emisor: string; recurso: string }): string {
  const recurso = escapar(d.recurso);
  const conexiones = escapar(`${d.emisor}/integrations/claude-connections`);
  return `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>Conector de Nexus para Claude</title>
<style>
  :root { --fondo: #f6f7f9; --caja: #ffffff; --linea: #e3e6ea; --texto: #1c2430; --suave: #5b6675; --marca: #0e7c86; }
  @media (prefers-color-scheme: dark) { :root { --fondo: #0f1419; --caja: #171d24; --linea: #2a323c; --texto: #e7ebf0; --suave: #9aa5b1; --marca: #3cc2cc; } }
  * { box-sizing: border-box; }
  body { margin: 0; background: var(--fondo); color: var(--texto); font: 15px/1.55 system-ui, -apple-system, "Segoe UI", sans-serif; }
  main { max-width: 560px; margin: 48px auto; padding: 0 16px; }
  .caja { background: var(--caja); border: 1px solid var(--linea); border-radius: 12px; padding: 24px; }
  .marca { color: var(--marca); font-size: 12px; font-weight: 600; letter-spacing: .06em; text-transform: uppercase; margin: 0 0 6px; }
  h1 { font-size: 20px; margin: 0 0 8px; }
  p { margin: 0 0 12px; color: var(--suave); }
  h2 { font-size: 15px; margin: 20px 0 8px; }
  ol { margin: 0 0 16px; padding-left: 20px; }
  li { margin: 4px 0; }
  code { display: block; padding: 10px 12px; border: 1px solid var(--linea); border-radius: 8px; font: 14px ui-monospace, Consolas, monospace; color: var(--texto); word-break: break-all; margin: 0 0 16px; }
  a { color: var(--marca); font-weight: 600; text-decoration: none; }
  a:hover { text-decoration: underline; }
</style>
</head>
<body>
<main>
  <div class="caja">
    <p class="marca">Nexus · Smarteam</p>
    <h1>Esta es la dirección del conector de Nexus para Claude</h1>
    <p>Con ella, tu Claude lee lo que tú ves en Nexus (las cuentas, sus reuniones, sus documentos y sus tareas) y, con tu aprobación, guarda notas, elige reuniones para un documento y lo genera. Una cuenta por vez; nunca publica nada al cliente. No se abre aquí: se agrega en Claude.</p>
    <code>${recurso}</code>
    <h2>En el Claude de Smarteam (plan Team)</h2>
    <p><strong>Quien administra la organización, una sola vez:</strong></p>
    <ol>
      <li>En claude.ai, abre <strong>Configuración de la organización › Conectores</strong>.</li>
      <li>Toca <strong>Agregar › Personalizado › Web</strong>.</li>
      <li>Pega la dirección de arriba y ponle de nombre «Nexus».</li>
      <li>En la autenticación, deja <strong>OAuth con registro automático</strong>.</li>
    </ol>
    <p><strong>Cada persona:</strong></p>
    <ol>
      <li>En claude.ai, abre <strong>Personalizar › Conectores</strong>.</li>
      <li>Busca «Nexus» (marcado <strong>Custom</strong>) y toca <strong>Conectar</strong>.</li>
      <li>Entra a Nexus con tu cuenta de Google y toca <strong>Permitir</strong>.</li>
    </ol>
    <h2>En una cuenta personal de Claude</h2>
    <p>Configuración › Conectores › Agregar conector personalizado › pega la dirección › Conectar › entra a Nexus › Permitir.</p>
    <p>Una vez conectado en claude.ai, también funciona en la app de escritorio y en el teléfono.</p>
    <p><a href="${conexiones}">Ver tus conexiones con Claude en Nexus</a></p>
  </div>
</main>
</body>
</html>`;
}
