/**
 * Esqueleto de /claude-connector/how-it-works («Conector de Claude › Cómo funciona»). FORMA REAL (page.tsx, con la
 * plantilla de components/pagina-informativa): SHELL_DEFAULT sobre el fondo de página · la cabecera del conector (título,
 * descripción y pestañas) · la portada con su degradado y tres cifras · «Cómo te conectas» (tres tarjetas numeradas, una
 * nota y las preguntas) · «Qué puede hacer» (dos grupos de tarjetas con ícono y un consejo) · «Lo que no hace» · «Sus
 * reglas» (cuatro tarjetas y la de los límites con cuatro cifras). Los títulos se saben antes de cargar: van de verdad.
 * Las cajas, círculos y grillas salen de components/pagina-informativa/medidas.ts, las mismas que usan las piezas; la
 * cantidad de pasos y los textos de las preguntas salen de las constantes que lee la página.
 */
import { PageHeaderSkeleton, Skeleton, SkeletonTabs } from "@/components/ui";
import { cn } from "@/lib/cn";
import { SHELL_DEFAULT } from "@/lib/ui/page-shell";
import { LO_QUE_PUEDE_HACER, NOTA_DE_COMO_TE_CONECTAS, PREGUNTAS_AL_CONECTARTE } from "@/lib/conector-claude/como-funciona";
import { PASOS_DE_CADA_PERSONA } from "@/lib/conector-claude/pagina-del-conector";
import {
  CABEZA_DE_BLOQUE,
  CAJA_DE_CIFRA_DE_REGLA,
  CAJA_DE_LA_PORTADA,
  CAJA_DEL_CONSEJO,
  CASILLA_DEL_ICONO,
  CASILLA_NEUTRA,
  CIFRAS_DE_LA_PORTADA,
  CIRCULO_DEL_NO,
  CIRCULO_DEL_PASO,
  COLUMNAS_DE_CIFRAS,
  FILA_DE_PREGUNTA,
  FONDO_DE_PAGINA,
  GRILLA_DE_CIFRAS_DE_REGLA,
  GRILLA_DE_LO_QUE_NO_HACE,
  GRILLA_DE_PASOS,
  GRILLA_DE_REGLAS,
  GRILLA_DE_TARJETAS,
  NOTA_DE_BLOQUE,
  PILA_DE_LA_PAGINA,
  ROTULO_DE_LA_PORTADA,
  SUBTITULO_DE_GRUPO,
  TARJETA,
  TARJETA_DE_CAPACIDAD,
  TARJETA_DE_LO_QUE_NO_HACE,
  TARJETA_DE_PASO,
  TARJETA_DE_REGLA,
  TARJETA_DE_REGLA_CON_CIFRAS,
  TEXTO_DE_LA_PORTADA,
  TITULO_DE_BLOQUE,
} from "@/components/pagina-informativa/medidas";

