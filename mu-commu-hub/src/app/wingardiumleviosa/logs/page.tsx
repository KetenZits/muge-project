import { Suspense } from "react";
import { PageSkeleton } from "@/components/shared/loading-skeleton";
import { AdminLogsView } from "@/features/admin/logs-view";

export default function WingardiumLeviosaLogsPage() {
  return (
    <Suspense fallback={<PageSkeleton cards={4} columns={2} />}>
      <AdminLogsView />
    </Suspense>
  );
}
