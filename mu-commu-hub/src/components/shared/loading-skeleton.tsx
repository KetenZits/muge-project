import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

const FOLIO_CARD =
  "overflow-hidden rounded-[16px] border border-slate-900/[0.08] bg-white dark:border-white/[0.08] dark:bg-[#111114]";
const BAR = "bg-[#F4F6F9] dark:bg-[#18181B]";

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
    <div aria-hidden="true" className={cn(FOLIO_CARD, "p-4 sm:p-5", className)}>
      {hasMedia && (
        <Skeleton className={cn(BAR, "mb-4 h-36 w-full rounded-[10px]")} />
      )}
      <div className="flex items-center gap-2">
        <Skeleton className={cn(BAR, "h-5 w-20 rounded-[6px]")} />
        <Skeleton className={cn(BAR, "h-5 w-16 rounded-[6px]")} />
      </div>
      <Skeleton className={cn(BAR, "mt-3 h-5 w-3/4 rounded-[6px]")} />
      <div className="mt-3 space-y-2">
        {Array.from({ length: lines }).map((_, idx) => (
          <Skeleton
            key={idx}
            className={cn(
              BAR,
              "h-3.5 rounded-[6px]",
              idx === lines - 1 ? "w-2/3" : "w-full",
            )}
          />
        ))}
      </div>
      {hasFooter && (
        <div className="mt-5 flex items-center justify-between gap-3 border-t border-slate-900/[0.08] pt-3.5 dark:border-white/[0.08]">
          <Skeleton className={cn(BAR, "h-4 w-28 rounded-[6px]")} />
          <Skeleton className={cn(BAR, "h-9 w-24 rounded-[10px]")} />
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
      <div className="space-y-2 border-b border-slate-900/[0.08] pb-5 dark:border-white/[0.08]">
        <Skeleton className={cn(BAR, "h-7 w-48 rounded-[8px]")} />
        <Skeleton className={cn(BAR, "h-4 w-full max-w-md rounded-[6px]")} />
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

/** Tailored Salaya-folio skeleton for Home / Campus Calendar */
export function HomeRouteSkeleton() {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label="Loading campus calendar"
      className="space-y-6"
    >
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-900/[0.08] pb-5 dark:border-white/[0.08]">
        <div className="space-y-2">
          <Skeleton className={cn(BAR, "h-7 w-52 rounded-[8px]")} />
          <Skeleton className={cn(BAR, "h-4 w-72 rounded-[6px]")} />
        </div>
        <Skeleton className={cn(BAR, "h-10 w-36 rounded-[10px]")} />
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[320px_minmax(0,1fr)]">
        <div className={cn(FOLIO_CARD, "space-y-4 p-4")}>
          <div className="flex items-center justify-between">
            <Skeleton className={cn(BAR, "h-5 w-32 rounded-[6px]")} />
            <div className="flex gap-1.5">
              <Skeleton className={cn(BAR, "size-8 rounded-[8px]")} />
              <Skeleton className={cn(BAR, "size-8 rounded-[8px]")} />
            </div>
          </div>
          <div className="grid grid-cols-7 gap-1.5">
            {Array.from({ length: 35 }).map((_, idx) => (
              <Skeleton
                key={idx}
                className={cn(BAR, "h-8 w-full rounded-[8px]")}
              />
            ))}
          </div>
        </div>

        <div className="space-y-3">
          <div className="flex flex-wrap gap-2">
            <Skeleton className={cn(BAR, "h-10 w-56 rounded-[10px]")} />
            <Skeleton className={cn(BAR, "h-10 w-28 rounded-[10px]")} />
          </div>
          <CardSkeleton lines={2} />
          <CardSkeleton lines={2} />
          <CardSkeleton lines={2} />
        </div>
      </div>
    </div>
  );
}

/** Tailored Salaya-folio skeleton for Profile */
export function ProfileRouteSkeleton() {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label="Loading profile"
      className="space-y-6"
    >
      <div className={cn(FOLIO_CARD, "p-5 sm:p-6")}>
        <div className="flex flex-col gap-5 sm:flex-row sm:items-start">
          <Skeleton className={cn(BAR, "size-20 shrink-0 rounded-full")} />
          <div className="min-w-0 flex-1 space-y-3">
            <Skeleton className={cn(BAR, "h-7 w-48 rounded-[8px]")} />
            <Skeleton className={cn(BAR, "h-4 w-36 rounded-[6px]")} />
            <Skeleton className={cn(BAR, "h-4 w-full max-w-xl rounded-[6px]")} />
            <div className="flex gap-2 pt-1">
              <Skeleton className={cn(BAR, "h-6 w-20 rounded-[6px]")} />
              <Skeleton className={cn(BAR, "h-6 w-24 rounded-[6px]")} />
              <Skeleton className={cn(BAR, "h-6 w-20 rounded-[6px]")} />
            </div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {Array.from({ length: 6 }).map((_, idx) => (
          <Skeleton
            key={idx}
            className={cn(
              BAR,
              "aspect-square w-full rounded-[12px] border border-slate-900/[0.06] dark:border-white/[0.06]",
            )}
          />
        ))}
      </div>
    </div>
  );
}

