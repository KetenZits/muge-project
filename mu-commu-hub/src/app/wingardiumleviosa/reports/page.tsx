import { Suspense } from "react";
import { PageSkeleton } from "@/components/shared/loading-skeleton";
import { AdminReportsView } from "@/features/admin/reports-view";

export default function WingardiumLeviosaReportsPage() {
  return (
    <Suspense fallback={<PageSkeleton cards={4} columns={2} />}>
      <AdminReportsView />
    </Suspense>
  );
}
