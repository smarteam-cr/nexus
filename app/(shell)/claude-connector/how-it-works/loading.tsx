/**
 * Esqueleto de /claude-connector/how-it-works («Conector de Claude › Cómo funciona»). FORMA REAL (page.tsx): SHELL_DEFAULT ·
 * la cabecera del conector (título, descripción y pestañas) · «Qué es» (un párrafo) · «Cómo te conectas» (una caja con
 * tres pasos) · «Qué puede hacer» (tarjetas en dos columnas) · «Sus reglas» (una lista).
 */
import { PageHeaderSkeleton, Skeleton, SkeletonTabs } from "@/components/ui";
import { SHELL_DEFAULT } from "@/lib/ui/page-shell";

export default function ComoFuncionaLoading() {
  return (
    <div className={SHELL_DEFAULT}>
      <div className="space-y-6">
        <div className="space-y-4">
          <PageHeaderSkeleton titleWidth="w-48" descWidth="w-[40rem] max-w-full" />
          <SkeletonTabs count={3} />
        </div>
        <div className="space-y-2">
          <Skeleton className="h-3.5 w-20" />
          <Skeleton className="h-3 w-[44rem] max-w-full" />
          <Skeleton className="h-3 w-[36rem] max-w-full" />
        </div>
        <div className="space-y-2">
          <Skeleton className="h-3.5 w-36" />
          <div className="space-y-2 rounded-lg border border-line bg-surface p-4">
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} className="h-3 w-[28rem] max-w-full" />
            ))}
          </div>
        </div>
        <div className="space-y-2">
          <Skeleton className="h-3.5 w-32" />
          <div className="grid gap-3 md:grid-cols-2">
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <div key={i} className="space-y-2 rounded-lg border border-line bg-surface p-4">
                <Skeleton className="h-4 w-48" />
                <Skeleton className="h-3 w-full" />
                <Skeleton className="h-3 w-2/3" />
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
