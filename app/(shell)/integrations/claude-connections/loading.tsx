/**
 * Loading skeleton de /integrations/claude-connections («Conexiones con Claude»).
 *
 * FORMA REAL (page.tsx, contenedor SHELL_DEFAULT con `space-y-6`): cabecera con volver, la caja con la dirección del
 * conector, y dos secciones con su título y una tabla (las conexiones y las últimas lecturas).
 */
import { PageHeaderSkeleton, Skeleton, SkeletonPanel, TableSkeleton } from "@/components/ui";
import { SHELL_DEFAULT } from "@/lib/ui/page-shell";

export default function Loading() {
  return (
    <div className={`flex-1 overflow-y-auto ${SHELL_DEFAULT}`}>
      <div className="space-y-6">
        <PageHeaderSkeleton />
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
