import { Suspense } from "react";
import { HomeRouteSkeleton } from "@/components/shared/loading-skeleton";
import { HomeView } from "@/features/home/home-view";

export default function HomePage() {
  return (
    <Suspense fallback={<HomeRouteSkeleton />}>
      <HomeView />
    </Suspense>
  );
}
