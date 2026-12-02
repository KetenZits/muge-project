import { Suspense } from "react";
import { PageSkeleton } from "@/components/shared/loading-skeleton";
import { AdminOverviewView } from "@/features/admin/overview-view";

export default function WingardiumLeviosaOverviewPage() {
  return (
    <Suspense fallback={<PageSkeleton cards={6} columns={3} />}>
      <AdminOverviewView />
    </Suspense>
  );
}
