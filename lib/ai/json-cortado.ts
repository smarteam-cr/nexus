/**
 * lib/ai/json-cortado.ts — REPARAR UN JSON QUE LA IA DEJÓ CORTADO (stop_reason = max_tokens). PURO.
 *
 * Nació en el generador de ideas de marketing (lib/marketing/agents/generate-ideas.ts, que lo sigue exportando con su
 * nombre) y se mudó acá el 4 dic para que lo use también el recorrido del documento (lib/recorridos/explicaciones.ts) sin
 * importar el interior de otro módulo (ARCHITECTURE §5 y §6 regla 3).
 */

/**
 * Repara un JSON truncado (stop_reason=max_tokens): cierra comillas/objetos/
 * arrays abiertos en el orden CORRECTO usando una pila (el último abierto es
 * el primero en cerrarse) — a diferencia de un simple conteo de profundidad,
 * que cierra en el orden equivocado en cuanto hay un array anidado dentro de
 * un objeto (exactamente la forma de esta respuesta: contentIdeas[]/
 * pillarSuggestions[] dentro del objeto raíz). El último ítem incompleto queda
 * con campos truncados: lo descarta quien lee (el Zod por ítem de
 * `normalizeCollection`, o el recorte por elemento entero del recorrido).
 * null si no hay nada que reparar.
 */
export function repairTruncatedJson(s: string): string | null {
  const stack: Array<"{" | "["> = [];
  let inStr = false;
  let esc = false;
  for (const ch of s) {
    if (esc) {
      esc = false;
      continue;
    }
    if (ch === "\\" && inStr) {
      esc = true;
      continue;
    }
    if (ch === '"') {
      inStr = !inStr;
      continue;
    }
    if (inStr) continue;
    if (ch === "{" || ch === "[") stack.push(ch);
    else if (ch === "}" || ch === "]") stack.pop();
  }
  if (stack.length === 0 && !inStr) return null; // nada que reparar
  let suffix = inStr ? '"' : "";
  for (let i = stack.length - 1; i >= 0; i--) suffix += stack[i] === "{" ? "}" : "]";
  return s + suffix;
}
