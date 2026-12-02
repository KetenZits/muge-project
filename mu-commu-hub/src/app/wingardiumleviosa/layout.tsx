import type { Metadata } from "next";
import { AdminAccessGate } from "@/components/admin/admin-access-gate";
import { AdminShell } from "@/components/admin/admin-shell";

export const metadata: Metadata = {
  title: "MU Connect · Operations Console",
  robots: {
    index: false,
    follow: false,
    nocache: true,
  },
};

export default function WingardiumLeviosaLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <AdminAccessGate>
      <AdminShell>{children}</AdminShell>
    </AdminAccessGate>
  );
}
