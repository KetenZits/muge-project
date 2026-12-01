import { Suspense } from "react";
import { PageSkeleton } from "@/components/shared/loading-skeleton";
import { MessagesView } from "@/features/messages/messages-view";

export default function MessagesPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <MessagesView />
    </Suspense>
  );
}
