/**
 * lib/plantillas/secciones/estilos.ts — LA HOJA DE ESTILOS ÚNICA de las plantillas HTML del conector (11 dic; DECISIONS
 * «Las plantillas del conector se arman con secciones comunes»). PURO.
 *
 * Es la del catálogo «Secciones comunes de las plantillas» de Claude Design (https://claude.ai/artifact/95fWCsz6aLa6umZYe9LD42),
 * tal cual: el aspecto editorial del motor (portada navy, secciones de 44 px con raya, rótulo royal, título de 30, tablas con
 * encabezado en mayúsculas sobre raya navy, chips). Claro fijo y hex literales: es un documento del cliente y no flipea
 * (ARCHITECTURE §1-WEB). Toda plantilla lleva ESTA hoja y ninguna otra (lo prueba secciones.test.ts): una regla nueva
 * se suma aquí y llega a todas.
 *
 * Al final va el rótulo «Solo para el equipo» sobre lo marcado con `data-interno` (lib/artefactos/lo-interno.ts): así se ve
 * también en la vista previa de Claude; el cliente nunca lo recibe, porque Nexus saca lo interno antes de servirle.
 *
 * Fuera del catálogo, a propósito: `.ficha` (las fichas punteadas son para el equipo de diseño, no van en la plantilla) y
 * `.equipo` (la ficha técnica de una automatización es solo del equipo y nunca va en un documento que puede ver el cliente).
 */

import { ESTILO_DE_LO_INTERNO } from "@/lib/artefactos/lo-interno";

export const LETRAS =
  "https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&family=JetBrains+Mono:wght@400;500&display=swap";

