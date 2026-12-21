import { PageSkeleton } from "@/components/shared/loading-skeleton";

export default function CommunityDetailLoading() {
  return <PageSkeleton cards={3} columns={2} />;
}
