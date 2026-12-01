import { ProfileScaffold } from "@/components/scaffolds/profile-scaffold";

export default async function ProfileDetailPage({
  params,
}: {
  params: Promise<{ username: string }>;
}) {
  const { username } = await params;
  return <ProfileScaffold username={username} />;
}
