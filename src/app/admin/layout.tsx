import { AppShell } from "@/components/app-shell";
import { requireRole } from "@/lib/auth";

export default async function Layout({ children }: LayoutProps<"/admin">) {
  const user = await requireRole("SYSTEM_ADMIN");
  return <AppShell user={user}>{children}</AppShell>;
}
