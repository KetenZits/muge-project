import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

export interface CardSkeletonProps {
  lines?: number;
  hasMedia?: boolean;
  hasFooter?: boolean;
  className?: string;
}

export function CardSkeleton({
  lines = 2,
  hasMedia = false,
  hasFooter = true,
  className,
}: CardSkeletonProps) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        "overflow-hidden rounded-[20px] border border-border-subtle bg-surface-card p-4",
        className,
      )}
    >
      {hasMedia && <Skeleton className="mb-4 h-36 w-full rounded-[8px]" />}
      <div className="flex items-center gap-2">
        <Skeleton className="h-5 w-24 rounded-full" />
        <Skeleton className="h-5 w-16 rounded-full" />
      </div>
      <Skeleton className="mt-3 h-5 w-3/4 rounded-md" />
      <div className="mt-3 space-y-2">
        {Array.from({ length: lines }).map((_, idx) => (
          <Skeleton
            key={idx}
            className={cn(
              "h-4 rounded-md",
              idx === lines - 1 ? "w-2/3" : "w-full",
            )}
          />
        ))}
      </div>
      {hasFooter && (
        <div className="mt-5 flex items-center justify-between gap-3 border-t border-border-subtle pt-4">
          <Skeleton className="h-4 w-28 rounded-md" />
          <Skeleton className="h-9 w-24 rounded-[8px]" />
        </div>
      )}
    </div>
  );
}

export interface PageSkeletonProps {
  cards?: number;
  columns?: 2 | 3;
  hasMedia?: boolean;
  className?: string;
}

export function PageSkeleton({
  cards = 4,
  columns = 2,
  hasMedia = false,
  className,
}: PageSkeletonProps) {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label="Loading content"
      className={cn("space-y-6", className)}
    >
      <div className="space-y-2 border-b border-border-subtle pb-5">
        <Skeleton className="h-8 w-52 rounded-lg" />
        <Skeleton className="h-4 w-full max-w-lg rounded-md" />
      </div>

      <div
        className={cn(
          "grid grid-cols-1 gap-4",
          columns === 3 ? "md:grid-cols-2 xl:grid-cols-3" : "md:grid-cols-2",
        )}
      >
        {Array.from({ length: cards }).map((_, idx) => (
          <CardSkeleton key={idx} hasMedia={hasMedia} />
        ))}
      </div>
    </div>
  );
}
