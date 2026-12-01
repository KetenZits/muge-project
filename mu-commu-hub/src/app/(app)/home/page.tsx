import { Suspense } from "react";
import { PageSkeleton } from "@/components/shared/loading-skeleton";
import { HomeView } from "@/features/home/home-view";

export default function HomePage() {
  return (
    <Suspense fallback={<PageSkeleton cards={4} columns={2} hasMedia />}>
      <HomeView />
    </Suspense>
  );
}
