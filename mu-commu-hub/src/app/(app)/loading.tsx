import { PageSkeleton } from "@/components/shared/loading-skeleton";

export default function AppLoading() {
  return <PageSkeleton cards={4} columns={2} />;
}
