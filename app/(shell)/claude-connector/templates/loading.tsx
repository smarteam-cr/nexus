/**
 * Esqueleto de /claude-connector/templates («Conector de Claude › Plantillas»). FORMA REAL (page.tsx): SHELL_DEFAULT · la
 * cabecera del conector (título, descripción y pestañas) · una línea de qué son · una tarjeta por plantilla: la
 * previsualización (384 × 240) a la izquierda y, a la derecha, nombre y versión, para qué y el enlace.
 */
import { PageHeaderSkeleton, Skeleton, SkeletonTabs } from "@/components/ui";
import { SHELL_DEFAULT } from "@/lib/ui/page-shell";

export default function PlantillasDelConectorLoading() {
  return (
    <div className={SHELL_DEFAULT}>
      <div className="space-y-6">
        <div className="space-y-4">
          <PageHeaderSkeleton titleWidth="w-48" descWidth="w-[40rem] max-w-full" />
          <SkeletonTabs count={3} />
        </div>
        <Skeleton className="h-3 w-[40rem] max-w-full" />
        <div className="space-y-3">
          {[0, 1].map((i) => (
            <div key={i} className="flex flex-col gap-4 rounded-lg border border-line bg-surface p-4 sm:flex-row">
              <Skeleton className="h-[240px] w-[384px] max-w-full shrink-0" />
              <div className="flex-1 space-y-2">
                <div className="flex justify-between">
                  <Skeleton className="h-4 w-56" />
                  <Skeleton className="h-3 w-28" />
                </div>
                <Skeleton className="h-3 w-3/4" />
                <Skeleton className="h-3 w-1/2" />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
