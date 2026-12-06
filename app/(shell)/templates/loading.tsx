/**
 * Esqueleto de /templates. FORMA REAL (page.tsx): SHELL_DEFAULT · PageHeader sin acción · una lista de tarjetas (nombre a
 * la izquierda, versión a la derecha, y una línea de para qué).
 */
import { PageHeaderSkeleton, Skeleton } from "@/components/ui";
import { SHELL_DEFAULT } from "@/lib/ui/page-shell";

export default function PlantillasLoading() {
  return (
    <div className={SHELL_DEFAULT}>
      <PageHeaderSkeleton titleWidth="w-28" descWidth="w-[40rem] max-w-full" />
      <div className="space-y-2">
        {[0, 1].map((i) => (
          <div key={i} className="space-y-2 rounded-lg border border-line bg-surface px-4 py-3">
            <div className="flex justify-between">
              <Skeleton className="h-4 w-56" />
              <Skeleton className="h-3 w-28" />
            </div>
            <Skeleton className="h-3 w-3/4" />
          </div>
        ))}
      </div>
    </div>
  );
}
