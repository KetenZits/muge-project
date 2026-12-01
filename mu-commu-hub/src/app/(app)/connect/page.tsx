import { Suspense } from "react";
import { PageSkeleton } from "@/components/shared/loading-skeleton";
import { ConnectView } from "@/features/connect/connect-view";

export default function ConnectPage() {
  return (
    <Suspense fallback={<PageSkeleton cards={4} columns={2} />}>
      <ConnectView />
    </Suspense>
  );
}
