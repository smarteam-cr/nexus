/**
 * lib/exploraciones/el-problema-es-del-negocio.ts — la regla de lo que ve el cliente en el diagnóstico de rendimiento: el
 * problema es del negocio, nunca del proyecto con Smarteam (9 dic, Elías con TEC · TAE: el titular salió «Las
 * capacitaciones no se han aplicado en Ventas», y eso «nos pone a nosotros en una mala posición»). Las ocho reuniones de
 * TAE eran de trabajo (seguimientos de la implementación) y nada le impedía al Resumen presentar el avance del proyecto
 * como el problema del cliente.
 *
 * La leen el pedido del Resumen y sus pedidos de arreglo (resumen-de-la-escala.ts, que además la revisa en el código con
 * `hablaDelProyecto`) y el «por qué» de cada nivel que propone el agente que ubica (agente-pedido.ts). SIN imports a
 * propósito: agente-pedido.ts va también en el bundle de instrumentation.ts, y un import de más ya tumbó el build de
 * producción una vez (KNOWN-ERRORS, 25 nov).
 */

/** La regla del pedido del Resumen, junto a la regla 0 (el problema principal). */
export const EL_PROBLEMA_ES_DEL_NEGOCIO = `EL PROBLEMA ES DEL NEGOCIO, NUNCA DEL PROYECTO CON SMARTEAM. Vale para toda pieza que ve el cliente: el titular, la portada, lo que frena, los retos, los puntos clave, la fricción del recorrido y las cifras. Escribe lo que la empresa no puede hacer o lo que le cuesta: vender, medir, matricular, cobrar, decidir con datos. Nunca el estado de la implementación: lo que se capacitó o no se aplicó, la adopción de una herramienta, el avance del proyecto, lo que falta configurar, una integración o una conexión que se está armando o que falló, un error del proyecto. Si un dolor aparece en una reunión de trabajo, escribe su consecuencia en el negocio, la que dijo la empresa, con su cita (forma: no «El equipo no aplica lo que se capacitó» ni «La integración no funciona», sino «Las cotizaciones se arman a mano. La gerencia no sabe cuántas quedan abiertas.», con la cita de quien dijo cada cosa). Si la empresa no dijo ninguna consecuencia en el negocio, no lo escribas.`;

/** Lo mismo, corto, para los pedidos que corrigen o completan piezas: que un arreglo no la vuelva a meter. */
export const NUNCA_EL_PROYECTO =
  "Todo habla del NEGOCIO, nunca del proyecto con Smarteam: lo que la empresa no puede hacer o lo que le cuesta (vender, medir, matricular, cobrar, decidir con datos); nunca lo que se capacitó o no se aplicó, la adopción de una herramienta, el avance del proyecto, lo que falta configurar ni una integración o una conexión que falla. Si te llega con ese problema, escribe la consecuencia en el negocio que dicen sus citas; si sus citas no dicen ninguna, omítela.";

/** El «por qué» de un nivel que propone el agente que ubica. */
export const EL_PORQUE_HABLA_DEL_NEGOCIO =
  "Habla de cómo trabaja la empresa, nunca del estado del proyecto con Smarteam (lo que se capacitó o no se aplicó, la adopción de una herramienta, lo que falta configurar, una integración que falla): si la pista sale de una reunión de trabajo, di lo que muestra de su operación («las cotizaciones se arman a mano»).";
