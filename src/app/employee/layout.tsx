import { AppShell } from "@/components/app-shell";
import { requireRole } from "@/lib/auth";

export default async function Layout({ children }: LayoutProps<"/employee">) {
  const user = await requireRole("EMPLOYEE");
  return <AppShell user={user}>{children}</AppShell>;
}
