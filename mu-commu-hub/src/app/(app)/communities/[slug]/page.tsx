import { CommunityDetailScaffold } from "@/components/scaffolds/community-detail-scaffold";

export default async function CommunityDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  return <CommunityDetailScaffold slug={slug} />;
}
