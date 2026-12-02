import { Suspense } from "react";
import { PageSkeleton } from "@/components/shared/loading-skeleton";
import { AdminRolesView } from "@/features/admin/roles-view";

export default function AdminRolesPage() {
  return (
    <Suspense fallback={<PageSkeleton cards={4} columns={3} />}>
      <AdminRolesView />
    </Suspense>
  );
}
