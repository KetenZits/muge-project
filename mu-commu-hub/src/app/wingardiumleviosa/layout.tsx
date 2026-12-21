import type { Metadata } from "next";
import { AdminAccessGate } from "@/components/admin/admin-access-gate";
import { AdminShell } from "@/components/admin/admin-shell";
import { isSupabaseMode } from "@/lib/config/data-mode";
import { resolveServerVaultGateStatus } from "@/lib/security/server-vault";
import type { ConsoleGateStatus } from "@/types";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "MU Connect · Operations Console",
  robots: {
    index: false,
    follow: false,
    nocache: true,
  },
};

export default async function WingardiumLeviosaLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  let initialGateStatus: ConsoleGateStatus | null = null;

  if (isSupabaseMode()) {
    try {
      const { status } = await resolveServerVaultGateStatus({
        logDeniedAccess: true,
        route: "/wingardiumleviosa",
      });
      initialGateStatus = status;
    } catch {
      // Fall back safely to client-side gate check if server status fails unexpectedly
      initialGateStatus = null;
    }
  }

  return (
    <AdminAccessGate initialGateStatus={initialGateStatus}>
      <AdminShell>{children}</AdminShell>
    </AdminAccessGate>
  );
}
