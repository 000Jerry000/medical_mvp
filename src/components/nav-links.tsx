"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export function NavLinks({ items }: { items: { href: string; label: string }[] }) {
  const path = usePathname();
  return (
    <nav className="flex gap-1 overflow-x-auto">
      {items.map((it) => {
        const active = it.href === path || (it.href.split("/").length > 2 && path.startsWith(it.href)) ||
          (it.href.split("/").length === 2 && path.startsWith(it.href) && !items.some((o) => o.href !== it.href && path.startsWith(o.href)));
        return (
          <Link
            key={it.href}
            href={it.href}
            className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-sm ${active ? "bg-brand-50 font-semibold text-brand-700" : "text-gray-600 hover:bg-gray-50"}`}
          >
            {it.label}
          </Link>
        );
      })}
    </nav>
  );
}
