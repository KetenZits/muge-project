import { Suspense } from "react";
import { PageSkeleton } from "@/components/shared/loading-skeleton";
import { CommunitiesView } from "@/features/communities/communities-view";

export default function CommunitiesPage() {
  return (
    <Suspense fallback={<PageSkeleton cards={4} columns={2} hasMedia />}>
      <CommunitiesView />
    </Suspense>
  );
}
