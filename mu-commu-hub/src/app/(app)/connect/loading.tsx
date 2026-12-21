import { PageSkeleton } from "@/components/shared/loading-skeleton";

export default function ConnectLoading() {
  return <PageSkeleton cards={6} columns={2} />;
}
