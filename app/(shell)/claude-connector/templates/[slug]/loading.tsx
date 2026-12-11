/**
 * Esqueleto de /claude-connector/templates/[slug]. FORMA REAL (page.tsx): SHELL_DEFAULT · PageHeader con migas y acción · dos
 * cajas (secciones y datos obligatorios) · las instrucciones plegadas · el marco con la plantilla · la lista de versiones.
 */
import { PageHeaderSkeleton, Skeleton } from "@/components/ui";
import { SHELL_DEFAULT } from "@/lib/ui/page-shell";

export default function PlantillaLoading() {
  return (
    <div className={SHELL_DEFAULT}>
      <PageHeaderSkeleton titleWidth="w-64" descWidth="w-[32rem] max-w-full" action />
      <div className="space-y-6">
        <div className="space-y-4">
          <Skeleton className="h-4 w-72" />
          <div className="grid gap-4 md:grid-cols-2">
            {[0, 1].map((i) => (
              <div key={i} className="space-y-2 rounded-lg border border-line bg-surface p-4">
                <Skeleton className="h-3 w-40" />
                <Skeleton className="h-3 w-3/4" />
                <Skeleton className="h-3 w-2/3" />
              </div>
            ))}
          </div>
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-[480px] w-full" />
        </div>
      </div>
    </div>
  );
}
