import { Suspense } from "react";
import { PageSkeleton } from "@/components/shared/loading-skeleton";
import { CommunityDetailView } from "@/features/communities/community-detail-view";

export default async function CommunityDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  return (
    <Suspense fallback={<PageSkeleton cards={3} columns={2} hasMedia />}>
      <CommunityDetailView slug={slug} />
    </Suspense>
  );
}
