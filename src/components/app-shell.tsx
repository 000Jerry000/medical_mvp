import Link from "next/link";
import type { ReactNode } from "react";
import { logout } from "@/app/login/actions";
import { ROLE_LABEL } from "@/lib/constants";
import type { CurrentUser } from "@/lib/auth";
import { NavLinks } from "./nav-links";

const NAV: Record<CurrentUser["role"], { href: string; label: string }[]> = {
  EMPLOYEE: [{ href: "/employee", label: "ホーム" }],
  IMPLEMENTER: [
    { href: "/implementer", label: "ダッシュボード" },
    { href: "/implementer/high-stress", label: "高ストレス者" },
  ],
  STAFF: [{ href: "/staff", label: "担当企業" }],
  SYSTEM_ADMIN: [
    { href: "/admin", label: "契約企業" },
    { href: "/admin/accounts", label: "アカウント" },
    { href: "/admin/mail", label: "送信メール" },
    { href: "/admin/integrations", label: "外部連携" },
    { href: "/admin/audit", label: "監査ログ" },
  ],
};

export function AppShell({ user, children }: { user: CurrentUser; children: ReactNode }) {
  return (
    <div className="flex min-h-full flex-1 flex-col">
      <header className="no-print sticky top-0 z-20 border-b border-black/5 bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3">
          <Link href="/" className="flex items-center gap-2 font-bold">
            <span className="grid h-7 w-7 place-items-center rounded-lg bg-brand-600 text-sm text-white">SC</span>
            <span className="hidden sm:inline">ストレスチェック クラウド</span>
          </Link>
          <NavLinks items={NAV[user.role]} />
          <div className="ml-auto flex items-center gap-3">
            <div className="text-right leading-tight">
              <p className="text-sm font-semibold">{user.name}</p>
              <p className="text-[11px] text-gray-500">
                {ROLE_LABEL[user.role]}
                {user.qualification ? `・${user.qualification}` : ""}
              </p>
            </div>
            <form action={logout}>
              <button className="rounded-lg px-2.5 py-1.5 text-xs text-gray-600 ring-1 ring-gray-300 hover:bg-gray-50">ログアウト</button>
            </form>
          </div>
        </div>
      </header>
      {process.env.DEMO_MODE === "true" && <div className="no-print bg-amber-50 py-1 text-center text-[11px] text-amber-800">デモ環境 — 表示データはすべて架空です</div>}
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:py-8">{children}</main>
    </div>
  );
}