export const ESTILOS = `body{margin:0;background:#ffffff}
a{color:#0B58D3}a:hover{color:#051849}
.doc{font-family:'Plus Jakarta Sans',system-ui,'Segoe UI',sans-serif;color:#051849;background:#ffffff;font-size:16px;line-height:1.55}
.ancho{max-width:1120px;margin:0 auto}
.ejemplo{background:#FBF1E4;font-size:13px;padding:8px 32px;display:flex;gap:8px;flex-wrap:wrap}
.portada{background:#051849;color:#ffffff;padding:48px 32px 36px}
.portada .ancho{display:flex;flex-direction:column;gap:18px}
.portada .arriba{display:flex;flex-wrap:wrap;gap:24px;align-items:flex-end;justify-content:space-between}
.portada .textos{display:flex;flex-direction:column;gap:12px;flex:1 1 560px;min-width:0}
.portada .ceja{font-size:12px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:#1E8FF6}
.portada h1{margin:0;font-size:44px;line-height:1.08;font-weight:800;letter-spacing:-.02em;max-width:22ch;text-wrap:balance}
.portada .bajada{margin:0;font-size:18px;color:#C9D5F2;max-width:62ch}
.portada .caja{background:#FFD84A;color:#051849;padding:16px 20px;border-radius:8px;display:flex;flex-direction:column}
.portada .caja span{font-size:13px;font-weight:700}
.portada .caja b{font-size:34px;line-height:1.05;font-weight:800}
.portada .caja small{font-size:12px;font-weight:600}
.portada .etiquetas{display:flex;flex-wrap:wrap;gap:8px;margin:0;padding:0;list-style:none}
.portada .etiquetas li{font-size:12px;font-weight:600;padding:4px 10px;border-radius:999px;border:1px solid rgba(255,255,255,.35);color:#ffffff}
.portada .cifras{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(150px,100%),1fr));border:1px solid rgba(255,255,255,.2);border-radius:10px;overflow:hidden}
.portada .cifras div{padding:12px 14px;border-right:1px solid rgba(255,255,255,.2);display:flex;flex-direction:column;gap:2px}
.portada .cifras span{font-size:11px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:#9FB2DE}
.portada .cifras b{font-size:22px}
.vistas{border-bottom:1px solid #D9E0EC;background:#ffffff;padding:0 32px}
.vistas .ancho{display:flex;gap:4px;flex-wrap:wrap;align-items:center}
.vistas a{display:inline-flex;align-items:center;min-height:52px;padding:0 16px;font-weight:700;color:#5F6A88;text-decoration:none;border-bottom:3px solid transparent}
.vistas a[aria-selected="true"]{color:#051849;border-bottom-color:#051849}
.vistas a:focus-visible{outline:3px solid #1E8FF6;outline-offset:-3px}
.vistas .nota{margin-left:auto;font-size:13px;color:#5F6A88}
.vistas.indice a{min-height:40px;padding:0 10px;font-size:14px;font-weight:600}
.leyenda{padding:14px 32px;border-bottom:1px solid #D9E0EC;font-size:13px;color:#3B4668}
.leyenda .ancho{display:flex;flex-wrap:wrap;gap:8px 18px;align-items:center}
.sec{padding:44px 32px;border-bottom:1px solid #D9E0EC}
.sec.gris{background:#F3F6FB}
.sec.navy{background:#051849;color:#ffffff;padding:56px 32px;border-bottom:0}
.sec>.ancho{display:flex;flex-direction:column;gap:16px}
.rotulo{font-size:12px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:#0B58D3}
.sec.navy .rotulo{color:#FFD84A}
.sec h2{margin:0;font-size:30px;font-weight:800;line-height:1.2}
.sec .bajada{margin:0;color:#3B4668;max-width:72ch}
.sec.navy .bajada{color:#C9D4EE}
.sub-rotulo{font-size:12px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:#5F6A88;margin-top:8px}
.nota{margin:0;font-size:13px;color:#5F6A88}
.caja-tabla{overflow-x:auto;background:#ffffff;border:1px solid #D9E0EC;border-radius:10px}
.tb{width:100%;border-collapse:separate;border-spacing:0;overflow:clip;font-size:14px}
.tb th{text-align:left;font-size:12px;text-transform:uppercase;letter-spacing:.05em;color:#5F6A88;font-weight:700;padding:10px 12px;border-bottom:2px solid #051849;vertical-align:bottom}
.tb td{padding:12px;border-bottom:1px solid #D9E0EC;vertical-align:top;color:#3B4668}
.tb td:first-child{color:#051849;font-weight:600}
.tb tbody tr:last-child td{border-bottom:0}
.tb .sub{display:block;font-size:13px;color:#5F6A88;font-weight:500;margin-top:3px}
.tp td{padding:10px 10px;font-size:13.5px}
.tb tr.grupo td{background:#F3F6FB;color:#0B58D3;font-size:11.5px;font-weight:700;letter-spacing:.07em;text-transform:uppercase;padding:8px 10px;border-bottom:1px solid #D9E0EC}
.tb tr.grupo td .n{color:#5F6A88;font-weight:600;letter-spacing:0;text-transform:none;margin-left:6px}
.mono,code{font-family:'JetBrains Mono',ui-monospace,monospace;font-size:12px;background:#F3F6FB;padding:1px 5px;border-radius:4px;color:#051849;font-weight:500;word-break:break-all}
.c{display:inline-block;font-size:12px;font-weight:700;padding:2px 9px;border-radius:999px;white-space:nowrap;line-height:1.5}
.c-ac,.c-ok{color:#157347;background:#E4F3EA}.c-pr,.c-cur{color:#0B58D3;background:#E7EDFB}.c-su,.c-pen{color:#9A5B00;background:#FDF1DC}.c-no,.c-sist{color:#5F6A88;background:#EEF1F6}.c-rj,.c-roto{color:#B42318;background:#FDE8E6}
.tabs{display:flex;flex-direction:column;gap:14px}
.tablist{display:flex;flex-wrap:wrap;gap:4px;border-bottom:1px solid #D9E0EC}
.tab{font:inherit;font-size:14px;font-weight:700;color:#5F6A88;background:none;border:0;border-bottom:3px solid transparent;min-height:44px;padding:0 14px;cursor:pointer}
.tab[aria-selected="true"]{color:#051849;border-bottom-color:#051849}
.col{border:1px solid #D9E0EC;border-radius:6px;padding:2px 8px}
.pastillas{margin:6px 0 0;padding:0;list-style:none;display:flex;flex-wrap:wrap;gap:6px;font-size:13px}
details summary{cursor:pointer;color:#0B58D3;font-weight:600;font-size:13px;margin-top:6px}
.pipeline{background:#ffffff;border:1px solid #D9E0EC;border-radius:12px;padding:20px;display:flex;flex-direction:column;gap:14px}
.pipeline .cabeza{display:flex;flex-wrap:wrap;gap:6px 14px;align-items:baseline;justify-content:space-between}
.pipeline .cabeza b{font-size:20px;margin-left:6px}
.pipeline .cabeza small{font-size:13px;color:#5F6A88;margin-left:6px}
.etapas{display:grid;gap:4px}
.blk{min-height:56px;display:flex;flex-direction:column;align-items:flex-start;justify-content:center;padding:8px 22px 8px 26px;font-size:14px;font-weight:700;line-height:1.25;clip-path:polygon(0 0,calc(100% - 14px) 0,100% 50%,calc(100% - 14px) 100%,0 100%,14px 50%);-webkit-print-color-adjust:exact;print-color-adjust:exact}
.blk.uno{clip-path:polygon(0 0,calc(100% - 14px) 0,100% 50%,calc(100% - 14px) 100%,0 100%);padding-left:14px}
.prob{display:block;font-size:11px;font-weight:600;opacity:.85;margin-top:2px}
.etc{font-size:13px;color:#3B4668;display:flex;flex-direction:column;gap:6px;padding:10px 4px 0}
.etc b{display:block;font-size:11px;letter-spacing:.06em;text-transform:uppercase;color:#5F6A88}
.tarjetas{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(420px,100%),1fr));gap:16px}
.tarjeta{background:#ffffff;border:1px solid #D9E0EC;border-radius:10px;padding:16px 18px;display:flex;flex-direction:column;gap:8px}
.tarjeta>b{font-size:17px;line-height:1.35}
.tarjeta .texto{font-size:14px;color:#3B4668}
.tarjeta .pie{display:flex;flex-wrap:wrap;gap:8px;align-items:center;border-top:1px solid #D9E0EC;padding-top:10px;font-size:13px;color:#5F6A88}
.tarjeta .pie b{color:#051849}
.leyenda-fila{display:flex;flex-wrap:wrap;gap:8px 20px;font-size:13px;color:#5F6A88}
.leyenda-fila span{display:inline-flex;gap:6px;align-items:center}
.leyenda-fila i{width:12px;height:12px;border-radius:3px;border:1.5px solid}
.diagrama{display:grid;grid-template-columns:minmax(0,1fr) 150px minmax(0,1fr);align-items:center;background:#ffffff;border:1px solid #D9E0EC;border-radius:12px;padding:24px}
.diagrama .izq{display:flex;flex-direction:column;gap:12px}
.diagrama .sis{border:1.5px solid;border-radius:10px;padding:12px 14px}
.diagrama .sis b{display:block}
.diagrama .sis span{font-size:13px;color:#3B4668}
.diagrama .flechas{display:flex;flex-direction:column;gap:12px;align-items:center;font-size:12px;color:#5F6A88;text-align:center}
.diagrama .centro{border:2px solid #E0562F;background:#FDEBE5;border-radius:12px;padding:18px;display:flex;flex-direction:column;gap:6px}
.diagrama .centro b{font-size:20px}
.diagrama .centro span{font-size:14px;color:#3B4668}
.rayas{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(260px,100%),1fr));gap:16px 28px;font-size:15px;color:#3B4668}
.rayas>div{border-top:2px solid #051849;padding-top:10px}
.rayas>div>b{display:block;color:#051849}
.escalera{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(240px,100%),1fr));gap:12px}
.paso{border:1px solid rgba(255,255,255,.22);border-radius:10px;padding:14px 16px;display:flex;flex-direction:column;gap:4px;background:rgba(255,255,255,.04)}
.paso .quien{font-size:11px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:#9FB2DE}
.paso b{font-size:17px}
.paso .hecho{font-size:14px;color:#7BE0A6;font-weight:700}
.paso .pendiente{font-size:14px;color:#FFD84A;font-weight:700}
.paso .despues{font-size:14px;color:#9FB2DE;font-weight:700}
.paso small{font-size:13px;color:#C9D4EE}
.por-dentro{margin:0 0 12px;font-size:14px;color:#C9D4EE;max-width:72ch}
.visto-bueno{margin-top:20px;display:flex;flex-direction:column;gap:12px}
.visto-bueno .pide{margin:0;font-size:18px;font-weight:700;color:#FFD84A}
.pasos{margin:0;padding:0;list-style:none;display:flex;flex-direction:column}
.pasos li{display:grid;grid-template-columns:36px minmax(0,1fr) auto;gap:14px;padding:14px 0;border-bottom:1px solid #D9E0EC;align-items:start}
.pasos li:last-child{border-bottom:0}
.pasos .num{width:28px;height:28px;border-radius:50%;border:2px solid #051849;display:flex;align-items:center;justify-content:center;font-weight:700;font-size:13px}
.pasos .que b{display:block}
.pasos .que span{font-size:14px;color:#3B4668}
.pasos .cuando{display:flex;flex-direction:column;align-items:flex-end;gap:4px;font-size:13px;color:#5F6A88;text-align:right}
.niveles{display:flex;flex-direction:column}
.nivel{display:grid;grid-template-columns:minmax(0,220px) minmax(0,1fr) minmax(0,1fr);gap:16px 28px;padding:18px 0;border-bottom:1px solid #D9E0EC}
.nivel:last-child{border-bottom:0}
.nivel .area b{display:block;font-size:18px}
.nivel .punto{display:inline-flex;align-items:center;gap:8px;font-weight:800;font-size:15px;margin-top:4px}
.nivel .punto i{width:12px;height:12px;border-radius:50%;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.nivel .area small{display:block;font-size:13px;color:#5F6A88;margin-top:4px}
.nivel h3{margin:0 0 4px;font-size:11px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:#5F6A88}
.nivel ul{margin:0;padding-left:18px;font-size:14px;color:#3B4668;display:flex;flex-direction:column;gap:4px}
.escala-niveles{display:flex;flex-wrap:wrap;gap:8px 18px;font-size:13px;color:#3B4668}
.escala-niveles span{display:inline-flex;align-items:center;gap:6px}
.escala-niveles i{width:10px;height:10px;border-radius:50%;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.pie-doc{padding:28px 32px 48px;font-size:13px;color:#5F6A88}
@media (max-width:720px){.diagrama{grid-template-columns:1fr}.diagrama .flechas{display:none}.nivel{grid-template-columns:1fr}.portada h1{font-size:34px}}
@media print{[data-panel][hidden]{display:block!important}.noprint{display:none!important}}
${ESTILO_DE_LO_INTERNO}
`;
