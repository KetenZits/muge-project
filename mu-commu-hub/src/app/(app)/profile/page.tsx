"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { ProfileRouteSkeleton } from "@/components/shared/loading-skeleton";
import { useAuthStore } from "@/stores/auth-store";

export default function ProfileIndexPage() {
  const router = useRouter();
  const isInitialized = useAuthStore((s) => s.isInitialized);
  const currentUser = useAuthStore((s) => s.currentUser);

  useEffect(() => {
    if (!isInitialized) return;
    const targetUsername = currentUser?.username ?? "tester";
    router.replace(`/profile/${encodeURIComponent(targetUsername)}`);
  }, [isInitialized, currentUser?.username, router]);

  return <ProfileRouteSkeleton />;
}