/** Tailored Salaya-folio skeleton for full-bleed Messages inbox + thread */
export function MessagesRouteSkeleton() {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label="Loading messages"
      className="flex h-full min-h-0 w-full flex-1 overflow-hidden bg-white dark:bg-[#09090B]"
    >
      {/* Left Conversation Rail */}
      <div className="flex w-full shrink-0 flex-col border-r border-slate-900/[0.08] bg-white p-3 dark:border-white/[0.08] dark:bg-[#111114] lg:w-[320px] xl:w-[340px]">
        <div className="flex items-center justify-between gap-2 pb-3">
          <Skeleton className={cn(BAR, "h-6 w-28 rounded-[6px]")} />
          <Skeleton className={cn(BAR, "size-9 rounded-[10px]")} />
        </div>
        <Skeleton className={cn(BAR, "mb-3 h-10 w-full rounded-[10px]")} />
        <div className="space-y-2">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div key={idx} className="flex items-center gap-3 rounded-[10px] p-2">
              <Skeleton className={cn(BAR, "size-10 shrink-0 rounded-full")} />
              <div className="min-w-0 flex-1 space-y-2">
                <Skeleton className={cn(BAR, "h-4 w-32 rounded-[6px]")} />
                <Skeleton className={cn(BAR, "h-3 w-44 rounded-[6px]")} />
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Right Active Thread Pane */}
      <div className="hidden min-w-0 flex-1 flex-col bg-[#F6F8FB] dark:bg-[#09090B] lg:flex">
        <div className="flex h-16 shrink-0 items-center gap-3 border-b border-slate-900/[0.08] bg-white px-5 dark:border-white/[0.08] dark:bg-[#111114]">
          <Skeleton className={cn(BAR, "size-9 rounded-full")} />
          <div className="space-y-1.5">
            <Skeleton className={cn(BAR, "h-4 w-36 rounded-[6px]")} />
            <Skeleton className={cn(BAR, "h-3 w-24 rounded-[6px]")} />
          </div>
        </div>
        <div className="flex-1 space-y-4 p-5">
          <Skeleton className={cn(BAR, "h-12 w-64 rounded-[12px]")} />
          <Skeleton className={cn(BAR, "ml-auto h-12 w-56 rounded-[12px]")} />
          <Skeleton className={cn(BAR, "h-16 w-72 rounded-[12px]")} />
        </div>
        <div className="shrink-0 border-t border-slate-900/[0.08] bg-white p-3 dark:border-white/[0.08] dark:bg-[#111114]">
          <Skeleton className={cn(BAR, "h-12 w-full rounded-[16px]")} />
        </div>
      </div>
    </div>
  );
}

