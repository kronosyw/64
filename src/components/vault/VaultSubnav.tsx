"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { VAULT_NAV_GROUP_LABEL, VAULT_NAV_ITEMS } from "@/lib/vault-nav";

export function VaultSubnav() {
  const pathname = usePathname();
  return (
    <nav aria-label={`${VAULT_NAV_GROUP_LABEL} 카테고리`} className="desk-toolbar mb-0 overflow-x-auto">
      {VAULT_NAV_ITEMS.map((item) => {
        const active = item.exact
          ? pathname === item.href
          : pathname === item.href || pathname.startsWith(`${item.href}/`);
        return (
          <Link
            key={item.href}
            href={item.href}
            className={`desk-chip shrink-0 ${active ? "desk-chip-active" : "desk-chip-idle"}`}
          >
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}