/**
 * Esqueleto de /claude-connector/finance («Conector de Claude › Finanzas»). FORMA REAL (page.tsx, con la plantilla de
 * components/pagina-informativa): SHELL_DEFAULT sobre el fondo de página · la cabecera del conector (título, descripción
 * y pestañas) · la portada con su degradado y tres cifras · «Lo que puedes preguntarle» (tarjetas con ícono y su caja de
 * ejemplos, y el consejo) · «Lo que guarda en Nexus» (tarjetas ámbar y tres reglas) · «Lo que no hace» · «Sus reglas»
 * (tres tarjetas). Cuántas tarjetas lleva depende del permiso de cada persona: el esqueleto pinta las de un Super Admin
 * resumidas (tres y una). Los títulos se saben antes de cargar: van de verdad. Las cajas salen de
 * components/pagina-informativa/medidas.ts, las mismas que usan las piezas.
 */
import { PageHeaderSkeleton, Skeleton, SkeletonTabs } from "@/components/ui";
import { cn } from "@/lib/cn";
import { SHELL_DEFAULT } from "@/lib/ui/page-shell";
import {
  CABEZA_DE_BLOQUE,
  CAJA_DE_EJEMPLOS,
  CAJA_DE_LA_PORTADA,
  CAJA_DEL_CONSEJO,
  CASILLA_DEL_ICONO,
  CASILLA_NEUTRA,
  CIFRAS_DE_LA_PORTADA,
  CIRCULO_DEL_NO,
  COLUMNAS_DE_CIFRAS,
  FONDO_DE_PAGINA,
  GRILLA_DE_LO_QUE_NO_HACE,
  GRILLA_DE_REGLAS,
  GRILLA_DE_TARJETAS,
  NOTA_DE_BLOQUE,
  PILA_DE_LA_PAGINA,
  ROTULO_DE_LA_PORTADA,
  SUBTITULO_DE_GRUPO,
  TARJETA_DE_CAPACIDAD,
  TARJETA_DE_LO_QUE_NO_HACE,
  TARJETA_DE_REGLA,
  TEXTO_DE_LA_PORTADA,
  TITULO_DE_BLOQUE,
} from "@/components/pagina-informativa/medidas";

export default function FinanzasDelConectorLoading() {
  return (
    <div className={cn(SHELL_DEFAULT, FONDO_DE_PAGINA)}>
      <div className={PILA_DE_LA_PAGINA}>
        <div className="space-y-4">
          <PageHeaderSkeleton titleWidth="w-48" descWidth="w-[40rem] max-w-full" />
          <SkeletonTabs count={4} />
        </div>

        <div className={CAJA_DE_LA_PORTADA}>
          <div className={TEXTO_DE_LA_PORTADA}>
            <p className={ROTULO_DE_LA_PORTADA}>Finanzas en Claude</p>
            <Skeleton className="h-[24px] w-[30rem] max-w-full" />
            <Skeleton className="h-3 w-[40rem] max-w-full" />
            <Skeleton className="h-3 w-[28rem] max-w-full" />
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

        <Bloque titulo="Lo que puedes preguntarle" nota="Son ejemplos: pregúntale con tus palabras.">
          <Grupo casilla="bg-info-surface" cuantas={3} />
          <div className={CAJA_DEL_CONSEJO}>
            <span className="size-[18px] flex-none" />
            <Skeleton className="mt-[4px] h-3 w-[24rem] max-w-full" />
          </div>
        </Bloque>

        <Bloque titulo="Lo que guarda en Nexus" nota="Aparte de lo que lee: estas cambian algo en Nexus.">
          <Grupo casilla="bg-warn-surface" cuantas={1} />
          <Reglas cuantas={3} />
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
          <Reglas cuantas={3} />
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

/** Un grupo de tarjetas: el subtítulo y cada tarjeta con su casilla, su texto y la caja de ejemplos. */
function Grupo({ casilla, cuantas }: { casilla: string; cuantas: number }) {
  return (
    <div className="flex flex-col gap-[14px]">
      <div className={SUBTITULO_DE_GRUPO}>
        <span className="size-[16px] flex-none" />
        <Skeleton className="h-3 w-40" />
      </div>
      <div className={GRILLA_DE_TARJETAS}>
        {Array.from({ length: cuantas }, (_, i) => (
          <div key={i} className={TARJETA_DE_CAPACIDAD}>
            <div className="flex items-center gap-[12px]">
              <span className={cn(CASILLA_DEL_ICONO, casilla)} />
              <Skeleton className="h-4 w-48" />
            </div>
            <Skeleton className="h-3 w-full" />
            <Skeleton className="h-3 w-2/3" />
            <div className={CAJA_DE_EJEMPLOS}>
              <Skeleton className="h-3 w-32" />
              <Skeleton className="h-3 w-full" />
              <Skeleton className="h-3 w-3/4" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/** Las tarjetas de regla: casilla neutra, título y una línea. */
function Reglas({ cuantas }: { cuantas: number }) {
  return (
    <div className={GRILLA_DE_REGLAS}>
      {Array.from({ length: cuantas }, (_, i) => (
        <div key={i} className={TARJETA_DE_REGLA}>
          <span className={CASILLA_NEUTRA} />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-4 w-56" />
            <Skeleton className="h-3 w-full" />
          </div>
        </div>
      ))}
    </div>
  );
}
