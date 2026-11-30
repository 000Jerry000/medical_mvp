import { AppShell } from "@/components/app-shell";
import { requireRole } from "@/lib/auth";

export default async function Layout({ children }: LayoutProps<"/implementer">) {
  const user = await requireRole("IMPLEMENTER");
  return <AppShell user={user}>{children}</AppShell>;
}