const OPS_CARD =
  "overflow-hidden rounded-[20px] border border-zinc-200/80 bg-white dark:border-white/[0.08] dark:bg-[#121216]";
const OPS_BAR = "bg-zinc-100 dark:bg-[#18181D]";

/** Tailored Obsidian Monochrome skeleton for Operations Console routes */
export function AdminRouteSkeleton({
  variant = "table",
}: {
  variant?: "overview" | "table";
}) {
  if (variant === "overview") {
    return (
      <div
        role="status"
        aria-busy="true"
        aria-label="Loading operations overview"
        className="space-y-6"
      >
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="space-y-2">
            <Skeleton className={cn(OPS_BAR, "h-7 w-52 rounded-[8px]")} />
            <Skeleton className={cn(OPS_BAR, "h-4 w-72 rounded-[6px]")} />
          </div>
          <Skeleton className={cn(OPS_BAR, "h-11 w-48 rounded-[12px]")} />
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {Array.from({ length: 4 }).map((_, idx) => (
            <div key={idx} className={cn(OPS_CARD, "space-y-3 p-5")}>
              <Skeleton className={cn(OPS_BAR, "h-4 w-28 rounded-[6px]")} />
              <Skeleton className={cn(OPS_BAR, "h-8 w-20 rounded-[8px]")} />
              <Skeleton className={cn(OPS_BAR, "h-3 w-36 rounded-[6px]")} />
            </div>
          ))}
        </div>

        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
          <div className={cn(OPS_CARD, "space-y-4 p-5")}>
            <Skeleton className={cn(OPS_BAR, "h-5 w-44 rounded-[6px]")} />
            <Skeleton className={cn(OPS_BAR, "h-56 w-full rounded-[12px]")} />
          </div>
          <div className={cn(OPS_CARD, "space-y-4 p-5")}>
            <Skeleton className={cn(OPS_BAR, "h-5 w-40 rounded-[6px]")} />
            <Skeleton className={cn(OPS_BAR, "h-56 w-full rounded-[12px]")} />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      role="status"
      aria-busy="true"
      aria-label="Loading operations view"
      className="space-y-5"
    >
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="space-y-2">
          <Skeleton className={cn(OPS_BAR, "h-7 w-48 rounded-[8px]")} />
          <Skeleton className={cn(OPS_BAR, "h-4 w-72 rounded-[6px]")} />
        </div>
        <div className="flex gap-2">
          <Skeleton className={cn(OPS_BAR, "h-11 w-24 rounded-[10px]")} />
          <Skeleton className={cn(OPS_BAR, "h-11 w-24 rounded-[10px]")} />
        </div>
      </div>

      <div className={cn(OPS_CARD, "p-4")}>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Skeleton className={cn(OPS_BAR, "h-11 w-full rounded-[8px]")} />
          <Skeleton className={cn(OPS_BAR, "h-11 w-full rounded-[8px]")} />
          <Skeleton className={cn(OPS_BAR, "h-11 w-full rounded-[8px]")} />
        </div>
      </div>

      <div className={cn(OPS_CARD, "divide-y divide-zinc-200/70 dark:divide-white/[0.06]")}>
        {Array.from({ length: 5 }).map((_, idx) => (
          <div key={idx} className="flex items-center justify-between gap-4 px-5 py-4">
            <div className="min-w-0 flex-1 space-y-2">
              <Skeleton className={cn(OPS_BAR, "h-4 w-56 rounded-[6px]")} />
              <Skeleton className={cn(OPS_BAR, "h-3.5 w-80 max-w-full rounded-[6px]")} />
            </div>
            <Skeleton className={cn(OPS_BAR, "h-8 w-24 shrink-0 rounded-[8px]")} />
          </div>
        ))}
      </div>
    </div>
  );
}