export default function ComoFuncionaLoading() {
  return (
    <div className={cn(SHELL_DEFAULT, FONDO_DE_PAGINA)}>
      <div className={PILA_DE_LA_PAGINA}>
        <div className="space-y-4">
          <PageHeaderSkeleton titleWidth="w-48" descWidth="w-[40rem] max-w-full" />
          <SkeletonTabs count={3} />
        </div>

        <div className={CAJA_DE_LA_PORTADA}>
          <div className={TEXTO_DE_LA_PORTADA}>
            <p className={ROTULO_DE_LA_PORTADA}>Qué es</p>
            <Skeleton className="h-[24px] w-[26rem] max-w-full" />
            <Skeleton className="h-3 w-[40rem] max-w-full" />
            <Skeleton className="h-3 w-[32rem] max-w-full" />
          </div>
          <div className={cn(CIFRAS_DE_LA_PORTADA, COLUMNAS_DE_CIFRAS[3])}>
            {[0, 1, 2].map((i) => (
              <div key={i} className="flex flex-col gap-[6px]">
                <Skeleton className="h-[34px] w-10" />
                <Skeleton className="h-3 w-24" />
              </div>
            ))}
          </div>
        </div>

        <Bloque titulo="Cómo te conectas" nota={NOTA_DE_COMO_TE_CONECTAS}>
          <div className={GRILLA_DE_PASOS}>
            {PASOS_DE_CADA_PERSONA.map((_, i) => (
              <div key={i} className={TARJETA_DE_PASO}>
                <span className={CIRCULO_DEL_PASO}>{i + 1}</span>
                <div className="mt-[6px] flex-1 space-y-2">
                  <Skeleton className="h-3 w-full" />
                  <Skeleton className="h-3 w-2/3" />
                </div>
              </div>
            ))}
          </div>
          <Skeleton className="h-3 w-[30rem] max-w-full" />
          <div className={TARJETA}>
            {Object.values(PREGUNTAS_AL_CONECTARTE).map((p, i) => (
              <p key={p} className={cn(FILA_DE_PREGUNTA, i > 0 && "border-t border-line")}>
                {p}
              </p>
            ))}
          </div>
        </Bloque>

        <Bloque titulo="Qué puede hacer">
          {[
            { titulo: "Solo lee: no cambia nada", cuantas: LO_QUE_PUEDE_HACER.filter((g) => !g.guarda).length, casilla: "bg-info-surface" },
            {
              titulo: "Guarda en Nexus, con tu aprobación",
              cuantas: LO_QUE_PUEDE_HACER.filter((g) => g.guarda).length,
              casilla: "bg-warn-surface",
            },
          ].map((g, k) => (
            <div key={g.titulo} className={cn("flex flex-col gap-[14px]", k > 0 && "mt-[8px]")}>
              <p className={SUBTITULO_DE_GRUPO}>
                <span className="size-[16px] flex-none" />
                {g.titulo}
              </p>
              <div className={GRILLA_DE_TARJETAS}>
                {Array.from({ length: g.cuantas }, (_, i) => (
                  <div key={i} className={TARJETA_DE_CAPACIDAD}>
                    <div className="flex items-center gap-[12px]">
                      <span className={cn(CASILLA_DEL_ICONO, g.casilla)} />
                      <Skeleton className="h-4 w-48" />
                    </div>
                    <Skeleton className="h-3 w-full" />
                    <Skeleton className="h-3 w-2/3" />
                  </div>
                ))}
              </div>
            </div>
          ))}
          <div className={CAJA_DEL_CONSEJO}>
            <span className="size-[18px] flex-none" />
            <Skeleton className="mt-[4px] h-3 w-[36rem] max-w-full" />
          </div>
        </Bloque>

        <div className={TARJETA_DE_LO_QUE_NO_HACE}>
          <p className={TITULO_DE_BLOQUE}>Lo que no hace</p>
          <div className={GRILLA_DE_LO_QUE_NO_HACE}>
            {[0, 1, 2].map((i) => (
              <div key={i} className="flex items-center gap-[10px]">
                <span className={CIRCULO_DEL_NO} />
                <Skeleton className="h-3 w-40" />
              </div>
            ))}
          </div>
        </div>

        <Bloque titulo="Sus reglas">
          <div className={GRILLA_DE_REGLAS}>
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className={TARJETA_DE_REGLA}>
                <span className={CASILLA_NEUTRA} />
                <div className="flex-1 space-y-2">
                  <Skeleton className="h-4 w-56" />
                  <Skeleton className="h-3 w-full" />
                </div>
              </div>
            ))}
          </div>
          <div className={TARJETA_DE_REGLA_CON_CIFRAS}>
            <div className="flex items-center gap-[14px]">
              <span className={CASILLA_NEUTRA} />
              <Skeleton className="h-4 w-44" />
            </div>
            <div className={GRILLA_DE_CIFRAS_DE_REGLA}>
              {[0, 1, 2, 3].map((i) => (
                <div key={i} className={cn("flex flex-col gap-[6px]", CAJA_DE_CIFRA_DE_REGLA)}>
                  <Skeleton className="h-[34px] w-14" />
                  <Skeleton className="h-3 w-32" />
                </div>
              ))}
            </div>
            <Skeleton className="h-3 w-full" />
          </div>
        </Bloque>
      </div>
    </div>
  );
}

/** Un bloque con su título (y su nota) de verdad, que se saben antes de cargar, y el esqueleto de lo que lleva. */
function Bloque({ titulo, nota, children }: { titulo: string; nota?: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-[14px]">
      <div className={CABEZA_DE_BLOQUE}>
        <p className={TITULO_DE_BLOQUE}>{titulo}</p>
        {nota && <p className={NOTA_DE_BLOQUE}>{nota}</p>}
      </div>
      {children}
    </div>
  );
}
