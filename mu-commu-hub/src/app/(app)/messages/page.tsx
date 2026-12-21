import { Suspense } from "react";
import { MessagesRouteSkeleton } from "@/components/shared/loading-skeleton";
import { MessagesView } from "@/features/messages/messages-view";

export default function MessagesPage() {
  return (
    <Suspense fallback={<MessagesRouteSkeleton />}>
      <MessagesView />
    </Suspense>
  );
}
