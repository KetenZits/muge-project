import { AppShell } from "@/components/layout/app-shell";

export default function AppRoutesLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <AppShell>{children}</AppShell>;
}
