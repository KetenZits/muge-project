import { Suspense } from "react";
import { PageSkeleton } from "@/components/shared/loading-skeleton";
import { AdminContentView } from "@/features/admin/content-view";

export default function WingardiumLeviosaContentPage() {
  return (
    <Suspense fallback={<PageSkeleton cards={4} columns={2} />}>
      <AdminContentView />
    </Suspense>
  );
}
