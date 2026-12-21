import { PageSkeleton } from "@/components/shared/loading-skeleton";

export default function CommunitiesLoading() {
  return <PageSkeleton cards={6} columns={3} hasMedia />;
}
