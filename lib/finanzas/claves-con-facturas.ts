/**
 * lib/finanzas/claves-con-facturas.ts — las dos claves del desglose por servicio con las facturas.
 *
 * Sin imports a propósito: las usa el cálculo del punto de equilibrio, que también entra en el código de las pantallas, y
 * traerlas de `fuente-del-facturado` sumaba un ciclo de imports (KNOWN-ERRORS: un import así ya tumbó el build de
 * producción con tsc en verde).
 */

/** Las facturas dicen servicio o licencia, no qué servicio. */
export const SERVICIO_CON_FACTURAS = "FACTURAS_SERVICIO";
export const LICENCIAS_CON_FACTURAS = "FACTURAS_LICENCIAS";
