/**
 * Esqueleto de /claude-connector/connections («Conector de Claude › Mis conexiones»). FORMA REAL (page.tsx): SHELL_DEFAULT ·
 * la cabecera del conector (título, descripción y tres pestañas) · una línea de qué es · la caja con la dirección del
 * conector · dos secciones con su título y una tabla (las conexiones y las últimas lecturas).
 */
import { PageHeaderSkeleton, Skeleton, SkeletonPanel, SkeletonTabs, TableSkeleton } from "@/components/ui";
import { SHELL_DEFAULT } from "@/lib/ui/page-shell";

export default function MisConexionesLoading() {
  return (
    <div className={SHELL_DEFAULT}>
      <div className="space-y-6">
        <div className="space-y-4">
          <PageHeaderSkeleton titleWidth="w-48" descWidth="w-[40rem] max-w-full" />
          <SkeletonTabs count={3} />
        </div>
        <Skeleton className="h-3.5 w-[36rem] max-w-full" />
        <SkeletonPanel minH="min-h-16" bodyClassName="space-y-2 px-4 py-3">
          <Skeleton className="h-2.5 w-96" />
          <Skeleton className="h-3.5 w-72" />
        </SkeletonPanel>
        <div className="space-y-2">
          <Skeleton className="h-3.5 w-28" />
          <TableSkeleton rows={2} columns={6} />
        </div>
        <div className="space-y-2">
          <Skeleton className="h-3.5 w-32" />
          <TableSkeleton rows={5} columns={5} />
        </div>
      </div>
    </div>
  );
}
