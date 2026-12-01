import { Suspense } from "react";
import { PageSkeleton } from "@/components/shared/loading-skeleton";
import { ProfileView } from "@/features/profile/profile-view";

export default async function ProfileDetailPage({
  params,
}: {
  params: Promise<{ username: string }>;
}) {
  const { username } = await params;
  const decodedUsername = decodeURIComponent(username);

  return (
    <Suspense fallback={<PageSkeleton />}>
      <ProfileView key={decodedUsername} username={decodedUsername} />
    </Suspense>
  );
}
