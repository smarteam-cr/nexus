# Registro: Finanzas en el conector, un superpoder de contexto

Pedido de Elías (16 dic): que cualquiera de Smarteam le pregunte a Claude por el dinero y reciba la respuesta correcta a
la primera, con su fuente, su fecha y su definición. Se trabaja en ciclos: preguntas reales de cada persona, corridas con
sus permisos reales en solo lectura contra producción, la falla más importante, el arreglo y otra corrida.

Una línea por ciclo: qué fallaba · qué cambió · cómo funciona ahora · si está en producción.

| # | Qué fallaba | Qué cambió | Cómo funciona ahora | ¿En producción? |
|---|---|---|---|---|
| 1 | Para kölbi circulaban tres porcentajes (25, 30 y 44 %) porque cada uno medía algo distinto; la concentración solo miraba lo facturado; la comisión de HubSpot no se veía por cliente. | Una definición del **ingreso de Smarteam** (servicio facturado + comisiones de aliados confirmadas, sin licencias) en `lib/finanzas/ingreso-de-smarteam.ts`, y el reparto de cada pago de HubSpot por cuenta con lo que proyecta Partner. La usan la concentración, el resumen del crecimiento, el mes y el estado de cuenta. | «¿Cuánto pesa kölbi?»: 23,8 % del ingreso de Smarteam de 2026 (US$185.309 de US$777.651), con solo servicio (22,7 %) y con licencias (50,6 %) al lado y en qué se diferencian. kölbi deja unos US$56.496 de comisión de HubSpot en el año (estimado) y US$4.702 al mes hoy. Sin la Caja, la cuenta da su ingreso pero no su parte del total. | No: rama `claude/finanzas-superpoder` |
