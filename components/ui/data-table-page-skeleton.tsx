import { Skeleton } from "@/components/ui/skeleton";

/**
 * Placeholder for a server-rendered table page while its session check and
 * first query stream in. Shown instantly on client navigation.
 */
export function DataTablePageSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <div className="space-y-4" aria-busy="true" aria-label="Loading">
      <div className="flex items-center justify-between gap-3">
        <div className="space-y-2">
          <Skeleton className="h-7 w-72" />
          <Skeleton className="h-4 w-96 max-w-full" />
        </div>
        <Skeleton className="h-9 w-40 rounded-lg" />
      </div>
      <div className="bg-white border border-slate-200/80 rounded-xl p-3.5 space-y-3">
        <Skeleton className="h-9 w-full max-w-xs" />
        {Array.from({ length: rows }).map((_, i) => (
          <Skeleton key={i} className="h-10 w-full" />
        ))}
      </div>
    </div>
  );
}
